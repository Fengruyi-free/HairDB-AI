// Strictly aligned 100% with docs/API_CONTRACT.md & docs/DATABASE_AND_RULES.md

export type Gender = 'female' | 'male';
export type AgeGroup = '18_25' | '26_35' | '36_45' | '46_plus';
export type FaceShape = 'round' | 'square_round' | 'long' | 'diamond' | 'oval' | 'heart';
export type SkullCrown = 'low' | 'medium' | 'high';
export type CheekboneJaw = 'wide_cheekbone' | 'wide_jaw' | 'short_chin' | 'balanced';
export type HairVolume = 'thin' | 'medium' | 'thick';
export type HairTexture = 'fine_soft' | 'normal' | 'coarse_hard';
export type NaturalCurl = 'straight' | 'slight_wave' | 'curly_frizzy';
export type ScalpOiliness = 'oily' | 'normal' | 'dry';
export type DamageLevel = 1 | 2 | 3 | 4 | 5;
export type HairLength = 'short' | 'bob_clavicle' | 'medium_long' | 'long';
export type BangsStyle = 'none' | 'eight_bangs' | 'air_bangs' | 'side_swept' | 'mens_texture';
export type ServiceType = 'cut_only' | 'perm' | 'color' | 'bleach_color' | 'perm_and_color';
export type ColorTone = 'natural_black' | 'warm_brown' | 'cool_ash' | 'red_violet' | 'fashion_light';
export type DailyCareLevel = 1 | 2 | 3 | 4 | 5;
export type NaturalDryScore = 1 | 2 | 3 | 4 | 5;
export type PriceTier = 'economy' | 'standard' | 'premium';
export type PriceTierFilter = PriceTier | 'any';
export type FilterAuthenticity = 'raw_verified' | 'light_retouch' | 'heavy_filter_rejected';
export type PrivacyMode = 'ephemeral' | 'mosaic';
export type GuardrailLevel = 'GREEN' | 'YELLOW' | 'RED';
export type BrandCode = 'SCHWARZKOPF' | 'LOREAL' | 'WELLA' | 'FIOLE' | 'WENYA' | string;

export interface Tags18D {
  gender: Gender;
  age_group: AgeGroup;
  face_shape: FaceShape;
  skull_crown: SkullCrown;
  cheekbone_jaw: CheekboneJaw;
  hair_volume: HairVolume;
  hair_texture: HairTexture;
  natural_curl: NaturalCurl;
  scalp_oiliness: ScalpOiliness;
  damage_level: number;
  hair_length: HairLength;
  bangs_style: BangsStyle;
  service_type: ServiceType;
  color_tone: ColorTone;
  daily_care_level: number;
  natural_dry_score: number;
  price_tier: PriceTier;
  filter_authenticity: FilterAuthenticity;
}

export interface ApiErrorPayload {
  error_code: string;
  message: string;
  detail?: unknown;
}

export interface LMMeta {
  lm_mode: 'live_vlm' | 'live_text' | 'rule_fallback' | string;
  model_name: string;
  thinking_mode: 'low' | 'high' | 'fallback' | string;
  ttft_ms: number;
  total_ms: number;
  prompt_tokens: number;
  completion_tokens: number;
  tokens_per_sec: number;
  warning: string | null;
}

// 1. Health Check
export interface HealthDatabaseStats {
  cases_count: number;
  dye_codes_count: number;
  formulas_count: number;
  customers_count: number;
}

export interface HealthLMStudioStatus {
  base_url: string;
  server_reachable: boolean;
  loaded_models: string[];
  active_model: string | null;
  embedding_model?: string | null;
  supports_vision: boolean;
  supports_thinking: boolean;
  supports_embedding?: boolean;
  hint: string | null;
}

export interface HealthResponse {
  status: string;
  backend_version: string;
  database: HealthDatabaseStats;
  lm_studio: HealthLMStudioStatus;
}

