import json
import tempfile
from io import BytesIO

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.config import Settings
from app.image_utils import MAX_IMAGE, compress, image_url
from app.lm_client import ThinkSplitter
from app.main import create_app
from test_backend import BASE, events


class FragmentedSSE(httpx.AsyncByteStream):
    def __init__(self, frames):
        self.bytes = ("\r\n\r\n".join("data: " + frame for frame in frames) + "\r\n\r\n").encode("utf-8")

    async def __aiter__(self):
        for i in range(0, len(self.bytes), 7):
            yield self.bytes[i:i + 7]


class LocalLM:
    identifier = "loaded-qwen-instance"
    key = "qwen/qwen3.8-27b"

    def __init__(self, answer=None, loaded=True, legacy=False, broken=False):
        self.answer = answer
        self.loaded = loaded
        self.legacy = legacy
        self.broken = broken
        self.requests = []

    def __call__(self, req):
        path = req.url.path
        if path == "/v1/models":
            return httpx.Response(200, json={"data": [{"id": self.key}, {"id": self.identifier}]})
        if path == "/api/v1/models":
            if self.legacy:
                return httpx.Response(404)
            return httpx.Response(200, json={"models": [{
                "type": "llm", "key": self.key,
                "loaded_instances": [{"id": self.identifier}] if self.loaded else [],
                "capabilities": {"vision": True, "reasoning": {"allowed_options": ["off", "low", "medium", "xhigh", "on"]}},
            }]})
        if path == "/api/v0/models":
            return httpx.Response(200, json={"data": [
                {"type": "vlm", "id": self.key, "state": "loaded" if self.loaded else "not-loaded"}
            ]})
        assert path == "/v1/chat/completions"
        body = json.loads(req.content)
        assert body["model"] == (self.key if self.legacy else self.identifier)
        self.requests.append(body)
        if self.broken:
            return httpx.Response(503)
        text = json.dumps(self.answer, ensure_ascii=False)
        fragments = [{"reasoning_content": "核对色号。"}, {"content": "<t"}, {"content": "hin"},
                     {"content": "k>复核约束。</th"}, {"content": "ink>" + text[:19]},
                     {"content": text[19:]}] if body.get("reasoning_effort") == "xhigh" else [{"content": text}]
        frames = [json.dumps({"choices": [{"delta": fragment}]}, ensure_ascii=False) for fragment in fragments]
        frames += [json.dumps({"choices": [{"delta": {}, "finish_reason": "stop"}]}),
                   json.dumps({"choices": [], "usage": {"prompt_tokens": 87, "completion_tokens": 25}}),
                   "[DONE]"]
        return httpx.Response(200, stream=FragmentedSSE(frames))


def use_server(tmp_path, server, **kwargs):
    settings = Settings(db_path=tmp_path / "db.sqlite", upload_static=tmp_path / "approved", **kwargs)
    return TestClient(create_app(settings, httpx.MockTransport(server)))


def candidate(vol="6%", declared=6, code="6/77"):
    return {
        "peroxide_vol": declared,
        "steps": [{"section": "颜色施工区", "mix": [
            {"code": code, "grams": 30}, {"code": vol, "grams": 30},
        ], "wait_minutes": 30, "tip": "未核验工艺禁止出现在可执行正文"}],
    }


@pytest.mark.parametrize("high", [True, False])
def test_true_lm_routing_and_checked_body(tmp_path, high):
    lm = LocalLM(candidate())
    with use_server(tmp_path, lm, lm_model=lm.key) as client:
        request = BASE | {"enable_thinking": high, "target_level": 6}
        sequence = events(client.post("/api/formula/calculate", json=request))
        names = [name for name, value in sequence]
        assert names[0] == "guardrail"
        assert names[-4:] == ["content", "result", "telemetry", "done"]
        assert "".join(value["delta"] for name, value in sequence if name == "thinking") == (
            "核对色号。复核约束。" if high else ""
        )
        stream = dict(sequence)
        assert stream["result"]["formula_plan"]["steps"][0]["mix"][1]["code"] == "6%"
        assert "未核验工艺禁止" not in json.dumps(stream, ensure_ascii=False)
        assert stream["telemetry"]["thinking_mode"] == ("high" if high else "low")
        assert stream["telemetry"]["lm_mode"] == "live_text"
        assert stream["telemetry"]["prompt_tokens"] == 87
        assert stream["telemetry"]["completion_tokens"] == 25
        assert stream["telemetry"]["ttft_ms"] > 0
        assert lm.requests[0]["reasoning_effort"] == ("xhigh" if high else "low")
        assert lm.requests[0]["chat_template_kwargs"]["enable_thinking"] is True
        assert lm.requests[0]["messages"][-1]["content"].startswith("请深入" if high else "采用快速模式")
        log = client.get("/api/telemetry/summary").json()["recent_logs"][0]
        assert log["estimated_closed_api_cost_rmb"] == .000935
        assert log["estimated_local_cost_rmb"] > 0


