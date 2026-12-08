<div align="center">
  <img src="frontend/public/logo-icon.png" alt="发智通 HairDB-AI Logo" width="88" />
  <h1>发智通 HairDB-AI</h1>
  <p><strong>基于本地开源多模态大模型（Qwen4-35B-A3B / Qwen3.8-27B）的中国下沉市场美发多模态数据库与化学安全智能平台</strong></p>
  <p>
    <img src="https://img.shields.io/badge/Model-Qwen4--35B--A3B%20%7C%20Qwen3.8--27B-9A6338?style=flat-square" alt="Model" />
    <img src="https://img.shields.io/badge/Runtime-LM%20Studio%20%2B%20Nomic%20Embed-2F6B4F?style=flat-square" alt="LM Studio" />
    <img src="https://img.shields.io/badge/Backend-FastAPI%20%2B%20SQLite%20(PG--aligned)-181512?style=flat-square" alt="Backend" />
    <img src="https://img.shields.io/badge/Frontend-React%2019%20%2B%20TypeScript%20%2B%20Tailwind%20v4-B45309?style=flat-square" alt="Frontend" />
    <img src="https://img.shields.io/badge/Pytest-65%2F65%20Passed-15803D?style=flat-square" alt="Tests" />
  </p>
</div>

---

## 一、项目简介

**发智通 HairDB-AI** 面向中国超过 **200 万家**高度分散的三四线及县域中小美发门店，直击传统门店**“网红滤镜照骗沟通翻车、染烫药水凭手感盲调引发爆顶断发与 20%–40% 浪费、脏手无法操作传统收银 ERP 录配方、核心技师离职即带走熟客档案”**四大行业顽疾。

平台依托 **LM Studio 本地开源多模态大模型（`Qwen4-35B-A3B` 稀疏 MoE / `Qwen3.8-27B`）** + **确定性化学安全前后双护栏（R01–R08）** + **三库融合去滤镜多模态数据库**，以**门店零专用硬件采购**的极低门槛打通从“素颜面诊开单”到“配膏护栏、语音无感归档、代理商协同补货与门店显性 ROI 算账”的完整业务闭环，并配套**高定超模逐帧环绕与染膏剂量实时上色交互展示台**。

---

## 二、核心特性与技术创新

- **开源多模态底座与算力记忆解耦**：原生优先识别路由 `Qwen4-35B-A3B`（35B 总参 / ~3B 稀疏激活 + SSD 外挂词元记忆 + 混合线性注意力），无缝兼容 `Qwen3.8-27B`、`Qwen3-VL-4B` 与 `nomic-embed-text-v1.5`；支持按场景风险动态路由 `low`（快答）与 `high / xhigh`（SSE 实时 `<think>` 慢思考化学推导流）。
- **R01–R08 前后双重确定性化学安全硬护栏**：绝不把顾客头发安全寄托在大模型自觉上。调用前预检毫秒级（`0.8 ms`）阻断黑油史提浅（R02）、头皮过敏（R01）、打蜡热烫（R03）、4 级重损再漂（R04）与 12% 过浓双氧（R05），生成后二次校验克重 JSON 杜绝超标幻觉，并持久化写入 `guardrail_audit_logs` 审计表。
- **三库融合美发多模态数据库（8 张对齐 PostgreSQL 的核心表）**：
  - **L1 品牌染膏标准字典**：内置施华蔻、欧莱雅、威娜、菲灵、温雅 **Top-5 下沉主流品牌** 33 款色号字典与 12 套标准分段配方；
  - **L2 18 维去滤镜素颜案例库**：涵盖脸型骨相、发质受损度、居家打理难度（1–5 级）、自然吹干还原度（1–5 分）与县域价格带，采用 **SQL 硬过滤 + 75% 结构化特征加权 + 25% Nomic 语义余弦相似度**混合检索（离线零依赖自动降级）；
  - **L3 脏手 5 秒无感建档与清洗工厂**：支持中文语音口述 + 拍调色碗电子秤自动提取色号克重归入顾客“一人一档”，自动生成 7 天回访与 45 天补根提醒；配套 AI 清洗工厂（`retouch_risk_score >= 0.7` 自动熔断高 P 照骗，提速 `4.6×`）。
