from fastapi import APIRouter, Request

router = APIRouter()


@router.get("/api/health")
async def health(request: Request):
    with request.app.state.db.connection() as conn:
        counts = {f"{key}_count": conn.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
                  for key, table in (("cases", "hair_cases"), ("dye_codes", "dye_brand_dictionary"),
                                     ("formulas", "chemical_formulas"), ("customers", "customer_profiles"))}
    return {"status": "ok", "backend_version": "1.0.0", "database": counts,
            "lm_studio": await request.app.state.lm.health()}
