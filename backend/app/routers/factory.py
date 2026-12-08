from time import perf_counter

from fastapi import APIRouter, Request
from starlette.concurrency import run_in_threadpool

from ..database import dumps, insert, new_id, utc_stamp
from ..errors import APIError
from ..image_utils import (
    compress_variants, decode_preview, get_form, image_url, openapi_multipart, save_approved_image,
)
from ..schemas import CaseApproval, FactoryResult, SampleForm
from ..vector_engine import case_embedding_text

router = APIRouter(prefix="/api/factory")
ENDPOINT = "/api/factory/analyze-sample"
TASK = "factory_tag"


@router.post("/analyze-sample", openapi_extra=openapi_multipart(SampleForm, "image", required=True))
async def sample(request: Request):
    form, raw = await get_form(request, SampleForm, "image", required_image=True)
    original, preview = await run_in_threadpool(compress_variants, raw, False, True)
    lm = request.app.state.lm
    started = perf_counter()
    result, meta = await lm.structured(
        ENDPOINT, TASK,
        "判断照片是否有可见的重度修图迹象，仅输出 JSON，失真分数 0~1。"
        "列出可见证据，不承诺照片来源或实拍真实性。描述造型结构，不给化学操作指令。"
        "JSON Schema：" + dumps(FactoryResult.model_json_schema()),
        "人工标记的来源提示：" + form.source_hint, FactoryResult, photo=image_url(original),
    )
    if not result:
        raise APIError(503, "LM_STUDIO_NO_MODEL", meta["warning"])
    elapsed = meta["total_ms"] / 1000 or perf_counter() - started
    audit = result.retouch_audit.model_dump()
    rejected = audit["retouch_risk_score"] >= .7
    authenticity = "heavy_filter_rejected" if rejected else "light_retouch"
    audit.update(verdict="REJECT_HEAVY_FILTER" if rejected else "PASS", filter_authenticity=authenticity)
    return {"draft_id": new_id("DRAFT"), "preview_image_base64": image_url(preview), "retouch_audit": audit,
            "suggested_title": result.suggested_title, "suggested_summary": result.suggested_summary,
            "suggested_stylist_notes": result.suggested_stylist_notes,
            "tags_18d": result.tags_18d.model_dump() | {"filter_authenticity": authenticity},
            "efficiency_benchmark": {"ai_elapsed_sec": round(elapsed, 3), "manual_baseline_sec": 360,
                                     "speedup_factor": round(360 / elapsed, 1)}, "meta": meta}


@router.post("/approve")
async def approve(request: Request, data: CaseApproval):
    tags = data.tags_18d.model_dump()
    if data.retouch_risk_score >= .7 or tags["filter_authenticity"] == "heavy_filter_rejected":
        raise APIError(422, "HEAVY_FILTER_REJECTED", "重度滤镜案例不能进入推荐库，请重新选择素材并复核。")
    case_id = new_id("CASE-AF")
    image = await run_in_threadpool(decode_preview, data.preview_image_base64) if data.preview_image_base64 else None
    path = request.app.state.settings.upload_static / f"{case_id}.jpg" if image is not None else None
    url = f"/static/approved/{case_id}.jpg" if path else "/static/cases/approved-placeholder.svg"
    embed_payload = {"title": data.title, "summary": data.summary, "stylist_notes": data.stylist_notes, **tags}
    vectors = await request.app.state.lm.embed([case_embedding_text(embed_payload)])
    embedding_json = dumps(vectors[0]) if vectors else None
    db = request.app.state.db
    with save_approved_image(path, image), db.connection(write=True) as conn:
        insert(conn, "hair_cases", {
            "case_id": case_id, "title": data.title, "summary": data.summary,
            "stylist_notes": data.stylist_notes, **tags, "tags_18d_json": dumps(tags),
            "price_min": data.price_min, "price_max": data.price_max,
            "natural_dry_img_url": url, "retouch_risk_score": data.retouch_risk_score,
            "source": data.source, "embedding_json": embedding_json, "created_at": utc_stamp(),
        })
        count = conn.execute("SELECT count(*) FROM hair_cases").fetchone()[0]
    return {"ok": True, "case_id": case_id, "total_cases_count": count}
