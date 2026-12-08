import type {
  ApiErrorPayload,
  CaptureParseParams,
  CaptureParseResponse,
  CasesListQuery,
  CasesListResponse,
  CreateCustomerRequest,
  CustomerDetailNormalized,
  CustomerFeedbackRequest,
  CustomerFeedbackResponse,
  CustomerProfile,
  DiagnosisAnalyzeParams,
  DiagnosisAnalyzeResponse,
  DyeBrandGroup,
  DyeCodeItem,
  FactoryAnalyzeResponse,
  FactoryApproveRequest,
  FactoryApproveResponse,
  FactorySourceHint,
  FormulaCalculateRequest,
  FormulaCalculateResultPayload,
  FormulaValidateRequest,
  FormulaValidateResponse,
  HealthResponse,
  LMMeta,
  ParsedRecipe,
  ServiceLogEntry,
  StoreDashboardResponse,
  StoreRestockRequest,
  StoreRestockResponse,
  TelemetrySummaryResponse,
  TriggeredRule,
} from '../types/api';

export const API_BASE_URL_STORAGE_KEY = 'hairdb_api_base_url';
export const DEFAULT_API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || 'http://127.0.0.1:8000';

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_API_BASE_URL;
  return trimmed.replace(/\/+$/, '');
}

export function getApiBaseUrl(): string {
  try {
    const stored = window.localStorage.getItem(API_BASE_URL_STORAGE_KEY);
    if (stored && stored.trim()) {
      return normalizeBaseUrl(stored);
    }
  } catch {
    // Ignore storage access errors in restricted webviews
  }
  return normalizeBaseUrl(DEFAULT_API_BASE_URL);
}

export function setApiBaseUrl(nextUrl: string): string {
  const normalized = normalizeBaseUrl(nextUrl);
  try {
    window.localStorage.setItem(API_BASE_URL_STORAGE_KEY, normalized);
    window.dispatchEvent(new CustomEvent('hairdb:baseurl-changed', { detail: normalized }));
  } catch {
    // Ignore storage errors
  }
  return normalized;
}

export function resetApiBaseUrl(): string {
  try {
    window.localStorage.removeItem(API_BASE_URL_STORAGE_KEY);
    window.dispatchEvent(new CustomEvent('hairdb:baseurl-changed', { detail: DEFAULT_API_BASE_URL }));
  } catch {
    // Ignore
  }
  return DEFAULT_API_BASE_URL;
}

