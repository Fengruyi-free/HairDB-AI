export interface ActMeta {
  id: string;
  index: string;
  label: string;
  shortLabel: string;
  cameraAngleDeg: number;
  cameraElevation: number;
  cameraDistance: number;
  sequenceProgress: number;
  dyeTargetProgress: number;
  scanRingOpacity: number;
  stageCaption: string;
}

export const PRESENTATION_ACTS: ActMeta[] = [
  {
    id: 'act-01',
    index: '01',
    label: '项目总览 · 发智通 HairDB-AI',
    shortLabel: '封面总览',
    cameraAngleDeg: 0,
    cameraElevation: 0.08,
    cameraDistance: 3.15,
    sequenceProgress: 0.0,
    dyeTargetProgress: 0.0,
    scanRingOpacity: 0.0,
    stageCaption: '000° 正脸基准态 · 100% 原生自然亮黑发',
  },
  {
    id: 'act-02',
    index: '02',
    label: '市场调研 I · 4500亿大盘与下沉蓝海',
    shortLabel: '大盘痛点',
    cameraAngleDeg: 18,
    cameraElevation: 0.12,
    cameraDistance: 3.05,
    sequenceProgress: 0.16,
    dyeTargetProgress: 0.18,
    scanRingOpacity: 0.15,
    stageCaption: '018° 转头启动 · 发尾底端初现复古车厘子酒红',
  },
  {
    id: 'act-03',
    index: '03',
    label: '市场调研 II · 国内外标杆与死亡复盘',
    shortLabel: '标杆复盘',
    cameraAngleDeg: 32,
    cameraElevation: 0.1,
    cameraDistance: 3.0,
    sequenceProgress: 0.32,
    dyeTargetProgress: 0.38,
    scanRingOpacity: 0.0,
    stageCaption: '032° 侧转飘发 · 酒红色素由发尾向上蔓延',
  },
  {
    id: 'act-04',
    index: '04',
    label: '市场调研 III · 下沉渠道赋能商业闭环',
    shortLabel: '商业闭环',
    cameraAngleDeg: 42,
    cameraElevation: 0.16,
    cameraDistance: 3.12,
    sequenceProgress: 0.48,
    dyeTargetProgress: 0.52,
    scanRingOpacity: 0.0,
    stageCaption: '042° 三分之四侧颜 · 下半段发丝完成酒红高对比渐变',
  },
  {
    id: 'act-05',
    index: '05',
    label: '为什么选择本地开源 AI · Qwen4-35B-A3B 架构',
    shortLabel: 'Qwen4架构',
    cameraAngleDeg: 62,
    cameraElevation: 0.14,
    cameraDistance: 2.95,
    sequenceProgress: 0.64,
    dyeTargetProgress: 0.74,
    scanRingOpacity: 0.45,
    stageCaption: '062° 持续转头 · 酒红色素越过发中向发顶推进',
  },
  {
    id: 'act-06',
    index: '06',
    label: '染膏剂量实时上色 & R01–R08 化学安全护栏',
    shortLabel: '染膏上色',
    cameraAngleDeg: 80,
    cameraElevation: 0.06,
    cameraDistance: 2.82,
    sequenceProgress: 0.82,
    dyeTargetProgress: 1.0,
    scanRingOpacity: 0.35,
    stageCaption: '080° 侧颜高潮 · 由下至上全头完成威娜 66/46 车厘子酒红',
  },
  {
    id: 'act-07',
    index: '07',
    label: '核心护城河 · 三库融合 SSD 外挂知识库',
    shortLabel: 'SSD知识库',
    cameraAngleDeg: 82,
    cameraElevation: 0.12,
    cameraDistance: 3.02,
    sequenceProgress: 0.89,
    dyeTargetProgress: 1.0,
    scanRingOpacity: 0.2,
    stageCaption: '复古酒红光泽层次 · 18维标签 + SSD 外挂文档检索',
  },
  {
    id: 'act-08',
    index: '08',
    label: '全栈工程技能 & AMD 8060S 真机实测数据',
    shortLabel: '技能与实测',
    cameraAngleDeg: 80,
    cameraElevation: 0.09,
    cameraDistance: 3.05,
    sequenceProgress: 0.95,
    dyeTargetProgress: 1.0,
    scanRingOpacity: 0.1,
    stageCaption: '自然光酒红质感 · 56项全绿测试 + 6场景真机基线',
  },
  {
    id: 'act-09',
    index: '09',
    label: '结语 · 技术与商业的结合之美',
    shortLabel: '总结展望',
    cameraAngleDeg: 78,
    cameraElevation: 0.07,
    cameraDistance: 3.12,
    sequenceProgress: 1.0,
    dyeTargetProgress: 1.0,
    scanRingOpacity: 0.0,
    stageCaption: '序列帧终章定格 · 由下至上全头复古车厘子酒红交付',
  },
];

