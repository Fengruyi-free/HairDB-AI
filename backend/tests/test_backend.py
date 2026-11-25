import json
from io import BytesIO

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.config import Settings
from app.main import create_app


@pytest.fixture
def client(tmp_path):
    settings = Settings(db_path=tmp_path / "test.db", upload_static=tmp_path / "static")
    transport = httpx.MockTransport(lambda req: httpx.Response(200, json={
        "data": [{"id": "qwen/qwen3.8-27b"}]
    } if req.url.path == "/v1/models" else {"models": []}))
    with TestClient(create_app(settings, transport)) as session:
        yield session


BASE = {
    "brand_code": "WELLA", "service_type": "color", "current_base_level": 3,
    "target_level": 5, "target_color_name": "冷茶棕", "is_multi_section": False,
    "damage_level": 2, "grey_hair_ratio": 0, "has_black_dye_history": False,
    "has_wax_history": False, "bleach_count_last_year": 0, "allergy_history": "",
    "requested_peroxide_vol": 6,
}


@pytest.mark.parametrize("changes,rule,level", [
    ({"allergy_history": "PPD"}, "R01", "RED"),
    ({"has_black_dye_history": True, "target_level": 6}, "R02", "RED"),
    ({"has_wax_history": True, "service_type": "perm"}, "R03", "RED"),
    ({"damage_level": 4, "bleach_count_last_year": 2}, "R04", "RED"),
    ({"damage_level": 3, "requested_peroxide_vol": 12}, "R05", "RED"),
    ({"damage_level": 4, "requested_peroxide_vol": 9}, "R05", "RED"),
    ({"damage_level": 5, "requested_peroxide_vol": 6}, "R05", "RED"),
    ({"is_multi_section": True}, "R06", "YELLOW"),
    ({"grey_hair_ratio": 30}, "R07", "YELLOW"),
    ({"service_type": "perm_and_color", "damage_level": 3}, "R08", "YELLOW"),
    ({"grey_hair_ratio": 29, "has_black_dye_history": True}, None, "GREEN"),
    ({"grey_hair_ratio": 30, "target_color_name": "6/0", "target_level": 6}, None, "GREEN"),
])
def test_guardrails(client, changes, rule, level):
    result = client.post("/api/formula/validate", json=BASE | changes).json()
    assert result["overall_level"] == level
    assert result["can_proceed_directly"] is (level == "GREEN")
    if rule:
        assert rule in {item["rule_id"] for item in result["triggered_rules"]}


def test_seed_contract_and_offline_diagnosis(client):
    health = client.get("/api/health").json()
    assert health["database"] == dict(cases_count=24, dye_codes_count=33,
                                      formulas_count=12, customers_count=4)
    assert health["lm_studio"]["server_reachable"]
    assert health["lm_studio"]["loaded_models"] == []
    cases = client.get("/api/cases").json()["items"]
    assert len(cases) == 24
    assert sum(item["tags_18d"]["gender"] == "male" for item in cases) == 6
    assert len({item["tags_18d"]["face_shape"] for item in cases}) == 6
    assert {item["daily_care_level"] for item in cases} == {1, 2, 3, 4}
    assert all(len(item["tags_18d"]) == 18 for item in cases)
    assert all(client.get(item["natural_dry_img_url"]).status_code == 200 for item in cases)
    result = client.post("/api/diagnosis/analyze", data={
        "gender": "female", "max_daily_care_level": 2, "price_tier": "standard",
        "face_shape_override": "square_round", "hair_texture_override": "fine_soft",
    }).json()
    assert result["meta"]["lm_mode"] == "rule_fallback"
    assert result["detected_profile"]["face_shape"] == "square_round"
    assert 0 < len(result["matched_cases"]) <= 3
    for item in result["matched_cases"]:
        assert item["daily_care_level"] <= 2
        assert item["tags_18d"]["price_tier"] == "standard"
        assert item["tags_18d"]["gender"] == "female"
    assert client.get("/api/brands/dyes?brand_code=WELLA").status_code == 200


