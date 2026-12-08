# 发智通 HairDB-AI — 前后端 REST & SSE 接口契约（v1.0）

> **Base URL**：
> - 开发 Web 默认：`http://127.0.0.1:8000`
> - 阶段 2 手机 App / 局域网联调：前端从 `localStorage.getItem("hairdb_api_base_url")` 动态读取，默认回退 `http://127.0.0.1:8000`。
> - **CORS**：后端允许 `allow_origins=["*"]`、`allow_methods=["*"]`、`allow_headers=["*"]`，保障局域网手机与 Capacitor WebView 零跨域阻塞。

---

## 0. 统一响应与错误规范

- 所有普通 JSON 接口成功时返回 `HTTP 200`（创建成功可返回 `200` 或 `201`，前端按 `res.ok` 判断）。
- 业务错误返回标准结构：
```json
{
  "error_code": "LM_STUDIO_NO_MODEL",
  "message": "LM Studio 服务在线但尚未加载模型，请在 LM Studio 加载 qwen/qwen3.8-27b 或执行 lms load qwen/qwen3.8-27b",
  "detail": null
}
```
- 凡涉及大模型调用的接口，响应顶层均附带 `meta` 对象：
```json
{
  "lm_mode": "live_vlm | live_text | rule_fallback",
  "model_name": "qwen/qwen3.8-27b",
  "thinking_mode": "low | high | fallback",
  "ttft_ms": 420.5,
  "total_ms": 1850.2,
  "prompt_tokens": 680,
  "completion_tokens": 210,
  "tokens_per_sec": 28.4,
  "warning": null
}
```

---

## 1. 健康检查与 LM Studio 探活

### `GET /api/health`
检测后端、SQLite 种子库状态及本地 LM Studio 实时加载模型状态。

**Response 200**:
```json
{
  "status": "ok",
  "backend_version": "1.0.0",
  "database": {
    "cases_count": 24,
    "dye_codes_count": 30,
    "formulas_count": 12,
    "customers_count": 4
  },
  "lm_studio": {
    "base_url": "http://127.0.0.1:1234/v1",
    "server_reachable": true,
    "loaded_models": ["qwen/qwen3.8-27b", "text-embedding-nomic-embed-text-v1.5"],
    "active_model": "qwen/qwen3.8-27b",
    "embedding_model": "text-embedding-nomic-embed-text-v1.5",
    "supports_vision": true,
    "supports_thinking": true,
    "supports_embedding": true,
    "hint": null
  }
}
```
*(若 `loaded_models` 为空，`active_model` 为 `null`，`hint` 返回明确指引如 `"请先在 LM Studio 加载 qwen/qwen3.8-27b（完整演示）或 qwen/qwen3-vl-4b（轻量测试）"`。)*

---

## 2. 模块一：AI 拍照诊发与真实案例匹配（顾客端）

### `POST /api/diagnosis/analyze`
接收顾客正面照片（可选，支持无图纯标签快速诊发）+ 隐私模式 + 预算与居家打理难度约束，返回 18 维诊断结果、Top-3 去滤镜真实案例与《透明电子设计单》。

**Content-Type**: `multipart/form-data`
- `image`: File（可选；支持 JPG/PNG/WEBP）
- `privacy_mode`: `"ephemeral" | "mosaic"`（默认 `"ephemeral"` 阅后即焚，不落盘）
- `gender`: `"female" | "male"`（默认 `"female"`）
- `max_daily_care_level`: `1..5`（必填，默认 `2`）
- `price_tier`: `"economy" | "standard" | "premium" | "any"`（默认 `"any"`）
- `customer_wish`: string（选填，口语需求，如 `"显脸小、不想漂、好打理"`）
- `face_shape_override`: string（选填，无图测试或人工纠偏时可传）
- `hair_texture_override`: string（选填）
- `customer_uid`: string（选填，若关联老客则自动读取其禁忌史）