export const MARKET_KPIS = [
  {
    value: '4,500亿+',
    label: '中国美容美发市场规模',
    detail: '2025年突破 4,500 亿元，CAGR 6%–8%，强刚需抗周期（艾媒咨询）',
  },
  {
    value: '200万+',
    label: '全国线下美发门店',
    detail: '注册企业超 84 万家，极度分散，90%+ 为小微单店与夫妻店',
  },
  {
    value: '74.4%',
    label: '消费者信发型师而非门店',
    detail: '71% 年轻客愿为审美稳定发型师跨区通勤（美团 × 后浪研究所）',
  },
  {
    value: '40%',
    label: '染烫核心毛利收入占比',
    detail: '男性美发逼近 30%，超 2.5 亿脱发人群推动头皮养护高速增长',
  },
];

export const BENCHMARK_MODELS = [
  {
    region: '北美 / 英国',
    name: 'Vish & SalonScale',
    model: '染发配方云库 + 百元蓝牙称重 SaaS',
    metric: '染膏浪费减少 80%+，染发营收提升 10%–15%',
    takeaway: '切高毛利染烫与耗材止损；工具必须先让发型师省事（云端配方防忘），再帮老板省钱。',
    verdict: '核心对标',
  },
  {
    region: '英国 / 全球',
    name: 'Fresha（估值超 10 亿美元）',
    model: 'PLG 免费基础软件 + 交易/金融/AI 后端变现',
    metric: '零年费阻力铺开全球 13 万+ 活跃美业商户',
    takeaway: '极度分散的小微门店不能靠卖高价基础软件年费赚钱，必须极低门槛铺量。',
    verdict: '获客铁律',
  },
  {
    region: '中国本土',
    name: '优剪 U-Trim',
    model: '去预付卡 + 全透明定价 + 内部数字化 SOP',
    metric: '摆脱大额办卡信任危机，坪效人效达传统门店数倍',
    takeaway: '明码标价的《电子设计单》是下沉市场替代强推办卡、重建信任的最强抓手。',
    verdict: '体验标杆',
  },
  {
    region: '中国本土',
    name: '博卡 Boka & 美团丽人',
    model: '传统店务 SaaS 年费 / 本地生活公域团购抽佣',
    metric: '纯店务 SaaS 下沉续费率承压；9.9元团购客难沉淀私域',
    takeaway: '不能帮门店肉眼可见增收止损的软件次年必弃用，必须用 ROI 算账板锁死续费。',
    verdict: '现实警醒',
  },
];

export const FAILURE_POSTMORTEMS = [
  {
    tag: '死局一',
    title: '纯 C 端“AI 试发型小程序”',
    whyFailed: '剪发 2–3 个月才一次（极低频），获客成本远超 LTV；AI 换脸生图脱离真实头骨发质，剪不出来反遭线下理发师抵制。',
    ourFix: '拒绝 AI 生图照骗！用 Qwen4-35B-A3B 视觉分析真实骨相发质，从数据库匹配标注居家打理难度的可落地真人案例。',
  },
  {
    tag: '死局二',
    title: '绕过代理商的“线上染膏 B2B 直供”',
    whyFailed: '国际大牌严控渠道窜货；县域小店高度依赖本地代理商 2–3 个月赊账账期、送货上门与人情返点，软件硬刚必遭封杀。',
    ourFix: '赋能而非对抗渠道！把 HairDB-AI 做成区域代理商随货送给合作门店的数字化技术福利，一键协同补货保留原赊账账期。',
  },
];

export const LOCAL_AI_ADVANTAGES = [
  {
    title: '人脸与门店隐私零出境',
    metric: '100% 内存阅后即焚',
    desc: '素颜正面照与头皮微距图属高度敏感生物信息。本地开源部署在内存完成 Pillow 压缩与推理（ephemeral 模式零落盘），彻底规避公有云闭源接口隐私合规风险。',
  },
  {
    title: 'MoE 轻量激活降本 85%+',
    metric: '¥25–33 / 店 / 月',
    desc: 'Apache 2.0 免费商用。Qwen4-35B-A3B 每次仅激活 ~3B 参数，平台集中托管 2 张 48GB GPU 即可高并发承载 150–200 家县域门店，远低于闭源多模态 API（¥400–700/店/月）。',
  },
  {
    title: '从千问 3.6 跃迁千问 4 + SSD 外挂记忆',
    metric: '算力显存解耦',
    desc: '项目原基于 Qwen3.6-35B 开发，现升级最新开源 Qwen4-35B-A3B：将 20.5B N-gram 词元记忆表与美发全量工艺文档驻留高速 SSD 按需检索，用极小激活参数跑海量行业记忆。',
  },
];