- **代码级生物隐私保护**：支持 `ephemeral`（纯内存 Pillow 压缩与推理、阅后即焚零临时文件落盘）与 `mosaic`（眼部及面部核心区不可逆高斯模糊打码）。
- **“赋能而非对抗区域代理商”下沉商业闭环**：摒弃向夫妻店推销万元硬件盒的不切实际方案；由区域染膏代理商作为免费数字化技术福利随货铺店，低库存一键向原代理商协同补货（100% 保留线下赊账账期），并通过首页**门店月度真实 ROI 算账板**（对标北美 Vish 降耗模型）驱动高粘性续费。

---

## 三、系统架构全景

```text
[五大门店响应式工作台 (:5173, PC平板 / 390px手持端)]    [超模逐帧环绕与实时染膏上色展示台 (:5175)]
                          │  REST / SSE 流式通信 (支持局域网手机动态配置 BaseURL)
                          ▼
[FastAPI 业务、隐私与化学安全中台 (0.0.0.0:8000 · 17 个标准端点)]
  ├── image_utils.py      内存级等比压缩 (≤1024px) + EXIF 纠偏 + ephemeral零落盘 / mosaic人脸脱敏
  ├── guardrails.py       R01–R08 前置预检 + 后置复检确定性安全引擎 + guardrail_audit_logs 持久化审计
  ├── vector_engine.py    SQL 硬过滤 ➔ 75% 18维结构化加权 + 25% Nomic 语义向量余弦混合重排
  ├── lm_client.py        LM Studio 多模型自动发现、low/xhigh 思考预算路由、碎片化 <think> 实时流切分
  └── database.py         SQLite 8表三库底座 (1:1 对齐 PostgreSQL DDL) + 幂等冷启动种子装载
                          │  OpenAI 兼容接口 (http://127.0.0.1:1234/v1)
                          ▼
[LM Studio 本地推理引擎]
  └── qwen4-35b-a3b (主力 MoE) | qwen/qwen3.8-27b | qwen/qwen3-vl-4b | nomic-embed-text-v1.5
```

---

## 四、真机六大场景实测基准（AMD Radeon 8060S + 64GB 统一内存）

> 实测脚本：`scripts/benchmark_lmstudio.py` | 上下文收敛调优：`-c 8192` | 完整报告见 [`docs/BENCHMARK_REPORT.md`](docs/BENCHMARK_REPORT.md)

| 实测核心场景 | 模式 / 思考档位 | 首字延迟 TTFT | 总耗时 | 生成吞吐 | Tokens (入/出) | 实测校验结果 |
| :--- | :---: | ---: | ---: | ---: | :---: | :--- |
| 染烫配方精算（冷启动首轮） | `live_text` / `low` | 93,749 ms | 179.2 s | **13.29 tok/s** | 539 / 1,136 | 后检 `GREEN`，合法步骤 1 条 |
| 染烫配方精算（热态深度思考） | `live_text` / `high` | **5,525 ms** | 98.2 s | **14.47 tok/s** | 548 / 1,342 | 后检 `GREEN`，输出 **2,816 字**思考链 |
| 高危红牌预检拦截（张姐黑油史 R02） | `guardrail` | **0 ms** | **0.8 ms** | **0 模型调用** | 0 / 0 | **0.8ms 强制阻断 `RED`**，步骤=0 |
| 语音口述配方无感结构化提取 | `live_text` / `low` | **4,966 ms** | **18.5 s** | **19.16 tok/s** | 495 / 260 | 精准提取 3 项材料克重 + 实收 **¥198** |
| 多模态拍照诊发 + 三库混合检索 | `live_vlm` / `low` | 11,589 ms | **38.0 s** | **15.14 tok/s** | 1,366 / 401 | 18 维 JSON 一次过检，首选 **77.1 分** |
| 建库工厂照骗鉴定 + 18 维打标 | `live_vlm` / `low` | 13,306 ms | 79.1 s | **13.54 tok/s** | 1,695 / 889 | 判定 `PASS`，较人工（360s/条）**提速 4.6×** |

---

## 五、快速启动指南

