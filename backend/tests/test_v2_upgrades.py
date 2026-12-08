import asyncio
import json
import sys
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.config import Settings
from app.database import Database, dumps
from app.lm_client import LMClient, parse_json_body
from app.main import create_app
from app.vector_engine import cosine_similarity, hard_filter, parse_embedding, recommend
from test_backend import BASE, events
from test_lm_and_privacy import FragmentedSSE

SCRIPTS_DIR = Path(__file__).resolve().parents[2] / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import batch_factory_ingest  # noqa: E402
import benchmark_lmstudio  # noqa: E402


def test_parse_json_body_resilience():
    prose_wrapped = '好的，以下为结构化输出：\n{"a": 1, "note": "包含}花括号和\\"引号\\""}\n以上供参考。'
    parsed = json.loads(parse_json_body(prose_wrapped))
    assert parsed == {"a": 1, "note": '包含}花括号和"引号"'}

    fenced = '说明文字：\n```json\n{"ok": true, "items": [1, 2]}\n```\n结尾'
    assert json.loads(parse_json_body(fenced)) == {"ok": True, "items": [1, 2]}

    with pytest.raises(ValueError):
        json.loads(parse_json_body('{"broken": 123'))


def test_guardrail_audit_logs_persist_across_restarts(tmp_path):
    db_file = tmp_path / "persist.sqlite"
    upload_dir = tmp_path / "approved"
    offline = httpx.MockTransport(lambda req: httpx.Response(200, json={"data": [], "models": []}))

    with TestClient(create_app(Settings(db_path=db_file, upload_static=upload_dir), offline)) as c1:
        res = c1.post("/api/formula/calculate", json=BASE | {
            "customer_uid": "CUST-1001", "target_level": 7, "requested_peroxide_vol": 9,
        })
        stream = dict(events(res))
        assert stream["guardrail"]["overall_level"] == "RED"
        dash1 = c1.get("/api/store/dashboard").json()
        assert dash1["store_metrics"]["red_guardrail_blocks"] == 1
        assert len(dash1["recent_guardrail_blocks"]) == 1
        assert "R02" in dash1["recent_guardrail_blocks"][0]["triggered_rules"]

    # Restart a brand-new FastAPI app instance on the same SQLite file; red count must persist.
    with TestClient(create_app(Settings(db_path=db_file, upload_static=upload_dir), offline)) as c2:
        dash2 = c2.get("/api/store/dashboard").json()
        assert dash2["store_metrics"]["red_guardrail_blocks"] == 1
        assert dash2["recent_guardrail_blocks"][0]["customer_uid"] == "CUST-1001"
        assert dash2["store_roi"]["prevented_rework_savings_rmb"] == 150.0


def test_store_channel_enablement_and_roi(tmp_path):
    offline = httpx.MockTransport(lambda req: httpx.Response(200, json={"data": [], "models": []}))
    settings = Settings(db_path=tmp_path / "store.sqlite", upload_static=tmp_path / "approved")
    with TestClient(create_app(settings, offline)) as client:
        dash = client.get("/api/store/dashboard").json()
        assert dash["channel_enablement"]["business_model"] == "regional_agent_empowerment"
        assert dash["channel_enablement"]["credit_terms_preserved"] is True
        assert dash["channel_enablement"]["preloaded_brands_count"] == 5
        roi = dash["store_roi"]
        assert roi["waste_reduction_savings_rmb"] > 0
        assert roi["estimated_monthly_total_value_rmb"] == round(
            roi["prevented_rework_savings_rmb"]
            + roi["waste_reduction_savings_rmb"]
            + roi["upcoming_touchup_potential_rmb"],
            2,
        )
        restock = client.post("/api/store/restock", json={
            "items": [{"item_id": "INV-001", "add_tubes": 10}]
        }).json()
        assert restock["total_cost_rmb"] == 325.0
        assert restock["dispatch_mode"] == "regional_agent_sync"
        assert restock["credit_terms_preserved"] is True


