"""Automated LM Studio real-device benchmark & Section 4.2 Markdown report generator.

Runs end-to-end tasks through the real FastAPI app (backed by local LM Studio):
  1. Health & loaded-model inspection (chat/VLM + Nomic embedding)
  2. Formula calculation: low thinking vs high/xhigh thinking comparison
  3. Deterministic RED guardrail interception (CUST-1001 black-dye history) + persistence check
  4. Voice-to-JSON recipe capture (capture_parse)
  5. Multimodal diagnosis & factory retouch-audit JSON compliance (using real image if given or synthetic PNG)

Usage (from repository root):
  .\\backend\\.venv\\Scripts\\python.exe scripts\\benchmark_lmstudio.py
  .\\backend\\.venv\\Scripts\\python.exe scripts\\benchmark_lmstudio.py --image path\\to\\sample.jpg --output docs\\BENCHMARK_REPORT.md
"""

from __future__ import annotations

import argparse
import json
import platform
import sys
from io import BytesIO
from pathlib import Path
from time import perf_counter

from fastapi.testclient import TestClient
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import Settings  # noqa: E402
from app.database import utc_stamp  # noqa: E402
from app.main import create_app  # noqa: E402


def parse_sse(response) -> list[tuple[str, dict]]:
    out = []
    for block in response.text.strip().split("\n\n"):
        lines = block.splitlines()
        if len(lines) >= 2 and lines[0].startswith("event:") and lines[1].startswith("data:"):
            out.append((lines[0][6:].strip(), json.loads(lines[1][5:].strip())))
    return out


def load_test_image(image_path: Path | None) -> tuple[str, bytes, str]:
    if image_path and image_path.exists():
        suffix = image_path.suffix.lower()
        mime = {".png": "image/png", ".webp": "image/webp"}.get(suffix, "image/jpeg")
        return image_path.name, image_path.read_bytes(), mime
    buf = BytesIO()
    Image.new("RGB", (640, 800), (218, 198, 178)).save(buf, "PNG")
    return "synthetic_benchmark_portrait.png", buf.getvalue(), "image/png"