**Response 200**:
```json
{
  "diagnosis_id": "DIAG-20261125-001",
  "privacy_applied": "ephemeral",
  "preview_image_base64": "data:image/jpeg;base64,...",
  "detected_profile": {
    "face_shape": "square_round",
    "face_shape_label": "方圆脸",
    "skull_crown": "low",
    "cheekbone_jaw": "wide_jaw",
    "hair_volume": "thin",
    "hair_texture": "fine_soft",
    "damage_level": 2,
    "summary_plain": "下颌略宽且颅顶偏低，细软发质容易贴头皮，重点靠高层次发根蓬松与八字刘海修饰颧骨下颌线。"
  },
  "matched_cases": [
    {
      "case_id": "CASE-F001",
      "title": "方圆脸低颅顶·免打理锁骨层次发",
      "match_score": 94.5,
      "match_reasons": ["精准匹配方圆脸修饰", "洗后自然干还原度 5/5", "居家打理难度 2 级符合要求"],
      "daily_care_level": 2,
      "natural_dry_score": 5,
      "price_min": 88,
      "price_max": 168,
      "service_type": "cut_only",
      "natural_dry_img_url": "/static/cases/CASE-F001.svg",
      "tags_18d": { "...": "..." },
      "stylist_notes": "锁骨下 2cm 去重留尾，头顶保留 4cm 支撑层..."
    }
  ],
  "design_sheet": {
    "recommended_plan_title": "方圆脸免漂显小方案（锁骨层次剪 + 冷茶棕可选）",
    "avoid_pitfalls": ["避坑：不要一刀切齐耳短发，会横向拉宽下颌", "避坑：细软塌不建议满头小卷，回家难吹易显老"],
    "estimated_duration_min": 60,
    "transparent_price_range": "88 - 168 元（纯剪）/ 228 - 298 元（含免漂冷茶棕）",
    "home_care_guide": "洗完毛巾吸干，低头倒吹发根 2 分钟即可出门"
  },
  "meta": { "...": "..." }
}
```

### `GET /api/cases`
Query 参数：`face_shape`, `gender`, `max_daily_care_level`, `price_tier`, `service_type`, `q`（关键词）。返回 `{ "total": 24, "items": [...] }`。

---

## 3. 模块二：染烫配方精算与化学安全硬护栏（发型师端）

### `GET /api/brands/dyes`
Query 参数：`brand_code`（可选）。返回 Top-5 染膏品牌分组与色号字典，供前端选择店内库存品牌与色号。

### `POST /api/formula/validate`
**纯确定性硬护栏同步预检**（毫秒级，不调用大模型，用于表单实时预警）。

**Request JSON**:
```json
{
  "customer_uid": "CUST-1001",
  "brand_code": "WELLA",
  "service_type": "color",
  "current_base_level": 3,
  "target_level": 7,
  "target_color_name": "冷茶棕",
  "is_multi_section": true,
  "damage_level": 3,
  "grey_hair_ratio": 40,
  "has_black_dye_history": true,
  "has_wax_history": false,
  "bleach_count_last_year": 0,
  "allergy_history": "",
  "requested_peroxide_vol": 9
}
```

**Response 200**:
```json
{
  "overall_level": "RED",
  "can_proceed_directly": false,
  "safe_max_peroxide_vol": 9,
  "requires_strand_test": true,
  "triggered_rules": [
    {
      "rule_id": "R02",
      "level": "RED",
      "title": "黑油史高危拦截",
      "reason": "近2年染过黑油/植物泡泡黑，目标色度 7 度极易爆顶花发",
      "action_required": "必须先做隐藏发束褪色测试，或降级为 5 度以内深棕方案"
    }
  ]
}
```

### `POST /api/formula/calculate`（SSE 流式接口）
**Content-Type**: `application/json`（请求体同 `/api/formula/validate`，外加可选 `extra_notes: string` 与 `enable_thinking: boolean` 默认 `true`）  
**Response**: `text/event-stream`（标准 Server-Sent Events）