// 2. Module 1: Diagnosis & Cases
export interface DiagnosisAnalyzeParams {
  image?: File | null;
  privacy_mode: PrivacyMode;
  gender: Gender;
  max_daily_care_level: number;
  price_tier: PriceTierFilter;
  customer_wish?: string;
  face_shape_override?: string;
  hair_texture_override?: string;
  customer_uid?: string;
}

export interface DetectedProfile {
  face_shape: FaceShape | string | null;
  face_shape_label: string | null;
  skull_crown: SkullCrown | string | null;
  cheekbone_jaw: CheekboneJaw | string | null;
  hair_volume: HairVolume | string | null;
  hair_texture: HairTexture | string | null;
  damage_level: number | null;
  summary_plain: string;
}

export interface MatchedCaseItem {
  case_id: string;
  title: string;
  summary?: string;
  match_score?: number;
  match_reasons?: string[];
  daily_care_level: number;
  natural_dry_score: number;
  price_min: number;
  price_max: number;
  service_type: ServiceType | string;
  natural_dry_img_url: string;
  tags_18d: Tags18D;
  stylist_notes: string;
}

export interface DesignSheet {
  recommended_plan_title: string;
  avoid_pitfalls: string[];
  estimated_duration_min: number;
  transparent_price_range: string;
  home_care_guide: string;
}

export interface DiagnosisAnalyzeResponse {
  diagnosis_id: string;
  privacy_applied: PrivacyMode | string;
  preview_image_base64?: string | null;
  detected_profile: DetectedProfile;
  matched_cases: MatchedCaseItem[];
  design_sheet: DesignSheet;
  meta: LMMeta;
}

export interface CasesListQuery {
  face_shape?: string;
  gender?: string;
  max_daily_care_level?: number;
  price_tier?: string;
  service_type?: string;
  q?: string;
}

export interface CasesListResponse {
  total: number;
  items: MatchedCaseItem[];
}

// 3. Module 2: Formula & Chemical Safety Guardrails
export interface DyeCodeItem {
  code_id: string;
  brand_code: BrandCode;
  brand_name: string;
  series_name: string;
  color_code: string;
  color_name: string;
  category: 'base_natural' | 'fashion' | 'corrector' | 'bleach' | 'peroxide' | string;
  target_level: number;
  undertone: string;
  alkalinity_level: number;
  default_ratio: string;
  grey_coverage_capable: number | boolean;
  unit_cost_rmb: number;
  tube_grams: number;
  notes?: string;
}

export interface DyeBrandGroup {
  brand_code: BrandCode;
  brand_name: string;
  series_name?: string;
  items: DyeCodeItem[];
}

export interface FormulaValidateRequest {
  customer_uid?: string;
  brand_code: string;
  service_type: ServiceType | string;
  current_base_level: number;
  target_level: number;
  target_color_name: string;
  is_multi_section: boolean;
  damage_level: number;
  grey_hair_ratio: number;
  has_black_dye_history: boolean;
  has_wax_history: boolean;
  bleach_count_last_year: number;
  allergy_history: string;
  requested_peroxide_vol: number;
}

export interface TriggeredRule {
  rule_id: string;
  level: GuardrailLevel;
  title: string;
  reason: string;
  action_required: string;
}

export interface FormulaValidateResponse {
  overall_level: GuardrailLevel;
  can_proceed_directly: boolean;
  safe_max_peroxide_vol: number;
  requires_strand_test: boolean;
  triggered_rules: TriggeredRule[];
}

export interface FormulaCalculateRequest extends FormulaValidateRequest {
  extra_notes?: string;
  enable_thinking?: boolean;
}

export interface FormulaMixItem {
  code: string;
  name: string;
  grams: number;
}

export interface FormulaStep {
  section: string;
  mix: FormulaMixItem[];
  wait_minutes: number;
  tip: string;
}

