你好！业主已正式批复方案并下令立即开工，请作为「后端与 AI 工程师」正式接手 **发智通 HairDB-AI（阶段 0 + 阶段 1 后端与三库底座）** 的开发与自测工作。

## 1. 工作目录与必读规范（唯一真相源）

项目根目录已创建：`C:\Users\ASUS\orca\projects\hairdb-ai`（业主已授权在此独立新项目目录创建和编写代码，不涉及任何外部 GitHub/Slack/Linear 操作）。

请先完整阅读以下 3 份架构师定稿文档，**严格遵守其中的表结构、18 维标签英文键名、R01–R08 化学安全硬护栏与接口契约，禁止私造字段**：
1. `C:\Users\ASUS\orca\projects\hairdb-ai\docs\ARCHITECTURE.md`
2. `C:\Users\ASUS\orca\projects\hairdb-ai\docs\DATABASE_AND_RULES.md`
3. `C:\Users\ASUS\orca\projects\hairdb-ai\docs\API_CONTRACT.md`

## 2. 本机已核实运行环境

- Python `3.11.15`（直接新建 `backend/.venv` 或使用系统 Python 安装依赖，务必提供清晰 `backend/requirements.txt`）
- LM Studio Local Server 已在 `http://127.0.0.1:1234/v1` 运行，本机已下载模型：
  - 主力多模态：`qwen/qwen3.8-27b`
  - 轻量视觉备选：`qwen/qwen3-vl-4b`
  - 本地 Embedding：`text-embedding-nomic-embed-text-v1.5`
  - 注意：当前未预加载模型（`loaded_models: []`），因此你的代码必须支持自动探测已加载模型，并在未加载模型时保持健康检查、安全护栏、三库检索、档案管理、供应链看板完全可用，且对大模型接口显式返回 `lm_mode: "rule_fallback"` + 清晰中文提示（绝不静默伪造模型推理）。

## 3. 你的核心交付范围（全部位于 `backend/` 与 `scripts/start-backend.ps1`）

1. **轻量化三库底座与开箱即用种子库（`database.py`, `seed_loader.py`, `seed_data/*`）**：
   - SQLite 建表严格对齐 `DATABASE_AND_RULES.md` 的 7 张表。
   - 预置 `seed_data/`：`dye_brands.json`（Top-5 品牌 ≥ 30 条色号与双氧奶）、`hair_cases.json`（≥ 24 条全脸型男女真实结构化案例 + 本地可渲染干净 SVG 示意图，放在 `backend/static/cases/*.svg` 并通过 `/static` 挂载，杜绝外链挂图）、`chemical_formulas.json`（≥ 12 套经典配方）、`customers.json`（4 位演示顾客，含 3 位高危演示档：黑油史张姐、2次漂发受损4级小林、过敏史王阿姨 + 绿牌标杆李同学）、`inventory.json`（≥ 10 条耗材库存含 3 条低于预警阈值）。
2. **化学安全硬护栏引擎（`guardrails.py`）**：
   - 确定性实现 **R01–R08** 全部规则（预检 + LLM 配方后检），绝对不能依赖大模型自觉；对 R01–R05 必须返回 `overall_level: "RED"`、`can_proceed_directly: false`。
3. **三库融合混合检索引擎（`vector_engine.py`）**：
   - 先用 SQLite 按 `gender`、`max_daily_care_level`、`price_tier`、`filter_authenticity != 'heavy_filter_rejected'` 做硬约束初筛，再结合 18 维特征加权余弦相似度（及可选 `nomic-embed-text-v1.5` 语义向量）计算 Top-3 匹配度与中文匹配理由。
4. **图像压缩与隐私网关（`image_utils.py`）**：
   - 自动修正 EXIF 方向、等比压缩长边至 ≤ 1024px（JPEG 质量 82%）；
   - 实现 `ephemeral`（纯内存处理，绝不写盘）与 `mosaic`（对面部中心区域做高斯模糊/马赛克脱敏）。
5. **LM Studio 异步流式客户端与遥测记录（`lm_client.py`）**：
   - 对接 `http://127.0.0.1:1234/v1`，支持 `low`（快响应，尽量抑制冗长思考）与 `high`（深度思考，SSE 流式拆解 `<think>...</think>` 与正文，兼容 `reasoning_content` 字段与 `<think>` 标签两种格式）。
   - 每次真实/回退调用都写入 `telemetry_logs`，记录 `ttft_ms`、`total_ms`、`prompt_tokens`、`completion_tokens`、`tokens_per_sec` 与成本折算。
6. **完整路由实现（严格按 `API_CONTRACT.md`）**：
   - `GET /api/health`
   - `POST /api/diagnosis/analyze`、`GET /api/cases`
   - `GET /api/brands/dyes`、`POST /api/formula/validate`、`POST /api/formula/calculate`（SSE）
   - `POST /api/capture/parse`、`GET/POST /api/customers`、`GET /api/customers/{customer_uid}`、`POST /api/customers/{customer_uid}/feedback`
   - `POST /api/factory/analyze-sample`、`POST /api/factory/approve`
   - `GET /api/store/dashboard`、`POST /api/store/restock`
   - `GET /api/telemetry/summary`、`GET /api/telemetry/export.csv`
7. **自动化验收测试与启动脚本**：
   - 编写 `backend/tests/`（pytest 覆盖 R01–R08 红黄绿护栏、24 案例检索过滤、全路由契约测试、SSE 流式格式测试、隐私不落盘验证、CSV 导出编码验证），并真实运行 `pytest` 全部通过！
   - 提供 `scripts/start-backend.ps1` 并实测 `uvicorn` 启动与 `/api/health` 200 响应。

## 4. 完成后汇报

请仅修改 `backend/` 和 `scripts/start-backend.ps1`（不要改动 `frontend/` 和 `docs/`）。完成并验证 `pytest` 全绿与服务正常启动后，通过以下命令向我（总架构师）汇报结果、测试报告与接口自检结论：
`orca orchestration send --to "bot:美发行业项目" --type status --subject "后端阶段0+1开发完成汇报" --body "<你的完成摘要与测试结果>"`
