import json

from fastapi import APIRouter, Request

from ..database import insert, new_id, utc_stamp
from ..errors import APIError
from ..schemas import CustomerCreate, Feedback

router = APIRouter(prefix="/api/customers")


def get_customer(conn, uid):
    row = conn.execute("SELECT * FROM customer_profiles WHERE customer_uid = ?", (uid,)).fetchone()
    if row is None:
        raise APIError(404, "CUSTOMER_NOT_FOUND", "未找到该顾客，请检查顾客编号。")
    return row


def create_customer(conn, data, uid=None):
    uid = uid or new_id("CUST")
    stamp = utc_stamp()
    insert(conn, "customer_profiles", {
        "customer_uid": uid, "name": data.name, "phone_masked": "",
        "allergy_history": data.allergy_history, "has_black_dye_history": int(data.has_black_dye_history),
        "face_geometry_json": "{}", "created_at": stamp, "updated_at": stamp,
    })
    return get_customer(conn, uid)


def profile_json(row):
    profile = dict(row)
    profile["face_geometry"] = json.loads(profile.pop("face_geometry_json"))
    for key in ("has_black_dye_history", "has_wax_history"):
        profile[key] = bool(profile[key])
    return profile


def risk_tags(row):
    return [label for hit, label in (
        (row["allergy_history"], "染烫过敏史"), (row["has_black_dye_history"], "黑油史"),
        (row["has_wax_history"], "打蜡/金属盐史"), (row["bleach_count_last_year"] >= 2, "一年内多次漂发"),
        (row["current_damage_level"] >= 4, "重度受损")
    ) if hit]


@router.get("")
def customers(request: Request):
    with request.app.state.db.connection() as conn:
        rows = conn.execute("""
            SELECT p.*, count(l.log_id) AS service_count, max(l.service_date) AS last_service_date
            FROM customer_profiles AS p LEFT JOIN service_logs AS l USING (customer_uid)
            GROUP BY p.customer_uid ORDER BY p.created_at DESC, p.customer_uid
        """).fetchall()
    return {"total": len(rows), "items": [profile_json(row) | {"risk_tags": risk_tags(row)} for row in rows]}


@router.post("", status_code=201)
def add_customer(request: Request, data: CustomerCreate):
    with request.app.state.db.connection(write=True) as conn:
        row = create_customer(conn, data)
    return profile_json(row)


@router.get("/{customer_uid}")
def customer_detail(request: Request, customer_uid: str):
    with request.app.state.db.connection() as conn:
        row = get_customer(conn, customer_uid)
        records = conn.execute("""
            SELECT * FROM service_logs WHERE customer_uid = ?
            ORDER BY service_date DESC, created_at DESC, log_id DESC
        """, (customer_uid,)).fetchall()
    service_logs = []
    for record in records:
        details = dict(record)
        details["parsed_recipe"] = json.loads(details.pop("parsed_recipe_json"))
        service_logs.append(details)
    return profile_json(row) | {"service_logs": service_logs, "risk_tags": risk_tags(row)}


@router.post("/{customer_uid}/feedback")
def feedback(request: Request, customer_uid: str, data: Feedback):
    with request.app.state.db.connection(write=True) as conn:
        update = conn.execute("""
            UPDATE service_logs SET followup_7d_score=?, followup_7d_comment=?
            WHERE customer_uid=? AND log_id=?
        """, (data.score, data.comment, customer_uid, data.log_id))
        if not update.rowcount:
            raise APIError(404, "SERVICE_LOG_NOT_FOUND", "该顾客档案下找不到这条施工记录。")
    return {"ok": True, "log_id": data.log_id, "followup_7d_score": data.score}