def run_benchmark(
    *,
    settings: Settings | None = None,
    transport=None,
    image_path: Path | None = None,
    output_md: Path | None = None,
) -> dict:
    settings = settings or Settings()
    app = create_app(settings=settings, transport=transport)
    img_name, img_bytes, img_mime = load_test_image(image_path)
    results: list[dict] = []

    with TestClient(app) as client:
        health = client.get("/api/health").json()
        lm_info = health["lm_studio"]

        # 1. Formula low thinking
        formula_green = {
            "customer_uid": "CUST-1004",
            "brand_code": "WELLA",
            "service_type": "color",
            "current_base_level": 3,
            "target_level": 6,
            "target_color_name": "免漂摩卡棕",
            "is_multi_section": False,
            "damage_level": 1,
            "grey_hair_ratio": 0,
            "has_black_dye_history": False,
            "has_wax_history": False,
            "bleach_count_last_year": 0,
            "allergy_history": "",
            "requested_peroxide_vol": 6,
            "enable_thinking": False,
        }
        t0 = perf_counter()
        ev_low = parse_sse(client.post("/api/formula/calculate", json=formula_green))
        wall_low = round((perf_counter() - t0) * 1000, 1)
        low_map = dict(ev_low)
        low_think_chars = sum(len(v.get("delta", "")) for k, v in ev_low if k == "thinking")
        results.append({
            "scenario": "染烫配方精算（低思考 low）",
            "task_type": "formula_think",
            "lm_mode": low_map["telemetry"]["lm_mode"],
            "model_name": low_map["telemetry"]["model_name"],
            "thinking_mode": low_map["telemetry"]["thinking_mode"],
            "thinking_chars": low_think_chars,
            "ttft_ms": low_map["telemetry"]["ttft_ms"],
            "total_ms": low_map["telemetry"]["total_ms"],
            "wall_ms": wall_low,
            "tokens_per_sec": low_map["telemetry"]["tokens_per_sec"],
            "prompt_tokens": low_map["telemetry"]["prompt_tokens"],
            "completion_tokens": low_map["telemetry"]["completion_tokens"],
            "status_note": f"后检={low_map['result']['guardrail_post_check']['overall_level']}, 步骤数={len(low_map['result']['formula_plan']['steps'])}",
        })

        # 2. Formula high/xhigh thinking
        t0 = perf_counter()
        ev_high = parse_sse(client.post("/api/formula/calculate", json=formula_green | {"enable_thinking": True}))
        wall_high = round((perf_counter() - t0) * 1000, 1)
        high_map = dict(ev_high)
        high_think_chars = sum(len(v.get("delta", "")) for k, v in ev_high if k == "thinking")
        results.append({
            "scenario": "染烫配方精算（高思考 xhigh）",
            "task_type": "formula_think",
            "lm_mode": high_map["telemetry"]["lm_mode"],
            "model_name": high_map["telemetry"]["model_name"],
            "thinking_mode": high_map["telemetry"]["thinking_mode"],
            "thinking_chars": high_think_chars,
            "ttft_ms": high_map["telemetry"]["ttft_ms"],
            "total_ms": high_map["telemetry"]["total_ms"],
            "wall_ms": wall_high,
            "tokens_per_sec": high_map["telemetry"]["tokens_per_sec"],
            "prompt_tokens": high_map["telemetry"]["prompt_tokens"],
            "completion_tokens": high_map["telemetry"]["completion_tokens"],
            "status_note": f"后检={high_map['result']['guardrail_post_check']['overall_level']}, 思考字数={high_think_chars}",
        })

        # 3. Deterministic RED guardrail block (must not call LLM, persists to guardrail_audit_logs)
        t0 = perf_counter()
        ev_red = parse_sse(client.post("/api/formula/calculate", json=formula_green | {
            "customer_uid": "CUST-1001", "target_level": 7, "requested_peroxide_vol": 9, "enable_thinking": True,
        }))
        wall_red = round((perf_counter() - t0) * 1000, 1)
        red_map = dict(ev_red)
        results.append({
            "scenario": "高危红牌预检拦截（张姐黑油史 R02）",
            "task_type": "guardrail_red_block",
            "lm_mode": red_map["telemetry"]["lm_mode"],
            "model_name": red_map["telemetry"]["model_name"],
            "thinking_mode": red_map["telemetry"]["thinking_mode"],
            "thinking_chars": 0,
            "ttft_ms": 0,
            "total_ms": red_map["telemetry"]["total_ms"],
            "wall_ms": wall_red,
            "tokens_per_sec": 0,
            "prompt_tokens": 0,
            "completion_tokens": 0,
            "status_note": f"确定性拦截={red_map['guardrail']['overall_level']}, 下发步骤={len(red_map['result']['formula_plan']['steps'])}",
        })

        # 4. Voice-to-JSON capture parse (preview only, does not pollute customer table)
        t0 = perf_counter()
        cap = client.post("/api/capture/parse", data={
            "customer_name": "压测样本顾客",
            "voice_text": "今天给客人用威娜6/77 40克加0/11 10克，6度双氧50克，免漂冷茶棕收了198",
            "save_to_profile": "false",
        }).json()
        wall_cap = round((perf_counter() - t0) * 1000, 1)
        results.append({
            "scenario": "语音口述配方无感结构化提取",
            "task_type": "capture_parse",
            "lm_mode": cap["meta"]["lm_mode"],
            "model_name": cap["meta"]["model_name"],
            "thinking_mode": cap["meta"]["thinking_mode"],
            "thinking_chars": 0,
            "ttft_ms": cap["meta"]["ttft_ms"],
            "total_ms": cap["meta"]["total_ms"],
            "wall_ms": wall_cap,
            "tokens_per_sec": cap["meta"]["tokens_per_sec"],
            "prompt_tokens": cap["meta"]["prompt_tokens"],
            "completion_tokens": cap["meta"]["completion_tokens"],
            "status_note": f"提取材料项={len(cap['parsed_recipe']['items'])}, 金额={cap['parsed_recipe']['total_price_rmb']}元",
        })

        # 5. Vision diagnosis + hybrid retrieval
        t0 = perf_counter()
        diag = client.post(
            "/api/diagnosis/analyze",
            files={"image": (img_name, img_bytes, img_mime)},
            data={
                "privacy_mode": "ephemeral",
                "gender": "female",
                "max_daily_care_level": 2,
                "price_tier": "standard",
                "customer_wish": "方圆脸细软塌，不想漂发，在家吹两分钟就要蓬松好打理",
            },
        ).json()
        wall_diag = round((perf_counter() - t0) * 1000, 1)
        results.append({
            "scenario": "多模态拍照诊发 + 混合检索",
            "task_type": "diagnosis",
            "lm_mode": diag["meta"]["lm_mode"],
            "model_name": diag["meta"]["model_name"],
            "thinking_mode": diag["meta"]["thinking_mode"],
            "thinking_chars": 0,
            "ttft_ms": diag["meta"]["ttft_ms"],
            "total_ms": diag["meta"]["total_ms"],
            "wall_ms": wall_diag,
            "tokens_per_sec": diag["meta"]["tokens_per_sec"],
            "prompt_tokens": diag["meta"]["prompt_tokens"],
            "completion_tokens": diag["meta"]["completion_tokens"],
            "status_note": f"匹配案例={len(diag['matched_cases'])}, 首选分={diag['matched_cases'][0]['match_score'] if diag['matched_cases'] else 0}",
        })

        # 6. Factory retouch audit & 18D tagging
        t0 = perf_counter()
        fac_res = client.post(
            "/api/factory/analyze-sample",
            files={"image": (img_name, img_bytes, img_mime)},
            data={"source_hint": "school_pilot"},
        )
        wall_fac = round((perf_counter() - t0) * 1000, 1)
        if fac_res.status_code == 200:
            fac = fac_res.json()
            results.append({
                "scenario": "建库工厂照骗鉴定 + 18维自动打标",
                "task_type": "factory_tag",
                "lm_mode": fac["meta"]["lm_mode"],
                "model_name": fac["meta"]["model_name"],
                "thinking_mode": fac["meta"]["thinking_mode"],
                "thinking_chars": 0,
                "ttft_ms": fac["meta"]["ttft_ms"],
                "total_ms": fac["meta"]["total_ms"],
                "wall_ms": wall_fac,
                "tokens_per_sec": fac["meta"]["tokens_per_sec"],
                "prompt_tokens": fac["meta"]["prompt_tokens"],
                "completion_tokens": fac["meta"]["completion_tokens"],
                "status_note": f"判定={fac['retouch_audit']['verdict']}, 提速={fac['efficiency_benchmark']['speedup_factor']}x",
            })
        else:
            err = fac_res.json()
            results.append({
                "scenario": "建库工厂照骗鉴定 + 18维自动打标",
                "task_type": "factory_tag",
                "lm_mode": "unavailable_503",
                "model_name": "none",
                "thinking_mode": "fallback",
                "thinking_chars": 0,
                "ttft_ms": 0,
                "total_ms": wall_fac,
                "wall_ms": wall_fac,
                "tokens_per_sec": 0,
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "status_note": f"HTTP {fac_res.status_code}: {err.get('error_code')}",
            })

        telemetry_summary = client.get("/api/telemetry/summary").json()["summary"]
        dashboard = client.get("/api/store/dashboard").json()

    report = {
        "generated_at": utc_stamp(),
        "host": f"{platform.system()} {platform.release()} ({platform.machine()})",
        "lm_studio": lm_info,
        "test_image": img_name,
        "scenarios": results,
        "telemetry_summary": telemetry_summary,
        "persisted_red_blocks": dashboard["store_metrics"]["red_guardrail_blocks"],
    }

    if output_md is not None:
        write_markdown_report(report, output_md)
    return report