### 方式一：Windows 双击一键全栈启动（推荐演示使用）
直接双击仓库根目录下的 **`一键启动Demo.bat`**（或在 PowerShell 执行以下命令），将自动探活 LM Studio 并同时拉起后端、门店五大工作台与超模环绕上色展示台：

```powershell
.\scripts\start-all-demo.ps1 -OpenBrowser
```

- **门店实际运行业务系统 Demo**：`http://localhost:5173`
- **超模逐帧环绕与实时染膏上色展示台**：`http://localhost:5175`
- **FastAPI OpenAPI 交互文档**：`http://127.0.0.1:8000/docs`

*(注：即便未启动 LM Studio，系统亦支持通过本地确定性化学护栏与三库规则引擎 100% 离线防白屏演示。)*

### 方式二：接入 LM Studio 开启本地大模型实时推理
1. 打开 **LM Studio** 并开启 Local Server（默认监听 `http://127.0.0.1:1234/v1`，建议将 Context Length 设为 `8192`）：
   ```powershell
   lms load qwen4-35b-a3b
   # 或加载稠密基线 / 轻量视觉 / 语义向量模型：
   # lms load qwen/qwen3.8-27b
   # lms load qwen/qwen3-vl-4b
   # lms load text-embedding-nomic-embed-text-v1.5
   ```
2. 分别启动各服务（可选）：
   ```powershell
   .\scripts\start-backend.ps1       # 启动 FastAPI 中台 (:8000)
   .\scripts\start-frontend.ps1      # 启动门店业务工作台 (:5173)
   .\scripts\start-presentation.ps1  # 启动超模上色展示台 (:5175)
   ```

### 运行全量自动化测试与建库/压测工具
```powershell
# 1. 运行后端 65 项 Pytest 自动化测试（护栏红线、DDL一致性、内存零落盘、混合检索、多模型路由）
cd backend
.\.venv\Scripts\python.exe -m pytest -q

# 2. 批量扫描图片目录：高P照骗过滤 + 18维自动打标 + 20%人工抽检 CSV 导出
.\backend\.venv\Scripts\python.exe scripts\batch_factory_ingest.py --input-dir path\to\photos --source open_dataset

# 3. 运行 LM Studio 真机 6 场景自动化基准测试并生成 Markdown 报表
.\backend\.venv\Scripts\python.exe scripts\benchmark_lmstudio.py
```

---

## 六、仓库目录与核心文档导航

```text
HairDB-AI/
├── 一键启动Demo.bat                 # Windows 双击一键启动全栈业务台 + 超模展示台
├── backend/                        # FastAPI 后端、SQLite 三库、R01–R08 硬护栏、种子数据与 65 项单测
├── frontend/                       # React 19 + TS + Tailwind v4 五大门店业务工作台（含跨页流转与发束显色仿真）
├── presentation/
│   ├── 3d-showcase/                # 超模逐帧环绕与染膏剂量实时上色交互展示台（离线序列帧 + WebGL）
│   ├── 发智通_HairDB-AI_结课演示报告.pptx # 原生可编辑结课演示 PPTX（含演讲备注与平滑切换动效）
│   └── 超模环绕上色_Flow动画备份.mp4      # 超模环绕渐进上色高清备份视频
├── scripts/                        # 一键启停、批量 AI 去照骗建库与 LM Studio 自动化压测脚本
└── docs/                           # 架构、数据规范、市场调研与课程报告完整真相源
    ├── 发智通_HairDB-AI_期末项目分析报告.md # 课程考核完整书面项目分析报告正文
    ├── ARCHITECTURE.md             # 系统总体架构与工程红线规范
    ├── DATABASE_AND_RULES.md       # 8 张核心表 DDL、18 维标签字典、Top-5 染膏库与 R01–R08 硬规则
    ├── API_CONTRACT.md             # 17 个 REST & SSE 流式接口契约
    ├── MARKET_RESEARCH_AND_STRATEGY.md # 国内外标杆模式对标、死亡案例复盘与下沉渠道赋能策略
    ├── BENCHMARK_REPORT.md         # 真机 6 场景 TTFT / 吞吐率 / Token 实测报告
    └── PPT_HANDOFF_SPEC.md         # 演示文稿设计与逐页内容规范
```