def events(response):
    return [(entry.splitlines()[0][7:], json.loads(entry.splitlines()[1][6:]))
            for entry in response.text.strip().split("\n\n")]


def test_formula_stream_and_customer_immutability(client):
    response = client.post("/api/formula/calculate", json=BASE | {
        "customer_uid": "CUST-1001", "target_level": 6
    })
    assert response.headers["content-type"].startswith("text/event-stream")
    stream = dict(events(response))
    assert stream["guardrail"]["overall_level"] == "RED"
    assert stream["result"]["formula_plan"]["steps"] == []
    assert stream["telemetry"]["lm_mode"] == "rule_fallback"
    assert stream["done"]["ok"]
    assert client.post("/api/formula/validate", json=BASE | {
        "customer_uid": "missing"
    }).status_code == 404


def test_profiles_capture_stock_and_telemetry(client):
    created = client.post("/api/customers", json={"name": "测试顾客"})
    uid = created.json()["customer_uid"]
    assert client.get("/api/customers").status_code == 200
    result = client.post("/api/capture/parse", data={
        "customer_uid": uid, "voice_text": "威娜6/77 40克，收了198"
    }).json()
    assert result["meta"]["lm_mode"] == "rule_fallback"
    assert result["parsed_recipe"]["items"][0]["grams"] == 40
    detail = client.get(f"/api/customers/{uid}").json()
    log_id = result["log_id"]
    assert detail["service_logs"][0]["log_id"] == log_id
    assert client.post(f"/api/customers/{uid}/feedback", json={
        "log_id": log_id, "score": 5, "comment": "很好打理"
    }).json()["followup_7d_score"] == 5
    assert client.post("/api/customers/CUST-1001/feedback", json={
        "log_id": log_id, "score": 5
    }).status_code == 404
    dashboard = client.get("/api/store/dashboard").json()
    assert dashboard["supply_chain_summary"]["low_stock_count"] == 3
    assert client.post("/api/store/restock", json={"items": [
        {"item_id": "INV-001", "add_tubes": 10}, {"item_id": "invalid", "add_tubes": 1}
    ]}).status_code == 404
    assert client.get("/api/store/dashboard").json()["inventory"] == dashboard["inventory"]
    assert client.post("/api/store/restock", json={
        "items": [{"item_id": "INV-001", "add_tubes": 10}]
    }).json()["total_cost_rmb"] == 325.0
    telemetry = client.get("/api/telemetry/summary").json()
    assert telemetry["summary"]["total_calls"] == 1
    assert telemetry["summary"]["live_llm_calls"] == 0
    csv = client.get("/api/telemetry/export.csv")
    assert csv.content.startswith(b"\xef\xbb\xbf")
    assert "测试顾客" not in csv.text


def test_factory_and_upload_errors(client):
    image = BytesIO()
    Image.new("RGB", (40, 40), "teal").save(image, "PNG")
    files = {"image": ("photo.png", image.getvalue(), "image/png")}
    result = client.post("/api/factory/analyze-sample", files=files)
    assert result.status_code == 503
    assert "LM Studio" in result.json()["message"]
    assert client.post("/api/diagnosis/analyze", files={
        "image": ("file.png", b"not a picture", "image/png")
    }).status_code == 422
    case = client.get("/api/cases").json()["items"][0]
    approval = dict(title="测试人工审核案例", summary="概要", stylist_notes="记录",
                    tags_18d=case["tags_18d"], price_min=100, price_max=120,
                    retouch_risk_score=0.7, source="ai_factory")
    assert client.post("/api/factory/approve", json=approval).status_code == 422
    result = client.post("/api/factory/approve", json=approval | {"retouch_risk_score": 0.2})
    assert result.json()["total_cases_count"] == 25
    assert client.get("/api/cases?q=测试人工审核案例").json()["total"] == 1
