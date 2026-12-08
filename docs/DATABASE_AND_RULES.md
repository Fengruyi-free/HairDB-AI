# 发智通 HairDB-AI — 多模态数据库 Schema、18维标签体系、Top-5染膏字典与化学安全硬规则

> **定位**：本项目最具技术护城河的核心规范文档。后端 `database.py`、`guardrails.py`、`seed_loader.py` 及前端枚举字典必须与本文档 **100% 字段级一致**。

---

## 一、18 维脸型与发质结构化标签体系（权威字典）

所有发型案例（`hair_cases`）、AI 拍照诊发结果、以及 AI 建库工厂自动打标结果，统一使用以下 **18 维标准字段**（分 4 组：脸型骨相 5 维 + 发质基础 5 维 + 造型工艺 4 维 + 下沉市场落地约束 4 维）：

| 序号 | 英文键名 | 中文名 | 类型 / 枚举值（严格英文 code，前端映射中文展示） |
| :--- | :--- | :--- | :--- |
| 1 | `gender` | 性别 | `female` \| `male` |
| 2 | `age_group` | 年龄段 | `18_25` \| `26_35` \| `36_45` \| `46_plus` |
| 3 | `face_shape` | 脸型 | `round`(圆脸) \| `square_round`(方圆脸) \| `long`(长脸) \| `diamond`(菱形脸) \| `oval`(鹅蛋脸) \| `heart`(心形脸) |
| 4 | `skull_crown` | 颅顶高度 | `low`(低颅顶/贴头皮) \| `medium`(适中) \| `high`(高颅顶) |
| 5 | `cheekbone_jaw` | 颧骨与下颌特征 | `wide_cheekbone`(宽颧骨/太阳穴凹陷) \| `wide_jaw`(宽下颌/国字腮) \| `short_chin`(短下巴) \| `balanced`(比例均衡) |
| 6 | `hair_volume` | 发量 | `thin`(偏少/露头皮) \| `medium`(适中) \| `thick`(浓密/易炸毛) |
| 7 | `hair_texture` | 发丝粗细硬度 | `fine_soft`(细软塌) \| `normal`(中性) \| `coarse_hard`(粗硬沙发) |
| 8 | `natural_curl` | 自然卷程度 | `straight`(直发) \| `slight_wave`(微自然卷) \| `curly_frizzy`(重度自然卷/毛躁) |
| 9 | `scalp_oiliness` | 头皮出油程度 | `oily`(易出油/一天塌) \| `normal`(中性) \| `dry`(偏干/易敏) |
| 10 | `damage_level` | 发质受损度 | 整数 `1`–`5`（1=原生健康发, 2=轻度染烫, 3=中度受损干枯, 4=重度漂染多孔, 5=极度受损一拉即断） |
| 11 | `hair_length` | 成品发长 | `short`(短发/耳上) \| `bob_clavicle`(波波/锁骨发) \| `medium_long`(中长发) \| `long`(长发) |
| 12 | `bangs_style` | 刘海/修饰设计 | `none`(无刘海/中分) \| `eight_bangs`(八字刘海) \| `air_bangs`(空气/漫画刘海) \| `side_swept`(法式侧分) \| `mens_texture`(男士纹理/微分碎盖) |
| 13 | `service_type` | 工艺类型 | `cut_only`(纯剪) \| `perm`(烫发) \| `color`(单染免漂) \| `bleach_color`(漂染潮色) \| `perm_and_color`(烫染结合) |
| 14 | `color_tone` | 色系倾向 | `natural_black`(原生黑) \| `warm_brown`(暖茶/摩卡棕) \| `cool_ash`(冷棕/青木灰) \| `red_violet`(莓果红/酒红) \| `fashion_light`(浅潮色) |
| 15 | `daily_care_level` | **居家打理难度**（核心过滤项） | 整数 `1`–`5`（1=洗完自然干不用吹, 2=随便吹干即可, 3=需简单吹刘海/抹精油, 4=需卷梳/烘罩打理, 5=需夹板造型耗时>15分钟） |
| 16 | `natural_dry_score` | 自然吹干还原度 | 整数 `1`–`5`（5=洗后自然干与刚做完一致度极高，杜绝“出门店就炸毛”） |
| 17 | `price_tier` | 县域价格带 | `economy`(经济档 30–128元) \| `standard`(中档 129–298元) \| `premium`(品质档 299–598元) |
| 18 | `filter_authenticity` | 去滤镜真实度等级 | `raw_verified`(纯素颜实拍核验) \| `light_retouch`(轻微光线优化) \| `heavy_filter_rejected`(重度美颜照骗-拦截不入推荐库) |

