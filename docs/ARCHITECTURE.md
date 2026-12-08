# 发智通 HairDB-AI — 系统总体架构与工程规范

> **状态**：已定稿（v1.0，阶段 0 + 阶段 1 执行基线）  
> **总架构师**：美发行业项目  
> **核心原则**：零过度设计、零 Docker 显存抢占、一套本地 FastAPI 后端底座服务 Web Demo（阶段 1）与 Android App（阶段 2），一切以县域门店低成本落地与课程实测可复现为准。

---

## 1. 运行环境基线（已实测确认）

| 项目 | 实测环境 | 架构决策 |
| :--- | :--- | :--- |
| **硬件** | AMD Radeon 8060S Graphics + 64 GB 统一内存 | 内存充裕，足以流畅运行 23GB 级 `qwen/qwen3.8-27b`，但仍禁止引入重型 Docker（Milvus/PG），把算力留给推理引擎 |
| **本地模型服务** | LM Studio Local Server 已开启（`http://127.0.0.1:1234/v1`） | 后端自动探测 `/v1/models`；优先匹配已加载模型，支持环境变量 `LM_STUDIO_MODEL` 覆盖 |
| **已下载本地模型** | 主力：`qwen/qwen3.8-27b`（27B, 23.36GB）<br>轻量开发视觉：`qwen/qwen3-vl-4b`（4B, 3.33GB）<br>向量：`text-embedding-nomic-embed-text-v1.5`（84MB） | 生产/答辩压测推荐加载 `qwen/qwen3.8-27b`；日常快速联调可加载 `qwen/qwen3-vl-4b`；向量召回支持 LM Studio Embedding + 本地 18 维特征加权向量双引擎兜底 |
| **运行时** | Python `3.11.15` / Node.js `v24.18.0` / Git `2.56.1` | 后端 Python 3.11 + FastAPI + SQLite；前端 React 19 + TS + Vite + Tailwind CSS |

---

## 2. 三层解耦联调架构

```text
[阶段1 Web Demo (Vite :5173) / 阶段2 Android App (Capacitor)]
                         │  HTTP / SSE (动态 BaseURL，默认 http://127.0.0.1:8000)
                         ▼
[电脑本地 FastAPI 业务与数据中台 (0.0.0.0:8000)]
  ├── image_utils.py      图像等比压缩 (长边 ≤ 1024px, JPEG 82%) + EXIF 纠偏 + 隐私打码/不落盘
  ├── guardrails.py       确定性化学安全硬护栏 (R01–R08，大模型调用前强制拦截)
  ├── vector_engine.py    三库融合检索：SQLite 硬过滤 → 18维特征/语义向量打分 → Top-N 召回
  ├── lm_client.py        LM Studio 适配层：动态思考路由 (low/high)、SSE `<think>` 拆分、遥测采集
  └── database.py         SQLite 轻量化三库 (1:1 严格对齐报告 PostgreSQL Schema) + 种子初始化
                         │  OpenAI 兼容协议 (http://127.0.0.1:1234/v1)
                         ▼
[LM Studio Local Server]
  └── qwen/qwen3.8-27b (主) | qwen/qwen3-vl-4b (开发备选) | nomic-embed-text-v1.5 (可选向量)
```

---

## 3. 仓库目录结构（严格遵守，禁止随意增删顶层结构）

项目根目录：`C:\Users\ASUS\orca\projects\hairdb-ai`