class FullMockLM:
    chat_id = "qwen/qwen3.8-27b"
    embed_id = "text-embedding-nomic-embed-text-v1.5"

    def __init__(self, *, embed_loaded=True, answer_fn=None):
        self.embed_loaded = embed_loaded
        self.answer_fn = answer_fn
        self.embed_calls = 0

    def __call__(self, req):
        path = req.url.path
        if path == "/v1/models":
            data = [{"id": self.chat_id}]
            if self.embed_loaded:
                data.append({"id": self.embed_id})
            return httpx.Response(200, json={"data": data})
        if path == "/api/v1/models":
            models = [{
                "type": "llm", "key": self.chat_id,
                "loaded_instances": [{"id": self.chat_id}],
                "capabilities": {"vision": True, "reasoning": {"allowed_options": ["off", "low", "medium", "xhigh"]}},
            }]
            if self.embed_loaded:
                models.append({
                    "type": "embedding", "key": self.embed_id,
                    "loaded_instances": [{"id": self.embed_id}],
                })
            return httpx.Response(200, json={"models": models})
        if path == "/v1/embeddings":
            self.embed_calls += 1
            body = json.loads(req.content)
            inputs = body["input"]
            items = []
            for idx, text in enumerate(inputs):
                vec = [1.0, 0.0, 0.0, 0.0] if ("马尾" in text or "蓬松" in text) else [0.0, 1.0, 0.0, 0.0]
                items.append({"index": idx, "embedding": vec})
            return httpx.Response(200, json={"data": items})
        if path == "/v1/chat/completions":
            body = json.loads(req.content)
            answer = self.answer_fn(body) if self.answer_fn else {"ok": True}
            text = json.dumps(answer, ensure_ascii=False)
            frags = ([{"reasoning_content": "逐步检查约束条件。"}, {"content": text}]
                     if body.get("reasoning_effort") == "xhigh" else [{"content": text}])
            frames = [json.dumps({"choices": [{"delta": f}]}, ensure_ascii=False) for f in frags]
            frames += [
                json.dumps({"choices": [{"delta": {}, "finish_reason": "stop"}]}),
                json.dumps({"choices": [], "usage": {"prompt_tokens": 120, "completion_tokens": 45}}),
                "[DONE]",
            ]
            return httpx.Response(200, stream=FragmentedSSE(frames))
        raise AssertionError(f"Unexpected path {path}")


@pytest.mark.parametrize(("body", "expected"), [
    ('{"data":[{"index":1,"embedding":[0,1]},{"index":0,"embedding":[1,0]}]}', [[1.0, 0.0], [0.0, 1.0]]),
    ('{"data":[{"embedding":[1,0]},{"embedding":[0,1]}]}', [[1.0, 0.0], [0.0, 1.0]]),
    ('{"data":[{"index":0,"embedding":[1,0]},{"index":0,"embedding":[0,1]}]}', None),
    ('{"data":[{"index":0,"embedding":[1,0]},{"index":1,"embedding":[1e999,1]}]}', None),
    ('{"data":[{"index":0,"embedding":[1,0]},{"index":1,"embedding":[1]}]}', None),
])
def test_embedding_batches_keep_input_order_and_reject_invalid_vectors(tmp_path, body, expected):
    def respond(request):
        if request.url.path == "/v1/embeddings":
            return httpx.Response(200, text=body)
        return FullMockLM()(request)

    async def run():
        settings = Settings(db_path=tmp_path / "unused.sqlite")
        lm = LMClient(settings, Database(settings.db_path), httpx.MockTransport(respond))
        try:
            return await lm.embed(["first", "second"])
        finally:
            await lm.close()

    assert asyncio.run(run()) == expected


def test_invalid_stored_embedding_cannot_break_diagnosis():
    assert parse_embedding("[" + "9" * 400 + "]") is None
    assert cosine_similarity([1e308, 0.0], [1e308, 0.0]) is None


def test_recommendation_only_builds_the_top_three_cards(tmp_path, monkeypatch):
    from app import vector_engine

    db = Database(tmp_path / "ranking.sqlite")
    db.initialize()
    with db.connection() as conn:
        rows = hard_filter(conn, gender="female")
    expected = sorted(rows, key=lambda row: (-row["natural_dry_score"], row["case_id"]))[:3]
    original = vector_engine.case_card
    built = []

    def record(row):
        built.append(row["case_id"])
        return original(row)

    monkeypatch.setattr(vector_engine, "case_card", record)
    cards = recommend(rows, {"gender": "female"})
    assert built == [card["case_id"] for card in cards] == [row["case_id"] for row in expected]


