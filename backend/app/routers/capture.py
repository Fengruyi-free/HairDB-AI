import re
from datetime import timedelta
from time import perf_counter

from fastapi import APIRouter, Request

from ..database import dumps, insert, new_id, now, utc_stamp
from ..errors import APIError
from ..guardrails import effective_request, match_code, precheck
from ..image_utils import get_form, image_url, openapi_multipart, prepare_image
from ..schemas import CaptureForm, CustomerCreate, FormulaRequest, ParsedRecipe
from .customers import create_customer, get_customer
from .formula import brand_dictionary

router = APIRouter()
ENDPOINT = "/api/capture/parse"
TASK = "capture_parse"
BRANDS = {"施华蔻": "SCHWARZKOPF", "欧莱雅": "LOREAL", "威娜": "WELLA",
          "菲灵": "FIOLE", "温雅": "WENYA"}
CODE = r"(?:\d{1,2}[-./][0-9A-Za-z]{1,5}|\d-CB|\d-MA|0-BLUE)"
NUMBERS = {value: i for i, value in enumerate("零一二三四五六七八九十")}
NUMBERS["两"] = 2


def ratio_number(value):
    return NUMBERS[value] if value in NUMBERS else int(value)


def peroxide_percent(value):
    number = int(value)
    return {10: 3, 20: 6, 30: 9, 40: 12}.get(number, number)


def rule_recipe(text):
    brand = next((label for label, code in BRANDS.items()
                  if label in text or code in text.upper()), "待确认")
    service = ("perm_and_color" if "烫" in text and any(word in text for word in ("染", "漂", "盖白"))
               else "bleach_color" if "漂" in text else "perm" if "烫" in text
               else "cut_only" if "纯剪" in text else "color")
    items = [{"code": match[1].upper(), "role": "色膏", "grams": float(match[2])}
             for match in re.finditer(rf"({CODE})\s*(?:用量)?\s*(\d+(?:\.\d+)?)\s*(?:克|g(?![A-Za-z]))", text)]
    color_pair = re.search(rf"({CODE})\s*(?:加|\+)\s*({CODE})\s*([一二两三四五六七八九十1-9]+)"
                           r"\s*比\s*([一二两三四五六七八九十1-9]+)", text)
    color_weight = re.search(r"(?:总计|共计|色膏共)\s*(\d+(?:\.\d+)?)\s*克", text)
    if not items and color_pair and color_weight:
        try:
            left, right = map(ratio_number, color_pair.groups()[2:])
            weight = float(color_weight[1])
            if left > 0 and right > 0:
                items.extend({"code": color_pair[i].upper(), "role": role,
                              "grams": round(weight * share / (left + right), 2)}
                             for i, role, share in ((1, "主色膏", left), (2, "辅色膏", right)))
        except ValueError:
            pass
    developer = re.search(r"(3|6|9|12|10|20|30|40)\s*(?:%|％|度|vol)\s*双氧(?:奶)?"
                          r"\s*(?:(\d+(?:\.\d+)?)\s*克|([一二两三四五六七八九十1-9]+)"
                          r"\s*比\s*([一二两三四五六七八九十1-9]+))?", text, re.I)
    if developer:
        weight = float(developer[2]) if developer[2] else None
        if not weight and developer[3] and items:
            try:
                dye, double = map(ratio_number, developer.groups()[2:])
                if dye > 0:
                    weight = sum(item["grams"] for item in items) * double / dye
            except ValueError:
                pass
        if weight:
            items.append({"code": f"{peroxide_percent(developer[1])}% 双氧奶", "role": "双氧奶",
                          "grams": round(weight, 2)})
    price = re.search(r"(?:收了|收费|实收|价格)\s*[¥￥]?\s*(\d+(?:\.\d{1,2})?)", text)
    items = [item for item in items if 0 < item["grams"] <= 10000][:20]
    return ParsedRecipe(brand_guess=brand, service_type=service, items=items,
                        purpose_notes="盖白发" if "盖白" in text else "口述记录待复核",
                        total_price_rmb=min(100000, float(price[1])) if price else 0)


