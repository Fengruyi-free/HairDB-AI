"""Batch AI data-cleaning, 18D tagging, audit CSV export, and Nomic embedding backfill tool.

Usage examples (run from repository root C:\\Users\\ASUS\\orca\\projects\\hairdb-ai):
  1) Backfill Nomic semantic embeddings for existing approved cases:
     .\\backend\\.venv\\Scripts\\python.exe scripts\\batch_factory_ingest.py --backfill-embeddings

  2) Dry-run batch cleaning & 18D tagging on a local image directory (exports 20% human-audit CSV):
     .\\backend\\.venv\\Scripts\\python.exe scripts\\batch_factory_ingest.py --input-dir path\\to\\photos --source open_dataset

  3) Commit passed & de-identified samples directly into hairdb.sqlite3:
     .\\backend\\.venv\\Scripts\\python.exe scripts\\batch_factory_ingest.py --input-dir path\\to\\photos --source school_pilot --commit
"""

from __future__ import annotations

import argparse
import asyncio
import csv
import json
import random
import sys
from pathlib import Path
from time import perf_counter

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import Settings  # noqa: E402
from app.database import Database, dumps, insert, new_id, utc_stamp  # noqa: E402
from app.image_utils import compress_variants, image_url, save_approved_image  # noqa: E402
from app.lm_client import LMClient  # noqa: E402
from app.schemas import FactoryResult  # noqa: E402
from app.vector_engine import case_embedding_text  # noqa: E402

SUPPORTED_EXTS = {".jpg", ".jpeg", ".png", ".webp"}
PRICE_DEFAULTS = {
    "economy": (58, 118),
    "standard": (148, 268),
    "premium": (328, 528),
}
MANUAL_BASELINE_SEC = 360.0


def iter_images(input_dir: Path, limit: int | None = None) -> list[Path]:
    files = sorted(
        p for p in input_dir.rglob("*")
        if p.is_file() and p.suffix.lower() in SUPPORTED_EXTS
    )
    return files[:limit] if limit is not None else files


async def backfill_embeddings(db: Database, lm: LMClient, *, force: bool = False) -> dict:
    health = await lm.health()
    if not health.get("supports_embedding"):
        return {
            "ok": False,
            "reason": "LM Studio 未加载语义向量模型（建议执行 lms load text-embedding-nomic-embed-text-v1.5）",
            "updated": 0,
            "total": 0,
        }
    with db.connection() as conn:
        query = "SELECT * FROM hair_cases WHERE is_approved = 1"
        if not force:
            query += " AND (embedding_json IS NULL OR trim(embedding_json) = '')"
        rows = conn.execute(query + " ORDER BY case_id").fetchall()
    if not rows:
        return {"ok": True, "reason": "所有已审核案例均已存在语义向量。", "updated": 0, "total": 0}

    texts = [case_embedding_text(dict(row)) for row in rows]
    updated = 0
    batch_size = 16
    for start in range(0, len(rows), batch_size):
        chunk_rows = rows[start:start + batch_size]
        chunk_texts = texts[start:start + batch_size]
        vectors = await lm.embed(chunk_texts)
        if not vectors or len(vectors) != len(chunk_rows):
            return {
                "ok": False,
                "reason": f"向量接口在第 {start + 1} 条附近返回异常，已更新 {updated} 条。",
                "updated": updated,
                "total": len(rows),
            }
        with db.connection(write=True) as conn:
            for row, vec in zip(chunk_rows, vectors):
                conn.execute(
                    "UPDATE hair_cases SET embedding_json = ? WHERE case_id = ?",
                    (dumps(vec), row["case_id"]),
                )
                updated += 1
    return {
        "ok": True,
        "embedding_model": health.get("embedding_model"),
        "updated": updated,
        "total": len(rows),
    }


