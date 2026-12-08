import json
from heapq import nsmallest
from math import cos, isfinite, pi, sqrt

FACE_LABELS = {
    "round": "圆脸", "square_round": "方圆脸", "long": "长脸",
    "diamond": "菱形脸", "oval": "鹅蛋脸", "heart": "心形脸",
}
TEXTURE_LABELS = {"fine_soft": "细软", "normal": "中性", "coarse_hard": "粗硬"}
SERVICE_LABELS = {
    "cut_only": "纯剪", "perm": "烫发", "color": "免漂单染",
    "bleach_color": "漂染潮色", "perm_and_color": "烫染结合",
}
WEIGHTS = {
    "gender": 1, "age_group": 1, "face_shape": 7, "skull_crown": 4,
    "cheekbone_jaw": 4, "hair_volume": 3, "hair_texture": 5, "natural_curl": 3,
    "scalp_oiliness": 1, "damage_level": 3, "hair_length": 2, "bangs_style": 2,
    "service_type": 3, "color_tone": 1, "daily_care_level": 3,
    "natural_dry_score": 4, "price_tier": 2, "filter_authenticity": 1,
}
ORDINAL = {"damage_level", "daily_care_level", "natural_dry_score"}
STRUCTURED_BLEND_WEIGHT = 0.75
SEMANTIC_BLEND_WEIGHT = 0.25


def case_embedding_text(case):
    face = FACE_LABELS.get(case["face_shape"], case["face_shape"])
    texture = TEXTURE_LABELS.get(case["hair_texture"], case["hair_texture"])
    service = SERVICE_LABELS.get(case["service_type"], case["service_type"])
    return (
        f"{case['title']}。{case['summary']}。"
        f"适合{face}、{texture}发质、{service}工艺，"
        f"居家打理难度{case['daily_care_level']}级，自然干还原度{case['natural_dry_score']}分。"
        f"技术要点：{case['stylist_notes']}"
    )


def parse_embedding(raw):
    if not raw:
        return None
    try:
        values = json.loads(raw) if isinstance(raw, str) else raw
    except (ValueError, TypeError):
        return None
    if not isinstance(values, list) or not values:
        return None
    result = []
    for item in values:
        if isinstance(item, bool) or not isinstance(item, (int, float)):
            return None
        try:
            number = float(item)
        except OverflowError:
            return None
        if not isfinite(number):
            return None
        result.append(number)
    return result


def cosine_similarity(vec_a, vec_b):
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return None
    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    norm_a = sqrt(sum(a * a for a in vec_a))
    norm_b = sqrt(sum(b * b for b in vec_b))
    denominator = norm_a * norm_b
    if not denominator or not isfinite(denominator) or not isfinite(dot):
        return None
    return max(-1.0, min(1.0, dot / denominator))


def hard_filter(connection, *, gender=None, max_daily_care_level=None, price_tier=None,
                face_shape=None, service_type=None, q=None, allowed_services=None):
    clauses = ["is_approved = 1", "filter_authenticity != 'heavy_filter_rejected'"]
    args = []
    for name, value in {"gender": gender, "price_tier": price_tier, "face_shape": face_shape,
                        "service_type": service_type}.items():
        if value is not None and value != "any":
            clauses.append(f"{name} = ?")
            args.append(value)
    if max_daily_care_level is not None:
        clauses.append("daily_care_level <= ?")
        args.append(max_daily_care_level)
    if q:
        clauses.append("(instr(lower(title), lower(?)) > 0 OR instr(lower(summary), lower(?)) > 0)")
        args.extend([q, q])
    if allowed_services:
        clauses.append(f"service_type IN ({','.join('?' for _ in allowed_services)})")
        args.extend(allowed_services)
    return connection.execute(f"SELECT * FROM hair_cases WHERE {' AND '.join(clauses)} ORDER BY case_id",
                              args).fetchall()


def case_card(row):
    fields = ("case_id", "title", "daily_care_level", "natural_dry_score", "price_min",
              "price_max", "service_type", "natural_dry_img_url", "stylist_notes")
    return {key: row[key] for key in fields} | {"tags_18d": json.loads(row["tags_18d_json"])}


def similarity(profile, candidate):
    # Categories are one-hot vectors. Ratings are unit vectors spaced over a quarter circle.
    # Weighting by sqrt(weight) before cosine gives this normalized weighted dot product.
    terms = {key: (cos(abs(profile[key] - candidate[key]) * pi / 8) if key in ORDINAL
                   else float(profile[key] == candidate[key]))
             for key in WEIGHTS if profile.get(key) is not None}
    return 100 * sum(WEIGHTS[key] * value for key, value in terms.items()) / sum(
        WEIGHTS[key] for key in terms
    ) if terms else 0


def recommend(rows, profile, *, query_embedding=None):
    valid_query = parse_embedding(query_embedding)

    def score(row):
        structured = similarity(profile, row)
        if valid_query is not None:
            row_vec = parse_embedding(row["embedding_json"])
            cosine = cosine_similarity(valid_query, row_vec)
            if cosine is not None:
                semantic = max(0.0, cosine) * 100.0
                blended = STRUCTURED_BLEND_WEIGHT * structured + SEMANTIC_BLEND_WEIGHT * semantic
                return row, round(blended, 1), semantic
        return row, round(structured, 1), 0.0

    top_matches = nsmallest(3, map(score, rows), key=lambda match: (
        -match[1], -match[0]["natural_dry_score"], match[0]["case_id"],
    ))
    cards = []
    for row, match_score, semantic_score in top_matches:
        reasons = []
        if row["face_shape"] == profile.get("face_shape"):
            reasons.append(f"贴合{FACE_LABELS[row['face_shape']]}的轮廓修饰需求")
        if row["hair_texture"] == profile.get("hair_texture"):
            reasons.append(f"适合{TEXTURE_LABELS[row['hair_texture']]}发质的成品结构")
        qualifier = "演示标签" if row["source"] == "seed" else "案例标签"
        reasons.extend([f"居家打理难度 {row['daily_care_level']} 级，符合所选上限",
                        f"自然干还原度 {row['natural_dry_score']}/5（{qualifier}）"])
        if semantic_score >= 55.0:
            reasons.append(f"Nomic 语义向量贴合顾客口语需求（{semantic_score:.0f}%）")
        cards.append(case_card(row) | {"match_score": match_score, "match_reasons": reasons})
    return cards
