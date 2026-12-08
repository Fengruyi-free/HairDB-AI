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