def test_nomic_embedding_hybrid_retrieval_and_graceful_fallback(tmp_path):
    assert pytest.approx(cosine_similarity([1.0, 0.0], [1.0, 0.0])) == 1.0
    assert pytest.approx(cosine_similarity([1.0, 0.0], [0.0, 1.0])) == 0.0

    mock_lm = FullMockLM(embed_loaded=True)
    settings = Settings(db_path=tmp_path / "emb.sqlite", upload_static=tmp_path / "approved")
    with TestClient(create_app(settings, httpx.MockTransport(mock_lm))) as client:
        health = client.get("/api/health").json()["lm_studio"]
        assert health["embedding_model"] == FullMockLM.embed_id
        assert health["supports_embedding"] is True

        # Populate all female cases with orthogonal [0,1,0,0], except CASE-F002 aligned with query [1,0,0,0]
        db = client.app.state.db
        with db.connection(write=True) as conn:
            conn.execute("UPDATE hair_cases SET embedding_json = ?", (dumps([0.0, 1.0, 0.0, 0.0]),))
            conn.execute("UPDATE hair_cases SET embedding_json = ? WHERE case_id = 'CASE-F002'",
                         (dumps([1.0, 0.0, 0.0, 0.0]),))
            rows = hard_filter(conn, gender="female", max_daily_care_level=4)

        base_profile = {"gender": "female"}
        ranked = recommend(rows, base_profile, query_embedding=[1.0, 0.0, 0.0, 0.0])
        assert ranked[0]["case_id"] == "CASE-F002"
        assert any("Nomic 语义向量" in reason for reason in ranked[0]["match_reasons"])

        # Diagnosis endpoint with customer_wish invokes /v1/embeddings when Nomic is loaded
        resp = client.post("/api/diagnosis/analyze", data={
            "gender": "female", "max_daily_care_level": 2, "customer_wish": "平时只扎马尾想显蓬松",
        })
        assert resp.status_code == 200
        assert mock_lm.embed_calls == 1

    # When embedding model is NOT loaded, /v1/embeddings is never called
    no_embed_lm = FullMockLM(embed_loaded=False)
    with TestClient(create_app(settings, httpx.MockTransport(no_embed_lm))) as client2:
        health2 = client2.get("/api/health").json()["lm_studio"]
        assert health2["supports_embedding"] is False
        assert health2["embedding_model"] is None
        resp2 = client2.post("/api/diagnosis/analyze", data={
            "gender": "female", "max_daily_care_level": 2, "customer_wish": "平时只扎马尾想显蓬松",
        })
        assert resp2.status_code == 200
        assert no_embed_lm.embed_calls == 0


def test_batch_ingest_and_benchmark_scripts(tmp_path, monkeypatch):
    db_path = tmp_path / "scripts.sqlite"
    upload_dir = tmp_path / "approved"
    img_dir = tmp_path / "samples"
    img_dir.mkdir()
    Image.new("RGB", (300, 400), "beige").save(img_dir / "pass_sample.png")
    Image.new("RGB", (300, 400), "pink").save(img_dir / "heavy_filter.png")

    sample_tags = {
        "gender": "female", "age_group": "26_35", "face_shape": "square_round",
        "skull_crown": "low", "cheekbone_jaw": "wide_jaw", "hair_volume": "thin",
        "hair_texture": "fine_soft", "natural_curl": "straight", "scalp_oiliness": "oily",
        "damage_level": 2, "hair_length": "bob_clavicle", "bangs_style": "eight_bangs",
        "service_type": "color", "color_tone": "cool_ash", "daily_care_level": 2,
        "natural_dry_score": 5, "price_tier": "standard", "filter_authenticity": "light_retouch",
    }
    call_counter = {"factory": 0}

    def smart_answer(body):
        sys_msg = body["messages"][0]["content"]
        if "重度修图" in sys_msg:
            call_counter["factory"] += 1
            risk = 0.22 if call_counter["factory"] == 1 else 0.85
            return {
                "retouch_audit": {"retouch_risk_score": risk, "audit_reasons": ["测试纹理评估"]},
                "suggested_title": "批量测试案例", "suggested_summary": "适合方圆脸蓬松修饰",
                "suggested_stylist_notes": "锁骨层次留厚", "tags_18d": sample_tags,
            }
        if "只返回 JSON 对象 {steps" in sys_msg:
            return {
                "peroxide_vol": 6,
                "steps": [{"section": "颜色施工区", "mix": [
                    {"code": "6/77", "grams": 30}, {"code": "6%", "grams": 30},
                ], "wait_minutes": 30}],
            }
        if "抄录已发生的染烫施工记录" in sys_msg:
            return {
                "brand_guess": "威娜", "service_type": "color",
                "items": [{"code": "6/77", "role": "主色膏", "grams": 40}, {"code": "6%", "role": "双氧奶", "grams": 40}],
                "purpose_notes": "免漂冷茶棕", "total_price_rmb": 198,
            }
        return sample_tags

    mock_lm = FullMockLM(embed_loaded=True, answer_fn=smart_answer)
    settings = Settings(db_path=db_path, upload_static=upload_dir)
    db = Database(db_path)
    db.initialize()

    async def run_ingest():
        lm = LMClient(settings, db, httpx.MockTransport(mock_lm))
        try:
            bf = await batch_factory_ingest.backfill_embeddings(db, lm)
            ing = await batch_factory_ingest.ingest_directory(
                db, settings, lm,
                input_dir=img_dir, source="open_dataset", commit=True,
                audit_csv=tmp_path / "audit.csv", sample_rate=0.5, limit=None,
            )
            return bf, ing
        finally:
            await lm.close()

    backfill_res, ingest_res = asyncio.run(run_ingest())
    assert backfill_res["ok"] is True
    assert backfill_res["updated"] == 24
    assert ingest_res["ok"] is True
    assert ingest_res["scanned"] == 2
    assert ingest_res["passed"] == 1
    assert ingest_res["rejected_heavy_filter"] == 1
    assert ingest_res["committed"] == 1
    assert (tmp_path / "audit.csv").exists()
    with db.connection() as conn:
        assert conn.execute("SELECT count(*) FROM hair_cases").fetchone()[0] == 25
        assert conn.execute("SELECT count(*) FROM hair_cases WHERE embedding_json IS NOT NULL").fetchone()[0] == 25

    def fail_insert(*_args, **_kwargs):
        raise RuntimeError("injected insert failure")

    images_before = sorted(upload_dir.glob("*.jpg"))
    call_counter["factory"] = 0
    with monkeypatch.context() as patch:
        patch.setattr(batch_factory_ingest, "insert", fail_insert)
        with pytest.raises(RuntimeError, match="injected insert failure"):
            asyncio.run(run_ingest())
    assert sorted(upload_dir.glob("*.jpg")) == images_before

    # Run automated benchmark script against the same mock LM Studio
    report_md = tmp_path / "BENCHMARK_REPORT.md"
    bench = benchmark_lmstudio.run_benchmark(
        settings=settings, transport=httpx.MockTransport(mock_lm), output_md=report_md,
    )
    assert len(bench["scenarios"]) == 6
    assert report_md.exists()
    content = report_md.read_text(encoding="utf-8")
    assert "qwen/qwen3.8-27b" in content
    assert "染烫配方精算（高思考 xhigh）" in content
    assert "高危红牌预检拦截" in content