export function resolveAssetUrl(pathOrUrl?: string | null): string {
  if (!pathOrUrl) return '';
  if (
    pathOrUrl.startsWith('data:') ||
    pathOrUrl.startsWith('blob:') ||
    pathOrUrl.startsWith('http://') ||
    pathOrUrl.startsWith('https://')
  ) {
    return pathOrUrl;
  }
  const base = getApiBaseUrl();
  return `${base}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
}

export class ApiRequestError extends Error {
  status: number;
  errorCode: string;
  detail?: unknown;
  isOffline: boolean;
  isNoModel: boolean;

  constructor(opts: {
    message: string;
    status?: number;
    errorCode?: string;
    detail?: unknown;
    isOffline?: boolean;
  }) {
    super(opts.message);
    this.name = 'ApiRequestError';
    this.status = opts.status ?? 0;
    this.errorCode = opts.errorCode ?? 'UNKNOWN_ERROR';
    this.detail = opts.detail;
    this.isOffline = Boolean(opts.isOffline);
    this.isNoModel =
      this.status === 503 ||
      this.errorCode === 'LM_STUDIO_NO_MODEL' ||
      this.message.toLowerCase().includes('lm studio');
  }
}

async function parseErrorResponse(res: Response): Promise<ApiRequestError> {
  const body = await res.text().catch(() => '');
  let payload: Partial<ApiErrorPayload> = {};
  try {
    const parsed: unknown = JSON.parse(body);
    if (parsed && typeof parsed === 'object') payload = parsed as Partial<ApiErrorPayload>;
  } catch {
    if (res.headers.get('Content-Type')?.toLowerCase().startsWith('text/plain')) {
      payload.message = body.trim().slice(0, 300);
    }
  }
  const msg =
    (typeof payload.message === 'string' ? payload.message : '') ||
    (typeof payload.detail === 'string' ? payload.detail : '') ||
    `接口响应异常 (HTTP ${res.status})`;
  return new ApiRequestError({
    message: msg,
    status: res.status,
    errorCode: typeof payload.error_code === 'string' ? payload.error_code : `HTTP_${res.status}`,
    detail: payload.detail,
    isOffline: false,
  });
}

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
  timeoutMs = 30000,
  overrideBaseUrl?: string
): Promise<T> {
  const base = overrideBaseUrl ? normalizeBaseUrl(overrideBaseUrl) : getApiBaseUrl();
  const externalSignal = init.signal;
  externalSignal?.throwIfAborted();
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const cancel = () => controller.abort(externalSignal?.reason);
  externalSignal?.addEventListener('abort', cancel, { once: true });

  try {
    const res = await fetch(`${base}${path}`, {
      ...init,
      signal: controller.signal,
    });
    if (!res.ok) {
      throw await parseErrorResponse(res);
    }
    return (await res.json()) as T;
  } catch (err) {
    externalSignal?.throwIfAborted();
    if (err instanceof ApiRequestError) {
      throw err;
    }
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    throw new ApiRequestError({
      message: isAbort
        ? `请求超时（>${Math.round(timeoutMs / 1000)}s），请检查后端 ${base} 或本地模型推理负载`
        : `无法连接本地后端 (${base})，请确认已启动 start-backend.ps1 或在右上角修改连接地址`,
      status: 0,
      errorCode: isAbort ? 'REQUEST_TIMEOUT' : 'BACKEND_OFFLINE',
      isOffline: true,
    });
  } finally {
    externalSignal?.removeEventListener('abort', cancel);
    window.clearTimeout(timer);
  }
}

// ==================== 1. Health & Speed Test ====================

export async function fetchHealth(overrideBaseUrl?: string): Promise<HealthResponse> {
  // Allow up to 15s because Windows TCP SYN probe to an offline LM Studio (:1234) can take ~6.2s
  return requestJson<HealthResponse>('/api/health', { method: 'GET' }, 15000, overrideBaseUrl);
}

export async function pingHealthWithLatency(
  overrideBaseUrl?: string
): Promise<{ health: HealthResponse; latencyMs: number }> {
  const start = performance.now();
  const health = await fetchHealth(overrideBaseUrl);
  const latencyMs = Math.max(1, Math.round(performance.now() - start));
  return { health, latencyMs };
}

// ==================== 2. Module 1: Diagnosis & Cases ====================

export async function analyzeDiagnosis(
  params: DiagnosisAnalyzeParams
): Promise<DiagnosisAnalyzeResponse> {
  const form = new FormData();
  if (params.image) {
    form.append('image', params.image);
  }
  form.append('privacy_mode', params.privacy_mode);
  form.append('gender', params.gender);
  form.append('max_daily_care_level', String(params.max_daily_care_level));
  form.append('price_tier', params.price_tier);
  if (params.customer_wish && params.customer_wish.trim()) {
    form.append('customer_wish', params.customer_wish.trim());
  }
  if (params.face_shape_override) {
    form.append('face_shape_override', params.face_shape_override);
  }
  if (params.hair_texture_override) {
    form.append('hair_texture_override', params.hair_texture_override);
  }
  if (params.customer_uid) {
    form.append('customer_uid', params.customer_uid);
  }

  return requestJson<DiagnosisAnalyzeResponse>(
    '/api/diagnosis/analyze',
    {
      method: 'POST',
      body: form,
    },
    90000
  );
}

export async function fetchCases(query: CasesListQuery = {}): Promise<CasesListResponse> {
  const search = new URLSearchParams();
  if (query.face_shape) search.set('face_shape', query.face_shape);
  if (query.gender) search.set('gender', query.gender);
  if (query.max_daily_care_level !== undefined) {
    search.set('max_daily_care_level', String(query.max_daily_care_level));
  }
  if (query.price_tier && query.price_tier !== 'any') search.set('price_tier', query.price_tier);
  if (query.service_type) search.set('service_type', query.service_type);
  if (query.q) search.set('q', query.q);
  const qs = search.toString();
  return requestJson<CasesListResponse>(`/api/cases${qs ? `?${qs}` : ''}`, { method: 'GET' }, 10000);
}

// ==================== 3. Module 2: Formula & Guardrails + SSE ====================

export async function fetchBrandDyes(brandCode?: string): Promise<DyeBrandGroup[]> {
  const qs = brandCode ? `?brand_code=${encodeURIComponent(brandCode)}` : '';
  const raw = await requestJson<unknown>(`/api/brands/dyes${qs}`, { method: 'GET' }, 10000);

  // Normalize flexible shapes ({ brands: [...] } | { items: [...] } | [...])
  if (Array.isArray(raw)) {
    if (raw.length > 0 && 'items' in (raw[0] as Record<string, unknown>)) {
      return raw as DyeBrandGroup[];
    }
    return groupDyeItems(raw as DyeCodeItem[]);
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.brands)) {
      return obj.brands as DyeBrandGroup[];
    }
    if (Array.isArray(obj.items)) {
      return groupDyeItems(obj.items as DyeCodeItem[]);
    }
  }
  return [];
}

function groupDyeItems(items: DyeCodeItem[]): DyeBrandGroup[] {
  const map = new Map<string, DyeBrandGroup>();
  for (const item of items) {
    const existing = map.get(item.brand_code);
    if (existing) {
      existing.items.push(item);
    } else {
      map.set(item.brand_code, {
        brand_code: item.brand_code,
        brand_name: item.brand_name,
        series_name: item.series_name,
        items: [item],
      });
    }
  }
  return Array.from(map.values());
}

function sanitizeFormulaValidatePayload(
  payload: FormulaValidateRequest
): FormulaValidateRequest {
  const clean: FormulaValidateRequest = {
    brand_code: payload.brand_code,
    service_type: payload.service_type,
    current_base_level: payload.current_base_level,
    target_level: payload.target_level,
    target_color_name: payload.target_color_name,
    is_multi_section: Boolean(payload.is_multi_section),
    damage_level: payload.damage_level,
    grey_hair_ratio: payload.grey_hair_ratio,
    has_black_dye_history: Boolean(payload.has_black_dye_history),
    has_wax_history: Boolean(payload.has_wax_history),
    bleach_count_last_year: payload.bleach_count_last_year,
    allergy_history: payload.allergy_history ?? '',
    requested_peroxide_vol: payload.requested_peroxide_vol,
  };
  if (payload.customer_uid && payload.customer_uid.trim()) {
    clean.customer_uid = payload.customer_uid.trim();
  }
  return clean;
}

export async function validateFormula(
  payload: FormulaValidateRequest,
  signal?: AbortSignal,
): Promise<FormulaValidateResponse> {
  return requestJson<FormulaValidateResponse>(
    '/api/formula/validate',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sanitizeFormulaValidatePayload(payload)),
      signal,
    },
    8000
  );
}

/**
 * Exact mirror of DATABASE_AND_RULES.md Section 3 (R01-R08) used ONLY when backend is offline
 * so salon safety hard-guardrail warnings remain inspectable with an explicit offline badge.
 */
export function computeOfflineGuardrailPreview(
  req: FormulaValidateRequest
): FormulaValidateResponse {
  const rules: TriggeredRule[] = [];
  const safeMaxByDamage: Record<number, number> = { 1: 9, 2: 9, 3: 9, 4: 6, 5: 3 };
  const safeMaxPeroxide = safeMaxByDamage[req.damage_level] ?? 9;

  if (req.allergy_history.trim() && req.service_type !== 'cut_only') {
    rules.push({
      rule_id: 'R01',
      level: 'RED',
      title: '头皮过敏史高危红线拦截',
      reason: `存在过敏记录（${req.allergy_history}），涉及化学染烫存在严重过敏风险`,
      action_required: '严禁直接上头皮操作！必须先做耳后 48 小时皮肤敏感测试，或改纯剪/离头皮 1cm 温和操作',
    });
  }
  if (
    req.has_black_dye_history &&
    (req.target_level >= 6 || req.service_type === 'bleach_color')
  ) {
    rules.push({
      rule_id: 'R02',
      level: 'RED',
      title: '黑油史提浅爆顶红线拦截',
      reason: `近2年染过黑油/植物泡泡黑，目标色度 ${req.target_level} 度极易花发、爆顶或改色失败`,
      action_required: '严禁直接高双氧提浅；必须先剪隐藏发束做褪色膏测试，优先降级为 5 度以内深茶棕',
    });
  }
  if (
    req.has_wax_history &&
    ['color', 'bleach_color', 'perm', 'perm_and_color'].includes(req.service_type)
  ) {
    rules.push({
      rule_id: 'R03',
      level: 'RED',
      title: '打蜡/金属盐发热断发拦截',
      reason: '近1年有打蜡/金属盐染发史，封闭毛鳞片易导致色素排斥或遇漂粉发热碳化',
      action_required: '必须先做专业褪蜡测试，严禁直接漂退或高温数码热烫',
    });
  }
  if (
    req.damage_level >= 4 &&
    (req.bleach_count_last_year >= 2 ||
      req.service_type === 'bleach_color' ||
      req.service_type === 'perm_and_color')
  ) {
    rules.push({
      rule_id: 'R04',
      level: 'RED',
      title: '重度受损棉化断发红线拦截',
      reason: `当前受损度 ${req.damage_level} 级（漂发 ${req.bleach_count_last_year} 次），叠加漂染/烫染极易断发棉化`,
      action_required: '强制阻断漂粉与同日热烫！建议先做蛋白还原护理+修剪坏死发尾，仅限 3%–6% 双氧低损改色',
    });
  }
  if (req.requested_peroxide_vol > safeMaxPeroxide) {
    rules.push({
      rule_id: 'R05',
      level: 'RED',
      title: '双氧奶浓度超安全上限拦截',
      reason: `受损度 ${req.damage_level} 级请求使用 ${req.requested_peroxide_vol}% 双氧奶（安全上限 ≤ ${safeMaxPeroxide}%）`,
      action_required: `请立即将双氧奶浓度调降至 ${safeMaxPeroxide}% 或以下`,
    });
  }
  if (req.is_multi_section) {
    rules.push({
      rule_id: 'R06',
      level: 'YELLOW',
      title: '多段色爆顶分段涂抹预警',
      reason: '存在新生黑发发根 + 旧染发中发尾多段色差，一梳到底必爆顶',
      action_required: '先避开发根 1.5–2cm 涂中段，最后用低一度双氧补发根，发尾单独减碱护色',
    });
  }
  const hasBaseHint = /\/0|-0|\.0|基色/.test(req.target_color_name);
  if (req.grey_hair_ratio >= 30 && !hasBaseHint) {
    rules.push({
      rule_id: 'R07',
      level: 'YELLOW',
      title: '高比例白发遮盖不足预警',
      reason: `白发占比 ${req.grey_hair_ratio}%（≥30%），纯目标潮色无法压住白发`,
      action_required: '必须按白发比例混入 30%–50% 同度基色（如 5/0、6/0），优先搭配 6% 双氧沉积色素',
    });
  }
  if (req.service_type === 'perm_and_color' && req.damage_level === 3) {
    rules.push({
      rule_id: 'R08',
      level: 'YELLOW',
      title: '同日烫染叠加受损预警',
      reason: '中度受损发质（3级）同日进行烫染叠加负担较重',
      action_required: '建议间隔 7–14 天分次操作；若同日施工必须“先烫后染”、双氧 ≤ 6% 并全程 PPT 蛋白打底',
    });
  }

  const hasRed = rules.some((r) => r.level === 'RED');
  const hasYellow = rules.some((r) => r.level === 'YELLOW');
  const overall: 'RED' | 'YELLOW' | 'GREEN' = hasRed ? 'RED' : hasYellow ? 'YELLOW' : 'GREEN';

  return {
    overall_level: overall,
    can_proceed_directly: overall === 'GREEN',
    safe_max_peroxide_vol: safeMaxPeroxide,
    requires_strand_test: hasRed || req.is_multi_section,
    triggered_rules: rules,
  };
}

export interface FormulaSSEHandlers {
  onGuardrail?: (data: FormulaValidateResponse) => void;
  onThinking?: (delta: string) => void;
  onContent?: (delta: string) => void;
  onResult?: (data: FormulaCalculateResultPayload) => void;
  onTelemetry?: (meta: LMMeta) => void;
  onError?: (err: ApiErrorPayload) => void;
  onDone?: (data: { ok: boolean }) => void;
}

/**
 * Standard fetch + ReadableStream SSE parser handling chunk boundary splitting,
 * CRLF/LF normalization, multi-line data blocks, and all 7 API_CONTRACT.md events.
 */
export async function streamFormulaCalculate(
  payload: FormulaCalculateRequest,
  handlers: FormulaSSEHandlers,
  signal?: AbortSignal
): Promise<void> {
  if (signal?.aborted) return;
  const base = getApiBaseUrl();
  const strictBody: FormulaCalculateRequest = {
    ...sanitizeFormulaValidatePayload(payload),
    extra_notes: payload.extra_notes ?? '',
    enable_thinking: payload.enable_thinking ?? true,
  };
  let res: Response;
  try {
    res = await fetch(`${base}/api/formula/calculate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      body: JSON.stringify(strictBody),
      signal,
    });
  } catch (err) {
    if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      return;
    }
    throw new ApiRequestError({
      message: `无法连接本地后端 (${base}) 执行流式精算，请检查后端连接设置`,
      status: 0,
      errorCode: 'BACKEND_OFFLINE',
      isOffline: true,
    });
  }

  if (signal?.aborted) return;
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  if (!res.body) {
    throw new ApiRequestError({
      message: '浏览器或后端未返回可读 SSE 流 (ReadableStream 为空)',
      status: 500,
      errorCode: 'EMPTY_STREAM',
    });
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let currentEvent = 'message';
  let currentDataLines: string[] = [];
  let receivedDone = false;
  let reachedEof = false;
  const streamInterrupted = () => new ApiRequestError({
    message: '配方精算连接提前断开，请重新发起计算。',
    errorCode: 'STREAM_INTERRUPTED',
  });

  const dispatchEventBlock = () => {
    if (currentDataLines.length === 0) {
      currentEvent = 'message';
      return;
    }
    const rawData = currentDataLines.join('\n').trim();
    const eventName = currentEvent;
    currentEvent = 'message';
    currentDataLines = [];

    if (!rawData) return;

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      parsed = { delta: rawData };
    }

    switch (eventName) {
      case 'guardrail':
        handlers.onGuardrail?.(parsed as FormulaValidateResponse);
        break;
      case 'thinking': {
        const delta = (parsed as { delta?: string })?.delta ?? '';
        if (delta) handlers.onThinking?.(delta);
        break;
      }
      case 'content': {
        const delta = (parsed as { delta?: string })?.delta ?? '';
        if (delta) handlers.onContent?.(delta);
        break;
      }
      case 'result':
        handlers.onResult?.(parsed as FormulaCalculateResultPayload);
        break;
      case 'telemetry':
        handlers.onTelemetry?.(parsed as LMMeta);
        break;
      case 'error':
        handlers.onError?.(parsed as ApiErrorPayload);
        break;
      case 'done': {
        const ok = (parsed as { ok?: unknown } | null)?.ok;
        if (typeof ok === 'boolean') {
          receivedDone = true;
          handlers.onDone?.({ ok });
        }
        break;
      }
      default:
        break;
    }
  };

  const processLines = (chunkText: string, flushRemaining = false) => {
    buffer += chunkText;
    const lines = buffer.split(/\r?\n/);
    buffer = flushRemaining ? '' : lines.pop() ?? '';

    for (const line of lines) {
      if (receivedDone || signal?.aborted) break;
      if (line === '') {
        dispatchEventBlock();
      } else if (line.startsWith(':')) {
        // SSE comment heartbeat, ignore
      } else if (line.startsWith('event:')) {
        currentEvent = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        currentDataLines.push(line.slice(5).trimStart());
      }
    }

    if (flushRemaining && !receivedDone && !signal?.aborted && currentDataLines.length > 0) {
      dispatchEventBlock();
    }
  };

  try {
    while (!receivedDone && !signal?.aborted) {
      const { value, done } = await reader.read().catch(() => {
        if (signal?.aborted) return { value: undefined, done: true };
        throw streamInterrupted();
      });
      if (done) {
        reachedEof = true;
        const tail = decoder.decode();
        processLines(tail, true);
        break;
      }
      const text = decoder.decode(value, { stream: true });
      processLines(text, false);
    }
    if (!receivedDone && !signal?.aborted) throw streamInterrupted();
  } finally {
    if (!reachedEof) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

// ==================== 4. Module 3: Capture & Customer Profiles ====================

export async function parseCaptureRecipe(
  params: CaptureParseParams
): Promise<CaptureParseResponse> {
  const form = new FormData();
  if (params.customer_uid) form.append('customer_uid', params.customer_uid);
  if (params.customer_name) form.append('customer_name', params.customer_name);
  form.append('voice_text', params.voice_text);
  if (params.photo) form.append('photo', params.photo);
  form.append('stylist_name', params.stylist_name || '主理发型师');
  form.append('save_to_profile', String(params.save_to_profile ?? true));

  return requestJson<CaptureParseResponse>(
    '/api/capture/parse',
    {
      method: 'POST',
      body: form,
    },
    90000
  );
}

export async function fetchCustomers(): Promise<CustomerProfile[]> {
  const raw = await requestJson<unknown>('/api/customers', { method: 'GET' }, 10000);
  if (Array.isArray(raw)) return raw as CustomerProfile[];
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.items)) return obj.items as CustomerProfile[];
    if (Array.isArray(obj.customers)) return obj.customers as CustomerProfile[];
  }
  return [];
}