事件流严格按顺序推送：
1. `event: guardrail` — `data: <同 /api/formula/validate 的完整 JSON>`（**第一时间推送**，前端立刻渲染红/黄/绿安全警报卡）
2. `event: thinking` — `data: {"delta": "逐步分析多段色与黑油约束..."}`（实时流式输出 `<think>` 推理块）
3. `event: content` — `data: {"delta": "..."}`（正文增量，供流畅展示）
4. `event: result` — `data: <最终结构化配方 + 后检结果 JSON>`：
```json
{
  "guardrail_post_check": {
    "overall_level": "RED",
    "post_check_violations": []
  },
  "formula_plan": {
    "plan_title": "黑油史保守过渡方案（需发束测试后执行）",
    "brand_name": "威娜",
    "steps": [
      {
        "section": "发中至发尾（避开发根 2cm）",
        "mix": [
          {"code": "6/0", "name": "深自然棕基色", "grams": 25},
          {"code": "6/77", "name": "深咖啡棕", "grams": 25},
          {"code": "0/11", "name": "蓝灰加强色", "grams": 5},
          {"code": "6% 双氧奶", "name": "20 Vol 温和双氧", "grams": 55}
        ],
        "wait_minutes": 25,
        "tip": "先在耳后隐蔽处做 1 束发丝 15 分钟显色测试"
      }
    ],
    "estimated_material_cost_rmb": 18.5,
    "risk_warnings": ["严禁使用 12% 双氧硬拉浅", "发根最后 10 分钟补涂防爆顶"]
  }
}
```
5. `event: telemetry` — `data: <meta 遥测对象>`
6. `event: done` — `data: {"ok": true}`

*(若发生异常则推送 `event: error` + `data: {"error_code": "...", "message": "..."}` 后推送 `event: done`。)*

---

## 4. 模块三：无感配方采集与顾客一人一档

### `POST /api/capture/parse`
理发师“按住说话（Web Speech API 转文字或手输一句话）+ 随手拍调配碗/染膏管照片”，自动提取结构化配方 JSON 并归档至顾客记录，生成 7 天回访卡与 45 天补根提醒。

**Content-Type**: `multipart/form-data`
- `customer_uid`: string（可选；为空时按 `customer_name` 自动新建顾客档）
- `customer_name`: string（可选，如 `"张姐"`）
- `voice_text`: string（如 `"张姐今天6/77加0/11四比一，总计50克，9度双氧一比一盖白发，收了198"`）
- `photo`: File（可选，调配碗/电子秤/染膏管随手拍）
- `stylist_name`: string（默认 `"主理发型师"`）
- `save_to_profile`: boolean（默认 `true`）

**Response 200**:
```json
{
  "log_id": "LOG-20261125-001",
  "customer_uid": "CUST-1001",
  "customer_name": "张姐",
  "parsed_recipe": {
    "brand_guess": "威娜/通用",
    "service_type": "color",
    "items": [
      {"code": "6/77", "role": "主色膏", "grams": 40},
      {"code": "0/11", "role": "加强色", "grams": 10},
      {"code": "9% 双氧奶", "role": "双氧奶", "grams": 50}
    ],
    "purpose_notes": "盖白发",
    "total_price_rmb": 198
  },
  "guardrail_level": "YELLOW",
  "followup_card": {
    "followup_7d_due_date": "2026-12-02",
    "followup_7d_message": "张姐您好，距离上次染发已满7天，在家洗完头发自己好打理吗？点一下反馈，下次来免费送护理小样~",
    "next_root_touchup_date": "2027-01-09"
  },
  "meta": { "...": "..." }
}
```

### `GET /api/customers`
返回全部顾客档案列表（附最近一次施工日期、高危标签徽章与服务次数）。

### `POST /api/customers`
快速创建新顾客档案（仅需 `name` 与可选过敏/黑油禁忌，极简录入）。

