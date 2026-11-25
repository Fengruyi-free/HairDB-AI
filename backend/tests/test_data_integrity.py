import json
import re
from pathlib import Path

import pytest

from app.database import Database, insert
from app.schemas import Tags
from app.vector_engine import hard_filter, recommend
from test_backend import BASE, client, events


def test_exact_ddl_and_restart_preserves_changes(tmp_path):
    backend = Path(__file__).resolve().parents[1]
    spec = (backend.parent / "docs/DATABASE_AND_RULES.md").read_text(encoding="utf-8")
    expected_ddl = "\n".join(re.findall(r"(?s)\x60\x60\x60sql\n(.*?)\x60\x60\x60", spec))
    assert (backend / "app/schema.sql").read_text(encoding="utf-8") == expected_ddl
    db = Database(tmp_path / "test.sqlite")
    db.initialize()
    with db.connection(write=True) as conn:
        conn.execute("UPDATE inventory_items SET stock_tubes = 85 WHERE item_id='INV-001'")
    db.initialize()
    with db.connection() as conn:
        assert conn.execute("SELECT count(*) FROM inventory_items").fetchone()[0] == 10
        assert conn.execute("SELECT stock_tubes FROM inventory_items WHERE item_id='INV-001'").fetchone()[0] == 85
        assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
        for row in conn.execute("SELECT * FROM hair_cases"):
            tags = Tags.model_validate_json(row["tags_18d_json"]).model_dump()
            assert all(tags[key] == row[key] for key in tags)
            assert tags["filter_authenticity"] != "raw_verified"
            assert "演示" in row["title"]
        for row in conn.execute("SELECT * FROM chemical_formulas"):
            assert json.loads(row["recipe_json"])["steps"]
            assert json.loads(row["safety_ban_tags_json"])
        assert conn.execute("SELECT count(distinct brand_code) FROM dye_brand_dictionary").fetchone()[0] == 5


def test_seed_failure_rolls_back_schema_and_rows(tmp_path, monkeypatch):
    def fail(conn):
        conn.execute("INSERT INTO telemetry_logs VALUES (1,'e','t','m','f',0,0,0,0,0,0,0,0,'now')")
        raise RuntimeError("seed interrupted")
    monkeypatch.setattr("app.database.load_seeds", fail)
    db = Database(tmp_path / "rollback.db")
    with pytest.raises(RuntimeError, match="seed interrupted"):
        db.initialize()
    with db.connection() as conn:
        assert conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'").fetchall() == []


def test_all_17_routes_and_cors(client):
    expected = {
        "/api/health": {"get"}, "/api/diagnosis/analyze": {"post"}, "/api/cases": {"get"},
        "/api/brands/dyes": {"get"}, "/api/formula/validate": {"post"}, "/api/formula/calculate": {"post"},
        "/api/capture/parse": {"post"}, "/api/customers": {"get", "post"}, "/api/customers/{customer_uid}": {"get"},
        "/api/customers/{customer_uid}/feedback": {"post"}, "/api/factory/analyze-sample": {"post"},
        "/api/factory/approve": {"post"}, "/api/store/dashboard": {"get"}, "/api/store/restock": {"post"},
        "/api/telemetry/summary": {"get"}, "/api/telemetry/export.csv": {"get"},
    }
    paths = client.get("/openapi.json").json()["paths"]
    assert {path: set(verbs) for path, verbs in paths.items()} == expected
    assert sum(map(len, expected.values())) == 17
    response = client.options("/api/diagnosis/analyze", headers={
        "Origin": "http://127.0.0.1:5173", "Access-Control-Request-Method": "POST",
    })
    assert response.headers["access-control-allow-origin"] == "*"
    assert client.get("/api/cases?gender=invalid").json()["error_code"] == "INVALID_REQUEST"
    assert client.get("/api/brands/dyes").json()["brands"][0]["items"]


def test_search_whitelist_precedes_weighted_ranking(client):
    db = client.app.state.db
    with db.connection(write=True) as conn:
        first = dict(conn.execute("SELECT * FROM hair_cases WHERE case_id='CASE-F001'").fetchone())
        insert(conn, "hair_cases", first | {"case_id": "UNAPPROVED", "is_approved": 0})
        insert(conn, "hair_cases", first | {"case_id": "FILTERED", "filter_authenticity": "heavy_filter_rejected"})
        rows = hard_filter(conn, gender="female", price_tier="standard", max_daily_care_level=2)
    top = recommend(rows, json.loads(first["tags_18d_json"]))
    assert top[0]["case_id"] == "CASE-F001"
    assert top[0]["match_score"] == 100
    assert {row["case_id"] for row in rows}.isdisjoint({"UNAPPROVED", "FILTERED"})
    assert client.get("/api/cases?q='%20OR%201=1").json()["total"] == 0


@pytest.mark.parametrize("change,expected,cap", [
    ({"service_type": "cut_only", "damage_level": 5, "allergy_history": "PPD",
      "bleach_count_last_year": 4, "requested_peroxide_vol": 12}, "GREEN", 3),
    ({"service_type": "color", "damage_level": 1, "requested_peroxide_vol": 12}, "RED", 9),
    ({"service_type": "bleach_color", "target_level": 5, "has_black_dye_history": True}, "RED", 9),
    ({"damage_level": 4, "bleach_count_last_year": 1, "requested_peroxide_vol": 6}, "GREEN", 6),
    ({"service_type": "perm_and_color", "damage_level": 3, "requested_peroxide_vol": 9}, "YELLOW", 9),
    ({"target_color_name": "16/0", "grey_hair_ratio": 30}, "YELLOW", 9),
    ({"target_color_name": "冷茶棕不加6/0", "grey_hair_ratio": 30}, "YELLOW", 9),
])
def test_guardrail_threshold_edges(client, change, expected, cap):
    result = client.post("/api/formula/validate", json=BASE | change).json()
    assert result["overall_level"] == expected
    assert result["safe_max_peroxide_vol"] == cap


def test_historical_capture_and_confirmed_seed_fallback(client):
    captured = client.post("/api/capture/parse", data={
        "customer_uid": "CUST-1001",
        "voice_text": "张姐今天6/77加0/11四比一，总计50克，9度双氧一比一盖白发，收了198",
    }).json()
    assert [item["grams"] for item in captured["parsed_recipe"]["items"]] == [40, 10, 50]
    assert captured["parsed_recipe"]["total_price_rmb"] == 198
    assert captured["guardrail_level"] == "RED"
    stream = dict(events(client.post("/api/formula/calculate", json=BASE | {
        "customer_uid": "CUST-1004", "damage_level": 1, "target_level": 6, "target_color_name": "免漂摩卡棕",
    })))
    assert stream["guardrail"]["overall_level"] == "GREEN"
    assert stream["telemetry"]["lm_mode"] == "rule_fallback"
    assert stream["result"]["formula_plan"]["steps"]
    assert stream["result"]["guardrail_post_check"]["post_check_violations"] == []
    assert client.get("/api/store/dashboard").json()["store_metrics"]["red_guardrail_blocks"] == 1


def test_stream_failure_has_terminal_error(client, monkeypatch):
    def fail(*args):
        raise RuntimeError("test exception")
    monkeypatch.setattr("app.routers.formula.seed_candidate", fail)
    sequence = events(client.post("/api/formula/calculate", json=BASE))
    assert [name for name, _ in sequence] == ["guardrail", "error", "done"]
    assert sequence[1][1]["error_code"] == "FORMULA_ERROR"
    assert sequence[2][1] == {"ok": False}