export async function createCustomer(payload: CreateCustomerRequest): Promise<CustomerProfile> {
  // Strictly send ONLY { name, allergy_history?, has_black_dye_history? } for Pydantic extra="forbid"
  const strictBody: CreateCustomerRequest = {
    name: payload.name.trim(),
  };
  if (payload.allergy_history !== undefined) {
    strictBody.allergy_history = payload.allergy_history.trim();
  }
  if (payload.has_black_dye_history !== undefined) {
    strictBody.has_black_dye_history = Boolean(payload.has_black_dye_history);
  }
  return requestJson<CustomerProfile>(
    '/api/customers',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(strictBody),
    },
    10000
  );
}

export async function fetchCustomerDetail(
  customerUid: string
): Promise<CustomerDetailNormalized> {
  const raw = await requestJson<Record<string, unknown>>(
    `/api/customers/${encodeURIComponent(customerUid)}`,
    { method: 'GET' },
    10000
  );

  const rawLogs = (Array.isArray(raw.service_logs) ? raw.service_logs : []) as ServiceLogEntry[];
  const normalizedLogs = rawLogs.map((log) => {
    let parsedRecipe: ParsedRecipe | undefined = log.parsed_recipe;
    if (!parsedRecipe && log.parsed_recipe_json) {
      if (typeof log.parsed_recipe_json === 'string') {
        try {
          parsedRecipe = JSON.parse(log.parsed_recipe_json) as ParsedRecipe;
        } catch {
          parsedRecipe = undefined;
        }
      } else {
        parsedRecipe = log.parsed_recipe_json;
      }
    }
    return {
      ...log,
      parsed_recipe: parsedRecipe,
    };
  });

  // Backend GET /api/customers/{customer_uid} returns flat top-level profile fields + service_logs
  const { service_logs: _omittedLogs, ...flatCustomerFields } = raw;
  void _omittedLogs;
  const customerObj =
    raw.customer && typeof raw.customer === 'object'
      ? (raw.customer as CustomerProfile)
      : (flatCustomerFields as unknown as CustomerProfile);

  return {
    customer: customerObj,
    service_logs: normalizedLogs,
  };
}