---

## 二、核心数据库表结构（SQLite DDL，1:1 对齐报告 PostgreSQL Schema）

> 约定：所有 JSON 字段在 SQLite 中以 `TEXT` 存储合法 JSON 字符串，在 Pydantic 层反序列化为强类型结构；时间戳统一 ISO-8601 UTC 字符串。

### 1. `hair_cases` — L2 去滤镜真实素颜案例库（附 18 维标签 + 向量）

```sql
CREATE TABLE IF NOT EXISTS hair_cases (
    case_id TEXT PRIMARY KEY,                    -- 如 "CASE-F001"
    title TEXT NOT NULL,                         -- 展示名，如 "方圆脸低颅顶·免打理锁骨层次发"
    summary TEXT NOT NULL,                       -- 面向顾客的大白话修饰逻辑
    stylist_notes TEXT NOT NULL,                 -- 面向发型师的剪烫技术要点
    -- 18 维核心字段（其中高频筛选字段显式建列，便于 SQLite 硬过滤）
    gender TEXT NOT NULL,
    age_group TEXT NOT NULL,
    face_shape TEXT NOT NULL,
    skull_crown TEXT NOT NULL,
    cheekbone_jaw TEXT NOT NULL,
    hair_volume TEXT NOT NULL,
    hair_texture TEXT NOT NULL,
    natural_curl TEXT NOT NULL,
    scalp_oiliness TEXT NOT NULL,
    damage_level INTEGER NOT NULL,
    hair_length TEXT NOT NULL,
    bangs_style TEXT NOT NULL,
    service_type TEXT NOT NULL,
    color_tone TEXT NOT NULL,
    daily_care_level INTEGER NOT NULL,
    natural_dry_score INTEGER NOT NULL,
    price_tier TEXT NOT NULL,
    filter_authenticity TEXT NOT NULL DEFAULT 'raw_verified',
    tags_18d_json TEXT NOT NULL,                 -- 完整 18 维 JSON 快照
    price_min INTEGER NOT NULL,                  -- 县域透明参考最低价（元）
    price_max INTEGER NOT NULL,                  -- 县域透明参考最高价（元）
    recommended_formula_id TEXT,                 -- 可选关联标准配方 ID
    natural_dry_img_url TEXT NOT NULL,           -- 本地静态图/SVG示意图路径
    retouch_risk_score REAL NOT NULL DEFAULT 0.1,-- AI 鉴定的美颜失真度 0.0~1.0
    source TEXT NOT NULL DEFAULT 'seed',         -- seed | school_pilot | ai_factory
    embedding_json TEXT,                         -- 可选浮点数组（语义/18维特征向量）
    is_approved INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);
```

### 2. `dye_brand_dictionary` — L1 下沉市场 Top-5 主流染膏与双氧奶标准字典

