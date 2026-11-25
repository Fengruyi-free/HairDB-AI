import json
from math import cos, pi

FACE_LABELS = {
    "round": "圆脸", "square_round": "方圆脸", "long": "长脸",
    "diamond": "菱形脸", "oval": "鹅蛋脸", "heart": "心形脸",
}
TEXTURE_LABELS = {"fine_soft": "细软", "normal": "中性", "coarse_hard": "粗硬"}
WEIGHTS = {
    "gender": 1, "age_group": 1, "face_shape": 7, "skull_crown": 4,
    "cheekbone_jaw": 4, "hair_volume": 3, "hair_texture": 5, "natural_curl": 3,
    "scalp_oiliness": 1, "damage_level": 3, "hair_length": 2, "bangs_style": 2,
    "service_type": 3, "color_tone": 1, "daily_care_level": 3,
    "natural_dry_score": 4, "price_tier": 2, "filter_authenticity": 1,
}
ORDINAL = {"damage_level", "daily_care_level", "natural_dry_score"}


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


def recommend(rows, profile):
    cards = []
    for row in rows:
        reasons = []
        if row["face_shape"] == profile.get("face_shape"):
            reasons.append(f"贴合{FACE_LABELS[row['face_shape']]}的轮廓修饰需求")
        if row["hair_texture"] == profile.get("hair_texture"):
            reasons.append(f"适合{TEXTURE_LABELS[row['hair_texture']]}发质的成品结构")
        qualifier = "演示标签" if row["source"] == "seed" else "案例标签"
        reasons.extend([f"居家打理难度 {row['daily_care_level']} 级，符合所选上限",
                        f"自然干还原度 {row['natural_dry_score']}/5（{qualifier}）"])
        cards.append(case_card(row) | {"match_score": round(similarity(profile, row), 1),
                                      "match_reasons": reasons})
    return sorted(cards, key=lambda card: (-card["match_score"], -card["natural_dry_score"],
                                           card["case_id"]))[:3]
