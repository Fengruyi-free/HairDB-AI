import json
import logging
from time import perf_counter

from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse

from ..database import dumps, insert, utc_stamp
from ..guardrails import effective_request, postcheck, precheck
from ..lm_client import Generation, LOAD_HINT, parse_json_body
from ..schemas import Brand, FormulaCalculation, FormulaRequest
from .customers import get_customer

router = APIRouter()
ENDPOINT = "/api/formula/calculate"
TASK = "formula_think"
LOGGER = logging.getLogger(__name__)


def brand_dictionary(conn, brand_code):
    rows = conn.execute("SELECT * FROM dye_brand_dictionary WHERE brand_code = ? ORDER BY code_id",
                        (brand_code,)).fetchall()
    return {row["color_code"]: dict(row) for row in rows}


@router.get("/api/brands/dyes")
def brands(request: Request, brand_code: Brand | None = None):
    with request.app.state.db.connection() as conn:
        rows = conn.execute("""
            SELECT * FROM dye_brand_dictionary WHERE (? IS NULL OR brand_code = ?)
            ORDER BY brand_code, code_id
        """, (brand_code, brand_code)).fetchall()
    groups = {}
    for row in rows:
        group = groups.setdefault(row["brand_code"], {"brand_code": row["brand_code"],
                                                       "brand_name": row["brand_name"], "items": []})
        item = dict(row)
        item["grey_coverage_capable"] = bool(row["grey_coverage_capable"])
        group["items"].append(item)
    return {"brands": list(groups.values())}


def prepare(db, data):
    with db.connection() as conn:
        profile = get_customer(conn, data.customer_uid) if data.customer_uid else None
        dictionary = brand_dictionary(conn, data.brand_code)
    effective = effective_request(data, profile)
    return effective, dictionary, precheck(effective, dictionary)


@router.post("/api/formula/validate")
def validate(request: Request, data: FormulaRequest):
    _, _, guardrail = prepare(request.app.state.db, data)
    return guardrail


def sse(event, payload):
    return f"event: {event}\ndata: {dumps(payload)}\n\n"


def seed_candidate(db, data, dictionary):
    if data.service_type != "color" or data.is_multi_section:
        return None
    with db.connection() as conn:
        rows = conn.execute("""
            SELECT * FROM chemical_formulas WHERE brand_code = ? AND service_type = ?
            AND ? BETWEEN base_level_min AND base_level_max AND is_multi_section = ?
            AND max_safe_damage_level >= ? AND max_peroxide_vol = ?
            AND (title = ? OR target_color_or_curl = ?)
            ORDER BY formula_id
        """, (data.brand_code, data.service_type, data.current_base_level, int(data.is_multi_section),
              data.damage_level, data.requested_peroxide_vol, data.target_color_name, data.target_color_name)).fetchall()
    for row in rows:
        banned = set(json.loads(row["safety_ban_tags_json"]))
        if (data.has_black_dye_history and "no_black_dye_history" in banned
                or data.has_wax_history and "no_wax_history" in banned):
            continue
        candidate = json.loads(row["recipe_json"])
        dye_levels = [dictionary[item["code"]]["target_level"] for step in candidate["steps"]
                      for item in step["mix"] if item["code"] in dictionary]
        if dye_levels and max(dye_levels) == data.target_level:
            return candidate
    return None


def plan_result(level, violations, steps, dictionary, guardrail, warning):
    brand = next(iter(dictionary.values()), {}).get("brand_name", "")
    warnings = [rule["action_required"] for rule in guardrail["triggered_rules"]]
    if warning:
        warnings.append(warning)
    total = sum(item["grams"] * dictionary[item["code"]]["unit_cost_rmb"]
                / dictionary[item["code"]]["tube_grams"]
                for step in steps for item in step["mix"])
    plan = {"plan_title": "经规则校验的单染参考方案" if steps else "待发束测试与人工复核",
            "brand_name": brand, "steps": steps,
            "estimated_material_cost_rmb": round(total, 2), "risk_warnings": warnings}
    return {"guardrail_post_check": {"overall_level": level, "post_check_violations": violations},
            "formula_plan": plan}