export const QWEN38_MECHANISMS = [
  {
    label: '稀疏混合专家路由（MoE）',
    value: '35B 总参 / ~3B 激活',
    note: '每层 256 个专家动态选 Top-8 激活，兼具 35B+ 大模型多模态智商与 3B 小模型级极速本地推理开销。',
  },
  {
    label: 'N-gram (Engram) 外挂知识记忆',
    value: '20.5B 驻留 SSD',
    note: '词元记忆表与美发全量染膏色号文档直接存放在 NVMe SSD 按需稀疏检索调用，显存占用直降 30%+。',
  },
  {
    label: '40层混合注意力 + 超长上下文',
    value: '3×GDN + 1×QSA (1M)',
    note: '10 × (3×Gated DeltaNet + 1×QSA 稀疏注意力)，原生支持 1M 上下文，完整记忆老客多年黑油与过敏禁忌。',
  },
  {
    label: '原生视觉 + 动态思考预算',
    value: 'Native VLM · low/xhigh',
    note: '单模型看图直出 18 维 JSON；日常语音记账走 low 快答，复杂多段受损漂染切换 xhigh 输出深度推理链。',
  },
];

export const TECH_STACK_MATRIX = [
  {
    layer: '开源推理与外挂记忆层',
    stack: 'LM Studio / OpenAI 协议 + Qwen4-35B-A3B (MoE ~3B 激活 + SSD N-gram) + Nomic Embed v1.5',
    detail: '由前期 Qwen3.6-35B 无缝升级至 Qwen4-35B-A3B；结合驻留 SSD 的美发文档知识库检索与稳健 JSON 容错提取。',
  },
  {
    layer: '数据与检索引擎',
    stack: 'SQLite (1:1 对齐 PostgreSQL DDL) + 18维加权 + Nomic 语义混合检索',
    detail: '8 张核心业务表（含持久化 guardrail_audit_logs）；SQL 硬过滤后按 75% 结构化特征 + 25% 语义余弦融合重排。',
  },
  {
    layer: '后端与安全中台',
    stack: 'Python 3.11 + FastAPI + Pydantic v2 + Pillow + SSE Streaming',
    detail: '17 个 REST/SSE 接口；R01–R08 确定性前后双重化学护栏（0.8ms 阻断黑油/过敏/过浓双氧）；内存级人脸马赛克脱敏。',
  },
  {
    layer: '前端与序列帧交互台',
    stack: 'React 19 + TypeScript + Vite + Tailwind v4 + Canvas 序列帧引擎 + Pytest (56/56)',
    detail: '5 大零硬件门店工作台 + 高定超模逐帧滚动环绕与实时染膏上色演示台；配套批量清洗与 6 场景压测脚本。',
  },
];

export const REAL_BENCHMARK_ROWS = [
  {
    scenario: '染烫配方精算（冷启动首轮 low）',
    mode: 'live_text',
    ttft: '93,749 ms',
    total: '179.2 s',
    tps: 13.29,
    tokens: '539 / 1,136',
    result: '后检 GREEN · 合法步骤 1 条',
  },
  {
    scenario: '染烫配方精算（热态高思考 xhigh）',
    mode: 'live_text',
    ttft: '5,525 ms',
    total: '98.2 s',
    tps: 14.47,
    tokens: '548 / 1,342',
    result: '后检 GREEN · 真实思考流 2,816 字',
  },
  {
    scenario: '高危红牌预检拦截（张姐黑油史 R02）',
    mode: 'guardrail',
    ttft: '0 ms',
    total: '0.8 ms',
    tps: 0,
    tokens: '0 / 0',
    result: '确定性拦截 RED · 0 模型调用',
  },
  {
    scenario: '语音口述配方无感结构化提取',
    mode: 'live_text',
    ttft: '4,966 ms',
    total: '18.5 s',
    tps: 19.16,
    tokens: '495 / 260',
    result: '精准提取 3 项材料 + ¥198',
  },
  {
    scenario: '多模态拍照诊发 + 混合检索',
    mode: 'live_vlm',
    ttft: '11,589 ms',
    total: '38.0 s',
    tps: 15.14,
    tokens: '1,366 / 401',
    result: '18维 JSON 一次过检 · 首选 77.1分',
  },
  {
    scenario: '建库工厂照骗鉴定 + 18维自动打标',
    mode: 'live_vlm',
    ttft: '13,306 ms',
    total: '79.1 s',
    tps: 13.54,
    tokens: '1,695 / 889',
    result: '判定 PASS · 较人工提速 4.6×',
  },
];
