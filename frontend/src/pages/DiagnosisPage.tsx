import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  EyeOff,
  FileCheck2,
  FlaskConical,
  Flame,
  ImagePlus,
  Loader2,
  ShieldCheck,
  Sparkles,
  Star,
  Upload,
  UserCheck,
  WifiOff,
} from 'lucide-react';
import {
  DAILY_CARE_LEVELS,
  formatTagValue,
} from '../constants/dictionary';
import {
  ApiRequestError,
  analyzeDiagnosis,
  createSampleSalonCanvasFile,
  fetchCases,
  resolveAssetUrl,
} from '../services/api';
import type {
  DiagnosisAnalyzeResponse,
  Gender,
  LMMeta,
  MatchedCaseItem,
  PriceTierFilter,
  PrivacyMode,
} from '../types/api';
import type { DiagnosisToFormulaHandoff } from '../types/handoff';
import { CopyCommandButton } from '../components/CopyCommandButton';

interface DiagnosisPageProps {
  isMobilePreview: boolean;
  onRecordTelemetry: (meta: LMMeta) => void;
  onOpenConnectionModal: () => void;
  onForwardToFormula?: (draft: DiagnosisToFormulaHandoff) => void;
}

const WISH_QUICK_TAGS = [
  '显脸小修饰下颌',
  '绝对不想漂发',
  '细软塌求高颅顶蓬松',
  '洗完自然干不炸毛',
  '盖白发自然不死黑',
  '遮高颧骨太阳穴凹陷',
];

const NO_PHOTO_DEMO_PRESETS: Array<{
  id: string;
  label: string;
  subtitle: string;
  gender: Gender;
  faceShape: string;
  hairTexture: string;
  careLevel: number;
  priceTier: PriceTierFilter;
  wishes: string[];
}> = [
  {
    id: 'square_fine',
    label: '方圆脸 · 细软塌锁骨发',
    subtitle: '24岁女 · 每天只吹2分钟 · 中档预算',
    gender: 'female',
    faceShape: 'square_round',
    hairTexture: 'fine_soft',
    careLevel: 2,
    priceTier: 'standard',
    wishes: ['显脸小修饰下颌', '细软塌求高颅顶蓬松', '洗完自然干不炸毛'],
  },
  {
    id: 'round_econ',
    label: '圆脸 · 经济档免打理短波波',
    subtitle: '学生/宝妈 · 自然干免吹 · 30–128元',
    gender: 'female',
    faceShape: 'round',
    hairTexture: 'normal',
    careLevel: 1,
    priceTier: 'economy',
    wishes: ['显脸小修饰下颌', '洗完自然干不炸毛'],
  },
  {
    id: 'diamond_grey',
    label: '菱形脸 · 免漂盖白发冷茶棕',
    subtitle: '38岁姐 · 修饰高颧骨 · 品质染护',
    gender: 'female',
    faceShape: 'diamond',
    hairTexture: 'coarse_hard',
    careLevel: 2,
    priceTier: 'standard',
    wishes: ['绝对不想漂发', '盖白发自然不死黑', '遮高颧骨太阳穴凹陷'],
  },
  {
    id: 'male_clean',
    label: '男士 · 粗硬发微分碎盖',
    subtitle: '早上冲水吹干即出门 · 清爽不炸两侧',
    gender: 'male',
    faceShape: 'square_round',
    hairTexture: 'coarse_hard',
    careLevel: 2,
    priceTier: 'economy',
    wishes: ['洗完自然干不炸毛', '显脸小修饰下颌'],
  },
];