export async function submitCustomerFeedback(
  customerUid: string,
  payload: CustomerFeedbackRequest
): Promise<CustomerFeedbackResponse> {
  const strictBody: CustomerFeedbackRequest = {
    log_id: payload.log_id,
    score: payload.score,
    comment: payload.comment ?? '',
  };
  return requestJson<CustomerFeedbackResponse>(
    `/api/customers/${encodeURIComponent(customerUid)}/feedback`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(strictBody),
    },
    10000
  );
}

// ==================== 5. Module 4: AI Data Factory ====================

export async function analyzeFactorySample(
  image: File,
  sourceHint: FactorySourceHint = 'school_pilot'
): Promise<FactoryAnalyzeResponse> {
  const form = new FormData();
  form.append('image', image);
  form.append('source_hint', sourceHint);

  return requestJson<FactoryAnalyzeResponse>(
    '/api/factory/analyze-sample',
    {
      method: 'POST',
      body: form,
    },
    90000
  );
}

export async function approveFactoryCase(
  payload: FactoryApproveRequest
): Promise<FactoryApproveResponse> {
  const t = payload.tags_18d;
  const strictBody: FactoryApproveRequest = {
    title: payload.title.trim(),
    summary: payload.summary.trim(),
    stylist_notes: payload.stylist_notes.trim(),
    tags_18d: {
      gender: t.gender,
      age_group: t.age_group,
      face_shape: t.face_shape,
      skull_crown: t.skull_crown,
      cheekbone_jaw: t.cheekbone_jaw,
      hair_volume: t.hair_volume,
      hair_texture: t.hair_texture,
      natural_curl: t.natural_curl,
      scalp_oiliness: t.scalp_oiliness,
      damage_level: Number(t.damage_level),
      hair_length: t.hair_length,
      bangs_style: t.bangs_style,
      service_type: t.service_type,
      color_tone: t.color_tone,
      daily_care_level: Number(t.daily_care_level),
      natural_dry_score: Number(t.natural_dry_score),
      price_tier: t.price_tier,
      filter_authenticity: t.filter_authenticity,
    },
    price_min: Math.round(payload.price_min),
    price_max: Math.round(payload.price_max),
    retouch_risk_score: payload.retouch_risk_score,
    source: payload.source === 'school_pilot' ? 'school_pilot' : 'ai_factory',
  };
  if (
    payload.preview_image_base64 &&
    payload.preview_image_base64.startsWith('data:image/jpeg;base64,')
  ) {
    strictBody.preview_image_base64 = payload.preview_image_base64;
  }

  return requestJson<FactoryApproveResponse>(
    '/api/factory/approve',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(strictBody),
    },
    15000
  );
}

