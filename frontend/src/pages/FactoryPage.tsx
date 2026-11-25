import React, { useEffect, useRef, useState } from 'react';
import {
  AlertOctagon,
  ArrowRight,
  CheckCircle2,
  DatabaseZap,
  Gauge,
  ImagePlus,
  Loader2,
  ShieldCheck,
  Sparkles,
  Upload,
  WifiOff,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_TAGS_18D,
  TAGS_18D_SCHEMA,
} from '../constants/dictionary';
import {
  ApiRequestError,
  analyzeFactorySample,
  approveFactoryCase,
  createSampleSalonCanvasFile,
  fileToJpegDataUrl,
} from '../services/api';
import type {
  FactoryAnalyzeResponse,
  FactoryApproveResponse,
  FactorySourceHint,
  LMMeta,
  Tags18D,
} from '../types/api';
import { CopyCommandButton } from '../components/CopyCommandButton';

interface FactoryPageProps {
  isMobilePreview: boolean;
  onRecordTelemetry: (meta: LMMeta) => void;
  onOpenConnectionModal: () => void;
  onJumpToDiagnosis: () => void;
}

const GROUPS: Array<'脸型骨相' | '发质基础' | '造型工艺' | '下沉落地约束'> = [
  '脸型骨相',
  '发质基础',
  '造型工艺',
  '下沉落地约束',
];

