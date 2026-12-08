import json
from time import perf_counter
from typing import Annotated

from fastapi import APIRouter, Query, Request

from ..database import new_id
from ..image_utils import get_form, image_url, openapi_multipart, prepare_image
from ..schemas import DiagnosisForm, Face, Gender, Service, Tags, TierFilter
from ..vector_engine import FACE_LABELS, case_card, hard_filter, recommend
from .customers import get_customer, risk_tags

router = APIRouter()
ENDPOINT = "/api/diagnosis/analyze"
TASK = "diagnosis"


@router.get("/api/cases")
def cases(request: Request, face_shape: Face | None = None, gender: Gender | None = None,
          max_daily_care_level: Annotated[int | None, Query(ge=1, le=5)] = None,
          price_tier: TierFilter | None = None, service_type: Service | None = None,
          q: Annotated[str | None, Query(max_length=160)] = None):
    with request.app.state.db.connection() as conn:
        rows = hard_filter(conn, face_shape=face_shape, gender=gender,
                           max_daily_care_level=max_daily_care_level, price_tier=price_tier,
                           service_type=service_type, q=q)
    return {"total": len(rows), "items": [case_card(row) | {"summary": row["summary"]} for row in rows]}


@router.post(ENDPOINT, openapi_extra=openapi_multipart(DiagnosisForm, "image"))
async def analyze(request: Request):
    started = perf_counter()
    form, raw = await get_form(request, DiagnosisForm, "image")
    with request.app.state.db.connection() as conn:
        customer = get_customer(conn, form.customer_uid) if form.customer_uid else None
    stored = json.loads(customer["face_geometry_json"]) if customer else {}
    tags = risk_tags(customer) if customer else []
    photo = image_url(await prepare_image(raw, form.privacy_mode == "mosaic"))
    lm = request.app.state.lm
    model_profile = None
    if photo:
        model_profile, meta = await lm.structured(
            ENDPOINT, TASK,
            "你是沙龙案例归类助手。只返回指定 JSON 字典，无法判断时选最合理的候选标签；"
            "照片不能可靠判定化学史。此任务只做风格匹配，不提供化学工艺指令。",
            f"性别表单值：{form.gender}。JSON Schema：{json.dumps(Tags.model_json_schema(), ensure_ascii=False)}",
            Tags, photo=photo,
        )
    else:
        meta = lm.fallback(ENDPOINT, TASK, started, None, "当前按手选标签和档案匹配。上传照片并加载视觉模型后可启用拍照分析。")
    profile = model_profile.model_dump() if model_profile else {}
    profile.update({key: stored[key] for key in stored if key in Tags.model_fields})
    profile["gender"] = form.gender
    if form.face_shape_override:
        profile["face_shape"] = form.face_shape_override
    if form.hair_texture_override:
        profile["hair_texture"] = form.hair_texture_override
    if customer:
        profile["damage_level"] = max(customer["current_damage_level"], profile.get("damage_level", 1))
    profile.update(daily_care_level=form.max_daily_care_level, natural_dry_score=5)
    if form.price_tier != "any":
        profile["price_tier"] = form.price_tier
    allowed = None
    if tags or any(word in form.customer_wish for word in ("不想染", "不想烫", "只剪", "只想剪", "怕过敏")):
        allowed = ("cut_only",)
        profile["service_type"] = "cut_only"
    elif any(word in form.customer_wish for word in ("不想漂", "不漂", "免漂")):
        allowed = ("cut_only", "perm", "color", "perm_and_color")
    query_embedding = None
    if form.customer_wish.strip():
        vectors = await lm.embed([form.customer_wish.strip()])
        query_embedding = vectors[0] if vectors else None
    with request.app.state.db.connection() as conn:
        matches = recommend(hard_filter(
            conn, gender=form.gender, max_daily_care_level=form.max_daily_care_level,
            price_tier=form.price_tier, allowed_services=allowed,
        ), profile, query_embedding=query_embedding)
    top = matches[0] if matches else None
    face = profile.get("face_shape")
    summary = "使用视觉模型建议标签匹配，实际发质与化学史需到店核对。" if model_profile else (
        "按手选标签、已知档案和打理预算约束匹配。未填特征保留为待确认。"
    )
    pitfalls = ["先确认平时可投入的打理时间，按自然发流选择发型。"]
    if tags:
        pitfalls.append(f"档案有{'、'.join(tags)}，先考虑纯剪，化学服务需另行预检。")
    if not top:
        pitfalls.append("当前预算和打理条件下没有匹配案例，可调整筛选项后再试。")
    plan = {"recommended_plan_title": top["title"] if top else "暂未匹配到方案",
            "avoid_pitfalls": pitfalls,
            "estimated_duration_min": (45 if top["service_type"] == "cut_only" else 120) if top else 0,
            "transparent_price_range": f"{top['price_min']}–{top['price_max']} 元" if top else "待确认",
            "home_care_guide": "洗完先用毛巾按压吸水，再遵循发型师确认的日常打理方式。"}
    return {"diagnosis_id": new_id("DIAG"), "privacy_applied": form.privacy_mode,
            "preview_image_base64": photo,
            "detected_profile": {key: profile.get(key) for key in Tags.model_fields} | {
                "face_shape_label": FACE_LABELS.get(face, "待确认"), "summary_plain": summary
            }, "matched_cases": matches, "design_sheet": plan, "meta": meta}