@router.post(ENDPOINT, responses={200: {"content": {"text/event-stream": {}}}})
async def calculate(request: Request, data: FormulaCalculation):
    db, lm = request.app.state.db, request.app.state.lm
    effective, dictionary, guardrail = prepare(db, data)

    async def stream():
        started = perf_counter()
        yield sse("guardrail", guardrail)
        meta = None
        level, violations, steps = guardrail["overall_level"], [], []
        try:
            if level == "RED":
                meta = lm.fallback(ENDPOINT, TASK, started, None, "安全预检已拦截，请按警报处理后重新预检。")
            elif effective.service_type == "cut_only":
                meta = lm.fallback(ENDPOINT, TASK, started, None, "纯剪无需计算化学配方。")
            else:
                input_data = effective.model_dump(exclude={"customer_uid", "allergy_history", "enable_thinking"})
                source = [{"code": code, "name": item["color_name"], "category": item["category"],
                           "default_ratio": item["default_ratio"]} for code, item in dictionary.items()]
                system = (
                    "只返回 JSON 对象 {steps:[{section,mix:[{code,grams}],wait_minutes}],peroxide_vol}。"
                    "只从给定品牌字典选材料，不提供额外工艺文字；非单染项目返回空 steps。"
                    "单段 section 固定为“颜色施工区”。多段按“发中”“发根”“发尾”填。"
                    "如有分析，只描述风险检查目的，避免写出用药步骤或具体工艺。"
                )
                generation, chunks = Generation(), []
                async for channel, delta in lm.stream(
                    generation, ENDPOINT, TASK, system,
                    dumps({"request": input_data, "guardrail": guardrail, "brand_dictionary": source}),
                    thinking="high" if effective.enable_thinking else "low",
                ):
                    if channel == "thinking":
                        yield sse("thinking", {"delta": delta})
                    else:
                        chunks.append(delta)
                meta = generation.meta
                candidate = None
                if meta["lm_mode"] != "rule_fallback":
                    try:
                        candidate = json.loads(parse_json_body("".join(chunks)))
                        if not isinstance(candidate, dict):
                            raise ValueError()
                    except ValueError:
                        candidate = None
                        meta = lm.fallback(ENDPOINT, TASK, started, None,
                                           "模型输出无法解析，已切换规则模式。 " + LOAD_HINT)
                if meta["lm_mode"] == "rule_fallback":
                    candidate = seed_candidate(db, effective, dictionary)
                if candidate is not None:
                    level, violations, steps = postcheck(effective, dictionary, candidate)
                elif level != "RED":
                    violations = ["未找到满足当前发质与目标的可校验配方，需现场评估。"]
            if level in {"RED", "YELLOW"}:
                rule_ids = [rule["rule_id"] for rule in guardrail["triggered_rules"]]
                reasons = [rule["title"] for rule in guardrail["triggered_rules"]] + list(violations)
                with db.connection(write=True) as conn:
                    insert(conn, "guardrail_audit_logs", {
                        "endpoint": ENDPOINT,
                        "customer_uid": effective.customer_uid,
                        "brand_code": effective.brand_code,
                        "service_type": effective.service_type,
                        "overall_level": level,
                        "triggered_rules_json": dumps(rule_ids),
                        "summary_reason": "；".join(dict.fromkeys(reasons))[:400],
                        "created_at": utc_stamp(),
                    })
            if level == "RED":
                request.app.state.formula_red_blocks += 1
                text = "安全规则已拦截，配方与工艺已停止下发。"
            elif steps:
                text = "已完成结构化配方后检，请核对产品说明并做发束测试。"
            else:
                text = "当前只提供风险评估，请由发型师核对后再确定配方。"
            yield sse("content", {"delta": text})
            yield sse("result", plan_result(level, violations, steps, dictionary, guardrail, meta["warning"]))
            yield sse("telemetry", meta)
            yield sse("done", {"ok": True})
        except Exception:
            LOGGER.error("Formula stream processing failed")
            yield sse("error", {"error_code": "FORMULA_ERROR", "message": "配方处理失败，请重试。"})
            yield sse("done", {"ok": False})

    return StreamingResponse(stream(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