export const DiagnosisPage: React.FC<DiagnosisPageProps> = ({
  isMobilePreview,
  onRecordTelemetry,
  onOpenConnectionModal,
  onForwardToFormula,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [privacyMode, setPrivacyMode] = useState<PrivacyMode>('ephemeral');
  const [gender, setGender] = useState<Gender>('female');
  const [careLevel, setCareLevel] = useState<number>(2);
  const [priceTier, setPriceTier] = useState<PriceTierFilter>('any');
  const [selectedWishes, setSelectedWishes] = useState<string[]>([
    '显脸小修饰下颌',
    '绝对不想漂发',
  ]);
  const [customWish, setCustomWish] = useState<string>('');
  const [faceShapeOverride, setFaceShapeOverride] = useState<string>('square_round');
  const [hairTextureOverride, setHairTextureOverride] = useState<string>('fine_soft');
  const [activePresetId, setActivePresetId] = useState<string>('square_fine');

  const [loading, setLoading] = useState(false);
  const [errorInfo, setErrorInfo] = useState<{
    message: string;
    isOffline: boolean;
    isNoModel: boolean;
  } | null>(null);
  const [result, setResult] = useState<DiagnosisAnalyzeResponse | null>(null);
  const [seedCasesPreview, setSeedCasesPreview] = useState<MatchedCaseItem[]>([]);
  const [customerConfirmed, setCustomerConfirmed] = useState(false);

  useEffect(() => {
    let active = true;
    fetchCases({ max_daily_care_level: 3 })
      .then((res) => {
        if (active) setSeedCasesPreview(res.items.slice(0, 3));
      })
      .catch(() => {
        // Silent on initial seed browse if backend is offline
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedFile) {
      setLocalPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setLocalPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const handleFilePicked = (file?: File | null) => {
    if (!file) return;
    setSelectedFile(file);
    setCustomerConfirmed(false);
  };

  const applyQuickPreset = (preset: (typeof NO_PHOTO_DEMO_PRESETS)[number]) => {
    setActivePresetId(preset.id);
    setGender(preset.gender);
    setFaceShapeOverride(preset.faceShape);
    setHairTextureOverride(preset.hairTexture);
    setCareLevel(preset.careLevel);
    setPriceTier(preset.priceTier);
    setSelectedWishes(preset.wishes);
    setCustomerConfirmed(false);
  };

  const toggleWishTag = (tag: string) => {
    setSelectedWishes((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const handleLoadSamplePhoto = async () => {
    const file = await createSampleSalonCanvasFile('raw_salon');
    handleFilePicked(file);
  };

  const handleAnalyze = async () => {
    setLoading(true);
    setErrorInfo(null);
    setCustomerConfirmed(false);

    const composedWish = [...selectedWishes, customWish.trim()].filter(Boolean).join('、');

    try {
      const res = await analyzeDiagnosis({
        image: selectedFile,
        privacy_mode: privacyMode,
        gender,
        max_daily_care_level: careLevel,
        price_tier: priceTier,
        customer_wish: composedWish || undefined,
        face_shape_override: faceShapeOverride || undefined,
        hair_texture_override: hairTextureOverride || undefined,
      });
      setResult(res);
      if (res.meta) {
        onRecordTelemetry(res.meta);
      }
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setErrorInfo({
          message: err.message,
          isOffline: err.isOffline,
          isNoModel: err.isNoModel,
        });
      } else {
        setErrorInfo({
          message: err instanceof Error ? err.message : '诊发请求异常',
          isOffline: false,
          isNoModel: false,
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const activeCareInfo =
    DAILY_CARE_LEVELS.find((c) => c.level === careLevel) ?? DAILY_CARE_LEVELS[1];

  const gridClass = isMobilePreview
    ? 'flex flex-col gap-5'
    : 'grid grid-cols-1 gap-6 xl:grid-cols-12';

  return (
    <div className="space-y-6">
      {/* Section Header */}
      <div className="salon-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF3C7] px-3 py-1 text-xs font-bold text-[#92400E]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>顾客端 · 零滤镜真实预期对齐</span>
            </div>
            <h1 className="mt-2 text-xl font-extrabold text-[#1C1917] sm:text-2xl">
              AI 拍照诊发与去滤镜真实案例匹配
            </h1>
            <p className="mt-1 text-sm text-[#57534E]">
              拒绝网图高 P 照骗！按骨相特征 + 顾客在家真实吹发时间，精准匹配自然吹干还原度高的同城案例并出具透明设计单。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleLoadSamplePhoto}
              className="touch-btn inline-flex items-center gap-2 rounded-xl border border-[#D5CBBD] bg-[#FAF8F5] px-4 text-sm font-semibold text-[#1C1917] hover:bg-[#F4F1EC] cursor-pointer"
            >
              <ImagePlus className="h-4 w-4 text-[#B45309]" />
              <span>载入示例正面照</span>
            </button>
          </div>
        </div>

        {/* One-Click No-Camera Demo Presets */}
        <div className="mt-4 border-t border-[#E6DFD5] pt-4">
          <div className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#78716C]">
            无摄像头一键演示预设（点选自动配齐特征与打理约束）：
          </div>
          <div
            className={
              isMobilePreview
                ? 'grid grid-cols-1 gap-2.5'
                : 'grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4'
            }
          >
            {NO_PHOTO_DEMO_PRESETS.map((preset) => {
              const active = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyQuickPreset(preset)}
                  className={`touch-btn flex flex-col items-start justify-center rounded-xl border p-3 text-left cursor-pointer ${
                    active
                      ? 'border-[#B45309] bg-[#FFFBEB] shadow-xs'
                      : 'border-[#E6DFD5] bg-[#FAF8F5] hover:border-[#D5CBBD] hover:bg-white'
                  }`}
                >
                  <span className="text-sm font-bold text-[#1C1917]">{preset.label}</span>
                  <span className="mt-0.5 text-xs text-[#78716C]">{preset.subtitle}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className={gridClass}>
        {/* Left Column: Photo + Privacy + Touch Controls */}
        <div className={isMobilePreview ? 'space-y-5' : 'space-y-5 xl:col-span-5'}>
          {/* Privacy Switch Card (Prominent!) */}
          <div className="salon-card p-5">
            <div className="flex items-center gap-2 text-sm font-extrabold text-[#1C1917]">
              <ShieldCheck className="h-5 w-5 text-[#4D7C5F]" />
              <span>顾客肖像隐私保护硬开关（县域熟人社会防泄露）</span>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPrivacyMode('ephemeral')}
                className={`touch-btn flex items-center gap-3 rounded-xl border p-3.5 text-left cursor-pointer ${
                  privacyMode === 'ephemeral'
                    ? 'border-2 border-[#4D7C5F] bg-[#F0FDF4]'
                    : 'border-[#E6DFD5] bg-[#FAF8F5] hover:bg-white'
                }`}
              >
                <Flame
                  className={`h-5 w-5 shrink-0 ${
                    privacyMode === 'ephemeral' ? 'text-[#15803D]' : 'text-[#78716C]'
                  }`}
                />
                <div>
                  <div className="text-sm font-bold text-[#1C1917]">阅后即焚 (推荐)</div>
                  <div className="text-xs text-[#57534E]">纯内存压缩推理，绝不写盘</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPrivacyMode('mosaic')}
                className={`touch-btn flex items-center gap-3 rounded-xl border p-3.5 text-left cursor-pointer ${
                  privacyMode === 'mosaic'
                    ? 'border-2 border-[#B45309] bg-[#FFFBEB]'
                    : 'border-[#E6DFD5] bg-[#FAF8F5] hover:bg-white'
                }`}
              >
                <EyeOff
                  className={`h-5 w-5 shrink-0 ${
                    privacyMode === 'mosaic' ? 'text-[#B45309]' : 'text-[#78716C]'
                  }`}
                />
                <div>
                  <div className="text-sm font-bold text-[#1C1917]">面部打码脱敏</div>
                  <div className="text-xs text-[#57534E]">眼部/面部不可逆高斯遮罩</div>
                </div>
              </button>
            </div>

            {/* Drag & Drop / Camera Upload Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const f = e.dataTransfer.files?.[0];
                if (f) handleFilePicked(f);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`mt-4 flex min-h-[190px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-4 text-center transition-colors ${
                isDragging
                  ? 'border-[#B45309] bg-[#FFFBEB]'
                  : 'border-[#D5CBBD] bg-[#FAF8F5] hover:border-[#B45309]'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="user"
                onChange={(e) => handleFilePicked(e.target.files?.[0])}
                className="hidden"
              />

              {localPreviewUrl ? (
                <div className="relative w-full max-w-[240px] overflow-hidden rounded-xl border border-[#E6DFD5] bg-white shadow-sm">
                  <img
                    src={localPreviewUrl}
                    alt="顾客正面预览"
                    className="h-48 w-full object-cover"
                  />
                  {privacyMode === 'mosaic' && (
                    <div className="absolute inset-x-5 top-[34%] flex h-12 items-center justify-center rounded-lg border border-white/50 bg-[#1C1917]/55 backdrop-blur-md">
                      <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                        <EyeOff className="h-3.5 w-3.5 text-[#FBBF24]" />
                        面部隐私打码已激活
                      </span>
                    </div>
                  )}
                  {privacyMode === 'ephemeral' && (
                    <div className="absolute bottom-2 left-2 right-2 rounded-lg bg-[#15803D]/90 px-2.5 py-1 text-[11px] font-bold text-white">
                      阅后即焚保护中 · 原图不落盘
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-[#B45309] shadow-2xs">
                    <Camera className="h-6 w-6" />
                  </div>
                  <div className="mt-3 text-sm font-bold text-[#1C1917]">
                    点击拍照 / 拖入顾客自然光正面照
                  </div>
                  <p className="mt-1 text-xs text-[#78716C]">
                    支持 JPG / PNG / WEBP；不传照片也可直接按下方骨相发质点选快速诊发
                  </p>
                </>
              )}
            </div>

            {selectedFile && (
              <div className="mt-2.5 flex items-center justify-between text-xs text-[#57534E]">
                <span className="truncate max-w-[220px]">已选图片：{selectedFile.name}</span>
                <button
                  type="button"
                  onClick={() => setSelectedFile(null)}
                  className="font-semibold text-[#B45309] underline cursor-pointer"
                >
                  移除照片改用纯标签诊发
                </button>
              </div>
            )}
          </div>

          {/* Touch Controls Card */}
          <div className="salon-card space-y-5 p-5">
            {/* Gender & No-Photo Bone/Texture Quick Select */}
            <div>
              <label className="mb-2 block text-sm font-bold text-[#1C1917]">
                1. 性别与骨相发质初筛（可人工纠偏）
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { value: 'female' as const, label: '女生发型库' },
                  { value: 'male' as const, label: '男士发型库' },
                ].map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setGender(item.value)}
                    className={`touch-btn rounded-xl border font-bold text-sm cursor-pointer ${
                      gender === item.value
                        ? 'border-[#1C1917] bg-[#1C1917] text-white'
                        : 'border-[#E6DFD5] bg-[#FAF8F5] text-[#1C1917] hover:bg-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2">
                {[
                  { v: 'round', l: '圆脸' },
                  { v: 'square_round', l: '方圆脸' },
                  { v: 'long', l: '长脸' },
                  { v: 'diamond', l: '菱形脸' },
                  { v: 'oval', l: '鹅蛋脸' },
                  { v: 'heart', l: '心形脸' },
                ].map((f) => (
                  <button
                    key={f.v}
                    type="button"
                    onClick={() =>
                      setFaceShapeOverride((prev) => (prev === f.v ? '' : f.v))
                    }
                    className={`touch-btn rounded-xl border text-xs font-bold cursor-pointer ${
                      faceShapeOverride === f.v
                        ? 'border-[#B45309] bg-[#FFFBEB] text-[#92400E]'
                        : 'border-[#E6DFD5] bg-[#FAF8F5] text-[#57534E] hover:bg-white'
                    }`}
                  >
                    {f.l}
                  </button>
                ))}
              </div>

              <div className="mt-2.5 grid grid-cols-3 gap-2">
                {[
                  { v: 'fine_soft', l: '细软塌' },
                  { v: 'normal', l: '中性发质' },
                  { v: 'coarse_hard', l: '粗硬沙发' },
                ].map((t) => (
                  <button
                    key={t.v}
                    type="button"
                    onClick={() =>
                      setHairTextureOverride((prev) => (prev === t.v ? '' : t.v))
                    }
                    className={`touch-btn rounded-xl border text-xs font-bold cursor-pointer ${
                      hairTextureOverride === t.v
                        ? 'border-[#4D7C5F] bg-[#F0FDF4] text-[#166534]'
                        : 'border-[#E6DFD5] bg-[#FAF8F5] text-[#57534E] hover:bg-white'
                    }`}
                  >
                    {t.l}
                  </button>
                ))}
              </div>
            </div>

            {/* Daily Care Level 1-5 (Default 2) */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label className="text-sm font-bold text-[#1C1917]">
                  2. 居家打理时间上限（1–5级，核心防翻车项）
                </label>
                <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-xs font-bold text-[#92400E]">
                  当前：{careLevel} 级
                </span>
              </div>
              <div className="grid grid-cols-5 gap-2">
                {DAILY_CARE_LEVELS.map((item) => (
                  <button
                    key={item.level}
                    type="button"
                    onClick={() => setCareLevel(item.level)}
                    className={`touch-btn flex flex-col items-center justify-center rounded-xl border px-1 text-center cursor-pointer ${
                      careLevel === item.level
                        ? 'border-2 border-[#B45309] bg-[#B45309] text-white shadow-xs'
                        : 'border-[#E6DFD5] bg-[#FAF8F5] text-[#1C1917] hover:bg-white'
                    }`}
                  >
                    <span className="font-mono text-base font-extrabold">{item.level}级</span>
                    <span className="text-[10px] opacity-90">
                      {item.level === 1
                        ? '免吹'
                        : item.level === 2
                          ? '乱吹3分'
                          : item.level === 3
                            ? '吹刘海'
                            : item.level === 4
                              ? '绕吹'
                              : '卷棒'}
                    </span>
                  </button>
                ))}
              </div>
              <div className="mt-2 rounded-xl bg-[#FAF8F5] px-3.5 py-2.5 text-xs text-[#57534E]">
                <strong className="text-[#1C1917]">{activeCareInfo.shortLabel}：</strong>
                {activeCareInfo.salonCopy}
              </div>
            </div>

            {/* County Price Tier */}
            <div>
              <label className="mb-2 block text-sm font-bold text-[#1C1917]">
                3. 县域透明价格带预算
              </label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { value: 'any' as const, label: '不限预算', sub: '全档位择优' },
                  { value: 'economy' as const, label: '经济档', sub: '30–128 元' },
                  { value: 'standard' as const, label: '中档主流', sub: '129–298 元' },
                  { value: 'premium' as const, label: '品质染烫', sub: '299–598 元' },
                ].map((tier) => (
                  <button
                    key={tier.value}
                    type="button"
                    onClick={() => setPriceTier(tier.value)}
                    className={`touch-btn flex flex-col items-start justify-center rounded-xl border px-3.5 py-2 text-left cursor-pointer ${
                      priceTier === tier.value
                        ? 'border-2 border-[#4D7C5F] bg-[#F0FDF4] text-[#166534]'
                        : 'border-[#E6DFD5] bg-[#FAF8F5] text-[#1C1917] hover:bg-white'
                    }`}
                  >
                    <span className="text-sm font-bold">{tier.label}</span>
                    <span className="text-xs opacity-80">{tier.sub}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Oral Wish Quick Tags */}
            <div>
              <label className="mb-2 block text-sm font-bold text-[#1C1917]">
                4. 顾客大白话诉求点选（可多选，免打字）
              </label>
              <div className="flex flex-wrap gap-2">
                {WISH_QUICK_TAGS.map((tag) => {
                  const checked = selectedWishes.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleWishTag(tag)}
                      className={`touch-btn rounded-xl border px-3.5 text-xs font-bold cursor-pointer ${
                        checked
                          ? 'border-[#B45309] bg-[#FEF3C7] text-[#92400E]'
                          : 'border-[#E6DFD5] bg-[#FAF8F5] text-[#57534E] hover:bg-white'
                      }`}
                    >
                      {checked ? '✓ ' : '+ '}
                      {tag}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                value={customWish}
                onChange={(e) => setCustomWish(e.target.value)}
                placeholder="补充其他口语需求（选填，如：下周参加婚礼）"
                className="mt-2.5 min-h-[48px] w-full rounded-xl border border-[#E6DFD5] bg-[#FAF8F5] px-3.5 text-sm text-[#1C1917] focus:border-[#B45309] focus:bg-white focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={handleAnalyze}
              disabled={loading}
              className="touch-btn flex w-full items-center justify-center gap-2.5 rounded-2xl bg-[#B45309] px-6 py-3.5 text-base font-extrabold text-white shadow-md hover:bg-[#92400E] disabled:opacity-60 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>正在执行 18 维骨相诊发与三库混合检索...</span>
                </>
              ) : (
                <>
                  <Upload className="h-5 w-5" />
                  <span>立即生成 18 维诊发 & Top-3 真实案例单</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right Column: Diagnosis Summary + Top-3 Cases + Electronic Design Sheet */}
        <div className={isMobilePreview ? 'space-y-5' : 'space-y-5 xl:col-span-7'}>
          {errorInfo && (
            <div className="rounded-2xl border-2 border-[#F59E0B] bg-[#FFFBEB] p-5">
              <div className="flex items-start gap-3">
                {errorInfo.isOffline ? (
                  <WifiOff className="mt-0.5 h-6 w-6 shrink-0 text-[#B45309]" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-[#B45309]" />
                )}
                <div className="space-y-3">
                  <div>
                    <h3 className="text-base font-extrabold text-[#92400E]">
                      {errorInfo.isOffline
                        ? '本地后端暂未连接 · 请确认中台地址或启动服务'
                        : errorInfo.isNoModel
                          ? 'LM Studio 未加载视觉模型 · 请复制命令一键加载'
                          : '诊发接口返回提示'}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#78716C]">
                      {errorInfo.message}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {errorInfo.isOffline && (
                      <button
                        type="button"
                        onClick={onOpenConnectionModal}
                        className="touch-btn rounded-xl bg-[#B45309] px-4 text-xs font-bold text-white hover:bg-[#92400E] cursor-pointer"
                      >
                        打开连接设置 / 一键测速
                      </button>
                    )}
                    <CopyCommandButton command="lms load qwen4-35b-a3b" compact />
                    <CopyCommandButton command="lms load qwen/qwen3.8-27b" compact />
                  </div>
                </div>
              </div>
            </div>
          )}

          {result ? (
            <>
              {/* Model / Fallback Telemetry Banner */}
              <div className="rounded-2xl border border-[#E6DFD5] bg-white p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-1 font-bold ${
                        result.meta.lm_mode === 'rule_fallback'
                          ? 'bg-[#FFFBEB] text-[#B45309]'
                          : 'bg-[#ECFDF3] text-[#166534]'
                      }`}
                    >
                      {result.meta.lm_mode === 'rule_fallback'
                        ? '规则引擎兜底模式（未加载视觉大模型）'
                        : `多模态实测推理 · ${result.meta.model_name}`}
                    </span>
                    <span className="font-mono text-[#78716C] tabular-nums">
                      单号 {result.diagnosis_id} · 隐私模式{' '}
                      {result.privacy_applied === 'mosaic' ? '面部打码' : '阅后即焚'}
                    </span>
                  </div>
                  {result.meta.lm_mode !== 'rule_fallback' && (
                    <span className="font-mono font-semibold text-[#4D7C5F] tabular-nums">
                      TTFT {result.meta.ttft_ms.toFixed(0)}ms · {result.meta.tokens_per_sec.toFixed(1)}{' '}
                      tok/s
                    </span>
                  )}
                </div>

                {result.meta.lm_mode === 'rule_fallback' && (
                  <div className="mt-3 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-3 text-[#92400E]">
                    <div className="font-semibold">
                      {result.meta.warning ||
                        '当前按手选标签与三库确定性检索引擎匹配，未识别的视觉特征已标记为“待面诊确认”。加载本地视觉模型可开启自动骨相发质识别：'}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <CopyCommandButton
                        command="lms load qwen4-35b-a3b"
                        label="主力千问4：lms load qwen4-35b-a3b"
                        compact
                      />
                      <CopyCommandButton
                        command="lms load qwen/qwen3.8-27b"
                        label="备选27B：lms load qwen/qwen3.8-27b"
                        compact
                      />
                      <CopyCommandButton
                        command="lms load qwen/qwen3-vl-4b"
                        label="轻量视觉：lms load qwen/qwen3-vl-4b"
                        compact
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 1. 18D Profile Summary Card */}
              <div className="salon-card p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex-1 space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#B45309]">
                      18 维骨相与发质结构化诊断摘要
                    </div>
                    <h2 className="text-lg font-extrabold text-[#1C1917]">
                      识别脸型：
                      {!result.detected_profile.face_shape_label ||
                      result.detected_profile.face_shape_label === '待确认'
                        ? '待面诊确认'
                        : result.detected_profile.face_shape_label}
                      （{formatTagValue('skull_crown', result.detected_profile.skull_crown)} ·{' '}
                      {formatTagValue('hair_texture', result.detected_profile.hair_texture)}）
                    </h2>
                    <p className="text-sm leading-relaxed text-[#57534E]">
                      {result.detected_profile.summary_plain}
                    </p>
                  </div>
                  {result.preview_image_base64 && (
                    <img
                      src={result.preview_image_base64}
                      alt="脱敏诊断预览"
                      className="h-24 w-24 shrink-0 rounded-xl border border-[#E6DFD5] object-cover"
                    />
                  )}
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  {[
                    {
                      k: '脸型',
                      v:
                        !result.detected_profile.face_shape_label ||
                        result.detected_profile.face_shape_label === '待确认'
                          ? '待面诊确认'
                          : result.detected_profile.face_shape_label,
                    },
                    {
                      k: '颅顶',
                      v: formatTagValue('skull_crown', result.detected_profile.skull_crown),
                    },
                    {
                      k: '下颌颧骨',
                      v: formatTagValue('cheekbone_jaw', result.detected_profile.cheekbone_jaw),
                    },
                    {
                      k: '发量',
                      v: formatTagValue('hair_volume', result.detected_profile.hair_volume),
                    },
                    {
                      k: '发丝硬度',
                      v: formatTagValue('hair_texture', result.detected_profile.hair_texture),
                    },
                    {
                      k: '受损等级',
                      v:
                        result.detected_profile.damage_level != null
                          ? `${result.detected_profile.damage_level} 级`
                          : '待面诊确认',
                    },
                  ].map((chip) => (
                    <div
                      key={chip.k}
                      className="rounded-xl border border-[#E6DFD5] bg-[#FAF8F5] px-3 py-1.5 text-xs"
                    >
                      <span className="text-[#78716C]">{chip.k}：</span>
                      <strong className="text-[#1C1917]">{chip.v}</strong>
                    </div>
                  ))}
                </div>
              </div>

              {/* 2. Top-3 De-filtered Real Cases */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-extrabold text-[#1C1917]">
                    Top-{result.matched_cases.length} 去滤镜素颜真实案例对比卡
                  </h2>
                  <span className="text-xs font-semibold text-[#4D7C5F]">
                    已剔除重度美颜照骗 · 严格满足打理 ≤ {careLevel} 级
                  </span>
                </div>

                <div
                  className={
                    isMobilePreview
                      ? 'grid grid-cols-1 gap-3.5'
                      : 'grid grid-cols-1 gap-3.5 md:grid-cols-3'
                  }
                >
                  {result.matched_cases.map((c, idx) => (
                    <div
                      key={c.case_id}
                      className="salon-card flex flex-col justify-between overflow-hidden"
                    >
                      <div>
                        <div className="relative h-44 bg-[#F4F1EC]">
                          {c.natural_dry_img_url && (
                            <img
                              src={resolveAssetUrl(c.natural_dry_img_url)}
                              alt={c.title}
                              className="h-full w-full object-contain p-2"
                            />
                          )}
                          <span className="absolute left-2.5 top-2.5 rounded-lg bg-[#1C1917]/90 px-2.5 py-1 font-mono text-xs font-extrabold text-white">
                            TOP {idx + 1} ·{' '}
                            {c.match_score ? `${c.match_score.toFixed(0)}% 匹配` : c.case_id}
                          </span>
                          <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-lg bg-[#15803D] px-2.5 py-1 text-xs font-extrabold text-white shadow-xs">
                            <Star className="h-3.5 w-3.5 fill-current text-[#FDE047]" />
                            自然干还原度 {c.natural_dry_score}/5
                          </span>
                        </div>

                        <div className="p-4">
                          <h3 className="text-sm font-extrabold leading-snug text-[#1C1917]">
                            {c.title}
                          </h3>

                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <span className="rounded-md bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-bold text-[#92400E]">
                              居家打理 {c.daily_care_level} 级
                            </span>
                            <span className="rounded-md bg-[#F4F1EC] px-2 py-0.5 text-[11px] font-semibold text-[#57534E]">
                              {formatTagValue('service_type', c.service_type)}
                            </span>
                          </div>

                          {c.match_reasons && c.match_reasons.length > 0 && (
                            <ul className="mt-2.5 space-y-1 text-xs text-[#57534E]">
                              {c.match_reasons.map((r, i) => (
                                <li key={i} className="flex items-start gap-1.5">
                                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4D7C5F]" />
                                  <span>{r}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>

                      <div className="border-t border-[#E6DFD5] bg-[#FAF8F5] px-4 py-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-[#78716C]">县域透明参考价</span>
                          <span className="font-mono text-sm font-extrabold text-[#B45309] tabular-nums">
                            ¥{c.price_min} – ¥{c.price_max}
                          </span>
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-[11px] text-[#57534E]">
                          裁剪要点：{c.stylist_notes}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 3. Transparent Electronic Design Sheet */}
              <div className="salon-paper-sheet rounded-2xl p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DFD5C5] pb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1C1917] text-[#FBBF24]">
                      <FileCheck2 className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-xs font-bold tracking-widest text-[#92400E]">
                        发智通 · 门店透明电子设计确认单
                      </div>
                      <h3 className="text-lg font-extrabold text-[#1C1917]">
                        {result.design_sheet.recommended_plan_title}
                      </h3>
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-[#57534E] border border-[#E6DFD5]">
                    <Clock className="h-3.5 w-3.5 text-[#B45309]" />
                    <span>预计工时约 {result.design_sheet.estimated_duration_min} 分钟</span>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2]/80 p-4">
                    <div className="text-xs font-extrabold text-[#991B1B]">
                      本店实话实说 · 避坑清单（防踩雷）
                    </div>
                    <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-[#7F1D1D]">
                      {result.design_sheet.avoid_pitfalls.map((pitfall, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <span className="font-bold">•</span>
                          <span>{pitfall}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-xl border border-[#86EFAC] bg-[#F0FDF4]/85 p-4">
                    <div className="text-xs font-extrabold text-[#166534]">
                      回家自己洗头怎么吹 · 居家打理指南
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-[#14532D]">
                      {result.design_sheet.home_care_guide}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#DFD5C5] bg-white p-4">
                  <div>
                    <div className="text-xs font-semibold text-[#78716C]">
                      施工前一口价透明区间（杜绝洗头中途推销加价）
                    </div>
                    <div className="mt-0.5 font-mono text-base font-extrabold text-[#B45309]">
                      {result.design_sheet.transparent_price_range}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setCustomerConfirmed((prev) => !prev)}
                      className={`touch-btn inline-flex items-center gap-2 rounded-xl px-5 text-sm font-extrabold cursor-pointer ${
                        customerConfirmed
                          ? 'bg-[#15803D] text-white'
                          : 'bg-[#1C1917] text-white hover:bg-[#292524]'
                      }`}
                    >
                      <UserCheck className="h-4 w-4" />
                      <span>
                        {customerConfirmed
                          ? '✓ 顾客已确认方案与透明报价'
                          : '请顾客点此确认方案与报价'}
                      </span>
                    </button>

                    {onForwardToFormula && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomerConfirmed(true);
                          const topCase = result.matched_cases[0];
                          const rawSvc = topCase?.service_type ?? 'color';
                          const mappedService: DiagnosisToFormulaHandoff['serviceType'] =
                            rawSvc === 'bleach_color' ||
                            rawSvc === 'perm' ||
                            rawSvc === 'perm_and_color'
                              ? rawSvc
                              : 'color';
                          const tone = topCase?.tags_18d?.color_tone;
                          const targetColorName =
                            tone === 'red_violet'
                              ? '复古车厘子酒红'
                              : tone === 'warm_brown'
                                ? '焦糖暖茶棕'
                                : tone === 'fashion_light'
                                  ? '浅金奶茶棕'
                                  : '免漂冷茶棕';
                          const targetLevel = tone === 'fashion_light' ? 7 : 6;
                          onForwardToFormula({
                            handoffId: Date.now(),
                            planTitle: result.design_sheet.recommended_plan_title,
                            serviceType: mappedService,
                            targetColorName,
                            targetLevel,
                            damageLevel: result.detected_profile.damage_level ?? 2,
                            priceRangeText: result.design_sheet.transparent_price_range,
                            customerUid: 'CUST-1004',
                            extraNotes: `承接面诊单 ${result.diagnosis_id}（居家打理 ≤ ${careLevel} 级）`,
                          });
                        }}
                        className="touch-btn inline-flex items-center gap-2 rounded-xl bg-[#B45309] px-5 text-sm font-extrabold text-white shadow-xs hover:bg-[#92400E] cursor-pointer"
                      >
                        <FlaskConical className="h-4 w-4" />
                        <span>带入染烫精算台配膏</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="salon-card flex min-h-[420px] flex-col justify-between p-6">
              <div className="space-y-3">
                <div className="inline-flex items-center gap-2 rounded-full bg-[#F4F1EC] px-3 py-1 text-xs font-semibold text-[#57534E]">
                  <span>等待发起诊发 · 支持有图视觉分析与无图秒级演示</span>
                </div>
                <h2 className="text-lg font-extrabold text-[#1C1917]">
                  点击左侧「立即生成 18 维诊发 & Top-3 真实案例单」开始体验
                </h2>
                <p className="text-sm leading-relaxed text-[#57534E]">
                  系统将自动提取顾客 18 维脸型骨相与发质受损度，从门店去滤镜素颜库中严选自然干还原度最高的三款方案，并生成可给顾客直接过目签字的《透明电子设计单》。
                </p>
              </div>

              {seedCasesPreview.length > 0 && (
                <div className="mt-6 border-t border-[#E6DFD5] pt-4">
                  <div className="mb-3 text-xs font-bold uppercase tracking-wider text-[#78716C]">
                    当前三库就绪 · 素颜实拍案例库抽样预览：
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {seedCasesPreview.map((item) => (
                      <div
                        key={item.case_id}
                        className="rounded-xl border border-[#E6DFD5] bg-[#FAF8F5] p-3"
                      >
                        <div className="flex items-center justify-between text-[11px] font-bold text-[#4D7C5F]">
                          <span>{item.case_id}</span>
                          <span>自然干 {item.natural_dry_score}/5</span>
                        </div>
                        <div className="mt-1 text-xs font-bold text-[#1C1917]">{item.title}</div>
                        <div className="mt-1 font-mono text-xs text-[#B45309]">
                          ¥{item.price_min}–¥{item.price_max} · 打理{item.daily_care_level}级
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