### `GET /api/customers/{customer_uid}`
返回顾客完整“一人一档”详情 + 历次 `service_logs` 时间轴。

### `POST /api/customers/{customer_uid}/feedback`
顾客 7 天后居家打理一键反馈。
**Request JSON**: `{"log_id": "LOG-...", "score": 5, "comment": "洗完随便吹干就很蓬松，家里人都说显年轻"}`
**Response 200**: `{"ok": true, "log_id": "...", "followup_7d_score": 5}`

---

## 5. 模块四：AI 反哺建库清洗工厂（报告最大壁垒演示）

### `POST /api/factory/analyze-sample`
拖入网图/模特实拍图/色板图，调用本地多模态模型鉴定“是否网红高 P 照骗（失真度 0~1）”并提取完整 18 维结构化标签，同时计算本次 AI 耗时与传统人工（360 秒/条）的效率倍数。

**Content-Type**: `multipart/form-data`
- `image`: File（必填）
- `source_hint`: `"web_sample" | "school_pilot" | "salon_real"`（默认 `"school_pilot"`）

**Response 200**:
```json
{
  "draft_id": "DRAFT-20261125-001",
  "preview_image_base64": "data:image/jpeg;base64,...",
  "retouch_audit": {
    "retouch_risk_score": 0.18,
    "verdict": "PASS",
    "filter_authenticity": "raw_verified",
    "audit_reasons": ["皮肤纹理自然无强磨皮", "发丝碎发清晰可见，非影楼精修打光"]
  },
  "suggested_title": "圆脸细软塌·自然空气感锁骨发",
  "suggested_summary": "适合发量偏少的圆脸女生，自然吹干即有蓬松弧度",
  "suggested_stylist_notes": "发尾保留厚度，头顶微层次处理",
  "tags_18d": { "...": "完整 18 维键" },
  "efficiency_benchmark": {
    "ai_elapsed_sec": 4.2,
    "manual_baseline_sec": 360,
    "speedup_factor": 85.7
  },
  "meta": { "...": "..." }
}
```
*(若 `retouch_risk_score >= 0.7`，`verdict` 为 `"REJECT_HEAVY_FILTER"`，`filter_authenticity` 为 `"heavy_filter_rejected"`，前端红色高亮提示“疑似网红高 P 照骗，建议拦截不入真实案例库”。)*

### `POST /api/factory/approve`
人工抽检微调 18 维标签后，一键正式写入 `hair_cases` 真实案例库，立即可被模块一（拍照诊发）检索命中！

**Request JSON**: 包含 `title`, `summary`, `stylist_notes`, `tags_18d`, `price_min`, `price_max`, `retouch_risk_score`, `source`, `preview_image_base64`（可选保存为本地脱敏案例图）。  
**Response 200**: `{"ok": true, "case_id": "CASE-AF001", "total_cases_count": 25}`

---

## 6. 模块五：店长经营 ROI / 区域代理商赋能看板 & LM Studio 实时遥测台