def write_audit_csv(rows: list[dict], output_path: Path, sample_rate: float, seed: int = 42) -> int:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    rng = random.Random(seed)
    sampled = list(rows)
    if 0 < sample_rate < 1.0 and len(rows) > 1:
        k = max(1, round(len(rows) * sample_rate))
        sampled = rng.sample(rows, min(k, len(rows)))
    fieldnames = [
        "file_name", "status", "verdict", "retouch_risk_score", "case_id",
        "suggested_title", "face_shape", "hair_texture", "daily_care_level",
        "price_tier", "ai_elapsed_sec", "audit_reasons", "human_review_pass",
    ]
    with output_path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        for item in sampled:
            writer.writerow({key: item.get(key, "") for key in fieldnames})
    return len(sampled)


async def ingest_directory(
    db: Database,
    settings: Settings,
    lm: LMClient,
    *,
    input_dir: Path,
    source: str,
    commit: bool,
    audit_csv: Path,
    sample_rate: float,
    limit: int | None,
) -> dict:
    images = iter_images(input_dir, limit=limit)
    if not images:
        return {"ok": False, "reason": f"目录 {input_dir} 下未找到支持的图片文件（JPG/PNG/WEBP）。", "scanned": 0}

    health = await lm.health()
    if not health.get("supports_vision"):
        return {
            "ok": False,
            "reason": health.get("hint") or "LM Studio 尚未加载支持视觉的模型（qwen/qwen3.8-27b 或 qwen/qwen3-vl-4b）。",
            "scanned": len(images),
        }

    records: list[dict] = []
    passed = rejected = failed = committed = 0
    elapsed_list: list[float] = []
    system_prompt = (
        "判断照片是否有可见的重度修图迹象，仅输出 JSON，失真分数 0~1。"
        "列出可见证据，不承诺照片来源或实拍真实性。描述造型结构，不给化学操作指令。"
        "JSON Schema：" + dumps(FactoryResult.model_json_schema())
    )

    for img_path in images:
        started = perf_counter()
        try:
            raw = img_path.read_bytes()
            original, mosaic_bytes = compress_variants(raw, False, True)
        except Exception as exc:
            failed += 1
            records.append({
                "file_name": img_path.name, "status": "image_error",
                "verdict": "ERROR", "audit_reasons": str(exc),
            })
            continue

        result, meta = await lm.structured(
            "/scripts/batch_factory_ingest", "factory_tag",
            system_prompt, f"人工标记的来源提示：{source}",
            FactoryResult, photo=image_url(original),
        )
        elapsed = round(meta["total_ms"] / 1000.0 if meta.get("total_ms") else perf_counter() - started, 3)
        if not result:
            failed += 1
            records.append({
                "file_name": img_path.name, "status": "lm_failed",
                "verdict": "ERROR", "ai_elapsed_sec": elapsed,
                "audit_reasons": meta.get("warning") or "模型解析失败",
            })
            continue

        elapsed_list.append(elapsed)
        risk = float(result.retouch_audit.retouch_risk_score)
        is_rejected = risk >= 0.7
        authenticity = "heavy_filter_rejected" if is_rejected else "light_retouch"
        tags = result.tags_18d.model_dump() | {"filter_authenticity": authenticity}
        case_id = ""

        if is_rejected:
            rejected += 1
        else:
            passed += 1
            if commit:
                case_id = new_id("CASE-BF")
                price_min, price_max = PRICE_DEFAULTS.get(tags["price_tier"], (128, 268))
                settings.upload_static.mkdir(parents=True, exist_ok=True)
                out_file = settings.upload_static / f"{case_id}.jpg"
                embed_payload = {
                    "title": result.suggested_title,
                    "summary": result.suggested_summary,
                    "stylist_notes": result.suggested_stylist_notes,
                    **tags,
                }
                vecs = await lm.embed([case_embedding_text(embed_payload)])
                embedding_json = dumps(vecs[0]) if vecs else None
                with save_approved_image(out_file, mosaic_bytes), db.connection(write=True) as conn:
                    insert(conn, "hair_cases", {
                        "case_id": case_id,
                        "title": result.suggested_title,
                        "summary": result.suggested_summary,
                        "stylist_notes": result.suggested_stylist_notes,
                        **tags,
                        "tags_18d_json": dumps(tags),
                        "price_min": price_min,
                        "price_max": price_max,
                        "natural_dry_img_url": f"/static/approved/{case_id}.jpg",
                        "retouch_risk_score": risk,
                        "source": source,
                        "embedding_json": embedding_json,
                        "is_approved": 1,
                        "created_at": utc_stamp(),
                    })
                committed += 1

        records.append({
            "file_name": img_path.name,
            "status": "committed" if case_id else ("rejected" if is_rejected else "dry_run_pass"),
            "verdict": "REJECT_HEAVY_FILTER" if is_rejected else "PASS",
            "retouch_risk_score": round(risk, 3),
            "case_id": case_id,
            "suggested_title": result.suggested_title,
            "face_shape": tags["face_shape"],
            "hair_texture": tags["hair_texture"],
            "daily_care_level": tags["daily_care_level"],
            "price_tier": tags["price_tier"],
            "ai_elapsed_sec": elapsed,
            "audit_reasons": "；".join(result.retouch_audit.audit_reasons),
            "human_review_pass": "",
        })

    sampled_count = write_audit_csv(records, audit_csv, sample_rate=sample_rate)
    avg_sec = round(sum(elapsed_list) / len(elapsed_list), 2) if elapsed_list else 0.0
    speedup = round(MANUAL_BASELINE_SEC / avg_sec, 1) if avg_sec > 0 else 0.0
    return {
        "ok": True,
        "model": health.get("active_model"),
        "scanned": len(images),
        "passed": passed,
        "rejected_heavy_filter": rejected,
        "failed": failed,
        "committed": committed,
        "avg_ai_sec": avg_sec,
        "speedup_vs_manual_360s": speedup,
        "audit_csv": str(audit_csv),
        "audit_sample_rows": sampled_count,
    }


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="HairDB-AI 批量建库清洗打标与 Nomic 向量回填工具")
    parser.add_argument("--input-dir", type=Path, help="待清洗打标的本地图片目录（JPG/PNG/WEBP）")
    parser.add_argument(
        "--source",
        choices=["open_dataset", "school_pilot", "ai_factory"],
        default="open_dataset",
        help="样本来源诚实标识（默认 open_dataset）",
    )
    parser.add_argument("--commit", action="store_true", help="将通过去照骗质检的案例正式写入 hairdb.sqlite3")
    parser.add_argument("--limit", type=int, default=None, help="最多处理前 N 张图片")
    parser.add_argument(
        "--audit-csv",
        type=Path,
        default=REPO_ROOT / "docs" / "factory_audit_sample.csv",
        help="20%% 人工抽检 CSV 输出路径",
    )
    parser.add_argument("--sample-rate", type=float, default=0.2, help="人工抽检比例（0~1，默认 0.2）")
    parser.add_argument("--backfill-embeddings", action="store_true", help="为库中已有案例批量补全 Nomic 语义向量")
    parser.add_argument("--force", action="store_true", help="与 --backfill-embeddings 联用，强制重算全部案例向量")
    parser.add_argument("--db-path", type=Path, default=None, help="自定义 SQLite 路径（默认沿用 backend/.env）")
    return parser


async def run_cli(args: argparse.Namespace) -> dict:
    settings = Settings(db_path=args.db_path) if args.db_path else Settings()
    db = Database(settings.db_path)
    db.initialize()
    lm = LMClient(settings, db)
    try:
        output = {}
        if args.backfill_embeddings:
            output["backfill"] = await backfill_embeddings(db, lm, force=args.force)
        if args.input_dir:
            output["ingest"] = await ingest_directory(
                db, settings, lm,
                input_dir=args.input_dir,
                source=args.source,
                commit=args.commit,
                audit_csv=args.audit_csv,
                sample_rate=args.sample_rate,
                limit=args.limit,
            )
        if not output:
            output["hint"] = "请指定 --backfill-embeddings 或 --input-dir <目录>，运行 --help 查看完整参数。"
        return output
    finally:
        await lm.close()


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    summary = asyncio.run(run_cli(args))
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