```sql
CREATE TABLE IF NOT EXISTS dye_brand_dictionary (
    code_id TEXT PRIMARY KEY,                    -- 如 "SCHWARZKOPF-6-65"
    brand_code TEXT NOT NULL,                    -- SCHWARZKOPF | LOREAL | WELLA | FIOLE | WENYA
    brand_name TEXT NOT NULL,                    -- 施华蔻 | 欧莱雅 | 威娜 | 菲灵 | 温雅(国产性价比线)
    series_name TEXT NOT NULL,                   -- 如 伊采 IGORA / 美丝雅 / 可丽丝 / 菲灵曜变 / 温雅精纯
    color_code TEXT NOT NULL,                    -- 如 "6-65", "6.35", "7/73", "0/11", "6/0"
    color_name TEXT NOT NULL,                    -- 如 "深棕金/焦糖茶棕"
    category TEXT NOT NULL,                      -- base_natural(基色) | fashion(潮色/目标色) | corrector(加强色/工具色) | bleach(漂粉) | peroxide(双氧奶)
    target_level INTEGER NOT NULL,               -- 色度 0-10（工具色填0）
    undertone TEXT NOT NULL,                     -- neutral | ash_blue | matte_green | gold_warm | copper | red_violet
    alkalinity_level INTEGER NOT NULL,           -- 碱度强度 1-5（安全护栏参考）
    default_ratio TEXT NOT NULL,                 -- 如 "1:1" 或 "1:1.5"
    grey_coverage_capable INTEGER NOT NULL,      -- 1=可盖白发, 0=不可单盖白发
    unit_cost_rmb REAL NOT NULL,                 -- 县域门店单支参考拿货价（元，用于供应链看板）
    tube_grams INTEGER NOT NULL DEFAULT 60,      -- 单支克重（g）
    notes TEXT NOT NULL DEFAULT ''
);
```

### 3. `chemical_formulas` — L1 标准染烫配方知识表

```sql
CREATE TABLE IF NOT EXISTS chemical_formulas (
    formula_id TEXT PRIMARY KEY,                 -- 如 "FORM-001"
    brand_code TEXT NOT NULL,
    title TEXT NOT NULL,                         -- 如 "免漂显白冷茶棕（3度原生黑发一步到位）"
    service_type TEXT NOT NULL,                  -- color | bleach_color | perm
    target_color_or_curl TEXT NOT NULL,
    base_level_min INTEGER NOT NULL,             -- 适用当前底色最低度 (2-10)
    base_level_max INTEGER NOT NULL,             -- 适用当前底色最高度 (2-10)
    is_multi_section INTEGER NOT NULL DEFAULT 0, -- 是否多段发专用配方
    max_safe_damage_level INTEGER NOT NULL,      -- 允许最高受损度 (1-5)
    max_peroxide_vol INTEGER NOT NULL,           -- 配方最高双氧奶度数 (3/6/9/12%，对应10/20/30/40 Vol，统一用百分数 3,6,9,12)
    recipe_json TEXT NOT NULL,                   -- 主色膏/辅色膏/双氧奶克重比、分段涂抹顺序、停留分钟数
    safety_ban_tags_json TEXT NOT NULL,          -- 如 ["no_black_dye_history", "no_wax_history", "no_double_bleach_hot_perm"]
    estimated_material_cost REAL NOT NULL,       -- 单次预估药水成本（元）
    notes TEXT NOT NULL DEFAULT ''
);
```

### 4. `customer_profiles` — L3 门店私域“顾客一人一档”表

```sql
CREATE TABLE IF NOT EXISTS customer_profiles (
    customer_uid TEXT PRIMARY KEY,               -- 如 "CUST-1001"
    store_id TEXT NOT NULL DEFAULT 'STORE-001',  -- 租户隔离键
    name TEXT NOT NULL,                          -- 如 "张姐（老客）"
    phone_masked TEXT NOT NULL,                  -- 脱敏手机号如 "138****6621"
    gender TEXT NOT NULL DEFAULT 'female',
    face_geometry_json TEXT NOT NULL,            -- 脱敏脸型/发质特征 JSON（不存原图）
    allergy_history TEXT NOT NULL DEFAULT '',    -- 过敏史（空字符串表示无）
    has_black_dye_history INTEGER NOT NULL DEFAULT 0,  -- 近2年是否染过黑油/植物泡泡黑
    has_wax_history INTEGER NOT NULL DEFAULT 0,        -- 近1年是否打蜡/金属盐染发
    bleach_count_last_year INTEGER NOT NULL DEFAULT 0, -- 近1年漂发次数
    current_damage_level INTEGER NOT NULL DEFAULT 2,   -- 当前发质受损度 1-5
    preference_notes TEXT NOT NULL DEFAULT '',   -- 如 "怕显老、绝对不想漂、在家只吹3分钟"
    next_visit_due_date TEXT,                    -- 预计 45 天补根/修剪提醒日 YYYY-MM-DD
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
```

