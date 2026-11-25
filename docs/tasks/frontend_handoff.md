你好！业主已正式批复方案并下令立即开工，请作为「前端与交互工程师」正式接手 **发智通 HairDB-AI（阶段 1 响应式 Web Demo，面向阶段 2 Capacitor Android App 零重构演进）** 的开发与自测工作。

## 1. 工作目录与必读规范（唯一真相源）

项目根目录已创建：`C:\Users\ASUS\orca\projects\hairdb-ai`（业主已授权在此独立新项目目录创建和编写代码，不涉及任何外部 GitHub/Slack/Linear 操作）。

请先完整阅读以下 3 份架构师定稿文档，**严格按 `API_CONTRACT.md` 对接全部字段与 SSE 事件协议，禁止私造字段**：
1. `C:\Users\ASUS\orca\projects\hairdb-ai\docs\ARCHITECTURE.md`
2. `C:\Users\ASUS\orca\projects\hairdb-ai\docs\DATABASE_AND_RULES.md`
3. `C:\Users\ASUS\orca\projects\hairdb-ai\docs\API_CONTRACT.md`

## 2. 技术栈明确（按业主批准的 `implementation_plan.md` 执行）

- **前端栈**：**React 19 + TypeScript + Vite + Tailwind CSS + Lucide Icons**（本机 Node `v24.18.0` 已就绪）。
- **设计初衷**：阶段 1 交付高质感桌面/平板 Web 工作台（内置「PC 平板模式 / 手机 390px 预览模式」一键切换），阶段 2 直接用 Capacitor 封装 Android `.apk`，无需重写代码。
- **县域门店美学与交互红线**：
  - 视觉气质：温暖、干净、高级的现代沙龙工作台（浅米白/暖灰底色 + 炭黑排版 + 琥珀铜/鼠尾草绿点缀 + 清晰红/黄/绿安全警报语义色），拒绝廉价网游霓虹渐变和反人性密集 ERP 表单。
  - **大按钮、少打字、湿手/戴手套易操作**：核心操作按钮高度 ≥ `48px`，优先点选标签/滑块/快捷演示预设按钮。
  - **动态 BaseURL 配置弹窗**：顶部状态栏显示后端 & LM Studio 实时连接状态（已加载模型名或“未加载模型提示与一键复制 `lms load qwen/qwen3.8-27b` 命令”），支持在弹窗里修改后端地址（保存到 `localStorage["hairdb_api_base_url"]` 并支持一键测速），为阶段 2 手机局域网联调铺路。

## 3. 你的核心交付范围（全部位于 `frontend/` 与 `scripts/start-frontend.ps1`）

1. **工作台壳层与全局组件**：
   - 左侧/底部响应式导航（桌面侧栏、移动端底部 Tab 栏），覆盖 5 大核心业务页面；
   - 顶部栏：LM Studio 实时状态胶囊、**PC 平板 / 手机视口切换器**、连接设置弹窗按钮、右侧 **LM Studio 实时遥测抽屉**开关（实时刷新最近推理的 TTFT、tok/s、Token 与省钱对比）；
   - `src/services/api.ts`：统一封装 REST 与 `fetch` SSE 流式解析器（完整处理 `guardrail`、`thinking`、`content`、`result`、`telemetry`、`error`、`done` 事件）。
2. **页面 1：AI 拍照诊发与真实案例匹配（`DiagnosisPage.tsx`）**：
   - 支持拖拽/拍照上传正面照（及无图快速选特征演示），显眼的 **“隐私保护开关：阅后即焚 / 面部打码”**；
   - 大按钮勾选：性别、**居家打理时间（1–5 级，默认 2 级）**、县域价格带、口语需求快捷标签（如“显脸小”“不想漂”“细软塌求蓬松”）；
   - 展示：18 维脸型发质诊断摘要 + **Top-3 去滤镜真实案例对比卡**（突出“自然干还原度 5/5”与“打理难度”）+ **《透明电子设计单》**（含避坑清单、居家打理指南、透明价格区间）。
3. **页面 2：染烫配方精算与化学安全硬护栏（`FormulaPage.tsx`）**：
   - 顶部支持**一键加载高危演示顾客**（如从 `/api/customers` 选择“黑油史张姐 / 漂发2次小林 / 过敏史王阿姨 / 绿牌李同学”自动回填风险史），快速演示防翻车拦截！
   - 表单变更自动调用 `POST /api/formula/validate`，实时展示 **红 / 黄 / 绿安全护栏预警卡**（明确显示触发规则 ID 如 R02、拦截原因与必须动作）；
   - 点击“深度思考精算配方”调用 SSE `POST /api/formula/calculate`，前端提供 **可折叠的 `<think>` 实时推理过程流面板** + 清晰的分段配比卡片（色号/克重/双氧奶/停留时间/单次药水成本）+ 后检状态徽章。
4. **页面 3：无感配方采集与一人一档（`CapturePage.tsx`）**：
   - **反人性录入破局**：大按钮“按住说话”（接入浏览器原生 Web Speech API `zh-CN`，同时提供一键填入典型理发师口语示例按钮，防止无麦克风环境卡壳）+ “随手拍调配碗/染膏管”；
   - 调用 `POST /api/capture/parse` 自动展示提取出的结构化 JSON 配方、**7 天居家打理回访卡**与 **45 天补根提醒**；
   - 同页/标签切换展示 **顾客一人一档列表与时间轴**，支持模拟顾客点击 **“7 天后居家打理 1–5 星一键反馈”**（调用 `/api/customers/{uid}/feedback`）实时刷新闭环数据。
5. **页面 4：AI 反哺建库清洗工厂（`FactoryPage.tsx`）**：
   - 拖入/选择图片调用 `POST /api/factory/analyze-sample`，直观展示 **“美颜照骗失真度仪表盘”**（重度 P 图红色拦截警告 vs 素颜真实绿牌通过）、可点选微调的 **18 维结构化标签面板**、以及 **“AI 耗时 vs 人工 360 秒效率提升倍数”** 卡片；
   - 点击“人工复核一键入库”调用 `POST /api/factory/approve`，入库成功后提示总案例数 +1 且立即可在页面 1 诊发中被检索到。
6. **页面 5：店长供应链看板 & LM Studio 实时遥测台（`StoreTelemetryPage.tsx`）**：
   - 上半区（店长经营 & 供应链）：门店档案核心 KPI、低库存红牌预警列表、**“一键集采补货”**按钮（展示传统代理价 vs 平台集采价、门店省钱金额、平台 6% 分润模拟）；
   - 下半区（课程答辩第 4.2 节实测台）：汇总统计卡（平均 TTFT、平均 tok/s、单店月算力摊销对比闭源 API 节省比例）、调用明细表 + **“一键导出实测 CSV”**按钮（下载 `/api/telemetry/export.csv`）。

## 4. 构建验证与完成后汇报

请仅修改 `frontend/` 和 `scripts/start-frontend.ps1`（不要改动 `backend/` 和 `docs/`）。完成后务必执行：
- `npm run build`（TypeScript + Vite 生产构建 0 报错）
- 启动前端确认页面可正常渲染，且在后端未启动或 LM Studio 未加载模型时也能优雅降级展示清晰状态引导（不白屏）。

完成后，通过以下命令向我（总架构师）汇报构建结果与自测结论：
`orca orchestration send --to "bot:美发行业项目" --type status --subject "前端阶段1开发完成汇报" --body "<你的完成摘要与构建验证结果>"`