def capture_level(conn, profile, recipe, text):
    brand_code = next((code for label, code in BRANDS.items()
                       if label in recipe.brand_guess or code in recipe.brand_guess.upper()), None)
    dictionary = brand_dictionary(conn, brand_code) if brand_code else {}
    codes = [match_code(item.code, dictionary) for item in recipe.items]
    vol = [int(code[:-1]) for code in codes if code and code.endswith("%")]
    vol.extend(peroxide_percent(match) for match in re.findall(
        r"(3|6|9|12|10|20|30|40)\s*(?:%|％|度|vol)\s*双氧", text, flags=re.I
    ))
    levels = [dictionary[code]["target_level"] for code in codes if code in dictionary]
    levels.extend(int(item.code[0]) for item in recipe.items if re.fullmatch(CODE, item.code) and item.code[0].isdigit())
    service = recipe.service_type
    remarks = rule_recipe(text) if text else None
    if remarks and service == "cut_only" and remarks.service_type in {"perm", "bleach_color", "perm_and_color"}:
        service = remarks.service_type
    data = FormulaRequest(brand_code=brand_code or "WELLA", service_type=service,
                          current_base_level=2, target_level=min(10, max([2, *levels])),
                          target_color_name="口述施工记录", requested_peroxide_vol=max([3, *vol]))
    data = effective_request(data, profile)
    guard = precheck(data, dictionary, has_base=any(
        code in dictionary and dictionary[code]["category"] == "base_natural" for code in codes
    ))
    if guard["overall_level"] == "RED":
        return "RED"
    # An incomplete historical recipe cannot establish that a chemical service was safe.
    if service != "cut_only" and (not recipe.items or not dictionary or any(code not in dictionary for code in codes)):
        return "YELLOW"
    return guard["overall_level"]


@router.post(ENDPOINT, openapi_extra=openapi_multipart(CaptureForm, "photo"))
async def capture(request: Request):
    started = perf_counter()
    form, raw = await get_form(request, CaptureForm, "photo")
    if not form.voice_text and raw is None:
        raise APIError(422, "CAPTURE_INPUT_REQUIRED", "请填写口述记录或上传调配碗照片。")
    if not form.customer_uid and not form.customer_name:
        raise APIError(422, "CUSTOMER_REQUIRED", "请选择顾客或填写新顾客姓名。")
    db, lm = request.app.state.db, request.app.state.lm
    with db.connection() as conn:
        row = get_customer(conn, form.customer_uid) if form.customer_uid else None
    photo = image_url(await prepare_image(raw, mosaic=True))
    recipe, meta = await lm.structured(
        ENDPOINT, TASK,
        "从口述或照片抄录已发生的染烫施工记录。仅返回 JSON；不得推荐新配方。"
        "不确定的材料或克重不填，未收录的总价填0。JSON Schema：" + dumps(ParsedRecipe.model_json_schema()),
        form.voice_text or "请读取照片中清晰可见的记录。",
        ParsedRecipe, photo=photo,
    )
    if recipe is None:
        if not form.voice_text:
            raise APIError(503, "LM_STUDIO_NO_MODEL", meta["warning"])
        recipe = rule_recipe(form.voice_text)
        meta["warning"] += " 已仅提取口述中可确定的字段，请复核材料与克重。"
    log_id = new_id("LOG")
    uid = row["customer_uid"] if row else new_id("CUST")
    customer_name = row["name"] if row else form.customer_name
    today = now().date()
    followup = (today + timedelta(days=7)).isoformat()
    touchup = (today + timedelta(days=45)).isoformat()
    with db.connection(write=form.save_to_profile) as conn:
        if row is None and form.save_to_profile:
            row = create_customer(conn, CustomerCreate(name=customer_name), uid)
        guardrail_level = capture_level(conn, row, recipe, form.voice_text)
        if form.save_to_profile:
            insert(conn, "service_logs", {
                "log_id": log_id, "customer_uid": uid, "stylist_name": form.stylist_name,
                "service_date": utc_stamp(), "raw_voice_text": form.voice_text,
                "captured_photo_mode": "mosaic" if photo else "none",
                "parsed_recipe_json": recipe.model_dump_json(), "guardrail_level": guardrail_level,
                "total_price_rmb": recipe.total_price_rmb, "followup_7d_due_date": followup,
                "next_root_touchup_date": touchup, "created_at": utc_stamp(),
            })
            conn.execute("UPDATE customer_profiles SET next_visit_due_date=?, updated_at=? WHERE customer_uid=?",
                         (touchup, utc_stamp(), uid))
    return {"log_id": log_id, "customer_uid": uid, "customer_name": customer_name,
            "parsed_recipe": recipe, "guardrail_level": guardrail_level, "followup_card": {
                "followup_7d_due_date": followup,
                "followup_7d_message": f"{customer_name}您好，上次做完头发已经七天了，在家洗完好打理吗？欢迎点一下反馈。",
                "next_root_touchup_date": touchup,
            }, "meta": meta}