### 5. `service_logs` — L3/L4 无感采集施工记录与 7 天居家打理反馈表

```sql
CREATE TABLE IF NOT EXISTS service_logs (
    log_id TEXT PRIMARY KEY,
    customer_uid TEXT NOT NULL,
    store_id TEXT NOT NULL DEFAULT 'STORE-001',
    stylist_name TEXT NOT NULL DEFAULT '主理发型师',
    service_date TEXT NOT NULL,
    raw_voice_text TEXT NOT NULL DEFAULT '',     -- 理发师口述原文
    captured_photo_mode TEXT NOT NULL DEFAULT 'none', -- none | bowl_photo | mosaic
    parsed_recipe_json TEXT NOT NULL,            -- Qwen3.8-27B 自动提取的结构化配方 JSON
    guardrail_level TEXT NOT NULL DEFAULT 'GREEN', -- GREEN | YELLOW | RED
    total_price_rmb REAL NOT NULL DEFAULT 0,
    followup_7d_due_date TEXT NOT NULL,          -- 7天回访日期
    followup_7d_score INTEGER,                   -- 1-5 顾客7天后居家打理满意度（NULL=未反馈）
    followup_7d_comment TEXT DEFAULT '',
    next_root_touchup_date TEXT NOT NULL,        -- 45天补根提醒日
    created_at TEXT NOT NULL,
    FOREIGN KEY (customer_uid) REFERENCES customer_profiles(customer_uid)
);
```

### 6. `inventory_items` — 店长供应链染膏耗材库存表

```sql
CREATE TABLE IF NOT EXISTS inventory_items (
    item_id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL DEFAULT 'STORE-001',
    code_id TEXT NOT NULL,                       -- 关联 dye_brand_dictionary.code_id
    brand_name TEXT NOT NULL,
    product_name TEXT NOT NULL,
    stock_tubes INTEGER NOT NULL,                -- 当前剩余支数
    reorder_threshold INTEGER NOT NULL DEFAULT 5,-- 补货预警阈值
    monthly_usage_tubes INTEGER NOT NULL,        -- 近30天实耗支数
    traditional_agent_price REAL NOT NULL,       -- 传统代理商拿货价（元/支）
    platform_group_price REAL NOT NULL,          -- 平台集采直供价（元/支，降12%~15%）
    platform_commission_rate REAL NOT NULL DEFAULT 0.06 -- 平台集采分润率 6%
);
```

### 7. `telemetry_logs` — 课程报告第 4.2 节实测遥测表

```sql
CREATE TABLE IF NOT EXISTS telemetry_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    endpoint TEXT NOT NULL,                      -- 如 /api/diagnosis/analyze
    task_type TEXT NOT NULL,                     -- diagnosis | formula_think | capture_parse | factory_tag
    model_name TEXT NOT NULL,                    -- 实际调用的 LM Studio 模型名或 rule_fallback
    thinking_mode TEXT NOT NULL,                 -- low | high | fallback
    ttft_ms REAL NOT NULL,                       -- 首字延迟（毫秒）
    total_ms REAL NOT NULL,                      -- 总耗时（毫秒）
    prompt_tokens INTEGER NOT NULL DEFAULT 0,
    completion_tokens INTEGER NOT NULL DEFAULT 0,
    tokens_per_sec REAL NOT NULL DEFAULT 0,
    image_count INTEGER NOT NULL DEFAULT 0,
    estimated_closed_api_cost_rmb REAL NOT NULL, -- 按闭源视觉大模型市价折算的单次费用（元）
    estimated_local_cost_rmb REAL NOT NULL,      -- 按平台自托管摊销单次费用（元）
    created_at TEXT NOT NULL
);
```

### 8. `guardrail_audit_logs` — 化学安全红/黄牌拦截持久化审计表