def test_qwen4_35b_a3b_priority_and_capabilities(tmp_path):
    def qwen4_transport(req):
        path = req.url.path
        if path == "/v1/models":
            return httpx.Response(200, json={
                "data": [{"id": "qwen/qwen3-vl-4b"}, {"id": "qwen4-35b-a3b"}],
            })
        if path == "/api/v1/models":
            return httpx.Response(200, json={"models": [
                {
                    "type": "vlm",
                    "key": "qwen/qwen3-vl-4b",
                    "loaded_instances": [{"id": "qwen/qwen3-vl-4b"}],
                    "capabilities": {"vision": True},
                },
                {
                    "type": "llm",
                    "key": "qwen4-35b-a3b",
                    "loaded_instances": [{"id": "qwen4-35b-a3b"}],
                    "capabilities": {},
                },
            ]})
        if path == "/v1/chat/completions":
            body = json.loads(req.content)
            assert body["model"] == "qwen4-35b-a3b"
            assert body.get("reasoning_effort") in {"high", "xhigh"}
            recipe = json.dumps({
                "peroxide_vol": 6,
                "steps": [{"section": "全头均匀上色", "mix": [
                    {"code": "6/77", "grams": 40}, {"code": "6%", "grams": 40},
                ], "wait_minutes": 30}],
            }, ensure_ascii=False)
            frames = [
                json.dumps({"choices": [{"delta": {"reasoning_content": "MoE Top-8 专家核对色度。"}}]}, ensure_ascii=False),
                json.dumps({"choices": [{"delta": {"content": recipe}}]}, ensure_ascii=False),
                json.dumps({"choices": [{"delta": {}, "finish_reason": "stop"}]}),
                json.dumps({"choices": [], "usage": {"prompt_tokens": 96, "completion_tokens": 32}}),
                "[DONE]",
            ]
            return httpx.Response(200, stream=FragmentedSSE(frames))
        raise AssertionError(f"Unexpected path {path}")

    settings = Settings(db_path=tmp_path / "qwen4.sqlite", upload_static=tmp_path / "approved")
    with TestClient(create_app(settings, httpx.MockTransport(qwen4_transport))) as client:
        health = client.get("/api/health").json()["lm_studio"]
        assert health["active_model"] == "qwen4-35b-a3b"
        assert health["supports_vision"] is True
        assert health["supports_thinking"] is True
        stream = dict(events(client.post("/api/formula/calculate", json=BASE | {"enable_thinking": True})))
        assert stream["telemetry"]["model_name"] == "qwen4-35b-a3b"
        assert stream["telemetry"]["lm_mode"] == "live_text"
        assert "MoE Top-8" in stream["thinking"]["delta"]
