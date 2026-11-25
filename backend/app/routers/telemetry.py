import csv
from io import StringIO

from fastapi import APIRouter, Request, Response

router = APIRouter(prefix="/api/telemetry")
COLUMNS = ("id", "endpoint", "task_type", "model_name", "thinking_mode", "ttft_ms", "total_ms",
           "prompt_tokens", "completion_tokens", "tokens_per_sec", "image_count",
           "estimated_closed_api_cost_rmb", "estimated_local_cost_rmb", "created_at")


@router.get("/summary")
def summary(request: Request):
    with request.app.state.db.connection() as conn:
        data = dict(conn.execute("""
            SELECT count(*) AS total_calls,
                   count(CASE WHEN thinking_mode != 'fallback' THEN 1 END) AS live_llm_calls,
                   coalesce(avg(CASE WHEN ttft_ms > 0 THEN ttft_ms END), 0) AS avg_ttft_ms,
                   coalesce(avg(CASE WHEN tokens_per_sec > 0 THEN tokens_per_sec END), 0) AS avg_tokens_per_sec,
                   coalesce(sum(prompt_tokens), 0) AS total_prompt_tokens,
                   coalesce(sum(completion_tokens), 0) AS total_completion_tokens,
                   coalesce(sum(estimated_closed_api_cost_rmb), 0) AS total_closed_api_cost_rmb,
                   coalesce(sum(estimated_local_cost_rmb), 0) AS total_local_cost_rmb
            FROM telemetry_logs
        """).fetchone())
        logs = conn.execute("SELECT * FROM telemetry_logs ORDER BY id DESC LIMIT 30").fetchall()
    calls = data["live_llm_calls"]
    closed, local = data["total_closed_api_cost_rmb"], data["total_local_cost_rmb"]
    monthly = request.app.state.settings.monthly_calls
    data.update(avg_ttft_ms=round(data["avg_ttft_ms"], 2),
                avg_tokens_per_sec=round(data["avg_tokens_per_sec"], 2),
                total_closed_api_cost_rmb=round(closed, 6), total_local_cost_rmb=round(local, 6),
                cost_saving_pct=round((1 - local / closed) * 100, 2) if closed else 0,
                projected_monthly_per_store_local_rmb=round(local / calls * monthly, 2) if calls else 0,
                projected_monthly_per_store_closed_rmb=round(closed / calls * monthly, 2) if calls else 0)
    return {"summary": data, "recent_logs": [dict(row) for row in logs]}


@router.get("/export.csv")
def export(request: Request):
    out = StringIO(newline="")
    writer = csv.writer(out)
    writer.writerow(COLUMNS)
    with request.app.state.db.connection() as conn:
        for row in conn.execute("SELECT * FROM telemetry_logs ORDER BY id"):
            values = [row[key] for key in COLUMNS]
            # Guard spreadsheet formula execution for deployment-configured model names.
            if values[3].startswith(("=", "+", "-", "@", "\t", "\r")):
                values[3] = "'" + values[3]
            writer.writerow(values)
    return Response(out.getvalue().encode("utf-8-sig"), media_type="text/csv; charset=utf-8-sig",
                    headers={"Content-Disposition": 'attachment; filename="hairdb-telemetry.csv"'})