```sql
CREATE TABLE IF NOT EXISTS guardrail_audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    store_id TEXT NOT NULL DEFAULT 'STORE-001',
    endpoint TEXT NOT NULL,                      -- 如 /api/formula/calculate
    customer_uid TEXT,                           -- 可选脱敏顾客 ID
    brand_code TEXT NOT NULL DEFAULT '',
    service_type TEXT NOT NULL DEFAULT 'color',
    overall_level TEXT NOT NULL,                 -- YELLOW | RED
    triggered_rules_json TEXT NOT NULL,          -- 命中的规则 ID 列表 JSON
    summary_reason TEXT NOT NULL DEFAULT '',     -- 简明拦截原因（脱敏，不含敏感隐私原文）
    created_at TEXT NOT NULL
);
```

> **混合检索融合规范（`vector_engine.py`）**：
> - 先由 SQLite 对 `is_approved = 1`、`filter_authenticity != 'heavy_filter_rejected'` 及性别、预算、居家打理难度上限执行硬过滤；
> - 当本地 LM Studio 加载 `text-embedding-nomic-embed-text-v1.5` 且候选案例存在 `embedding_json`、用户输入口语需求 `customer_wish` 时，采用 **75% 18 维结构化加权相似度 + 25% Nomic 语义余弦相似度** 融合排序；
> - 当向量模型未加载或候选尚无向量时，自动无缝回退为 **100% 18 维结构化加权排序**，确保零依赖降级可用。

---

## 三、化学安全硬护栏规则表（`guardrails.py` 确定性执行，绝对不依赖大模型自觉）

> **原则**：护栏必须在调用大模型 **之前**（预检）和 **之后**（配方后检）双重触发。凡命中 `RED` 级红线，前端强制弹出红色拦截警示卡，禁止直接输出“可安全执行”结论，必须要求“局部发束测试”或“更改安全工艺”。

| 规则 ID | 严重级别 | 触发条件（确定性逻辑） | 拦截说明与安全处方要求 |
| :--- | :--- | :--- | :--- |
| **R01** | `RED` | `allergy_history` 非空（存在苯二胺/双氧奶/头皮过敏史）且涉及染烫化学操作 | **严禁直接上头皮操作**。必须先做耳后 48 小时皮肤敏感测试，或改用纯剪/无氨温和方案并全程离头皮 1cm 涂抹。 |
| **R02** | `RED` | `has_black_dye_history == True`（近 2 年染过黑油/植物泡泡黑/一洗黑）且目标色度 `target_level >= 6` 或包含漂发 | **极高花发/爆顶/改色失败风险**。黑油人工色素无法被普通双氧奶提浅，严禁直接高双氧提浅；必须先剪取隐藏发束做漂粉/褪色膏测试，优先降级为 5 度以内深茶棕或先做分段洗色评估。 |
| **R03** | `RED` | `has_wax_history == True`（近 1 年打过蜡/金属盐染发）且 `service_type` 为染发/漂染/热烫 | **色素排斥与剧烈发热断发风险**。打蜡表层封闭毛鳞片会导致染不上色或遇漂粉发热碳化，必须先做专业褪蜡测试，禁止直接漂退或高温数码烫。 |
| **R04** | `RED` | `damage_level >= 4`（重度/极度受损）且 (`bleach_count_last_year >= 2` 或请求 `bleach_color` 或 `perm_and_color`) | **极高断发/发丝棉化红线**。禁止再次使用漂粉或 12% 双氧奶，严禁同日漂染+热烫；强制阻断，建议先做蛋白还原护理 + 剪除坏死发尾，仅允许使用 3%–6% 双氧低损改色。 |
| **R05** | `RED` | 配方输出或请求使用 `12%`（40 Vol）双氧奶且 `damage_level >= 3` 或存在头皮接触 | **双氧浓度超安全上限**。受损发质禁用 12% 双氧奶（最大允许上限：受损度 3 级 ≤ 9%，受损度 4 级 ≤ 6%，受损度 5 级 ≤ 3%）。 |
| **R06** | `YELLOW` | `is_multi_section == True`（存在新生黑发发根 + 旧染发中 + 受损发尾多段色） | **多段色爆顶预警**。严禁一段式一梳到底涂抹！必须执行分段涂抹策略：先避开发根 1.5–2cm 涂中段，最后用低一度双氧涂发根，发尾单独减碱/加水稀释护色。 |
| **R07** | `YELLOW` | `grey_hair_ratio >= 30`（白发占比 ≥ 30%）但目标配方未包含基色（如 `5/0`、`6/0`） | **白发遮盖不足预警**。纯潮色无法遮盖高比例白发，必须按白发比例混入 30%–50% 同度或深一度基色（如 `6/0`），双氧奶优先选 6% 保证色素沉积。 |
| **R08** | `YELLOW` | `service_type == 'perm_and_color'` 且 `damage_level == 3` | **同日烫染叠加风险**。建议分两次间隔 7–14 天操作；若顾客坚持同日操作，必须“先烫后染”且染发双氧不超过 6%，全程加入 PPT 蛋白打底。 |