def write_markdown_report(report: dict, output_path: Path) -> None:
    lm = report["lm_studio"]
    ts = report["telemetry_summary"]
    live_mode = bool(lm.get("active_model"))
    banner = (
        f"> **实机状态：已接入 LM Studio 实测模型 `{lm['active_model']}`**"
        if live_mode
        else "> **实机状态：LM Studio 当前离线或未加载模型（以下为规则回退与安全护栏基线实测，加载 `qwen/qwen3.8-27b` 后重跑本脚本即可替换为完整模型实绩）**"
    )
    lines = [
        "# HairDB-AI 本地 LM Studio 自动化实测报告（课程报告第 4.2 节依据）",
        "",
        banner,
        "",
        f"- **生成时间（UTC）**：`{report['generated_at']}`",
        f"- **运行主机**：`{report['host']}`",
        f"- **LM Studio 地址**：`{lm['base_url']}`（可达：`{lm['server_reachable']}`）",
        f"- **已加载对话/视觉模型**：`{lm.get('active_model') or '未加载'}`",
        f"- **已加载语义向量模型**：`{lm.get('embedding_model') or '未加载（18维本地回退）'}`",
        f"- **测试图像**：`{report['test_image']}`",
        "",
        "## 一、六大核心场景实测结果",
        "",
        "| 场景 | 执行模式 | 模型 | 思考档位 | TTFT (ms) | 总耗时 (ms) | 吞吐 (tok/s) | Tokens (入/出) | 校验摘要 |",
        "| :--- | :--- | :--- | :--- | ---: | ---: | ---: | ---: | :--- |",
    ]
    for item in report["scenarios"]:
        lines.append(
            f"| {item['scenario']} | `{item['lm_mode']}` | `{item['model_name']}` | `{item['thinking_mode']}` "
            f"| {item['ttft_ms']} | {item['total_ms']} | {item['tokens_per_sec']} "
            f"| {item['prompt_tokens']} / {item['completion_tokens']} | {item['status_note']} |"
        )
    lines.extend([
        "",
        "## 二、累计遥测与算力成本对比（情景估算）",
        "",
        f"- **累计调用次数**：{ts['total_calls']} 次（真实模型调用：{ts['live_llm_calls']} 次）",
        f"- **平均首字延迟（Avg TTFT）**：`{ts['avg_ttft_ms']} ms`",
        f"- **平均生成速度（Avg tok/s）**：`{ts['avg_tokens_per_sec']} tok/s`",
        f"- **单店月算力摊销（自托管估算）**：`¥{ts['projected_monthly_per_store_local_rmb']}/月` vs 闭源多模态 API 折算 `¥{ts['projected_monthly_per_store_closed_rmb']}/月`（节省 `{ts['cost_saving_pct']}%`）",
        f"- **持久化化学安全红牌拦截累计**：`{report['persisted_red_blocks']} 次`",
        "",
        "> **口径声明**：成本折算基于 `.env` 可调情景参数（闭源默认输入 5 元/百万 token、输出 20 元/百万 token；自托管按实际请求耗时折算 1.5 元/小时，按单店 1,500 次/月外推），用于技术经济性对比，不构成实际云厂商账单。",
    ])
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description="HairDB-AI 本地 LM Studio 一键实测压测工具")
    parser.add_argument("--image", type=Path, default=None, help="可选真实测试人像照片路径")
    parser.add_argument(
        "--output",
        type=Path,
        default=REPO_ROOT / "docs" / "BENCHMARK_REPORT.md",
        help="Markdown 实测报告输出路径",
    )
    parser.add_argument("--db-path", type=Path, default=None, help="自定义 SQLite 路径（默认沿用 backend/.env）")
    args = parser.parse_args()
    settings = Settings(db_path=args.db_path) if args.db_path else Settings()
    report = run_benchmark(settings=settings, image_path=args.image, output_md=args.output)
    print(json.dumps({
        "generated_at": report["generated_at"],
        "active_model": report["lm_studio"].get("active_model"),
        "embedding_model": report["lm_studio"].get("embedding_model"),
        "output_md": str(args.output),
        "scenarios_count": len(report["scenarios"]),
    }, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
