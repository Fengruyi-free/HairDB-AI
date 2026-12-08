import json
from datetime import timedelta
from decimal import Decimal, ROUND_HALF_UP

from fastapi import APIRouter, Request

from ..database import new_id, now
from ..errors import APIError
from ..schemas import Restock

router = APIRouter(prefix="/api/store")
PARTNER_AGENT_NAME = "区域合作美发供应链服务中心（保留原赊账账期与送货）"
REWORK_LOSS_PER_RED_BLOCK_RMB = Decimal("150")
WASTE_REDUCTION_RATE = Decimal("0.15")
TOUCHUP_AVG_TICKET_RMB = Decimal("168")


def decimal(number):
    return Decimal(str(number))


def money(amount):
    return float(amount.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def estimate(row, tubes):
    agent = decimal(row["traditional_agent_price"])
    group = decimal(row["platform_group_price"])
    cost = group * tubes
    return cost, (agent - group) * tubes, cost * decimal(row["platform_commission_rate"])


@router.get("/dashboard")
def dashboard(request: Request):
    today = now().date()
    with request.app.state.db.connection() as conn:
        metrics = dict(conn.execute("""
            SELECT
              (SELECT count(*) FROM customer_profiles) AS total_customers,
              count(*) AS total_service_logs,
              coalesce(round(avg(followup_7d_score), 2), 0) AS avg_7d_care_score,
              (count(CASE WHEN guardrail_level = 'RED' THEN 1 END)
               + (SELECT count(*) FROM guardrail_audit_logs WHERE overall_level = 'RED'))
                 AS red_guardrail_blocks,
              (SELECT count(*) FROM customer_profiles WHERE next_visit_due_date BETWEEN ? AND ?)
                 AS upcoming_touchups_count
            FROM service_logs
        """, (today.isoformat(), (today + timedelta(days=7)).isoformat())).fetchone())
        brands_count = conn.execute("SELECT count(distinct brand_code) FROM dye_brand_dictionary").fetchone()[0]
        rows = conn.execute("SELECT * FROM inventory_items ORDER BY item_id").fetchall()
        audit_rows = conn.execute("""
            SELECT id, endpoint, customer_uid, brand_code, service_type, overall_level,
                   triggered_rules_json, summary_reason, created_at
            FROM guardrail_audit_logs
            ORDER BY id DESC
            LIMIT 8
        """).fetchall()
    inventory, savings, commission, monthly_agent_spend = [], Decimal(0), Decimal(0), Decimal(0)
    for row in rows:
        _, saved, fee = estimate(row, row["monthly_usage_tubes"])
        monthly_agent_spend += decimal(row["traditional_agent_price"]) * row["monthly_usage_tubes"]
        savings += saved
        commission += fee
        inventory.append({key: row[key] for key in (
            "item_id", "brand_name", "product_name", "stock_tubes", "reorder_threshold",
            "monthly_usage_tubes", "traditional_agent_price", "platform_group_price"
        )} | {"needs_restock": row["stock_tubes"] < row["reorder_threshold"],
              "monthly_savings_rmb": money(saved), "platform_commission_rmb": money(fee)})
    prevented_rework = REWORK_LOSS_PER_RED_BLOCK_RMB * metrics["red_guardrail_blocks"]
    waste_reduction = monthly_agent_spend * WASTE_REDUCTION_RATE
    touchup_potential = TOUCHUP_AVG_TICKET_RMB * metrics["upcoming_touchups_count"]
    total_roi = prevented_rework + waste_reduction + touchup_potential
    recent_blocks = [{
        "id": item["id"],
        "endpoint": item["endpoint"],
        "customer_uid": item["customer_uid"],
        "brand_code": item["brand_code"],
        "service_type": item["service_type"],
        "overall_level": item["overall_level"],
        "triggered_rules": json.loads(item["triggered_rules_json"]),
        "summary_reason": item["summary_reason"],
        "created_at": item["created_at"],
    } for item in audit_rows]
    return {
        "store_metrics": metrics,
        "inventory": inventory,
        "supply_chain_summary": {
            "low_stock_count": sum(item["needs_restock"] for item in inventory),
            "monthly_store_savings_rmb": money(savings),
            "monthly_platform_commission_rmb": money(commission),
        },
        "channel_enablement": {
            "business_model": "regional_agent_empowerment",
            "partner_agent_name": PARTNER_AGENT_NAME,
            "preloaded_brands_count": brands_count,
            "credit_terms_preserved": True,
            "store_subscription_tier": "渠道赋能基础免费版（超50档可升 39–99 元/月）",
            "enablement_note": "赋能而非对抗本地代理商：由区域代理商随货预置合作品牌配方库，一键协同补货完整保留原有赊账账期与送货服务。",
        },
        "store_roi": {
            "prevented_rework_savings_rmb": money(prevented_rework),
            "waste_reduction_savings_rmb": money(waste_reduction),
            "upcoming_touchup_potential_rmb": money(touchup_potential),
            "estimated_monthly_total_value_rmb": money(total_roi),
            "assumptions_note": "情景参数估算（非财务账单）：红牌防翻车避免单次返工 150 元；科学配比减少染膏浪费 15%（对标北美 Vish 模型）；45天补根回访客单 168 元。",
        },
        "recent_guardrail_blocks": recent_blocks,
    }


@router.post("/restock")
def restock(request: Request, data: Restock):
    cost, savings, commission = Decimal(0), Decimal(0), Decimal(0)
    with request.app.state.db.connection(write=True) as conn:
        for item in data.items:
            row = conn.execute("SELECT * FROM inventory_items WHERE item_id = ?", (item.item_id,)).fetchone()
            if row is None:
                raise APIError(404, "INVENTORY_ITEM_NOT_FOUND", "至少一项库存编号无效，整单未提交。")
            subtotal, saved, fee = estimate(row, item.add_tubes)
            cost += subtotal
            savings += saved
            commission += fee
            conn.execute("UPDATE inventory_items SET stock_tubes = stock_tubes + ? WHERE item_id = ?",
                         (item.add_tubes, item.item_id))
    return {
        "ok": True,
        "order_id": new_id("PO"),
        "total_cost_rmb": money(cost),
        "saved_vs_agent_rmb": money(savings),
        "platform_commission_rmb": money(commission),
        "dispatch_mode": "regional_agent_sync",
        "partner_agent_name": PARTNER_AGENT_NAME,
        "credit_terms_preserved": True,
    }
