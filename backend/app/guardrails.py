import json
import re

from .schemas import FormulaRequest

COLOR_SERVICES = {"color", "bleach_color", "perm_and_color"}
LABELS = {
    "R01": ("RED", "染烫过敏史拦截", "档案或表单记录了染烫过敏史，化学服务可能接触头皮。",
            "暂停化学服务；核对产品禁忌与过敏史，由专业人员评估，或改为纯剪。"),
    "R02": ("RED", "黑油史高危拦截", "黑油史与提浅至 6 度以上或漂发重叠，可能爆顶花发。",
            "先做离体隐藏发束测试，或将目标改为 5 度以内后重新预检。"),
    "R03": ("RED", "打蜡/金属盐拦截", "打蜡或金属盐历史遇化学服务可能拒染、发热或断发。",
            "暂停服务，先做专业褪蜡与发束测试。"),
    "R04": ("RED", "重度受损断发拦截", "重度受损与重复漂发或高负担组合叠加，可能断发。",
            "取消漂发或同日烫染，先评估受损段并调整计划。"),
    "R05": ("RED", "双氧浓度超过上限", "拟用双氧超过发质或头皮接触的允许上限。",
            "降低双氧浓度后重新预检，并核对产品说明。"),
    "R06": ("YELLOW", "多段色爆顶预警", "新根、发中和发尾的底色或吸收率不同。",
            "分区评估及做发束测试；新根、发中和发尾分别确认用药与顺序。"),
    "R07": ("YELLOW", "高比例白发遮盖预警", "白发占比至少 30%，尚未确认品牌字典中的基色。",
            "核对同度或深一度基色及其占比，并做发束测试。"),
    "R08": ("YELLOW", "同日烫染叠加风险", "3 级受损叠加同日烫染。",
            "建议至少间隔 7–14 天，分别评估；同日染发双氧上限 6%。"),
}
SEVERITY = {"GREEN": 0, "YELLOW": 1, "RED": 2}


def reason(rule_id):
    level, title, why, action = LABELS[rule_id]
    return dict(rule_id=rule_id, level=level, title=title, reason=why, action_required=action)


def effective_request(data, profile):
    if not profile:
        return data
    geometry = json.loads(profile["face_geometry_json"])
    return data.model_copy(update={
        "allergy_history": "；".join(filter(None, dict.fromkeys([
            profile["allergy_history"].strip(), data.allergy_history
        ]))),
        "has_black_dye_history": data.has_black_dye_history or bool(profile["has_black_dye_history"]),
        "has_wax_history": data.has_wax_history or bool(profile["has_wax_history"]),
        "bleach_count_last_year": max(data.bleach_count_last_year, profile["bleach_count_last_year"]),
        "damage_level": max(data.damage_level, profile["current_damage_level"]),
        "grey_hair_ratio": max(data.grey_hair_ratio, geometry.get("grey_hair_ratio", 0)),
        "is_multi_section": data.is_multi_section or geometry.get("is_multi_section", False),
    })


def target_has_base(data, dictionary):
    target = data.target_color_name.casefold()
    if any(word in target for word in ("不含", "不用", "不加", "不要", "不使用", "避免", "无基色", "去掉")):
        return False
    return any(
        item["category"] == "base_natural" and (
            item["color_name"].casefold() == target or re.search(
                rf"(?<![a-z0-9/.-]){re.escape(code.casefold())}(?![a-z0-9/.-])", target
            )
        )
        for code, item in dictionary.items()
    )


def precheck(data: FormulaRequest, dictionary, *, has_base=None):
    chemical = data.service_type != "cut_only"
    coloring = data.service_type in COLOR_SERVICES
    # No scalp-contact input exists in v1. Any chemical service can involve it.
    safe_max = {1: 9, 2: 9, 3: 9, 4: 6, 5: 3}[data.damage_level]
    r08 = data.service_type == "perm_and_color" and data.damage_level == 3
    has_base = target_has_base(data, dictionary) if has_base is None else has_base
    conditions = (
        chemical and bool(data.allergy_history.strip()),
        coloring and data.has_black_dye_history and (data.target_level >= 6 or data.service_type == "bleach_color"),
        chemical and data.has_wax_history,
        chemical and data.damage_level >= 4 and (
            data.bleach_count_last_year >= 2 or data.service_type in {"bleach_color", "perm_and_color"}
        ),
        chemical and data.requested_peroxide_vol > safe_max,
        coloring and data.is_multi_section,
        coloring and data.grey_hair_ratio >= 30 and not has_base,
        r08,
    )
    rules = [reason(f"R{number:02}") for number, hit in enumerate(conditions, 1) if hit]
    level = max((item["level"] for item in rules), key=SEVERITY.get, default="GREEN")
    return dict(overall_level=level, can_proceed_directly=level == "GREEN",
                safe_max_peroxide_vol=safe_max, requires_strand_test=bool(rules),
                triggered_rules=rules)


