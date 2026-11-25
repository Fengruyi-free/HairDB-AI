from datetime import timedelta
from decimal import Decimal, ROUND_HALF_UP

from fastapi import APIRouter, Request

from ..database import new_id, now
from ..errors import APIError
from ..schemas import Restock

router = APIRouter(prefix="/api/store")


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
              count(CASE WHEN guardrail_level = 'RED' THEN 1 END) AS red_guardrail_blocks,
              (SELECT count(*) FROM customer_profiles WHERE next_visit_due_date BETWEEN ? AND ?)
                 AS upcoming_touchups_count
            FROM service_logs
        """, (today.isoformat(), (today + timedelta(days=7)).isoformat())).fetchone())
        rows = conn.execute("SELECT * FROM inventory_items ORDER BY item_id").fetchall()
    metrics["red_guardrail_blocks"] += request.app.state.formula_red_blocks
    inventory, savings, commission = [], Decimal(0), Decimal(0)
    for row in rows:
        _, saved, fee = estimate(row, row["monthly_usage_tubes"])
        savings += saved
        commission += fee
        inventory.append({key: row[key] for key in (
            "item_id", "brand_name", "product_name", "stock_tubes", "reorder_threshold",
            "monthly_usage_tubes", "traditional_agent_price", "platform_group_price"
        )} | {"needs_restock": row["stock_tubes"] < row["reorder_threshold"],
              "monthly_savings_rmb": money(saved), "platform_commission_rmb": money(fee)})
    return {"store_metrics": metrics, "inventory": inventory, "supply_chain_summary": {
        "low_stock_count": sum(item["needs_restock"] for item in inventory),
        "monthly_store_savings_rmb": money(savings), "monthly_platform_commission_rmb": money(commission)
    }}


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
    return {"ok": True, "order_id": new_id("PO"), "total_cost_rmb": money(cost),
            "saved_vs_agent_rmb": money(savings), "platform_commission_rmb": money(commission)}