@pytest.mark.parametrize("recipe,changes,rule", [
    (candidate("12% 双氧奶"), {"damage_level": 3}, "R05"),
    (candidate("9%"), {"damage_level": 4}, "R05"),
    (candidate(declared=12), {}, "R05"),
    ({"peroxide_vol": 12, "steps": []}, {}, "R05"),
    (candidate(declared=12), {"service_type": "perm"}, "R05"),
    (candidate(code="7/73"), {"has_black_dye_history": True}, "R02"),
    (candidate(), {"is_multi_section": True}, "R06"),
    (candidate(), {"grey_hair_ratio": 40}, "R07"),
])
def test_postcheck_withholds_unsafe_plan(tmp_path, recipe, changes, rule):
    with use_server(tmp_path, LocalLM(recipe)) as client:
        stream = dict(events(client.post("/api/formula/calculate", json=BASE | changes)))
    assert stream["guardrail"]["overall_level"] != "RED"
    assert stream["result"]["formula_plan"]["steps"] == []
    assert any(rule in issue for issue in stream["result"]["guardrail_post_check"]["post_check_violations"])
    assert not any(mark in stream["content"]["delta"] for mark in ("克", "12%", "30 分钟"))


def test_red_precheck_never_calls_loaded_model(tmp_path):
    lm = LocalLM(candidate())
    with use_server(tmp_path, lm) as client:
        for uid, settings, expected in [
            ("CUST-1001", {"target_level": 7}, {"R02", "R07"}),
            ("CUST-1002", {"damage_level": 1, "bleach_count_last_year": 0}, {"R04"}),
            ("CUST-1003", {"is_multi_section": False, "allergy_history": ""}, {"R01", "R06"}),
        ]:
            stream = dict(events(client.post("/api/formula/calculate", json=BASE | settings | {"customer_uid": uid})))
            assert expected <= {rule["rule_id"] for rule in stream["guardrail"]["triggered_rules"]}
            assert stream["result"]["formula_plan"]["steps"] == []
    assert lm.requests == []


@pytest.mark.parametrize("loaded,broken,legacy,expect", [
    (False, False, False, "rule_fallback"),
    (True, True, False, "rule_fallback"),
    (True, False, True, "live_text"),
])
def test_discovery_never_uses_download_only_models(tmp_path, loaded, broken, legacy, expect):
    lm = LocalLM(candidate(), loaded=loaded, legacy=legacy, broken=broken)
    with use_server(tmp_path, lm) as client:
        health = client.get("/api/health").json()["lm_studio"]
        assert bool(health["loaded_models"]) == loaded
        stream = dict(events(client.post("/api/formula/calculate", json=BASE)))
        assert stream["telemetry"]["lm_mode"] == expect
        telemetry = client.get("/api/telemetry/summary").json()["summary"]
        assert telemetry["total_calls"] == (2 if broken else 1)
        if not loaded:
            assert lm.requests == []
            assert telemetry["live_llm_calls"] == 0


def test_fragmented_tags_and_utf8():
    splitter = ThinkSplitter()
    parts = [item for ch in "开场<think>分析</think>正文<think>第二段</think>结束" for item in splitter.feed(ch)]
    parts.extend(splitter.feed("", final=True))
    assert "".join(value for name, value in parts if name == "thinking") == "分析第二段"
    assert "".join(value for name, value in parts if name == "content") == "开场正文结束"


def make_photo():
    buffer = BytesIO()
    image = Image.effect_noise((1600, 1200), 80).convert("RGB")
    image.save(buffer, "PNG", compress_level=0)
    return buffer.getvalue()


def test_images_ephemeral_mosaic_and_approved_only(tmp_path, monkeypatch):
    raw = make_photo()
    assert 1024 * 1024 < len(raw) < MAX_IMAGE
    lm = LocalLM(loaded=False)
    with use_server(tmp_path, lm) as client:
        def unexpected(*args, **kwargs):
            raise AssertionError("the upload pipeline touched a tempfile")
        monkeypatch.setattr(tempfile, "TemporaryFile", unexpected)
        monkeypatch.setattr(tempfile, "SpooledTemporaryFile", unexpected)
        files = {"image": ("portrait.png", raw, "image/png")}
        plain = client.post("/api/diagnosis/analyze", files=files)
        mosaic = client.post("/api/diagnosis/analyze", files=files, data={"privacy_mode": "mosaic"})
        assert plain.status_code == mosaic.status_code == 200
        p = plain.json()["preview_image_base64"]
        m = mosaic.json()["preview_image_base64"]
        assert p == image_url(compress(raw))
        assert m == image_url(compress(raw, mosaic=True))
        assert p != m
        assert list((tmp_path / "approved").iterdir()) == []
        assert client.post("/api/diagnosis/analyze", files={
            "image": ("large.png", b"x" * (MAX_IMAGE + 1), "image/png")
        }).status_code == 413
        existing = client.get("/api/cases").json()["items"][0]
        result = client.post("/api/factory/approve", json={
            "title": "手工复核", "summary": "议定结构", "stylist_notes": "确认自然发流",
            "tags_18d": existing["tags_18d"], "price_min": 100, "price_max": 125,
            "retouch_risk_score": .2, "source": "school_pilot", "preview_image_base64": p
        })
        assert result.status_code == 200
        name = result.json()["case_id"]
        out = client.get(f"/static/approved/{name}.jpg")
        assert out.status_code == 200
        assert image_url(out.content) != p
        assert len(list((tmp_path / "approved").iterdir())) == 1