### `GET /api/store/dashboard`
返回门店数字档案概览、低库存预警、**区域合作代理商数字化赋能信息**、**门店防翻车/防损耗 ROI 算账板**、近期持久化安全拦截记录，同时 100% 向后兼容原有 `supply_chain_summary` 与 `inventory` 字段：
```json
{
  "store_metrics": {
    "total_customers": 4,
    "total_service_logs": 6,
    "avg_7d_care_score": 4.7,
    "red_guardrail_blocks": 3,
    "upcoming_touchups_count": 2
  },
  "inventory": [
    {
      "item_id": "INV-001",
      "brand_name": "威娜",
      "product_name": "可丽丝 6/77 深咖啡棕 (60g)",
      "stock_tubes": 2,
      "reorder_threshold": 5,
      "needs_restock": true,
      "monthly_usage_tubes": 14,
      "traditional_agent_price": 38.0,
      "platform_group_price": 32.5,
      "monthly_savings_rmb": 77.0,
      "platform_commission_rmb": 27.3
    }
  ],
  "supply_chain_summary": {
    "low_stock_count": 3,
    "monthly_store_savings_rmb": 486.0,
    "monthly_platform_commission_rmb": 195.4
  },
  "channel_enablement": {
    "business_model": "regional_agent_empowerment",
    "partner_agent_name": "区域合作美发供应链服务中心（保留原账期与送货）",
    "preloaded_brands_count": 5,
    "credit_terms_preserved": true,
    "store_subscription_tier": "渠道赋能基础免费版（超50档可升 39-99 元/月）",
    "enablement_note": "赋能而非对抗本地代理商：预置主推品牌精准配方库，一键协同补货保留既有赊账账期与送货服务。"
  },
  "store_roi": {
    "prevented_rework_savings_rmb": 450.0,
    "waste_reduction_savings_rmb": 512.0,
    "upcoming_touchup_potential_rmb": 336.0,
    "estimated_monthly_total_value_rmb": 1298.0,
    "assumptions_note": "按行业情景参数估算：红牌防翻车避免单次返工 150 元、科学配比减少染膏浪费 15%（对标北美 Vish 模型）、45天补根回访客单 168 元。"
  },
  "recent_guardrail_blocks": [
    {
      "id": 1,
      "endpoint": "/api/formula/calculate",
      "customer_uid": "CUST-1001",
      "brand_code": "WELLA",
      "service_type": "color",
      "overall_level": "RED",
      "triggered_rules": ["R02", "R07"],
      "summary_reason": "黑油史高危拦截；高比例白发遮盖预警",
      "created_at": "2026-12-01T12:00:00Z"
    }
  ]
}
```

### `POST /api/store/restock`
店长向**绑定区域合作代理商**一键发送智能协同补货单（保留原赊账账期与送货服务，同时向后兼容原有金额测算字段）。
**Request JSON**: `{"items": [{"item_id": "INV-001", "add_tubes": 10}]}`  
**Response 200**: `{"ok": true, "order_id": "PO-20261201-001", "total_cost_rmb": 325.0, "saved_vs_agent_rmb": 55.0, "platform_commission_rmb": 19.5, "dispatch_mode": "regional_agent_sync", "partner_agent_name": "区域合作美发供应链服务中心（保留原账期与送货）", "credit_terms_preserved": true}`

### `GET /api/telemetry/summary`
返回课程报告 4.2 节所需的全部实时遥测汇总与最近 30 条调用流水：
```json
{
  "summary": {
    "total_calls": 12,
    "live_llm_calls": 10,
    "avg_ttft_ms": 580.4,
    "avg_tokens_per_sec": 26.8,
    "total_prompt_tokens": 9420,
    "total_completion_tokens": 3180,
    "total_closed_api_cost_rmb": 4.82,
    "total_local_cost_rmb": 0.42,
    "cost_saving_pct": 91.3,
    "projected_monthly_per_store_local_rmb": 26.5,
    "projected_monthly_per_store_closed_rmb": 520.0
  },
  "recent_logs": [
    {
      "id": 1,
      "endpoint": "/api/formula/calculate",
      "task_type": "formula_think",
      "model_name": "qwen/qwen3.8-27b",
      "thinking_mode": "high",
      "ttft_ms": 620.0,
      "total_ms": 4820.0,
      "prompt_tokens": 820,
      "completion_tokens": 310,
      "tokens_per_sec": 24.5,
      "estimated_closed_api_cost_rmb": 0.52,
      "estimated_local_cost_rmb": 0.04,
      "created_at": "2026-11-25T06:10:00Z"
    }
  ]
}
```

### `GET /api/telemetry/export.csv`
返回 `text/csv; charset=utf-8-sig`（带 BOM，Excel 直接双击打开不乱码），导出全部 `telemetry_logs` 记录，供直接插入课程考核报告第 4.2 节。
