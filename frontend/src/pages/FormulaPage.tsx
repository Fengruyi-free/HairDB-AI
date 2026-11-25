import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertOctagon,
  Beaker,
  BrainCircuit,
  CheckCircle2,
  Coins,
  Clock,
  FlaskConical,
  Loader2,
  ShieldAlert,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import {
  SEED_DEMO_CUSTOMERS_FALLBACK,
  TOP5_BRANDS,
} from '../constants/dictionary';
import {
  ApiRequestError,
  computeOfflineGuardrailPreview,
  fetchBrandDyes,
  fetchCustomers,
  streamFormulaCalculate,
  validateFormula,
} from '../services/api';
import type {
  CustomerProfile,
  DyeBrandGroup,
  FormulaCalculateResultPayload,
  FormulaValidateRequest,
  FormulaValidateResponse,
  LMMeta,
} from '../types/api';
import { CopyCommandButton } from '../components/CopyCommandButton';
import { GuardrailAlertCard } from '../components/GuardrailAlertCard';
import { ThinkingStreamPanel } from '../components/ThinkingStreamPanel';

interface FormulaPageProps {
  isMobilePreview: boolean;
  onRecordTelemetry: (meta: LMMeta) => void;
  onOpenConnectionModal: () => void;
}

export const FormulaPage: React.FC<FormulaPageProps> = ({
  isMobilePreview,
  onRecordTelemetry,
  onOpenConnectionModal,
}) => {
  const [customers, setCustomers] = useState<CustomerProfile[]>([]);
  const [customersOffline, setCustomersOffline] = useState(false);
  const [brandGroups, setBrandGroups] = useState<DyeBrandGroup[]>([]);

  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('CUST-1001');
  const [form, setForm] = useState<FormulaValidateRequest>({
    customer_uid: 'CUST-1001',
    brand_code: 'WELLA',
    service_type: 'color',
    current_base_level: 3,
    target_level: 7,
    target_color_name: '冷茶棕',
    is_multi_section: true,
    damage_level: 3,
    grey_hair_ratio: 40,
    has_black_dye_history: true,
    has_wax_history: false,
    bleach_count_last_year: 0,
    allergy_history: '',
    requested_peroxide_vol: 9,
  });
  const [extraNotes, setExtraNotes] = useState<string>('');
  const [enableThinking, setEnableThinking] = useState<boolean>(true);

  const [validation, setValidation] = useState<FormulaValidateResponse | null>(null);
  const [validating, setValidating] = useState(false);
  const [isOfflineValidation, setIsOfflineValidation] = useState(false);

  const [isStreaming, setIsStreaming] = useState(false);
  const [thinkingText, setThinkingText] = useState('');
  const [contentStreamText, setContentStreamText] = useState('');
  const [calcResult, setCalcResult] = useState<FormulaCalculateResultPayload | null>(null);
  const [calcTelemetry, setCalcTelemetry] = useState<LMMeta | null>(null);
  const [calcError, setCalcError] = useState<{ message: string; isOffline: boolean } | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  // Load customers & Top-5 brand dye dictionary
  useEffect(() => {
    let active = true;
    fetchCustomers()
      .then((list) => {
        if (!active) return;
        setCustomers(list);
        setCustomersOffline(false);
      })
      .catch(() => {
        if (!active) return;
        setCustomers(SEED_DEMO_CUSTOMERS_FALLBACK);
        setCustomersOffline(true);
      });

    fetchBrandDyes()
      .then((groups) => {
        if (active) setBrandGroups(groups);
      })
      .catch(() => {
        // Graceful fallback to static Top-5 brand selector
      });

    return () => {
      active = false;
      abortRef.current?.abort();
    };
  }, []);

  // Debounced deterministic guardrail pre-check on every critical field change
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setValidating(true);
      try {
        // Omit customer_uid only if user selected custom blank customer
        const payload: FormulaValidateRequest = {
          ...form,
          customer_uid: form.customer_uid || undefined,
        };
        const res = await validateFormula(payload);
        if (!cancelled) {
          setValidation(res);
          setIsOfflineValidation(false);
        }
      } catch (err) {
        if (!cancelled) {
          // If customer_uid 404 or offline, run deterministic R01-R08 mirror so safety alert never blanks
          const isOffline = err instanceof ApiRequestError ? err.isOffline : true;
          setValidation(computeOfflineGuardrailPreview(form));
          setIsOfflineValidation(isOffline);
        }
      } finally {
        if (!cancelled) setValidating(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [form]);

  const applyDemoCustomer = useCallback(
    (uid: string) => {
      const apiMatch = customers.find((c) => c.customer_uid === uid);
      const fallbackPreset = SEED_DEMO_CUSTOMERS_FALLBACK.find((c) => c.customer_uid === uid);
      const profile = apiMatch ?? fallbackPreset;
      if (!profile) return;

      setSelectedCustomerId(uid);
      setCalcResult(null);
      setThinkingText('');
      setContentStreamText('');
      setCalcError(null);

      const overrides = fallbackPreset?.presetFormulaOverrides;
      setForm((prev) => ({
        ...prev,
        customer_uid: customersOffline ? undefined : profile.customer_uid,
        service_type: overrides?.service_type ?? prev.service_type,
        current_base_level: overrides?.current_base_level ?? prev.current_base_level,
        target_level: overrides?.target_level ?? prev.target_level,
        target_color_name: overrides?.target_color_name ?? prev.target_color_name,
        is_multi_section: overrides?.is_multi_section ?? prev.is_multi_section,
        grey_hair_ratio: overrides?.grey_hair_ratio ?? prev.grey_hair_ratio,
        requested_peroxide_vol: overrides?.requested_peroxide_vol ?? prev.requested_peroxide_vol,
        damage_level: profile.current_damage_level ?? 2,
        has_black_dye_history: Boolean(profile.has_black_dye_history),
        has_wax_history: Boolean(profile.has_wax_history),
        bleach_count_last_year: Number(profile.bleach_count_last_year ?? 0),
        allergy_history: profile.allergy_history ?? '',
      }));
    },
    [customers, customersOffline]
  );

  const handleCalculateSSE = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsStreaming(true);
    setThinkingText('');
    setContentStreamText('');
    setCalcResult(null);
    setCalcTelemetry(null);
    setCalcError(null);

    try {
      await streamFormulaCalculate(
        {
          ...form,
          customer_uid: customersOffline ? undefined : form.customer_uid || undefined,
          extra_notes: extraNotes.trim() || undefined,
          enable_thinking: enableThinking,
        },
        {
          onGuardrail: (g) => {
            setValidation(g);
            setIsOfflineValidation(false);
          },
          onThinking: (delta) => {
            setThinkingText((prev) => prev + delta);
          },
          onContent: (delta) => {
            setContentStreamText((prev) => prev + delta);
          },
          onResult: (res) => {
            setCalcResult(res);
          },
          onTelemetry: (meta) => {
            setCalcTelemetry(meta);
            onRecordTelemetry(meta);
          },
          onError: (errPayload) => {
            setCalcError({
              message: `${errPayload.error_code}: ${errPayload.message}`,
              isOffline: false,
            });
          },
          onDone: () => {
            setIsStreaming(false);
          },
        },
        controller.signal
      );
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setCalcError({ message: err.message, isOffline: err.isOffline });
      } else {
        setCalcError({
          message: err instanceof Error ? err.message : '流式配方精算中断',
          isOffline: false,
        });
      }
    } finally {
      setIsStreaming(false);
    }
  };

  const activeBrandDyes =
    brandGroups
      .find((g) => g.brand_code === form.brand_code)
      ?.items.filter((i) => i.category !== 'peroxide')
      .slice(0, 8) ?? [];

  const isRedBlocked = validation?.overall_level === 'RED';

  return (
    <div className="space-y-6">
      {/* Top Banner + 1-Click High Risk Customer Presets */}
      <div className="salon-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FEE2E2] px-3 py-1 text-xs font-bold text-[#B91C1C]">
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>发型师端 · R01–R08 化学安全硬护栏 + Qwen 深度思考精算</span>
            </div>
            <h1 className="mt-2 text-xl font-extrabold text-[#1C1917] sm:text-2xl">
              染烫配方精算与防翻车安全硬护栏
            </h1>
            <p className="mt-1 text-sm text-[#57534E]">
              确定性化学规则先于大模型拦截黑油爆顶、漂后棉化断发与苯二胺过敏，杜绝县域门店赔钱伤客事故。
            </p>
          </div>
          {customersOffline && (
            <span className="rounded-xl border border-[#FCD34D] bg-[#FFFBEB] px-3 py-1.5 text-xs font-semibold text-[#92400E]">
              后端未连接 · 已载入契约一致演示顾客档案兜底
            </span>
          )}
        </div>

        <div className="mt-4 border-t border-[#E6DFD5] pt-4">
          <div className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#78716C]">
            <FlaskConical className="h-4 w-4 text-[#B45309]" />
            <span>1 秒防翻车演示 · 一键调取典型高危/绿牌老客档案：</span>
          </div>
          <div
            className={
              isMobilePreview
                ? 'grid grid-cols-1 gap-2.5'
                : 'grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4'
            }
          >
            {SEED_DEMO_CUSTOMERS_FALLBACK.map((demo) => {
              const liveCust = customers.find((c) => c.customer_uid === demo.customer_uid);
              const active = selectedCustomerId === demo.customer_uid;
              const badgeColor =
                demo.expectedGuardrail === 'RED'
                  ? 'bg-[#FEE2E2] text-[#B91C1C]'
                  : 'bg-[#DCFCE7] text-[#166534]';

              return (
                <button
                  key={demo.customer_uid}
                  type="button"
                  onClick={() => applyDemoCustomer(demo.customer_uid)}
                  className={`touch-btn flex flex-col items-start justify-between rounded-xl border p-3.5 text-left cursor-pointer ${
                    active
                      ? 'border-2 border-[#1C1917] bg-white shadow-sm'
                      : 'border-[#E6DFD5] bg-[#FAF8F5] hover:bg-white'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-[#1C1917]">
                      {liveCust?.name ?? demo.name}
                    </span>
                    <span
                      className={`shrink-0 whitespace-nowrap rounded-md px-2 py-0.5 text-[10px] font-extrabold ${badgeColor}`}
                    >
                      {demo.expectedGuardrail === 'RED' ? '高危红牌' : '绿牌标杆'}
                    </span>
                  </div>
                  <span className="mt-1.5 text-xs leading-snug text-[#57534E]">{demo.demoTag}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Real-time Guardrail Alert Card */}
      <GuardrailAlertCard
        validation={validation}
        loading={validating}
        isOfflinePreview={isOfflineValidation}
      />

      {/* Main Two-Column Workspace */}
      <div
        className={
          isMobilePreview ? 'flex flex-col gap-5' : 'grid grid-cols-1 gap-6 xl:grid-cols-12'
        }
      >
        {/* Left: Touch Formula Controls */}
        <div className={isMobilePreview ? 'space-y-5' : 'space-y-5 xl:col-span-6'}>
          <div className="salon-card space-y-5 p-5">
            {/* Brand Selection */}
            <div>
              <label className="mb-2 block text-sm font-bold text-[#1C1917]">
                1. 店内染膏品牌字典（Top-5 下沉主流品牌）
              </label>
              <div
                className={
                  isMobilePreview
                    ? 'grid grid-cols-2 gap-2'
                    : 'grid grid-cols-2 gap-2 sm:grid-cols-3'
                }
              >
                {TOP5_BRANDS.map((b) => (
                  <button
                    key={b.code}
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, brand_code: b.code }))}
                    className={`touch-btn flex flex-col items-start justify-center rounded-xl border px-3 py-2 text-left cursor-pointer ${
                      form.brand_code === b.code
                        ? 'border-2 border-[#B45309] bg-[#FFFBEB]'
                        : 'border-[#E6DFD5] bg-[#FAF8F5] hover:bg-white'
                    }`}
                  >
                    <span className="text-xs font-extrabold text-[#1C1917]">{b.name}</span>
                    <span className="text-[11px] text-[#78716C]">{b.positioning}</span>
                  </button>
                ))}
              </div>

              {activeBrandDyes.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {activeBrandDyes.map((dye) => (
                    <button
                      key={dye.code_id}
                      type="button"
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          target_color_name: dye.color_name,
                          target_level: dye.target_level > 0 ? dye.target_level : p.target_level,
                        }))
                      }
                      className="min-h-[38px] rounded-lg border border-[#E6DFD5] bg-white px-2.5 py-1 text-xs font-medium text-[#57534E] hover:border-[#B45309] hover:text-[#92400E] cursor-pointer"
                    >
                      {dye.color_code} · {dye.color_name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Service Type */}
            <div>
              <label className="mb-2 block text-sm font-bold text-[#1C1917]">
                2. 本次施工工艺类型
              </label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { v: 'color', l: '单染免漂' },
                  { v: 'bleach_color', l: '漂染潮色' },
                  { v: 'perm', l: '质感热烫' },
                  { v: 'perm_and_color', l: '同日烫染' },
                ].map((s) => (
                  <button
                    key={s.v}
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, service_type: s.v }))}
                    className={`touch-btn rounded-xl border text-xs font-bold cursor-pointer ${
                      form.service_type === s.v
                        ? 'border-[#1C1917] bg-[#1C1917] text-white'
                        : 'border-[#E6DFD5] bg-[#FAF8F5] text-[#1C1917] hover:bg-white'
                    }`}
                  >
                    {s.l}
                  </button>
                ))}
              </div>
            </div>

            {/* Base Level, Target Level & Target Color */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 flex justify-between text-xs font-bold text-[#1C1917]">
                  <span>当前底色度数</span>
                  <span className="font-mono text-[#B45309]">{form.current_base_level} 度</span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[3, 5, 7, 8].map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, current_base_level: lvl }))}
                      className={`touch-btn rounded-xl border font-mono text-xs font-bold cursor-pointer ${
                        form.current_base_level === lvl
                          ? 'border-[#B45309] bg-[#B45309] text-white'
                          : 'border-[#E6DFD5] bg-[#FAF8F5] text-[#1C1917]'
                      }`}
                    >
                      {lvl}度
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex justify-between text-xs font-bold text-[#1C1917]">
                  <span>目标色度</span>
                  <span className="font-mono text-[#4D7C5F]">{form.target_level} 度</span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {[5, 6, 7, 8, 9].map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, target_level: lvl }))}
                      className={`touch-btn rounded-xl border font-mono text-xs font-bold cursor-pointer ${
                        form.target_level === lvl
                          ? 'border-[#4D7C5F] bg-[#4D7C5F] text-white'
                          : 'border-[#E6DFD5] bg-[#FAF8F5] text-[#1C1917]'
                      }`}
                    >
                      {lvl}度
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-[#1C1917]">
                目标色号 / 色系名称（支持快捷点选）
              </label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {['免漂摩卡棕', '深咖啡棕', '冷茶棕', '6/0 深自然棕盖白发', '青木亚麻灰'].map(
                  (name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, target_color_name: name }))}
                      className={`min-h-[40px] rounded-xl border px-3 text-xs font-semibold cursor-pointer ${
                        form.target_color_name === name
                          ? 'border-[#B45309] bg-[#FEF3C7] text-[#92400E]'
                          : 'border-[#E6DFD5] bg-[#FAF8F5] text-[#57534E]'
                      }`}
                    >
                      {name}
                    </button>
                  )
                )}
              </div>
              <input
                type="text"
                value={form.target_color_name}
                onChange={(e) => setForm((p) => ({ ...p, target_color_name: e.target.value }))}
                className="min-h-[48px] w-full rounded-xl border border-[#E6DFD5] bg-[#FAF8F5] px-3.5 text-sm font-semibold text-[#1C1917] focus:border-[#B45309] focus:bg-white focus:outline-none"
              />
            </div>

            {/* Peroxide Vol & Damage Level */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#1C1917]">
                  拟用双氧奶浓度 (%)
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {[3, 6, 9, 12].map((vol) => (
                    <button
                      key={vol}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, requested_peroxide_vol: vol }))}
                      className={`touch-btn rounded-xl border font-mono text-sm font-extrabold cursor-pointer ${
                        form.requested_peroxide_vol === vol
                          ? vol === 12
                            ? 'border-[#DC2626] bg-[#DC2626] text-white'
                            : 'border-[#1C1917] bg-[#1C1917] text-white'
                          : 'border-[#E6DFD5] bg-[#FAF8F5] text-[#1C1917]'
                      }`}
                    >
                      {vol}%
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-[#1C1917]">
                  当前发质受损度 (1–5级)
                </label>
                <div className="grid grid-cols-5 gap-1.5">
                  {[1, 2, 3, 4, 5].map((dmg) => (
                    <button
                      key={dmg}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, damage_level: dmg }))}
                      className={`touch-btn rounded-xl border font-mono text-xs font-extrabold cursor-pointer ${
                        form.damage_level === dmg
                          ? dmg >= 4
                            ? 'border-[#DC2626] bg-[#DC2626] text-white'
                            : 'border-[#B45309] bg-[#B45309] text-white'
                          : 'border-[#E6DFD5] bg-[#FAF8F5] text-[#1C1917]'
                      }`}
                    >
                      {dmg}级
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Chemical History & Grey Ratio Toggles */}
            <div className="space-y-3 rounded-2xl border border-[#E6DFD5] bg-[#FAF8F5] p-4">
              <div className="text-xs font-extrabold text-[#1C1917]">
                化学禁忌史与白发/多段发状态（点选即时触发 R01–R08 校验）
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() =>
                    setForm((p) => ({ ...p, has_black_dye_history: !p.has_black_dye_history }))
                  }
                  className={`touch-btn flex items-center justify-between rounded-xl border px-3.5 text-xs font-bold cursor-pointer ${
                    form.has_black_dye_history
                      ? 'border-[#DC2626] bg-[#FEF2F2] text-[#991B1B]'
                      : 'border-[#E6DFD5] bg-white text-[#57534E]'
                  }`}
                >
                  <span>近2年黑油/泡泡黑史 (R02)</span>
                  <span>{form.has_black_dye_history ? '有 [高危]' : '无'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, has_wax_history: !p.has_wax_history }))}
                  className={`touch-btn flex items-center justify-between rounded-xl border px-3.5 text-xs font-bold cursor-pointer ${
                    form.has_wax_history
                      ? 'border-[#DC2626] bg-[#FEF2F2] text-[#991B1B]'
                      : 'border-[#E6DFD5] bg-white text-[#57534E]'
                  }`}
                >
                  <span>近1年打蜡/金属盐史 (R03)</span>
                  <span>{form.has_wax_history ? '有 [高危]' : '无'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, is_multi_section: !p.is_multi_section }))}
                  className={`touch-btn flex items-center justify-between rounded-xl border px-3.5 text-xs font-bold cursor-pointer ${
                    form.is_multi_section
                      ? 'border-[#D97706] bg-[#FFFBEB] text-[#92400E]'
                      : 'border-[#E6DFD5] bg-white text-[#57534E]'
                  }`}
                >
                  <span>新生黑根+旧染多段色 (R06)</span>
                  <span>{form.is_multi_section ? '是 [分段]' : '否'}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setForm((p) => ({
                      ...p,
                      allergy_history: p.allergy_history ? '' : '对苯二胺(PPD)头皮发红瘙痒史',
                    }))
                  }
                  className={`touch-btn flex items-center justify-between rounded-xl border px-3.5 text-xs font-bold cursor-pointer ${
                    form.allergy_history
                      ? 'border-[#DC2626] bg-[#FEF2F2] text-[#991B1B]'
                      : 'border-[#E6DFD5] bg-white text-[#57534E]'
                  }`}
                >
                  <span>头皮染膏过敏史 (R01)</span>
                  <span>{form.allergy_history ? '有 [禁触头皮]' : '无'}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <div className="mb-1 text-xs font-semibold text-[#57534E]">
                    白发占比：{form.grey_hair_ratio}%
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {[0, 20, 40, 60].map((ratio) => (
                      <button
                        key={ratio}
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, grey_hair_ratio: ratio }))}
                        className={`min-h-[42px] rounded-lg border font-mono text-xs font-bold cursor-pointer ${
                          form.grey_hair_ratio === ratio
                            ? 'border-[#1C1917] bg-[#1C1917] text-white'
                            : 'border-[#E6DFD5] bg-white text-[#57534E]'
                        }`}
                      >
                        {ratio}%
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1 text-xs font-semibold text-[#57534E]">
                    近1年漂发次数：{form.bleach_count_last_year} 次
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {[0, 1, 2, 3].map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, bleach_count_last_year: cnt }))}
                        className={`min-h-[42px] rounded-lg border font-mono text-xs font-bold cursor-pointer ${
                          form.bleach_count_last_year === cnt
                            ? 'border-[#1C1917] bg-[#1C1917] text-white'
                            : 'border-[#E6DFD5] bg-white text-[#57534E]'
                        }`}
                      >
                        {cnt}次
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Thinking Toggle & Extra Notes */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setEnableThinking((prev) => !prev)}
                className={`touch-btn inline-flex items-center gap-2 rounded-xl border px-3.5 text-xs font-bold cursor-pointer ${
                  enableThinking
                    ? 'border-[#B45309] bg-[#FFFBEB] text-[#92400E]'
                    : 'border-[#E6DFD5] bg-[#FAF8F5] text-[#57534E]'
                }`}
              >
                <BrainCircuit className="h-4 w-4" />
                <span>深度思考模式 (&lt;think&gt;)：{enableThinking ? '已开启' : '快速模式'}</span>
              </button>

              <input
                type="text"
                value={extraNotes}
                onChange={(e) => setExtraNotes(e.target.value)}
                placeholder="附加备注（选填，如：顾客赶时间/发尾偏干）"
                className="min-h-[48px] flex-1 rounded-xl border border-[#E6DFD5] bg-[#FAF8F5] px-3.5 text-xs text-[#1C1917] focus:border-[#B45309] focus:bg-white focus:outline-none"
              />
            </div>

            {/* Red Block Protection Notice + SSE Action Button */}
            {isRedBlocked && (
              <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] p-3.5 text-xs text-[#991B1B]">
                <strong>红牌危险工艺预检警告：</strong>
                当前参数已触发确定性安全红线！点击下方按钮将通过 SSE 流实时验证后端硬护栏强制阻断直接出方并下发安全处置要求。
              </div>
            )}

            <button
              type="button"
              onClick={handleCalculateSSE}
              disabled={isStreaming}
              className={`touch-btn flex w-full items-center justify-center gap-2.5 rounded-2xl px-6 py-3.5 text-base font-extrabold text-white shadow-md cursor-pointer disabled:cursor-not-allowed disabled:opacity-55 ${
                isRedBlocked
                  ? 'bg-[#B91C1C] hover:bg-[#991B1B]'
                  : 'bg-[#1C1917] hover:bg-[#292524]'
              }`}
            >
              {isStreaming ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin text-[#FBBF24]" />
                  <span>正在流式推导多段色克重配比...</span>
                </>
              ) : isRedBlocked ? (
                <>
                  <AlertOctagon className="h-5 w-5 text-[#FDE047]" />
                  <span>深度思考精算配方（红牌拦截验证 · 仅下发安全处方）</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-5 w-5 text-[#FBBF24]" />
                  <span>深度思考精算配方 (SSE 流式)</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right: Collapsible <think> Stream + Segmented Formula Plan Cards */}
        <div className={isMobilePreview ? 'space-y-5' : 'space-y-5 xl:col-span-6'}>
          {calcError && (
            <div className="rounded-2xl border-2 border-[#F59E0B] bg-[#FFFBEB] p-5 text-xs text-[#92400E]">
              <div className="flex items-start gap-2.5">
                <WifiOff className="mt-0.5 h-5 w-5 shrink-0" />
                <div className="space-y-2">
                  <div className="text-sm font-extrabold">流式精算提示</div>
                  <p>{calcError.message}</p>
                  <div className="flex flex-wrap gap-2">
                    {calcError.isOffline && (
                      <button
                        type="button"
                        onClick={onOpenConnectionModal}
                        className="touch-btn rounded-xl bg-[#B45309] px-4 font-bold text-white cursor-pointer"
                      >
                        配置后端连接
                      </button>
                    )}
                    <CopyCommandButton compact />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Collapsible <think> Stream Panel */}
          <ThinkingStreamPanel
            thinkingText={thinkingText}
            contentStreamText={contentStreamText}
            isStreaming={isStreaming}
            telemetry={calcTelemetry}
          />

          {calcResult ? (
            <div className="salon-card space-y-5 p-5">
              {/* Header + Post-Check Status Badge */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E6DFD5] pb-4">
                <div>
                  <div className="text-xs font-bold text-[#78716C]">
                    品牌体系：{calcResult.formula_plan.brand_name}
                  </div>
                  <h2 className="mt-1 text-lg font-extrabold text-[#1C1917]">
                    {calcResult.formula_plan.plan_title}
                  </h2>
                </div>

                {/* Post-check status badge */}
                <div
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold ${
                    calcResult.guardrail_post_check.overall_level === 'RED'
                      ? 'bg-[#FEE2E2] text-[#B91C1C]'
                      : calcResult.guardrail_post_check.overall_level === 'YELLOW'
                        ? 'bg-[#FEF3C7] text-[#92400E]'
                        : 'bg-[#DCFCE7] text-[#166534]'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    配方后检：{calcResult.guardrail_post_check.overall_level}
                    {calcResult.guardrail_post_check.post_check_violations.length > 0
                      ? ` (${calcResult.guardrail_post_check.post_check_violations.length}项拦截修正)`
                      : ' · 无超标幻觉'}
                  </span>
                </div>
              </div>

              {calcTelemetry?.lm_mode === 'rule_fallback' && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">
                  <span>
                    当前为规则底座兜底输出（LM Studio 未加载模型）。加载模型后可查看完整 &lt;think&gt; 化学推导：
                  </span>
                  <CopyCommandButton compact />
                </div>
              )}

              {/* Post-check violations if any */}
              {calcResult.guardrail_post_check.post_check_violations.length > 0 && (
                <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] p-3.5 text-xs text-[#991B1B]">
                  <div className="font-extrabold">后检拦截违规记录：</div>
                  <ul className="mt-1 list-disc pl-4 space-y-1">
                    {calcResult.guardrail_post_check.post_check_violations.map((v, idx) => (
                      <li key={idx}>
                        {typeof v === 'string' ? v : `${v.rule_id}: ${v.reason}`}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Segmented Recipe Steps */}
              {calcResult.formula_plan.steps.length > 0 ? (
                <div className="space-y-3.5">
                  {calcResult.formula_plan.steps.map((step, idx) => (
                    <div
                      key={idx}
                      className="rounded-2xl border border-[#E6DFD5] bg-[#FAF8F5] p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#1C1917] font-mono text-xs font-bold text-white">
                            {idx + 1}
                          </span>
                          <h3 className="text-sm font-extrabold text-[#1C1917]">
                            {step.section}
                          </h3>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-mono text-xs font-bold text-[#B45309] border border-[#E6DFD5] tabular-nums">
                          <Clock className="h-3.5 w-3.5" />
                          停留 {step.wait_minutes} min
                        </span>
                      </div>

                      {/* Mix Grams Grid */}
                      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {step.mix.map((m, mIdx) => (
                          <div
                            key={mIdx}
                            className="rounded-xl border border-[#E6DFD5] bg-white p-2.5"
                          >
                            <div className="font-mono text-xs font-extrabold text-[#B45309]">
                              {m.code}
                            </div>
                            <div className="mt-0.5 text-xs text-[#57534E]">{m.name}</div>
                            <div className="mt-1 font-mono text-base font-extrabold text-[#1C1917] tabular-nums">
                              {m.grams} g
                            </div>
                          </div>
                        ))}
                      </div>

                      {step.tip && (
                        <div className="mt-3 rounded-xl bg-white/90 px-3 py-2 text-xs text-[#57534E]">
                          <strong className="text-[#1C1917]">涂抹手法提示：</strong>
                          {step.tip}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : calcResult.guardrail_post_check.overall_level === 'RED' ? (
                <div className="rounded-2xl border-2 border-[#EF4444] bg-[#FEF2F2] p-5 text-sm text-[#991B1B]">
                  <div className="flex items-center gap-2 font-extrabold">
                    <AlertOctagon className="h-5 w-5 shrink-0 text-[#DC2626]" />
                    <span>安全红牌硬护栏强制拦截 · 已停止下发直接上头配方</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed">
                    后端化学安全引擎判定当前发质或禁忌史命中 RED 红线（`formula_plan.steps` 已强制清空），严禁直接调配染膏上头！请严格执行以下门店安全处方：
                  </p>
                  {calcResult.formula_plan.risk_warnings.length > 0 && (
                    <ul className="mt-3 space-y-1.5 rounded-xl bg-white/90 p-3.5 text-xs font-semibold text-[#7F1D1D]">
                      {calcResult.formula_plan.risk_warnings.map((w, idx) => (
                        <li key={idx}>• {w}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : (
                <div className="rounded-2xl border-2 border-[#F59E0B] bg-[#FFFBEB] p-5 text-sm text-[#92400E]">
                  <div className="flex items-center gap-2 font-extrabold">
                    <ShieldAlert className="h-5 w-5 shrink-0 text-[#D97706]" />
                    <span>复杂/非单染工艺保护 · 需店长或主理发型师现场人工复核</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed">
                    当前请求涉及多段发色差、漂染潮色或烫染叠加等需现场实测弹性的工艺，系统不做盲目一键克重下发，请店长结合发束测试按以下规范人工核定：
                  </p>
                  {calcResult.formula_plan.risk_warnings.length > 0 && (
                    <ul className="mt-3 space-y-1.5 rounded-xl bg-white/90 p-3.5 text-xs font-semibold text-[#78350F]">
                      {calcResult.formula_plan.risk_warnings.map((w, idx) => (
                        <li key={idx}>• {w}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Material Cost & Risk Warnings Footer */}
              <div className="grid grid-cols-1 gap-3 border-t border-[#E6DFD5] pt-4 sm:grid-cols-2">
                <div className="flex items-center gap-3 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] p-3.5">
                  <Coins className="h-6 w-6 shrink-0 text-[#15803D]" />
                  <div>
                    <div className="text-xs text-[#166534]">单次药水克重精准成本核算</div>
                    <div className="font-mono text-lg font-extrabold text-[#15803D] tabular-nums">
                      ¥{calcResult.formula_plan.estimated_material_cost_rmb.toFixed(1)} 元
                    </div>
                  </div>
                </div>

                {calcResult.formula_plan.risk_warnings.length > 0 && (
                  <div className="rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-3.5 text-xs text-[#92400E]">
                    <div className="font-extrabold">门店安全施工叮嘱：</div>
                    <ul className="mt-1 space-y-0.5">
                      {calcResult.formula_plan.risk_warnings.map((w, i) => (
                        <li key={i}>• {w}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          ) : (
            !isStreaming && (
              <div className="salon-card flex min-h-[360px] flex-col items-center justify-center p-6 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FAF8F5] text-[#B45309] border border-[#E6DFD5]">
                  <Beaker className="h-7 w-7" />
                </div>
                <h3 className="mt-4 text-base font-extrabold text-[#1C1917]">
                  分段克重配方与成本精算面板
                </h3>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#78716C]">
                  可先点选顶部「黑油史张姐 / 漂发2次小林 / 过敏史王阿姨 / 绿牌李同学」体验毫秒级硬护栏拦截，再点击「深度思考精算配方」观察 Qwen 实时 &lt;think&gt; 推理流与分段配比表。
                </p>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
};