export interface FormulaPlan {
  plan_title: string;
  brand_name: string;
  steps: FormulaStep[];
  estimated_material_cost_rmb: number;
  risk_warnings: string[];
}

export interface GuardrailPostCheck {
  overall_level: GuardrailLevel;
  post_check_violations: Array<string | TriggeredRule>;
}

export interface FormulaCalculateResultPayload {
  guardrail_post_check: GuardrailPostCheck;
  formula_plan: FormulaPlan;
}

// 4. Module 3: Capture & Customer Profiles
export interface CaptureParseParams {
  customer_uid?: string;
  customer_name?: string;
  voice_text: string;
  photo?: File | null;
  stylist_name?: string;
  save_to_profile?: boolean;
}

export interface ParsedRecipeItem {
  code: string;
  role: string;
  grams: number;
}

export interface ParsedRecipe {
  brand_guess: string;
  service_type: string;
  items: ParsedRecipeItem[];
  purpose_notes: string;
  total_price_rmb: number;
}

export interface FollowupCard {
  followup_7d_due_date: string;
  followup_7d_message: string;
  next_root_touchup_date: string;
}

export interface CaptureParseResponse {
  log_id: string;
  customer_uid: string;
  customer_name: string;
  parsed_recipe: ParsedRecipe;
  guardrail_level: GuardrailLevel;
  followup_card: FollowupCard;
  meta: LMMeta;
}

export interface CustomerProfile {
  customer_uid: string;
  store_id?: string;
  name: string;
  phone_masked?: string;
  gender?: Gender | string;
  face_geometry?: Record<string, unknown>;
  face_geometry_json?: string | Record<string, unknown>;
  allergy_history: string;
  has_black_dye_history: boolean | number;
  has_wax_history: boolean | number;
  bleach_count_last_year: number;
  current_damage_level: number;
  preference_notes: string;
  next_visit_due_date?: string | null;
  last_service_date?: string | null;
  service_count?: number;
  risk_badges?: string[];
  risk_tags?: string[];
  created_at?: string;
  updated_at?: string;
}

export interface CreateCustomerRequest {
  name: string;
  allergy_history?: string;
  has_black_dye_history?: boolean;
}

export interface ServiceLogEntry {
  log_id: string;
  customer_uid: string;
  stylist_name: string;
  service_date: string;
  raw_voice_text: string;
  captured_photo_mode?: string;
  parsed_recipe?: ParsedRecipe;
  parsed_recipe_json?: string | ParsedRecipe;
  guardrail_level: GuardrailLevel;
  total_price_rmb: number;
  followup_7d_due_date: string;
  followup_7d_score: number | null;
  followup_7d_comment?: string;
  next_root_touchup_date: string;
  created_at?: string;
}

export interface CustomerDetailNormalized {
  customer: CustomerProfile;
  service_logs: ServiceLogEntry[];
}

export interface CustomerFeedbackRequest {
  log_id: string;
  score: number;
  comment?: string;
}

export interface CustomerFeedbackResponse {
  ok: boolean;
  log_id: string;
  followup_7d_score: number;
}

// 5. Module 4: AI Data Cleaning & Tagging Factory
export type FactorySourceHint = 'web_sample' | 'school_pilot' | 'salon_real';

export interface RetouchAudit {
  retouch_risk_score: number;
  verdict: 'PASS' | 'REJECT_HEAVY_FILTER' | string;
  filter_authenticity: FilterAuthenticity;
  audit_reasons: string[];
}

export interface EfficiencyBenchmark {
  ai_elapsed_sec: number;
  manual_baseline_sec: number;
  speedup_factor: number;
}

export interface FactoryAnalyzeResponse {
  draft_id: string;
  preview_image_base64: string;
  retouch_audit: RetouchAudit;
  suggested_title: string;
  suggested_summary: string;
  suggested_stylist_notes: string;
  tags_18d: Tags18D;
  efficiency_benchmark: EfficiencyBenchmark;
  meta: LMMeta;
}