```text
hairdb-ai/
├── README.md                     # 一键启动与联调说明
├── docs/                         # 架构师维护的唯一真相源（只读参考）
│   ├── ARCHITECTURE.md           # 本文档
│   ├── DATABASE_AND_RULES.md     # 表结构 DDL、18维标签体系、Top5染膏字典、R01-R08安全护栏
│   ├── API_CONTRACT.md           # 前后端 REST + SSE 接口契约
│   ├── MARKET_RESEARCH_AND_STRATEGY.md # 国内外标杆调研、失败复盘与国内下沉渠道赋能方案
│   └── tasks/                    # 分工任务单
├── backend/                      # [后端与 AI 工程师负责]
│   ├── requirements.txt
│   ├── .env.example
│   ├── app/
│   │   ├── __init__.py
│   │   ├── config.py             # 环境变量与默认值配置
│   │   ├── main.py               # FastAPI 入口、CORS、路由注册、启动种子初始化
│   │   ├── database.py           # SQLite 连接管理、建表 DDL 与迁移
│   │   ├── schemas.py            # Pydantic 请求/响应模型（严格对齐 API_CONTRACT.md）
│   │   ├── lm_client.py          # LM Studio 客户端（模型探活、快/慢思考、SSE 流、遥测统计）
│   │   ├── guardrails.py         # 化学安全硬护栏确定性规则引擎（R01-R08）
│   │   ├── vector_engine.py      # 18维标签加权 + 语义向量混合检索引擎
│   │   ├── image_utils.py        # Pillow 压缩、EXIF 修正、人脸区域高斯模糊脱敏
│   │   ├── seed_loader.py        # 幂等导入种子数据（染膏字典、24案例、3高危顾客、库存）
│   │   └── routers/
│   │       ├── health.py
│   │       ├── diagnosis.py
│   │       ├── formula.py
│   │       ├── capture.py
│   │       ├── customers.py
│   │       ├── factory.py
│   │       ├── store.py
│   │       └── telemetry.py
│   ├── seed_data/                # 结构化 JSON 种子与本地 SVG/PNG 案例示意素材
│   │   ├── dye_brands.json
│   │   ├── hair_cases.json
│   │   ├── chemical_formulas.json
│   │   ├── customers.json
│   │   └── inventory.json
│   └── tests/                    # pytest 单元测试（必测护栏红线、检索排序、契约完整性）
├── frontend/                     # [前端与交互工程师负责]
│   ├── package.json
│   ├── index.html
│   ├── vite.config.ts
│   ├── tailwind.config.ts / postcss.config.js (或 Tailwind v4 vite 插件)
│   ├── src/
│   │   ├── main.tsx
│   │   ├── App.tsx
│   │   ├── types/api.ts          # 严格对齐 API_CONTRACT.md 的 TS 类型定义
│   │   ├── services/api.ts       # 动态 BaseURL 管理 + REST + SSE 流式解析器
│   │   ├── components/           # 通用组件：电子设计单、思考流折叠面板、红黄绿预警卡、遥测抽屉、手机视口切换器、连接设置弹窗
│   │   └── pages/
│   │       ├── DiagnosisPage.tsx # 1. AI 拍照诊发与真实案例匹配（顾客端）
│   │       ├── FormulaPage.tsx   # 2. 染烫配方精算与化学安全硬护栏（发型师端）
│   │       ├── CapturePage.tsx   # 3. 无感配方采集与一人一档（语音+拍碗+7天回访）
│   │       ├── FactoryPage.tsx   # 4. AI 反哺建库清洗工厂（照骗鉴定+18维打标）
│   │       └── StoreTelemetryPage.tsx # 5. 店长供应链看板 & LM Studio 实时遥测台
│   └── public/
└── scripts/                      # 启动脚本、批量建库与 LM Studio 真机压测脚本
    ├── start-backend.ps1
    ├── start-frontend.ps1
    ├── batch_factory_ingest.py   # 批量 AI 去照骗清洗、18维打标、20%抽检导出与 Nomic 向量回填
    └── benchmark_lmstudio.py     # LM Studio 真机实测压测与报告 4.2 节 Markdown 报表生成
```

---

## 4. 关键工程约束（红线）

1. **禁止假数据冒充模型输出**：
   - 当 LM Studio 已加载模型时，必须真实调用 `http://127.0.0.1:1234/v1/chat/completions` 并记录真实 `ttft_ms`、`tokens_per_sec`、`prompt_tokens`、`completion_tokens`。
   - 当 LM Studio 未加载模型或连接失败时，**绝不可静默伪造模型结果**；API 必须显式返回 `lm_mode: "rule_fallback"` + `warning` 提示加载模型（或明确返回 `503` 并在前端弹出“一键查看加载命令：`lms load qwen/qwen3.8-27b`”引导）。在安全护栏、三库检索、档案管理等纯本地能力上，即使模型未加载也应保持完全可用！
2. **严格遵守接口契约**：
   - 任何字段增删或路径修改，必须先向总架构师提出并更新 `docs/API_CONTRACT.md`，禁止前后端各自私造字段。
3. **隐私脱敏落实到代码**：
   - `privacy_mode="ephemeral"`（阅后即焚）时，上传的图片**严禁写入磁盘**，仅在内存完成压缩并推理；
   - `privacy_mode="mosaic"`（打码存档）时，对人脸眼部/面部中心区域做不可逆马赛克/高斯模糊后再处理。
4. **县域门店可用性红线（前端必守）**：
   - 核心交互按钮高度 ≥ `48px`（湿手/戴手套易点）；
   - 拒绝多栏密集 ERP 表格和超过 3 个必填手打输入框；
   - 桌面大屏提供“平板工作台 + 右侧可收起遥测抽屉”，顶部提供“PC 平板视图 / 手机 390px 预览视图”一键切换，确保阶段 2 零重构打包 Capacitor Android APK。

---

## 5. 分阶段交付节奏

- **阶段 0（后端优先完成，目标：可独立跑通 pytest 与 Swagger）**：数据库初始化 + 种子库（Top-5 染膏、24 条全脸型案例、3 高危档案、库存）+ 化学安全护栏 R01–R08 + LM Studio 探活与动态思考客户端。
- **阶段 1（前后端联调验收，核心交付）**：5 大业务页面全部打通真实 API 与 SSE 思考流 + 实时遥测台 CSV 导出 + 课程答辩演示脚本。
- **阶段 2（Web 验收后再启动）**：Capacitor 封装 Android `.apk`、原生相机/麦克风接入与局域网/ADB 真机联调。