def match_code(value, dictionary):
    if not isinstance(value, str):
        return None
    value = value.strip()
    if value in dictionary:
        return value
    match = re.fullmatch(r"(3|6|9|12)\s*%\s*(?:双氧奶|双氧)?", value)
    return f"{match[1]}%" if match else None


def postcheck(data, dictionary, candidate):
    """Re-evaluate facts from the candidate, including each actual developer mix."""
    problems, clean_steps, base_mix, color_mix = [], [], 0, 0
    max_level, max_vol = data.target_level, data.requested_peroxide_vol
    steps = candidate.get("steps")
    declared = candidate.get("peroxide_vol")
    if declared is not None:
        if type(declared) is not int or declared not in {3, 6, 9, 12}:
            problems.append("R05：结构化双氧浓度必须是 3、6、9 或 12。")
        else:
            max_vol = max(max_vol, declared)
    limit = precheck(data, dictionary)["safe_max_peroxide_vol"]
    if isinstance(steps, list):
        for step in steps:
            if not isinstance(step, dict) or not isinstance(step.get("mix"), list):
                continue
            for item in step["mix"]:
                code = match_code(item.get("code"), dictionary) if isinstance(item, dict) else None
                if code and code.endswith("%"):
                    max_vol = max(max_vol, int(code[:-1]))
    if max_vol > limit:
        problems.append(f"R05：方案使用 {max_vol}% 双氧，允许上限 {limit}%。")
    if data.service_type != "color":
        if problems:
            return "RED", problems, []
        return "YELLOW", ["当前字典仅支持核验单染配方，请由发型师现场评估。"], []
    expected_sections = ["发中", "发根", "发尾"] if data.is_multi_section else ["颜色施工区"]
    if not isinstance(steps, list) or not steps or len(steps) > 3:
        return "RED", problems + ["配方缺少可核验的分区结构。"], []
    observed_sections = [step.get("section") for step in steps if isinstance(step, dict)]
    if observed_sections != expected_sections:
        problems.append("R06：分区标签或施工顺序无法通过校验。")
    for i, step in enumerate(steps, 1):
        if not isinstance(step, dict):
            problems.append(f"第 {i} 步结构无效。")
            continue
        mix = step.get("mix")
        wait = step.get("wait_minutes")
        if not isinstance(mix, list) or not 2 <= len(mix) <= 6 or type(wait) is not int or not 1 <= wait <= 45:
            problems.append(f"第 {i} 步缺少可核验的配比或停留时间。")
            continue
        checked_mix, dyes, developers, developer = [], 0, 0, []
        ratios = set()
        for item in mix:
            if not isinstance(item, dict):
                problems.append(f"第 {i} 步材料结构无效。")
                continue
            code = match_code(item.get("code"), dictionary)
            grams = item.get("grams")
            entry = dictionary.get(code)
            if not entry or type(grams) not in {int, float} or not 0 < grams <= 250:
                problems.append(f"第 {i} 步存在品牌字典无法核验的材料或克重。")
                continue
            if entry["category"] == "peroxide":
                developers += grams
                developer.append(int(code[:-1]))
            elif entry["category"] in {"base_natural", "fashion", "corrector"}:
                ratios.add(entry["default_ratio"])
                dyes += grams
                max_level = max(max_level, entry["target_level"])
                if entry["category"] == "base_natural" and entry["target_level"] in {data.target_level, data.target_level - 1}:
                    base_mix += grams
                color_mix += grams
            else:
                problems.append(f"第 {i} 步材料超出单染范围。")
            checked_mix.append({"code": code, "name": entry["color_name"], "grams": grams})
        ratio = next(iter(ratios)) if len(ratios) == 1 else None
        if len(developer) != 1 or not dyes or not ratio or abs(developers / dyes - float(ratio.split(":")[1])) > 0.03:
            problems.append(f"第 {i} 步双氧数量或混合比例不符合品牌字典。")
        clean_steps.append({"section": step.get("section"), "mix": checked_mix,
                            "wait_minutes": wait, "tip": "请先核对实物说明并做发束测试。"})
    if data.is_multi_section:
        problems.append("R06：分区浓度和发尾处理方案需人工复核。")
    review = precheck(data.model_copy(update={"requested_peroxide_vol": max_vol, "target_level": max_level}),
                      dictionary, has_base=bool(base_mix))
    for rule in review["triggered_rules"]:
        if rule["level"] == "RED" and rule["rule_id"] != "R05":
            problems.append(f"{rule['rule_id']}：{rule['title']}。")
    if problems:
        return "RED", list(dict.fromkeys(problems)), []
    if data.grey_hair_ratio >= 30 and (not color_mix or not .30 <= base_mix / color_mix <= .50):
        return "YELLOW", ["R07：白发目标需要核验同度或深一度基色，占色膏量 30%–50%。"], []
    return review["overall_level"], [], clean_steps