export const FactoryPage: React.FC<FactoryPageProps> = ({
  isMobilePreview,
  onRecordTelemetry,
  onOpenConnectionModal,
  onJumpToDiagnosis,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [sampleFile, setSampleFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [sourceHint, setSourceHint] = useState<FactorySourceHint>('school_pilot');
  const [activeTagGroup, setActiveTagGroup] = useState<
    '脸型骨相' | '发质基础' | '造型工艺' | '下沉落地约束'
  >('脸型骨相');

  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeData, setAnalyzeData] = useState<FactoryAnalyzeResponse | null>(null);
  const [analyzeError, setAnalyzeError] = useState<{
    message: string;
    isOffline: boolean;
    isNoModel: boolean;
  } | null>(null);

  // Editable draft fields for human-in-the-loop review
  const [title, setTitle] = useState<string>('圆脸细软塌·自然空气感锁骨发');
  const [summary, setSummary] = useState<string>(
    '适合发量偏少的圆脸/方圆脸女生，洗完自然吹干即有蓬松修饰弧度'
  );
  const [stylistNotes, setStylistNotes] = useState<string>(
    '锁骨下2cm保留底线厚度，头顶做微层次支撑，八字刘海修饰颧骨'
  );
  const [priceMin, setPriceMin] = useState<number>(98);
  const [priceMax, setPriceMax] = useState<number>(198);
  const [retouchScore, setRetouchScore] = useState<number>(0.16);
  const [tags18d, setTags18d] = useState<Tags18D>(DEFAULT_TAGS_18D);

  const [approving, setApproving] = useState(false);
  const [approveResult, setApproveResult] = useState<FactoryApproveResponse | null>(null);
  const [approveError, setApproveError] = useState<string | null>(null);

  useEffect(() => {
    if (!sampleFile) {
      setLocalPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(sampleFile);
    setLocalPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [sampleFile]);

  const runAnalyzeWithFile = async (file: File, hint: FactorySourceHint = sourceHint) => {
    setSampleFile(file);
    setSourceHint(hint);
    setAnalyzing(true);
    setAnalyzeError(null);
    setApproveResult(null);
    setApproveError(null);

    try {
      const res = await analyzeFactorySample(file, hint);
      setAnalyzeData(res);
      setTitle(res.suggested_title);
      setSummary(res.suggested_summary);
      setStylistNotes(res.suggested_stylist_notes);
      setTags18d(res.tags_18d);
      setRetouchScore(res.retouch_audit.retouch_risk_score);
      if (res.meta) {
        onRecordTelemetry(res.meta);
      }
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setAnalyzeError({
          message: err.message,
          isOffline: err.isOffline,
          isNoModel: err.isNoModel,
        });
      } else {
        setAnalyzeError({
          message: err instanceof Error ? err.message : '样本鉴定失败',
          isOffline: false,
          isNoModel: false,
        });
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const handleQuickSample = async (variant: 'raw_salon' | 'heavy_retouch') => {
    const file = await createSampleSalonCanvasFile(variant);
    const hint: FactorySourceHint = variant === 'raw_salon' ? 'salon_real' : 'web_sample';
    await runAnalyzeWithFile(file, hint);
  };

  const updateTagField = (key: keyof Tags18D, rawValue: string | number) => {
    setTags18d((prev) => {
      const next = { ...prev, [key]: rawValue } as Tags18D;
      if (key === 'filter_authenticity') {
        if (rawValue === 'heavy_filter_rejected') setRetouchScore(0.82);
        else if (rawValue === 'light_retouch') setRetouchScore(0.35);
        else setRetouchScore(0.15);
      }
      return next;
    });
  };

  const handleApproveToDatabase = async () => {
    setApproving(true);
    setApproveError(null);
    setApproveResult(null);

    try {
      // Ensure preview_image_base64 is a strict JPEG data URL per backend decode_preview contract
      let base64Preview = analyzeData?.preview_image_base64;
      if (
        (!base64Preview || !base64Preview.startsWith('data:image/jpeg;base64,')) &&
        sampleFile
      ) {
        base64Preview = await fileToJpegDataUrl(sampleFile);
      }

      const res = await approveFactoryCase({
        title: title.trim(),
        summary: summary.trim(),
        stylist_notes: stylistNotes.trim(),
        tags_18d: tags18d,
        price_min: priceMin,
        price_max: priceMax,
        retouch_risk_score: retouchScore,
        source: 'ai_factory',
        preview_image_base64: base64Preview || undefined,
      });
      setApproveResult(res);
    } catch (err) {
      setApproveError(err instanceof Error ? err.message : '审核入库请求失败');
    } finally {
      setApproving(false);
    }
  };

  const isHeavyFilterRejected =
    retouchScore >= 0.7 ||
    tags18d.filter_authenticity === 'heavy_filter_rejected' ||
    analyzeData?.retouch_audit.verdict === 'REJECT_HEAVY_FILTER';

  const efficiency = analyzeData?.efficiency_benchmark;

  return (
    <div className="space-y-6">
      {/* Header + Quick Sample Buttons */}
      <div className="salon-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF3C7] px-3 py-1 text-xs font-bold text-[#92400E]">
              <DatabaseZap className="h-3.5 w-3.5" />
              <span>核心数据壁垒 · 照骗清洗 + 18维自动打标冷启动工厂</span>
            </div>
            <h1 className="mt-2 text-xl font-extrabold text-[#1C1917] sm:text-2xl">
              AI 反哺建库清洗工厂（职校实训 / 门店实拍入库）
            </h1>
            <p className="mt-1 text-sm text-[#57534E]">
              自动鉴别十级磨皮瘦脸网红照骗（失真度 ≥ 0.7 强制拦截），几秒提取 18 维骨相发质标签，相比传统人工（360秒/条）百倍提效。
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleQuickSample('raw_salon')}
              disabled={analyzing}
              className="touch-btn inline-flex items-center gap-2 rounded-xl border border-[#86EFAC] bg-[#F0FDF4] px-4 text-xs font-extrabold text-[#166534] hover:bg-[#DCFCE7] cursor-pointer"
            >
              <ImagePlus className="h-4 w-4" />
              <span>一键测试：素颜实拍样本</span>
            </button>
            <button
              type="button"
              onClick={() => handleQuickSample('heavy_retouch')}
              disabled={analyzing}
              className="touch-btn inline-flex items-center gap-2 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-4 text-xs font-extrabold text-[#991B1B] hover:bg-[#FEE2E2] cursor-pointer"
            >
              <AlertOctagon className="h-4 w-4" />
              <span>一键测试：网图高P照骗样本</span>
            </button>
          </div>
        </div>
      </div>

      {/* Approve Success Celebration Banner */}
      {approveResult && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-[#22C55E] bg-[#F0FDF4] p-5 shadow-sm">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-[#15803D]" />
            <div>
              <h3 className="text-base font-extrabold text-[#166534]">
                人工复核入库成功！新增案例编号：{approveResult.case_id}（当前总真实案例库：
                {approveResult.total_cases_count} 条）
              </h3>
              <p className="mt-0.5 text-xs text-[#15803D]">
                该去滤镜真实案例及 18 维特征向量已实时写入 SQLite `hair_cases` 表，现在前往「页面 1：AI 诊发」即可立即被检索命中！
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onJumpToDiagnosis}
            className="touch-btn inline-flex items-center gap-2 rounded-xl bg-[#15803D] px-5 text-sm font-extrabold text-white hover:bg-[#166534] cursor-pointer"
          >
            <span>立即去页面 1 检索验证</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      )}

      <div
        className={
          isMobilePreview ? 'flex flex-col gap-5' : 'grid grid-cols-1 gap-6 xl:grid-cols-12'
        }
      >
        {/* Left: Upload + Retouch Distortion Gauge + Speedup Benchmark */}
        <div className={isMobilePreview ? 'space-y-5' : 'space-y-5 xl:col-span-5'}>
          {/* Upload & Source Hint */}
          <div className="salon-card space-y-4 p-5">
            <div>
              <label className="mb-2 block text-sm font-bold text-[#1C1917]">
                样本来源渠道标记 (source_hint)
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { v: 'school_pilot' as const, l: '美发职校实训' },
                  { v: 'salon_real' as const, l: '县域门店实拍' },
                  { v: 'web_sample' as const, l: '网图清洗筛查' },
                ].map((s) => (
                  <button
                    key={s.v}
                    type="button"
                    onClick={() => setSourceHint(s.v)}
                    className={`touch-btn rounded-xl border text-xs font-bold cursor-pointer ${
                      sourceHint === s.v
                        ? 'border-[#1C1917] bg-[#1C1917] text-white'
                        : 'border-[#E6DFD5] bg-[#FAF8F5] text-[#57534E]'
                    }`}
                  >
                    {s.l}
                  </button>
                ))}
              </div>
            </div>

            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) void runAnalyzeWithFile(f);
              }}
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-[190px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#D5CBBD] bg-[#FAF8F5] p-4 text-center hover:border-[#B45309]"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void runAnalyzeWithFile(f);
                }}
                className="hidden"
              />
              {analyzeData?.preview_image_base64 || localPreviewUrl ? (
                <img
                  src={analyzeData?.preview_image_base64 || localPreviewUrl || ''}
                  alt="待清洗发型样本"
                  className="h-44 w-44 rounded-xl border border-[#E6DFD5] object-cover"
                />
              ) : (
                <>
                  <Upload className="h-8 w-8 text-[#B45309]" />
                  <div className="mt-2.5 text-sm font-bold text-[#1C1917]">
                    拖入或点击上传发型样本图自动鉴定打标
                  </div>
                  <p className="mt-1 text-xs text-[#78716C]">
                    自动执行 EXIF 纠偏、压缩并送入本地多模态模型鉴定失真度
                  </p>
                </>
              )}
            </div>

            {sampleFile && (
              <button
                type="button"
                onClick={() => runAnalyzeWithFile(sampleFile, sourceHint)}
                disabled={analyzing}
                className="touch-btn flex w-full items-center justify-center gap-2 rounded-xl bg-[#B45309] px-5 text-sm font-extrabold text-white hover:bg-[#92400E] disabled:opacity-60 cursor-pointer"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>正在调用多模态模型鉴定照骗失真度 & 提取18维标签...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>重新执行 AI 照骗鉴定与 18 维打标</span>
                  </>
                )}
              </button>
            )}
          </div>

          {analyzeError && (
            <div className="rounded-2xl border-2 border-[#F59E0B] bg-[#FFFBEB] p-5 text-xs text-[#92400E]">
              <div className="flex items-start gap-3">
                <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-[#B45309]" />
                <div className="space-y-3">
                  <div>
                    <div className="text-sm font-extrabold text-[#92400E]">
                      {analyzeError.isNoModel
                        ? 'LM Studio 多模态视觉模型加载指引（HTTP 503 真实透明拦截）'
                        : analyzeError.isOffline
                          ? '本地后端未连接 · 请检查中台状态'
                          : '样本视觉分析提示'}
                    </div>
                    <p className="mt-1 leading-relaxed">{analyzeError.message}</p>
                  </div>

                  {analyzeError.isNoModel && (
                    <div className="rounded-xl border border-[#FCD34D] bg-white/90 p-3 text-[#57534E]">
                      <div className="font-bold text-[#1C1917]">
                        请在终端执行以下任一命令加载本地多模态视觉模型后再点自动鉴定（严禁伪造模型输出）：
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <CopyCommandButton
                          command="lms load qwen/qwen3.8-27b"
                          label="主力推荐：lms load qwen/qwen3.8-27b"
                          compact
                        />
                        <CopyCommandButton
                          command="lms load qwen/qwen3-vl-4b"
                          label="轻量快速：lms load qwen/qwen3-vl-4b"
                          compact
                        />
                      </div>
                    </div>
                  )}

                  <p className="text-[#78716C]">
                    提示：即使暂未加载模型，您仍可在右侧点选微调 18 维结构化标签并直接执行「人工复核一键入库」流程！
                  </p>
                  {analyzeError.isOffline && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={onOpenConnectionModal}
                        className="touch-btn rounded-xl bg-[#B45309] px-4 font-bold text-white cursor-pointer"
                      >
                        打开连接设置
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Retouch Distortion Gauge Card */}
          <div
            className={`rounded-2xl border-2 p-5 ${
              isHeavyFilterRejected
                ? 'border-[#EF4444] bg-[#FEF2F2]'
                : 'border-[#22C55E] bg-[#F0FDF4]'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Gauge
                  className={`h-5 w-5 ${
                    isHeavyFilterRejected ? 'text-[#DC2626]' : 'text-[#15803D]'
                  }`}
                />
                <h2 className="text-sm font-extrabold text-[#1C1917]">
                  美颜照骗失真度鉴定仪表盘
                </h2>
              </div>
              <span
                className={`rounded-lg px-2.5 py-1 font-mono text-xs font-extrabold text-white ${
                  isHeavyFilterRejected ? 'bg-[#DC2626]' : 'bg-[#15803D]'
                }`}
              >
                {isHeavyFilterRejected ? 'REJECT 疑似高P照骗' : 'PASS 素颜真实通过'}
              </span>
            </div>

            <div className="mt-4">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-semibold text-[#57534E]">
                  AI 鉴定失真风险分 (阈值 ≥ 0.70 强制拦截)
                </span>
                <span className="font-mono text-2xl font-extrabold text-[#1C1917] tabular-nums">
                  {(retouchScore * 100).toFixed(0)}% ({retouchScore.toFixed(2)})
                </span>
              </div>
              <div className="mt-2 h-3.5 w-full overflow-hidden rounded-full bg-white/90 border border-black/10">
                <div
                  style={{ width: `${Math.min(100, Math.max(4, retouchScore * 100))}%` }}
                  className={`h-full transition-all duration-300 ${
                    isHeavyFilterRejected ? 'bg-[#DC2626]' : 'bg-[#15803D]'
                  }`}
                />
              </div>

              {/* Quick simulation slider for demoing PASS vs REJECT */}
              <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-[#57534E]">
                <span>人工复核失真分微调：</span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setRetouchScore(0.16);
                      updateTagField('filter_authenticity', 'raw_verified');
                    }}
                    className="rounded-md border border-[#86EFAC] bg-white px-2 py-1 font-bold text-[#166534] cursor-pointer"
                  >
                    设为素颜 0.16
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRetouchScore(0.82);
                      updateTagField('filter_authenticity', 'heavy_filter_rejected');
                    }}
                    className="rounded-md border border-[#FCA5A5] bg-white px-2 py-1 font-bold text-[#991B1B] cursor-pointer"
                  >
                    设为高P照骗 0.82
                  </button>
                </div>
              </div>
            </div>

            {analyzeData?.retouch_audit.audit_reasons && (
              <ul className="mt-3 space-y-1 border-t border-black/10 pt-2.5 text-xs text-[#1C1917]">
                {analyzeData.retouch_audit.audit_reasons.map((reason, idx) => (
                  <li key={idx}>• {reason}</li>
                ))}
              </ul>
            )}
          </div>

          {/* Efficiency Speedup Card (AI vs 360s Manual) */}
          <div className="salon-card p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-extrabold text-[#1C1917]">
                <Zap className="h-5 w-5 text-[#B45309]" />
                <span>建库效率实测对比（对标人工 360 秒/条）</span>
              </div>
              <span className="rounded-full bg-[#FEF3C7] px-3 py-1 font-mono text-xs font-extrabold text-[#92400E] tabular-nums">
                提效 {efficiency ? efficiency.speedup_factor.toFixed(1) : '85.7'}x 倍
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 text-center">
              <div className="rounded-xl bg-[#FAF8F5] p-3">
                <div className="text-xs text-[#78716C]">本次 AI 自动打标耗时</div>
                <div className="mt-1 font-mono text-xl font-extrabold text-[#4D7C5F] tabular-nums">
                  {efficiency ? efficiency.ai_elapsed_sec.toFixed(1) : '4.2'} 秒
                </div>
              </div>
              <div className="rounded-xl bg-[#FAF8F5] p-3">
                <div className="text-xs text-[#78716C]">传统人工审核打标基线</div>
                <div className="mt-1 font-mono text-xl font-extrabold text-[#78716C] tabular-nums">
                  {efficiency ? efficiency.manual_baseline_sec : 360} 秒
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: 18D Touch Tagging Panel + One-Click Approve */}
        <div className={isMobilePreview ? 'space-y-5' : 'space-y-5 xl:col-span-7'}>
          <div className="salon-card space-y-5 p-5">
            <div className="border-b border-[#E6DFD5] pb-3.5">
              <h2 className="text-lg font-extrabold text-[#1C1917]">
                18 维结构化标签人工抽检台（全点选大按钮 · 零代码微调）
              </h2>
              <p className="mt-0.5 text-xs text-[#78716C]">
                分组覆盖：脸型骨相 5 维 · 发质基础 5 维 · 造型工艺 4 维 · 下沉落地约束 4 维
              </p>
            </div>

            {/* Case Title, Summary & Price Range */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-[#1C1917]">
                  入库案例标准名称
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-[#E6DFD5] bg-[#FAF8F5] px-3.5 text-sm font-bold text-[#1C1917] focus:border-[#B45309] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#1C1917]">
                  顾客大白话修饰摘要
                </label>
                <input
                  type="text"
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-[#E6DFD5] bg-[#FAF8F5] px-3.5 text-xs text-[#1C1917]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#1C1917]">
                  发型师裁剪/烫染技术要点
                </label>
                <input
                  type="text"
                  value={stylistNotes}
                  onChange={(e) => setStylistNotes(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-[#E6DFD5] bg-[#FAF8F5] px-3.5 text-xs text-[#1C1917]"
                />
              </div>
              <div className="flex items-center gap-2">
                <div className="flex-1">
                  <label className="mb-1 block text-xs font-bold text-[#78716C]">
                    县域最低参考价(元)
                  </label>
                  <input
                    type="number"
                    value={priceMin}
                    onChange={(e) => setPriceMin(Number(e.target.value) || 0)}
                    className="min-h-[48px] w-full rounded-xl border border-[#E6DFD5] bg-[#FAF8F5] px-3 font-mono text-sm font-bold"
                  />
                </div>
                <div className="flex-1">
                  <label className="mb-1 block text-xs font-bold text-[#78716C]">
                    县域最高参考价(元)
                  </label>
                  <input
                    type="number"
                    value={priceMax}
                    onChange={(e) => setPriceMax(Number(e.target.value) || 0)}
                    className="min-h-[48px] w-full rounded-xl border border-[#E6DFD5] bg-[#FAF8F5] px-3 font-mono text-sm font-bold"
                  />
                </div>
              </div>
            </div>

            {/* 4-Group Category Tabs */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {GROUPS.map((grp) => (
                <button
                  key={grp}
                  type="button"
                  onClick={() => setActiveTagGroup(grp)}
                  className={`touch-btn rounded-xl border text-xs font-extrabold cursor-pointer ${
                    activeTagGroup === grp
                      ? 'border-[#B45309] bg-[#B45309] text-white'
                      : 'border-[#E6DFD5] bg-[#FAF8F5] text-[#57534E] hover:bg-white'
                  }`}
                >
                  {grp}
                </button>
              ))}
            </div>

            {/* Active Group's 18D Pill Controls */}
            <div className="space-y-4 rounded-2xl border border-[#E6DFD5] bg-[#FAF8F5] p-4">
              {TAGS_18D_SCHEMA.filter((f) => f.group === activeTagGroup).map((field) => (
                <div key={field.key}>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-extrabold text-[#1C1917]">{field.label}</span>
                    <span className="font-mono text-[11px] text-[#78716C]">{field.key}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {field.options.map((opt) => {
                      const selected = String(tags18d[field.key]) === String(opt.value);
                      return (
                        <button
                          key={String(opt.value)}
                          type="button"
                          onClick={() => updateTagField(field.key, opt.value)}
                          className={`touch-btn rounded-xl border px-3.5 text-xs font-bold cursor-pointer ${
                            selected
                              ? 'border-2 border-[#1C1917] bg-white text-[#1C1917] shadow-2xs'
                              : 'border-[#E6DFD5] bg-white/60 text-[#57534E] hover:bg-white'
                          }`}
                        >
                          {selected ? '● ' : ''}
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {approveError && (
              <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] p-3.5 text-xs font-semibold text-[#991B1B]">
                审核入库拦截提示：{approveError}
              </div>
            )}

            {isHeavyFilterRejected && (
              <div className="rounded-xl border border-[#EF4444] bg-[#FEF2F2] p-3.5 text-xs font-bold text-[#991B1B]">
                红线保护：当前样本失真度 ≥ 0.70（疑似网红高P磨皮瘦脸照骗），系统禁止污染真实案例库！请上传真实素颜样本后再入库。
              </div>
            )}

            <button
              type="button"
              onClick={handleApproveToDatabase}
              disabled={approving || isHeavyFilterRejected}
              className="touch-btn flex w-full items-center justify-center gap-2.5 rounded-2xl bg-[#4D7C5F] px-6 py-3.5 text-base font-extrabold text-white shadow-md hover:bg-[#3F684E] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {approving ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>正在写入 hair_cases 真实案例库...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="h-5 w-5" />
                  <span>
                    {isHeavyFilterRejected
                      ? '照骗高失真已拦截 · 禁止入库'
                      : '人工复核无误 · 一键正式入库 (+1)'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