@pytest.mark.parametrize("fmt", ["JPEG", "PNG", "WEBP"])
def test_image_formats_rescale_and_exif(fmt):
    image = Image.new("RGB", (1400, 700), "blue")
    data = BytesIO()
    if fmt == "JPEG":
        exif = Image.Exif()
        exif[274] = 6
        image.save(data, fmt, exif=exif)
    else:
        image.save(data, fmt)
    with Image.open(BytesIO(compress(data.getvalue()))) as converted:
        assert converted.size == ((512, 1024) if fmt == "JPEG" else (1024, 512))
        assert converted.format == "JPEG"
        assert 274 not in converted.getexif()


@pytest.mark.parametrize("risk", [.69, .7])
def test_factory_actual_response_shape_in_mock(tmp_path, monkeypatch, risk):
    lm = LocalLM()
    with use_server(tmp_path, lm) as client:
        tags = client.get("/api/cases").json()["items"][0]["tags_18d"]
        lm.answer = {
            "retouch_audit": {"retouch_risk_score": risk, "audit_reasons": ["纹理需复核"]},
            "suggested_title": "短发", "suggested_summary": "侧分造型",
            "suggested_stylist_notes": "保留侧区过渡", "tags_18d": tags,
        }
        buffer = BytesIO()
        Image.effect_noise((40, 40), 80).save(buffer, "PNG")
        raw = buffer.getvalue()
        original = image_url(compress(raw))
        mosaic = image_url(compress(raw, mosaic=True))
        real_open = Image.open
        opened = []

        def count_open(*args, **kwargs):
            opened.append(True)
            return real_open(*args, **kwargs)

        with monkeypatch.context() as patch:
            patch.setattr(Image, "open", count_open)
            result = client.post("/api/factory/analyze-sample", files={"image": ("x.png", raw)}).json()
        assert len(opened) == 1
        assert result["preview_image_base64"] == mosaic != original
        assert result["meta"]["lm_mode"] == "live_vlm"
        assert result["retouch_audit"]["verdict"] == ("REJECT_HEAVY_FILTER" if risk >= .7 else "PASS")
        assert result["efficiency_benchmark"]["speedup_factor"] > 0
        assert len(result["tags_18d"]) == 18
        lm.answer = tags
        diagnosis = client.post("/api/diagnosis/analyze", files={"image": ("x.png", buffer.getvalue())}).json()
        assert diagnosis["meta"]["lm_mode"] == "live_vlm"
        assert diagnosis["detected_profile"]["face_shape"] == tags["face_shape"]
        assert lm.requests[0]["messages"][-1]["content"][1] == {
            "type": "image_url", "image_url": {"url": original},
        }


def test_factory_approval_keeps_existing_image_on_id_collision(tmp_path, monkeypatch):
    from app.routers import factory

    with use_server(tmp_path, LocalLM(loaded=False)) as client:
        monkeypatch.setattr(factory, "new_id", lambda prefix: "CASE-existing")
        existing = tmp_path / "approved" / "CASE-existing.jpg"
        existing.write_bytes(b"existing case image")
        tags = client.get("/api/cases").json()["items"][0]["tags_18d"]
        with pytest.raises(FileExistsError):
            client.post("/api/factory/approve", json={
                "title": "复核案例", "summary": "造型", "stylist_notes": "保留自然发流",
                "tags_18d": tags, "price_min": 100, "price_max": 125,
                "retouch_risk_score": .2, "preview_image_base64": image_url(compress(make_photo())),
            })
        assert existing.read_bytes() == b"existing case image"


def test_live_capture_and_preview_only(tmp_path):
    lm = LocalLM({"brand_guess": "威娜", "service_type": "color", "items": [
        {"code": "6/77", "grams": 25, "role": "色膏"}, {"code": "6%", "grams": 25, "role": "双氧奶"},
    ], "purpose_notes": "历史免漂染色记录", "total_price_rmb": 168})
    with use_server(tmp_path, lm) as client:
        response = client.post("/api/capture/parse", data={
            "customer_name": "预览顾客", "voice_text": "威娜6/77 25克，6%双氧25克，收了168",
            "save_to_profile": "false",
        })
        assert response.status_code == 200
        data = response.json()
        assert data["meta"]["lm_mode"] == "live_text"
        assert data["parsed_recipe"]["total_price_rmb"] == 168
        assert client.get(f"/api/customers/{data['customer_uid']}").status_code == 404
        assert client.get("/api/customers").json()["total"] == 4