export interface FactoryApproveRequest {
  title: string;
  summary: string;
  stylist_notes: string;
  tags_18d: Tags18D;
  price_min: number;
  price_max: number;
  retouch_risk_score: number;
  source: 'ai_factory' | 'school_pilot';
  preview_image_base64?: string;
}

export interface FactoryApproveResponse {
  ok: boolean;
  case_id: string;
  total_cases_count: number;
}

// 6. Module 5: Store Supply Chain & LM Studio Telemetry
export interface StoreMetrics {
  total_customers: number;
  total_service_logs: number;
  avg_7d_care_score: number | null;
  red_guardrail_blocks: number;
  upcoming_touchups_count: number;
}

export interface InventoryItem {
  item_id: string;
  code_id?: string;
  brand_name: string;
  product_name: string;
  stock_tubes: number;
  reorder_threshold: number;
  needs_restock: boolean;
  monthly_usage_tubes: number;
  traditional_agent_price: number;
  platform_group_price: number;
  monthly_savings_rmb: number;
  platform_commission_rmb: number;
}

export interface SupplyChainSummary {
  low_stock_count: number;
  monthly_store_savings_rmb: number;
  monthly_platform_commission_rmb: number;
}

export interface ChannelEnablement {
  business_model: string;
  partner_agent_name: string;
  preloaded_brands_count: number;
  credit_terms_preserved: boolean;
  store_subscription_tier: string;
  enablement_note: string;
}

export interface StoreRoiSummary {
  prevented_rework_savings_rmb: number;
  waste_reduction_savings_rmb: number;
  upcoming_touchup_potential_rmb: number;
  estimated_monthly_total_value_rmb: number;
  assumptions_note: string;
}

export interface GuardrailAuditItem {
  id: number;
  endpoint: string;
  customer_uid: string | null;
  brand_code: string;
  service_type: string;
  overall_level: GuardrailLevel;
  triggered_rules: string[];
  summary_reason: string;
  created_at: string;
}

export interface StoreDashboardResponse {
  store_metrics: StoreMetrics;
  inventory: InventoryItem[];
  supply_chain_summary: SupplyChainSummary;
  channel_enablement?: ChannelEnablement;
  store_roi?: StoreRoiSummary;
  recent_guardrail_blocks?: GuardrailAuditItem[];
}

export interface StoreRestockItemInput {
  item_id: string;
  add_tubes: number;
}

export interface StoreRestockRequest {
  items: StoreRestockItemInput[];
}

export interface StoreRestockResponse {
  ok: boolean;
  order_id: string;
  total_cost_rmb: number;
  saved_vs_agent_rmb: number;
  platform_commission_rmb: number;
  dispatch_mode?: string;
  partner_agent_name?: string;
  credit_terms_preserved?: boolean;
}

export interface TelemetrySummaryStats {
  total_calls: number;
  live_llm_calls: number;
  avg_ttft_ms: number;
  avg_tokens_per_sec: number;
  total_prompt_tokens: number;
  total_completion_tokens: number;
  total_closed_api_cost_rmb: number;
  total_local_cost_rmb: number;
  cost_saving_pct: number;
  projected_monthly_per_store_local_rmb: number;
  projected_monthly_per_store_closed_rmb: number;
}

export interface TelemetryLogItem {
  id: number;
  endpoint: string;
  task_type: string;
  model_name: string;
  thinking_mode: string;
  ttft_ms: number;
  total_ms: number;
  prompt_tokens: number;
  completion_tokens: number;
  tokens_per_sec: number;
  image_count?: number;
  estimated_closed_api_cost_rmb: number;
  estimated_local_cost_rmb: number;
  created_at: string;
}

export interface TelemetrySummaryResponse {
  summary: TelemetrySummaryStats;
  recent_logs: TelemetryLogItem[];
}