**后检规则（校验大模型输出的 JSON）**：
- 若 LLM 返回配方中 `peroxide_vol > safe_max_peroxide`（按 R05 计算），护栏引擎自动把 `guardrail_level` 升级为 `RED`，并在 `post_check_violations` 中精确标出违规项，杜绝模型幻觉漏网。

---

## 四、冷启动种子数据包规格（`backend/seed_data/` 必须开箱即用）

1. **`dye_brands.json`**：至少 **30 条**主流色号与双氧奶记录，覆盖 **5 大下沉市场主流品牌**：
   - `SCHWARZKOPF`（施华蔻伊采：6-0, 7-0, 6-65, 7-1, 0-11, 0-22, 6%/9%/12%双氧）
   - `LOREAL`（欧莱雅美丝雅：5.0, 6.1, 6.35, 7.11, 6%/9%双氧）
   - `WELLA`（威娜可丽丝：6/0, 6/77, 7/73, 0/11, 0/88, 6%/9%双氧）
   - `FIOLE`（菲灵曜变：6-CB, 7-MA, 0-BLUE, 6%/9%双氧）
   - `WENYA`（温雅国产性价比线：5/0, 6/77, 7/75, 0/11, 6%/9%双氧）
2. **`hair_cases.json`**：至少 **24 条**覆盖下沉市场常见素颜人群的真实结构化案例：
   - 覆盖全部 6 种脸型（`round`, `square_round`, `long`, `diamond`, `oval`, `heart`），男女兼顾（18 女 + 6 男），覆盖 `daily_care_level` 1–4 级、经济/中档/品质三价格带，且每条配备本地可渲染的干净示意卡片图（后端提供静态 SVG/PNG 占位图或真实结构化脸型示意 SVG，绝不依赖外网防盗链挂图！）。
3. **`chemical_formulas.json`**：至少 **12 套**经典免漂/盖白发/多段色/热烫标准配方。
4. **`customers.json`**：至少 **4 位**典型下沉市场顾客档案（含 **3 个高危演示档**，方便答辩一键触发红/黄警报）：
   - `CUST-1001` 张姐（42岁，白发 40%，**近半年用过植物泡泡染黑油** ➔ 触发 R02 红牌 + R07 黄牌）
   - `CUST-1002` 小林（22岁，**近1年漂发 2 次、受损度 4 级**，想做浅潮色+热烫 ➔ 触发 R04 红牌）
   - `CUST-1003` 王阿姨（51岁，**染发膏轻度头皮过敏史** + 多段色 ➔ 触发 R01 红牌 + R06 黄牌）
   - `CUST-1004` 李同学（24岁，方圆脸低颅顶细软塌，原生健康发，预算 150 元、要求在家 3 分钟打理 ➔ 正常绿牌标杆演示）
5. **`inventory.json`**：至少 **10 条**常见染膏库存（含 3 条低于 `reorder_threshold` 的红色补货预警项，供店长供应链看板直接演示一键集采省钱测算）。