// ==================== 6. Module 5: Store & Telemetry ====================

export async function fetchStoreDashboard(): Promise<StoreDashboardResponse> {
  return requestJson<StoreDashboardResponse>('/api/store/dashboard', { method: 'GET' }, 10000);
}

export async function submitStoreRestock(
  payload: StoreRestockRequest
): Promise<StoreRestockResponse> {
  const strictBody: StoreRestockRequest = {
    items: payload.items.map((item) => ({
      item_id: item.item_id,
      add_tubes: Math.round(item.add_tubes),
    })),
  };
  return requestJson<StoreRestockResponse>(
    '/api/store/restock',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(strictBody),
    },
    15000
  );
}

export async function fetchTelemetrySummary(): Promise<TelemetrySummaryResponse> {
  return requestJson<TelemetrySummaryResponse>(
    '/api/telemetry/summary',
    { method: 'GET' },
    10000
  );
}

export function getTelemetryExportCsvUrl(): string {
  return `${getApiBaseUrl()}/api/telemetry/export.csv`;
}

// ==================== Helper: Local Sample Image Generator & JPEG DataURL ====================

export async function fileToJpegDataUrl(file: File): Promise<string> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = bitmapUrl;
    });
    const maxEdge = 960;
    const scale = Math.min(1, maxEdge / Math.max(img.width || 1, img.height || 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    }
    return canvas.toDataURL('image/jpeg', 0.84);
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export async function createSampleSalonCanvasFile(
  variant: 'raw_salon' | 'heavy_retouch' | 'dye_bowl'
): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 560;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (variant === 'raw_salon') {
      const bg = ctx.createLinearGradient(0, 0, 0, 560);
      bg.addColorStop(0, '#F7F3EC');
      bg.addColorStop(1, '#EAE2D5');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 480, 560);

      // Subtle salon mirror & bone-proportion reference lines
      ctx.strokeStyle = 'rgba(154, 99, 56, 0.24)';
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(60, 148);
      ctx.lineTo(420, 148);
      ctx.moveTo(60, 336);
      ctx.lineTo(420, 336);
      ctx.moveTo(240, 80);
      ctx.lineTo(240, 420);
      ctx.stroke();
      ctx.setLineDash([]);

      // Back hair silhouette (natural 3-level dark espresso collarbone hair)
      const hairGrad = ctx.createLinearGradient(120, 100, 360, 410);
      hairGrad.addColorStop(0, '#221C1A');
      hairGrad.addColorStop(0.5, '#3C302B');
      hairGrad.addColorStop(1, '#1E1816');
      ctx.fillStyle = hairGrad;
      ctx.beginPath();
      ctx.moveTo(116, 404);
      ctx.bezierCurveTo(100, 260, 126, 114, 240, 114);
      ctx.bezierCurveTo(354, 114, 380, 260, 364, 404);
      ctx.bezierCurveTo(324, 420, 286, 412, 268, 396);
      ctx.lineTo(212, 396);
      ctx.bezierCurveTo(194, 412, 156, 420, 116, 404);
      ctx.closePath();
      ctx.fill();

      // Shoulders / Salon cape
      ctx.fillStyle = '#332C28';
      ctx.beginPath();
      ctx.moveTo(92, 464);
      ctx.quadraticCurveTo(148, 408, 214, 400);
      ctx.lineTo(266, 400);
      ctx.quadraticCurveTo(332, 408, 388, 464);
      ctx.closePath();
      ctx.fill();

      // Neck & Square-round natural face contour
      ctx.fillStyle = '#E5BE9E';
      ctx.fillRect(216, 344, 48, 62);
      const skinGrad = ctx.createLinearGradient(0, 150, 0, 360);
      skinGrad.addColorStop(0, '#F3D4BA');
      skinGrad.addColorStop(1, '#E3B898');
      ctx.fillStyle = skinGrad;
      ctx.beginPath();
      ctx.moveTo(162, 216);
      ctx.bezierCurveTo(162, 156, 196, 144, 240, 144);
      ctx.bezierCurveTo(284, 144, 318, 156, 318, 216);
      ctx.lineTo(312, 298);
      ctx.bezierCurveTo(306, 332, 276, 350, 240, 352);
      ctx.bezierCurveTo(204, 350, 174, 332, 168, 298);
      ctx.closePath();
      ctx.fill();

      // Subtle facial features
      ctx.strokeStyle = '#5B4338';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(188, 224);
      ctx.quadraticCurveTo(204, 217, 220, 224);
      ctx.moveTo(260, 224);
      ctx.quadraticCurveTo(276, 217, 292, 224);
      ctx.stroke();
      ctx.fillStyle = '#2A201C';
      ctx.beginPath();
      ctx.arc(204, 236, 3.6, 0, Math.PI * 2);
      ctx.arc(276, 236, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#A86759';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(222, 304);
      ctx.quadraticCurveTo(240, 313, 258, 304);
      ctx.stroke();

      // Curtain eight-bangs framing cheekbones
      ctx.fillStyle = hairGrad;
      ctx.beginPath();
      ctx.moveTo(144, 278);
      ctx.bezierCurveTo(142, 170, 184, 120, 240, 122);
      ctx.bezierCurveTo(296, 120, 338, 170, 336, 278);
      ctx.bezierCurveTo(314, 244, 298, 190, 240, 166);
      ctx.bezierCurveTo(182, 190, 166, 244, 144, 278);
      ctx.closePath();
      ctx.fill();

      // Footer info card
      ctx.fillStyle = '#FFFDF9';
      ctx.fillRect(36, 476, 408, 56);
      ctx.fillStyle = '#15803D';
      ctx.fillRect(36, 476, 8, 56);
      ctx.fillStyle = '#1C1917';
      ctx.font = 'bold 17px "Microsoft YaHei", sans-serif';
      ctx.fillText('门店自然光素颜样张 · 方圆脸细软锁骨发', 58, 502);
      ctx.fillStyle = '#78716C';
      ctx.font = '13px "Microsoft YaHei", sans-serif';
      ctx.fillText('无美颜瘦脸 · 3度原生发底色 · 真实骨相比例可测量', 58, 522);
    } else if (variant === 'heavy_retouch') {
      const grad = ctx.createLinearGradient(0, 0, 480, 560);
      grad.addColorStop(0, '#FFE4F1');
      grad.addColorStop(0.5, '#F3E8FF');
      grad.addColorStop(1, '#E0E7FF');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 480, 560);

      // Artificial neon beauty halo
      const halo = ctx.createRadialGradient(240, 238, 40, 240, 238, 185);
      halo.addColorStop(0, 'rgba(255,255,255,0.95)');
      halo.addColorStop(1, 'rgba(244,114,182,0.12)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(240, 238, 185, 0, Math.PI * 2);
      ctx.fill();

      // Over-saturated purple-pink fantasy hair
      ctx.fillStyle = '#7E3F8F';
      ctx.beginPath();
      ctx.moveTo(94, 418);
      ctx.bezierCurveTo(70, 230, 118, 96, 240, 96);
      ctx.bezierCurveTo(362, 96, 410, 230, 386, 418);
      ctx.closePath();
      ctx.fill();

      // Liquify-warped extreme V-chin face + oversized anime eyes
      ctx.fillStyle = '#FFF9FB';
      ctx.beginPath();
      ctx.moveTo(164, 206);
      ctx.quadraticCurveTo(240, 138, 316, 206);
      ctx.quadraticCurveTo(298, 312, 240, 366);
      ctx.quadraticCurveTo(182, 312, 164, 206);
      ctx.fill();

      ctx.fillStyle = '#EC4899';
      ctx.beginPath();
      ctx.arc(204, 238, 11, 0, Math.PI * 2);
      ctx.arc(276, 238, 11, 0, Math.PI * 2);
      ctx.fill();

      // Footer warning card
      ctx.fillStyle = '#FEF2F2';
      ctx.fillRect(36, 476, 408, 56);
      ctx.fillStyle = '#DC2626';
      ctx.fillRect(36, 476, 8, 56);
      ctx.fillStyle = '#991B1B';
      ctx.font = 'bold 17px "Microsoft YaHei", sans-serif';
      ctx.fillText('高P网图样张 · 十级磨皮 + 液化锥子脸照骗', 58, 502);
      ctx.fillStyle = '#B91C1C';
      ctx.font = '13px "Microsoft YaHei", sans-serif';
      ctx.fillText('发丝纹理丢失 · 骨相严重失真 (预期失真分 ≥ 0.70 拦截)', 58, 522);
    } else {
      ctx.fillStyle = '#EFEAE2';
      ctx.fillRect(0, 0, 480, 560);

      // Digital salon gram scale body
      ctx.fillStyle = '#1C1917';
      ctx.beginPath();
      ctx.roundRect(72, 96, 336, 366, 28);
      ctx.fill();

      // Stainless weighing platform & matte black mixing bowl
      ctx.fillStyle = '#57534E';
      ctx.beginPath();
      ctx.arc(240, 246, 122, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#262220';
      ctx.beginPath();
      ctx.arc(240, 246, 106, 0, Math.PI * 2);
      ctx.fill();

      // Swirled Wella 6/77 + 0/11 + 6% cream mixture inside bowl
      const cream = ctx.createRadialGradient(226, 232, 12, 240, 246, 88);
      cream.addColorStop(0, '#C69268');
      cream.addColorStop(0.6, '#8D5834');
      cream.addColorStop(1, '#58351E');
      ctx.fillStyle = cream;
      ctx.beginPath();
      ctx.arc(240, 246, 86, 0, Math.PI * 2);
      ctx.fill();

      // LCD readout window on scale
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.roundRect(128, 386, 224, 52, 10);
      ctx.fill();
      ctx.fillStyle = '#4ADE80';
      ctx.font = 'bold 26px Consolas, monospace';
      ctx.fillText('100.0 g  TARE', 152, 421);

      // Footer label card
      ctx.fillStyle = '#FFFDF9';
      ctx.fillRect(36, 476, 408, 56);
      ctx.fillStyle = '#B45309';
      ctx.fillRect(36, 476, 8, 56);
      ctx.fillStyle = '#1C1917';
      ctx.font = 'bold 16px "Microsoft YaHei", sans-serif';
      ctx.fillText('调膏台电子秤实拍 · 6/77(40g)+0/11(10g)+6%(50g)', 56, 502);
      ctx.fillStyle = '#78716C';
      ctx.font = '13px "Microsoft YaHei", sans-serif';
      ctx.fillText('零蓝牙硬件依赖 · 随手拍碗留存色号与双氧克重凭据', 56, 522);
    }
  }

  const blob = await new Promise<Blob>((resolve) => {
    canvas.toBlob((b) => resolve(b ?? new Blob([], { type: 'image/png' })), 'image/png', 0.9);
  });
  const filenameMap = {
    raw_salon: 'salon_raw_sample.png',
    heavy_retouch: 'web_heavy_filter_sample.png',
    dye_bowl: 'dye_bowl_scale.png',
  };
  return new File([blob], filenameMap[variant], { type: 'image/png' });
}
