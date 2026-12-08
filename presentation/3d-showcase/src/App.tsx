import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Database,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  BENCHMARK_MODELS,
  FAILURE_POSTMORTEMS,
  LOCAL_AI_ADVANTAGES,
  MARKET_KPIS,
  PRESENTATION_ACTS,
  QWEN38_MECHANISMS,
  REAL_BENCHMARK_ROWS,
  TECH_STACK_MATRIX,
} from './data/presentationData';
import { DyeSimulationState } from './scene/SupermodelHeadStage';
import { SupermodelSequenceStage } from './scene/SupermodelSequenceStage';

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

const PIXELS_PER_SECOND = 68;
type Playback = 'ready' | 'playing' | 'paused' | 'finished';

export const App: React.FC = () => {
  const [scrollProgress, setScrollProgress] = useState(0);
  const [activeActIdx, setActiveActIdx] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [playback, setPlayback] = useState<Playback>('ready');

  const [dyeState, setDyeState] = useState<DyeSimulationState>({
    mainColorGrams: 40,
    ashCorrectorGrams: 10,
    peroxideVol: 6,
    hasBlackDyeHistory: false,
  });
  const [manualDyeOverride, setManualDyeOverride] = useState<number | null>(null);

  const actRefs = useRef<Array<HTMLElement | null>>([]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    let ticking = false;
    const updateScroll = () => {
      ticking = false;
      const docH = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const raw = Math.max(0, Math.min(1, window.scrollY / docH));
      setScrollProgress(raw);

      const mid = window.innerHeight * 0.42;
      let bestIdx = 0;
      let bestDist = Infinity;
      actRefs.current.forEach((el, idx) => {
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const center = rect.top + rect.height * 0.35;
        const d = Math.abs(center - mid);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = idx;
        }
      });
      setActiveActIdx(bestIdx);
      if (bestIdx < 5) {
        setManualDyeOverride(null);
      }
    };

    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(updateScroll);
      }
    };

    updateScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  const pausePlayback = useCallback(() => {
    setPlayback(state => state === 'playing' ? 'paused' : state);
  }, []);

  useEffect(() => {
    if (playback !== 'playing') return;

    let frame: number;
    let previousTime: number | undefined;
    let remainder = 0;

    const advance = (now: number) => {
      const end = document.documentElement.scrollHeight - window.innerHeight;
      if (end - window.scrollY <= 1) {
        setPlayback('finished');
        return;
      }

      if (previousTime !== undefined) {
        remainder += Math.min(now - previousTime, 50) * PIXELS_PER_SECOND / 1000;
        const step = Math.floor(remainder);
        if (step > 0) {
          window.scrollTo({ top: Math.min(end, window.scrollY + step), behavior: 'instant' });
          remainder -= step;
        }
      }
      previousTime = now;
      frame = requestAnimationFrame(advance);
    };

    frame = requestAnimationFrame(advance);
    window.addEventListener('wheel', pausePlayback, { passive: true });
    window.addEventListener('touchmove', pausePlayback, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('wheel', pausePlayback);
      window.removeEventListener('touchmove', pausePlayback);
    };
  }, [playback, pausePlayback]);

  const togglePlayback = () => {
    if (playback === 'playing') {
      pausePlayback();
      return;
    }
    const end = document.documentElement.scrollHeight - window.innerHeight;
    if (playback === 'finished' || end - window.scrollY <= 1) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    setPlayback('playing');
  };

  const jumpToAct = useCallback(
    (idx: number) => {
      pausePlayback();
      const clamped = Math.max(0, Math.min(PRESENTATION_ACTS.length - 1, idx));
      const el = actRefs.current[clamped];
      if (el) {
        el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
      }
    },
    [pausePlayback, reducedMotion],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || ['Home', 'End'].includes(e.key)) pausePlayback();
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        jumpToAct(activeActIdx + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        jumpToAct(activeActIdx - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeActIdx, jumpToAct, pausePlayback]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen().then(() => setIsFullscreen(true));
    } else {
      void document.exitFullscreen().then(() => setIsFullscreen(false));
    }
  };

  const cameraTrack = useMemo(() => {
    const n = PRESENTATION_ACTS.length - 1;
    const scaled = scrollProgress * n;
    const i0 = Math.min(n, Math.floor(scaled));
    const i1 = Math.min(n, i0 + 1);
    const localT = scaled - i0;
    const a0 = PRESENTATION_ACTS[i0];
    const a1 = PRESENTATION_ACTS[i1];
    return {
      sequenceProgress: lerp(a0.sequenceProgress, a1.sequenceProgress, localT),
      dyeProgress:
        manualDyeOverride !== null
          ? manualDyeOverride
          : lerp(a0.dyeTargetProgress, a1.dyeTargetProgress, localT),
      scanRingOpacity: lerp(a0.scanRingOpacity, a1.scanRingOpacity, localT),
    };
  }, [scrollProgress, manualDyeOverride]);

  const guardrailStatus = useMemo(() => {
    const hits: Array<{ id: string; title: string; detail: string }> = [];
    if (dyeState.hasBlackDyeHistory) {
      hits.push({
        id: 'R02',
        title: '黑油史高危红牌拦截',
        detail: '近 2 年染过黑油叠加 6 度以上提浅易爆顶花发，强制阻断并要求隐藏发束测试。',
      });
    }
    if (dyeState.peroxideVol === 12) {
      hits.push({
        id: 'R05',
        title: '12% 双氧超安全上限拦截',
        detail: '12% (40 Vol) 高双氧存在断发与头皮灼伤风险，安全上限 ≤ 9%（受损发 ≤ 6%）。',
      });
    }
    return {
      isRed: hits.length > 0,
      hits,
      totalCreamGrams: dyeState.mainColorGrams + dyeState.ashCorrectorGrams,
      peroxideGrams: dyeState.mainColorGrams + dyeState.ashCorrectorGrams,
      ashToneLabel:
        dyeState.ashCorrectorGrams >= 12
          ? '冷调紫晶勃艮第酒红'
          : dyeState.ashCorrectorGrams >= 6
            ? '威娜 66/46 车厘子酒红'
            : '暖调树莓红棕',
    };
  }, [dyeState]);

  const currentAct = PRESENTATION_ACTS[activeActIdx] ?? PRESENTATION_ACTS[0];
  const playbackLabel = {
    ready: '一键播放',
    playing: '暂停播放',
    paused: '继续播放',
    finished: '重新播放',
  }[playback];

  return (
    <div className="relative min-h-screen bg-[#F6F2EC] text-[#181512]">
      {/* ==================== TOP HEADER ==================== */}
      <header className="fixed inset-x-0 top-0 z-40 flex items-center justify-between gap-2 border-b border-[#DFD5C7]/80 bg-[#F6F2EC]/85 px-3 py-3 backdrop-blur-md sm:px-5 lg:px-10">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <img
            src="./logo-icon.png"
            alt="发智通 HairDB-AI"
            className="h-9 w-9 shrink-0 rounded-lg border border-[#DFD5C7] object-contain"
          />
          <div className="min-w-0">
            <div className="truncate text-xs font-extrabold tracking-[0.16em] text-[#181512]">
              HAIRDB-AI · 发智通
            </div>
            <div className="truncate text-[11px] text-[#5E554B]">
              Qwen4-35B-A3B 下沉市场美发多模态智能平台
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          <div className="hidden items-center gap-2 border border-[#DFD5C7] bg-[#FFFDF9] px-3 py-1.5 text-[11px] font-mono-num text-[#5E554B] md:flex">
            <span className="font-bold text-[#9A6338]">{currentAct.index} / 09</span>
            <span className="text-[#DFD5C7]">·</span>
            <span>{currentAct.shortLabel}</span>
          </div>

          <div className="flex items-center border border-[#DFD5C7] bg-[#FFFDF9]">
            <button
              type="button"
              onClick={() => jumpToAct(activeActIdx - 1)}
              disabled={activeActIdx === 0}
              className="flex h-8 w-8 items-center justify-center text-[#181512] hover:bg-[#EDE6DC] disabled:opacity-30 cursor-pointer"
              aria-label="上一节"
            >
              <ChevronUp className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => jumpToAct(activeActIdx + 1)}
              disabled={activeActIdx === PRESENTATION_ACTS.length - 1}
              className="flex h-8 w-8 items-center justify-center border-l border-[#DFD5C7] text-[#181512] hover:bg-[#EDE6DC] disabled:opacity-30 cursor-pointer"
              aria-label="下一节"
            >
              <ChevronDown className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={togglePlayback}
            className="inline-flex h-8 items-center gap-1 whitespace-nowrap border border-[#9A6338] bg-[#FFFDF9] px-2 text-[11px] font-bold text-[#784827] transition-colors hover:bg-[#EDE6DC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#784827] cursor-pointer sm:px-3"
          >
            {playback === 'playing' ? <Pause aria-hidden="true" className="h-3.5 w-3.5" /> : <Play aria-hidden="true" className="h-3.5 w-3.5" />}
            {playbackLabel}
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? '退出全屏' : '全屏'}
            className="inline-flex h-8 items-center gap-1.5 bg-[#181512] px-3 text-[11px] font-bold tracking-wider text-[#F6F2EC] hover:bg-[#9A6338] transition-colors cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{isFullscreen ? '退出全屏' : '全屏'}</span>
          </button>
        </div>
      </header>

      {/* ==================== RIGHT FIXED SUPERMODEL STAGE (DESKTOP · 1/3 WIDTH) ==================== */}
      <aside
        className="pointer-events-auto fixed bottom-0 right-0 top-[57px] z-20 hidden w-[33%] border-l border-[#DFD5C7]/80 bg-[#F1EBD9] lg:block"
        aria-label="发型与发色展示舞台"
      >
        <div className="pointer-events-none absolute inset-5 z-10 border border-[#DFD5C7]/45" />

        <SupermodelSequenceStage
          sequenceProgress={cameraTrack.sequenceProgress}
          dyeProgress={cameraTrack.dyeProgress}
          isManualDyeActive={manualDyeOverride !== null}
          scanRingOpacity={cameraTrack.scanRingOpacity}
          dyeState={dyeState}
          guardrailRed={guardrailStatus.isRed}
          reducedMotion={reducedMotion}
        />

        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-20 bg-gradient-to-t from-[#F1EBD9] via-[#F1EBD9]/80 to-transparent" />

        {/* Minimal Swatch Chip */}
        <div className="pointer-events-none absolute bottom-7 right-8 z-20">
          <div className="flex items-center gap-2 border border-[#DFD5C7] bg-[#FFFDF9]/90 px-3 py-1.5 text-[11px]">
            <span
              className="h-3 w-3 rounded-full border border-[#181512]/20"
              style={{
                background:
                  guardrailStatus.isRed || cameraTrack.dyeProgress < 0.08
                    ? '#171311'
                    : dyeState.ashCorrectorGrams >= 12
                      ? '#6B1D2F'
                      : '#84202E',
              }}
            />
            <span className="font-mono-num font-bold text-[#181512]">
              {guardrailStatus.isRed
                ? 'R02/R05 已阻断'
                : cameraTrack.dyeProgress < 0.08
                  ? '3° 原生黑发'
                  : guardrailStatus.ashToneLabel}
            </span>
          </div>
        </div>

        {/* Right Edge Chapter Progress Rail */}
        <nav
          className="fixed right-3 top-1/2 z-30 hidden -translate-y-1/2 flex-col gap-2 xl:flex"
          aria-label="章节导航"
        >
          {PRESENTATION_ACTS.map((act, idx) => {
            const active = idx === activeActIdx;
            return (
              <button
                key={act.id}
                type="button"
                onClick={() => jumpToAct(idx)}
                className="group flex items-center justify-end gap-2 cursor-pointer"
                title={`${act.index} ${act.shortLabel}`}
              >
                <span
                  className={`text-[10px] font-bold tracking-wider transition-opacity ${
                    active ? 'opacity-100 text-[#9A6338]' : 'opacity-0 group-hover:opacity-100 text-[#5E554B]'
                  }`}
                >
                  {act.shortLabel}
                </span>
                <span
                  className={`block h-2 transition-all ${
                    active ? 'w-5 bg-[#9A6338]' : 'w-2 bg-[#CFC4B4] group-hover:bg-[#5E554B]'
                  }`}
                />
              </button>
            );
          })}
        </nav>
      </aside>

      {/* ==================== LEFT PRIMARY PROJECT SHOWCASE (2/3 WIDTH · 9 ACTS) ==================== */}
      <main className="relative z-10 w-full pt-[57px] lg:w-[67%]">
        {/* Mobile Viewport Banner (< lg) */}
        <div className="h-[32vh] w-full border-b border-[#DFD5C7] bg-[#F1EBD9] lg:hidden">
          <SupermodelSequenceStage
            sequenceProgress={cameraTrack.sequenceProgress}
            dyeProgress={cameraTrack.dyeProgress}
            isManualDyeActive={manualDyeOverride !== null}
            scanRingOpacity={cameraTrack.scanRingOpacity}
            dyeState={dyeState}
            guardrailRed={guardrailStatus.isRed}
            reducedMotion={reducedMotion}
          />
        </div>

        {/* ==================== ACT 01: COVER ==================== */}
        <section
          id="act-01"
          ref={(el) => {
            actRefs.current[0] = el;
          }}
          className="flex min-h-[92vh] flex-col justify-between border-b border-[#DFD5C7] px-6 py-12 lg:px-16 xl:px-20 lg:py-16"
        >
          <div>
            <div className="inline-flex items-center gap-2 border border-[#9A6338]/40 bg-[#9A6338]/8 px-3 py-1 text-[11px] font-bold tracking-[0.14em] text-[#9A6338]">
              <span>河北东方学院 · 《开源 AI 大模型的部署与运行》结课报告</span>
            </div>
          </div>

          <div className="my-10 space-y-6">
            <div className="flex flex-wrap items-center gap-5">
              <img
                src="./logo-mark.png"
                alt="发智通 HairDB-AI 品牌标识"
                className="h-16 w-auto shrink-0 sm:h-20"
              />
              <h1 className="font-editorial text-[clamp(2.8rem,5.4vw,4.8rem)] font-bold leading-[1.12] tracking-[-0.02em] text-[#181512]">
                发智通
                <span className="ml-3 inline-block text-[#9A6338]">HairDB-AI</span>
              </h1>
            </div>
            <p className="max-w-2xl text-xl font-semibold leading-relaxed text-[#181512]">
              基于本地开源 MoE 大模型 <span className="font-mono-num text-[#9A6338]">Qwen4-35B-A3B</span> 的下沉市场美发多模态数据库与化学安全平台
            </p>
            <p className="max-w-2xl text-sm leading-[1.9] text-[#5E554B]">
              面向县域与三四线 200 万+ 中小美发门店：MoE ~3B 轻量激活 + SSD 驻留 N-gram 外挂美发知识库 + R01–R08 确定性化学安全护栏 + 区域代理商协同渠道。
            </p>

            <div className="grid max-w-2xl grid-cols-3 gap-6 border-t border-[#DFD5C7] pt-6">
              <div>
                <div className="font-mono-num text-2xl font-bold text-[#181512]">35B-A3B</div>
                <div className="mt-0.5 text-[11px] text-[#5E554B]">3B激活 + SSD外挂记忆</div>
              </div>
              <div>
                <div className="font-mono-num text-2xl font-bold text-[#9A6338]">18维</div>
                <div className="mt-0.5 text-[11px] text-[#5E554B]">骨相发质与打理标签</div>
              </div>
              <div>
                <div className="font-mono-num text-2xl font-bold text-[#2F6B4F]">56/56</div>
                <div className="mt-0.5 text-[11px] text-[#5E554B]">Pytest 全绿通过</div>
              </div>
            </div>
          </div>

          <div>
            <button
              type="button"
              onClick={() => jumpToAct(1)}
              className="inline-flex items-center gap-2 text-xs font-bold text-[#181512] hover:text-[#9A6338] cursor-pointer"
            >
              <span>向下浏览</span>
              <ArrowDown className="h-4 w-4 text-[#9A6338]" />
            </button>
          </div>
        </section>

        {/* ==================== ACT 02: MARKET RESEARCH I ==================== */}
        <section
          id="act-02"
          ref={(el) => {
            actRefs.current[1] = el;
          }}
          className="min-h-[95vh] border-b border-[#DFD5C7] px-6 py-16 lg:px-16 xl:px-20 lg:py-20"
        >
          <div className="font-mono-num text-xs tracking-[0.2em] text-[#9A6338]">
            02 / 09 — 行业大盘与门店瓶颈
          </div>
          <h2 className="mt-3 font-editorial text-3xl font-bold leading-snug text-[#181512] lg:text-4xl">
            4,500 亿高频刚需市场，数字化渗透率仅 ~10%
          </h2>

          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {MARKET_KPIS.map((kpi) => (
              <div key={kpi.label} className="editorial-card p-5">
                <div className="font-mono-num text-3xl font-extrabold tracking-tight text-[#9A6338]">
                  {kpi.value}
                </div>
                <div className="mt-1 text-sm font-bold text-[#181512]">{kpi.label}</div>
                <p className="mt-2 text-xs leading-relaxed text-[#5E554B]">{kpi.detail}</p>
              </div>
            ))}
          </div>

          <div className="mt-8 space-y-3 border-t border-[#DFD5C7] pt-6">
            <div className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#181512]">
              下沉门店四大核心痛点
            </div>
            {[
              ['01 照骗沟通黑盒', '高 P 网图脱离底色与受损度，洗后难还原引发客诉。'],
              ['02 染烫配方非标高危', '黑油史、打蜡与多段发全凭脑记盲调，易爆顶断发且多调浪费 20%–35% 膏体。'],
              ['03 传统软件录入反人性', '高峰期双手沾染膏无法点选繁琐表单，传统美业 ERP 弃用率超 85%。'],
              ['04 配方随师傅离职清零', '74.4% 顾客认发型师高于门店，收银系统不记配方，大工跳槽即流失老客。'],
            ].map(([title, desc]) => (
              <div key={title} className="flex gap-4 border-b border-[#DFD5C7]/60 pb-3">
                <div className="w-36 shrink-0 text-xs font-extrabold text-[#181512]">{title}</div>
                <div className="text-xs leading-relaxed text-[#5E554B]">{desc}</div>
              </div>
            ))}
          </div>
        </section>

        {/* ==================== ACT 03: MARKET RESEARCH II ==================== */}
        <section
          id="act-03"
          ref={(el) => {
            actRefs.current[2] = el;
          }}
          className="min-h-[100vh] border-b border-[#DFD5C7] px-6 py-16 lg:px-16 xl:px-20 lg:py-20"
        >
          <div className="font-mono-num text-xs tracking-[0.2em] text-[#9A6338]">
            03 / 09 — 标杆对标与失败复盘
          </div>
          <h2 className="mt-3 font-editorial text-3xl font-bold leading-snug text-[#181512] lg:text-4xl">
            四大海内外成熟标杆与两类行业死局
          </h2>

          <div className="mt-7 grid grid-cols-1 gap-4 xl:grid-cols-2">
            {BENCHMARK_MODELS.map((m) => (
              <div key={m.name} className="editorial-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="bg-[#181512] px-2 py-0.5 text-[10px] font-bold text-[#F6F2EC]">
                      {m.region}
                    </span>
                    <span className="text-sm font-extrabold text-[#181512]">{m.name}</span>
                  </div>
                  <span className="font-mono-num text-[11px] font-bold text-[#9A6338]">{m.verdict}</span>
                </div>
                <div className="mt-2 text-xs font-semibold text-[#181512]">{m.model}</div>
                <div className="mt-1 text-xs font-semibold text-[#2F6B4F]">{m.metric}</div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#5E554B]">{m.takeaway}</p>
              </div>
            ))}
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {FAILURE_POSTMORTEMS.map((f) => (
              <div key={f.title} className="border border-[#C92A2A]/35 bg-[#FFF6F5] p-4">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-[#C92A2A]">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>
                    {f.tag} · {f.title}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[#5E554B]">{f.whyFailed}</p>
                <p className="mt-2 border-t border-[#C92A2A]/20 pt-2 text-xs font-semibold leading-relaxed text-[#2F6B4F]">
                  {f.ourFix}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* ==================== ACT 04: COMMERCIAL MODEL ==================== */}
        <section
          id="act-04"
          ref={(el) => {
            actRefs.current[3] = el;
          }}
          className="min-h-[95vh] border-b border-[#DFD5C7] px-6 py-16 lg:px-16 xl:px-20 lg:py-20"
        >
          <div className="font-mono-num text-xs tracking-[0.2em] text-[#9A6338]">
            04 / 09 — 下沉商业闭环
          </div>
          <h2 className="mt-3 font-editorial text-3xl font-bold leading-snug text-[#181512] lg:text-4xl">
            赋能区域代理商 + 门店 0 硬件 + 显性 ROI 账本
          </h2>

          <div className="mt-7 space-y-4">
            <div className="editorial-card border-l-4 border-l-[#9A6338] p-5">
              <div className="text-xs font-extrabold text-[#9A6338]">01 渠道借力 · 区域染膏代理商随货铺店</div>
              <p className="mt-2 text-xs leading-relaxed text-[#5E554B]">
                单个区域核心代理商覆盖 <strong className="text-[#181512]">200–500 家</strong> 门店。预置代理商合规品牌配方库随货免费派发；门店缺货一键向原代理商协同补货，完整保留线下 2–3 个月赊销账期。
              </p>
            </div>

            <div className="editorial-card border-l-4 border-l-[#2F6B4F] p-5">
              <div className="text-xs font-extrabold text-[#2F6B4F]">02 门店显性 ROI · ¥39–99/月轻量订阅</div>
              <p className="mt-2 text-xs leading-relaxed text-[#5E554B]">
                门店零硬件接入，前 50 份档案免费。店长看板直观核算三笔账：<strong className="text-[#181512]">红牌防翻车止损（¥150/次）+ 精准配比降废 15% + 45 天补根唤醒（¥168/单）</strong>，月综合回报超 12×。
              </p>
            </div>

            <div className="editorial-card border-l-4 border-l-[#181512] p-5">
              <div className="text-xs font-extrabold text-[#181512]">03 单位经济模型 · 平台集中托管摊销</div>
              <div className="mt-3 grid grid-cols-3 gap-3 text-center">
                <div className="bg-[#F6F2EC] p-3">
                  <div className="font-mono-num text-xl font-bold text-[#181512]">¥25–33</div>
                  <div className="mt-1 text-[11px] text-[#5E554B]">单店月算力摊销</div>
                </div>
                <div className="bg-[#F6F2EC] p-3">
                  <div className="font-mono-num text-xl font-bold text-[#9A6338]">150–200家</div>
                  <div className="mt-1 text-[11px] text-[#5E554B]">2×48GB 云卡并发</div>
                </div>
                <div className="bg-[#F6F2EC] p-3">
                  <div className="font-mono-num text-xl font-bold text-[#2F6B4F]">省 85%+</div>
                  <div className="mt-1 text-[11px] text-[#5E554B]">对比闭源多模态 API</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ==================== ACT 05: QWEN4 ARCHITECTURE ==================== */}
        <section
          id="act-05"
          ref={(el) => {
            actRefs.current[4] = el;
          }}
          className="min-h-[100vh] border-b border-[#DFD5C7] px-6 py-16 lg:px-16 xl:px-20 lg:py-20"
        >
          <div className="font-mono-num text-xs tracking-[0.2em] text-[#9A6338]">
            05 / 09 — 本地开源 AI 与 Qwen4-35B-A3B 架构
          </div>
          <h2 className="mt-3 font-editorial text-3xl font-bold leading-snug text-[#181512] lg:text-4xl">
            从千问 3.6 升级千问 4：MoE 轻量激活 × SSD 外挂记忆
          </h2>

          <div className="mt-7 grid grid-cols-1 gap-4">
            {LOCAL_AI_ADVANTAGES.map((adv) => (
              <div
                key={adv.title}
                className="editorial-card flex flex-col justify-between gap-2 p-5 sm:flex-row sm:items-start"
              >
                <div className="shrink-0 sm:w-44">
                  <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#181512]">
                    <Cpu className="h-3.5 w-3.5 text-[#9A6338]" />
                    <span>{adv.title}</span>
                  </div>
                  <div className="mt-1.5 font-mono-num text-sm font-extrabold text-[#9A6338]">
                    {adv.metric}
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-[#5E554B]">{adv.desc}</p>
              </div>
            ))}
          </div>

          <div className="mt-8 border-t border-[#DFD5C7] pt-6">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#181512]">
                Qwen4-35B-A3B 底层机制（Apache 2.0）
              </span>
              <span className="font-mono-num text-[11px] text-[#9A6338]">MoE A3B + SSD N-gram</span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {QWEN38_MECHANISMS.map((m) => (
                <div key={m.label} className="border border-[#DFD5C7] bg-[#FFFDF9] p-4">
                  <div className="font-mono-num text-base font-extrabold text-[#181512]">{m.value}</div>
                  <div className="mt-0.5 text-xs font-bold text-[#9A6338]">{m.label}</div>
                  <p className="mt-2 text-[11px] leading-relaxed text-[#5E554B]">{m.note}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ==================== ACT 06: DYE DOSAGE & GUARDRAILS ==================== */}
        <section
          id="act-06"
          ref={(el) => {
            actRefs.current[5] = el;
          }}
          className="min-h-[105vh] border-b border-[#DFD5C7] px-6 py-16 lg:px-16 xl:px-20 lg:py-20"
        >
          <div className="font-mono-num text-xs tracking-[0.2em] text-[#9A6338]">
            06 / 09 — 染膏剂量精算 & R01–R08 化学安全护栏
          </div>
          <h2 className="mt-3 font-editorial text-3xl font-bold leading-snug text-[#181512] lg:text-4xl">
            精准染膏配比与确定性安全熔断
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#5E554B]">
            规则前置预检 → Qwen4-35B-A3B 结合 SSD 染膏字典生成克重方案 → 后置双氧安全上限复检。
          </p>

          <div className="editorial-card mt-7 space-y-5 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DFD5C7] pb-3">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#181512]">
                <Sparkles className="h-4 w-4 text-[#9A6338]" />
                <span>威娜可丽丝 · 染膏配方工作台</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDyeState({
                    mainColorGrams: 40,
                    ashCorrectorGrams: 10,
                    peroxideVol: 6,
                    hasBlackDyeHistory: false,
                  });
                  setManualDyeOverride(null);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#5E554B] hover:text-[#181512] cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>重置</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-bold text-[#181512]">主色染膏 · 威娜 66/46 车厘子酒红</span>
                <span className="font-mono-num font-bold text-[#9A6338]">{dyeState.mainColorGrams} g</span>
              </div>
              <input
                type="range"
                min={20}
                max={60}
                step={5}
                value={dyeState.mainColorGrams}
                onChange={(e) => {
                  setManualDyeOverride(1);
                  setDyeState((p) => ({ ...p, mainColorGrams: Number(e.target.value) }));
                }}
                className="salon-slider"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="font-bold text-[#181512]">加强色 · 0/66 紫调中和</span>
                <span className="font-mono-num font-bold text-[#9A6338]">{dyeState.ashCorrectorGrams} g</span>
              </div>
              <input
                type="range"
                min={0}
                max={20}
                step={2}
                value={dyeState.ashCorrectorGrams}
                onChange={(e) => {
                  setManualDyeOverride(1);
                  setDyeState((p) => ({ ...p, ashCorrectorGrams: Number(e.target.value) }));
                }}
                className="salon-slider"
              />
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span className="font-bold text-[#181512]">双氧奶浓度（1:1 配比 {guardrailStatus.peroxideGrams}g）</span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {([3, 6, 9, 12] as const).map((vol) => {
                  const selected = dyeState.peroxideVol === vol;
                  const danger = vol === 12;
                  return (
                    <button
                      key={vol}
                      type="button"
                      onClick={() => {
                        setManualDyeOverride(1);
                        setDyeState((p) => ({ ...p, peroxideVol: vol }));
                      }}
                      className={`border py-2 font-mono-num text-xs font-extrabold transition-colors cursor-pointer ${
                        selected
                          ? danger
                            ? 'border-[#C92A2A] bg-[#C92A2A] text-white'
                            : 'border-[#181512] bg-[#181512] text-[#F6F2EC]'
                          : 'border-[#DFD5C7] bg-[#F6F2EC] text-[#181512] hover:border-[#9A6338]'
                      }`}
                    >
                      {vol}% {danger ? '⚠' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-[#DFD5C7] pt-4">
              <div>
                <div className="text-xs font-extrabold text-[#181512]">高危档案：CUST-1001 张姐（近半年黑油史）</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setManualDyeOverride(1);
                  setDyeState((p) => ({ ...p, hasBlackDyeHistory: !p.hasBlackDyeHistory }));
                }}
                className={`px-3.5 py-2 text-xs font-extrabold transition-colors cursor-pointer ${
                  dyeState.hasBlackDyeHistory
                    ? 'bg-[#C92A2A] text-white'
                    : 'border border-[#DFD5C7] bg-[#F6F2EC] text-[#181512] hover:border-[#C92A2A]'
                }`}
              >
                {dyeState.hasBlackDyeHistory ? '已触发 R02 红牌' : '黑油史测试'}
              </button>
            </div>

            {guardrailStatus.isRed ? (
              <div className="space-y-2 border-2 border-[#C92A2A] bg-[#FFF5F5] p-4">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#C92A2A]">
                  <ShieldAlert className="h-4 w-4" />
                  <span>RED 硬护栏熔断 · 0.8ms 拦截并记入审计日志</span>
                </div>
                {guardrailStatus.hits.map((h) => (
                  <p key={h.id} className="text-xs leading-relaxed text-[#7F1D1D]">
                    <strong>
                      [{h.id}] {h.title}：
                    </strong>
                    {h.detail}
                  </p>
                ))}
              </div>
            ) : (
              <div className="border border-[#2F6B4F]/40 bg-[#F2FAF5] p-4">
                <div className="flex items-center justify-between gap-2 text-xs font-extrabold text-[#2F6B4F]">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4" />
                    GREEN 校验通过 · {guardrailStatus.ashToneLabel}
                  </span>
                  <span className="font-mono-num">
                    总料 {guardrailStatus.totalCreamGrams + guardrailStatus.peroxideGrams}g
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[#355E47]">
                  威娜 66/46 ({dyeState.mainColorGrams}g) + 0/66 ({dyeState.ashCorrectorGrams}g) + {dyeState.peroxideVol}% 双氧 ({guardrailStatus.peroxideGrams}g) · 距发根 2cm 分段涂抹 · 药水成本 ¥21.6
                </p>
              </div>
            )}
          </div>
        </section>

        {/* ==================== ACT 07: MULTIMODAL DATABASE ==================== */}
        <section
          id="act-07"
          ref={(el) => {
            actRefs.current[6] = el;
          }}
          className="min-h-[95vh] border-b border-[#DFD5C7] px-6 py-16 lg:px-16 xl:px-20 lg:py-20"
        >
          <div className="font-mono-num text-xs tracking-[0.2em] text-[#9A6338]">
            07 / 09 — 三库融合美发多模态数据库
          </div>
          <h2 className="mt-3 font-editorial text-3xl font-bold leading-snug text-[#181512] lg:text-4xl">
            SSD 外挂知识三库协同 + AI 清洗建库工厂
          </h2>

          <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {[
              {
                tier: 'L1 标准染膏与工艺字典',
                title: 'Top-5 品牌色卡 + R01–R08 规则',
                body: '覆盖施华蔻、欧莱雅、威娜、菲灵、温雅 33 款核心色码与 12 套标准配方，驻留 SSD 按需检索调用。',
              },
              {
                tier: 'L2 去滤镜真实案例库',
                title: '18 维骨相发质 + 75%/25% 混合检索',
                body: '覆盖 6 大脸型与 1–5 级居家吹干还原度；SQL 硬过滤后融合 75% 结构化权重与 25% Nomic 语义余弦相似度。',
              },
              {
                tier: 'L3 零摩擦门店私域库',
                title: '30 秒语音口述 + 拍染膏碗建档',
                body: 'Qwen4-35B-A3B 自动提取材料克重与实收金额归入“一人一档”，自动推算 7 天回访与 45 天发根补色周期。',
              },
              {
                tier: 'AI 清洗建库工厂',
                title: '照骗风险 ≥ 0.7 自动拦截',
                body: '批量量化美颜失真度、生成 18 维标签并导出 20% 技师抽检 CSV，单条清洗较人工提速 4.6×。',
              },
            ].map((item) => (
              <div key={item.tier} className="editorial-card p-5">
                <div className="inline-flex items-center gap-1.5 font-mono-num text-[11px] font-bold text-[#9A6338]">
                  <Database className="h-3.5 w-3.5" />
                  <span>{item.tier}</span>
                </div>
                <div className="mt-1.5 text-sm font-extrabold text-[#181512]">{item.title}</div>
                <p className="mt-2 text-xs leading-relaxed text-[#5E554B]">{item.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ==================== ACT 08: TECH STACK & BENCHMARK ==================== */}
        <section
          id="act-08"
          ref={(el) => {
            actRefs.current[7] = el;
          }}
          className="min-h-[105vh] border-b border-[#DFD5C7] px-6 py-16 lg:px-16 xl:px-20 lg:py-20"
        >
          <div className="font-mono-num text-xs tracking-[0.2em] text-[#9A6338]">
            08 / 09 — 全栈技术栈与真机压测
          </div>
          <h2 className="mt-3 font-editorial text-3xl font-bold leading-snug text-[#181512] lg:text-4xl">
            全栈工程架构与 AMD 8060S 真机 6 场景实测
          </h2>

          <div className="mt-6 space-y-2.5">
            {TECH_STACK_MATRIX.map((row) => (
              <div key={row.layer} className="editorial-card p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#9A6338]">{row.layer}</span>
                  <span className="font-mono-num text-xs font-bold text-[#181512]">{row.stack}</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#5E554B]">{row.detail}</p>
              </div>
            ))}
          </div>

          <div className="mt-8 overflow-x-auto border border-[#DFD5C7] bg-[#FFFDF9]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DFD5C7] bg-[#181512] px-4 py-2.5 text-[11px] font-bold text-[#F6F2EC]">
              <span>AMD Radeon 8060S + 64GB (-c 8192) · OpenAI 协议无缝切换 Qwen4-35B-A3B</span>
              <span className="font-mono-num text-[#E6B88A]">均值 15.67 tok/s · JSON 合规 100%</span>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#DFD5C7] bg-[#F6F2EC] text-[11px] text-[#5E554B]">
                <tr>
                  <th className="px-3 py-2.5 font-bold">业务场景</th>
                  <th className="px-3 py-2.5 text-right font-bold">TTFT</th>
                  <th className="px-3 py-2.5 text-right font-bold">吞吐率</th>
                  <th className="px-3 py-2.5 font-bold">验收结果</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DFD5C7]/70">
                {REAL_BENCHMARK_ROWS.map((r) => (
                  <tr key={r.scenario} className="hover:bg-[#FAF6F0]">
                    <td className="px-3 py-2.5 font-semibold text-[#181512]">{r.scenario}</td>
                    <td className="px-3 py-2.5 text-right font-mono-num text-[#5E554B]">{r.ttft}</td>
                    <td className="px-3 py-2.5 text-right font-mono-num font-bold text-[#2F6B4F]">
                      {r.tps > 0 ? `${r.tps} t/s` : '规则层'}
                    </td>
                    <td className="px-3 py-2.5 text-[11px] text-[#5E554B]">{r.result}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* ==================== ACT 09: CLOSING ==================== */}
        <section
          id="act-09"
          ref={(el) => {
            actRefs.current[8] = el;
          }}
          className="flex min-h-[88vh] flex-col justify-between px-6 py-16 lg:px-16 xl:px-20 lg:py-20"
        >
          <div className="font-mono-num text-xs tracking-[0.2em] text-[#9A6338]">
            09 / 09 — 总结
          </div>

          <div className="my-10 space-y-6">
            <h2 className="font-editorial text-4xl font-bold leading-tight text-[#181512] lg:text-5xl">
              技术与商业的结合之美
            </h2>
            <p className="max-w-2xl text-sm leading-[1.9] text-[#5E554B]">
              以 Qwen4-35B-A3B 稀疏 MoE 与 SSD 驻留 N-gram 外挂美发知识库降低算力门槛，以 R01–R08 确定性规则守住化学安全底线，以赋能区域代理商实现下沉门店零硬件落地。
            </p>

            <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-3">
              <div className="border border-[#DFD5C7] bg-[#FFFDF9] p-4">
                <div className="text-[11px] font-bold text-[#9A6338]">工程验证</div>
                <div className="mt-1 text-xs font-extrabold text-[#181512]">56 项测试全绿 + 6 场景压测</div>
              </div>
              <div className="border border-[#DFD5C7] bg-[#FFFDF9] p-4">
                <div className="text-[11px] font-bold text-[#2F6B4F]">安全合规</div>
                <div className="mt-1 text-xs font-extrabold text-[#181512]">0.8ms 红牌阻断 + 隐私零出域</div>
              </div>
              <div className="border border-[#DFD5C7] bg-[#FFFDF9] p-4">
                <div className="text-[11px] font-bold text-[#181512]">商业闭环</div>
                <div className="mt-1 text-xs font-extrabold text-[#181512]">0 硬件铺店 + 代理商共赢</div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#DFD5C7] pt-6 text-xs text-[#5E554B]">
            <div>发智通 HairDB-AI · 《开源 AI 大模型的部署与运行》结课汇报</div>
            <button
              type="button"
              onClick={() => {
                setManualDyeOverride(null);
                jumpToAct(0);
              }}
              className="inline-flex items-center gap-1.5 border border-[#181512] bg-[#181512] px-4 py-2 text-xs font-bold text-[#F6F2EC] hover:border-[#9A6338] hover:bg-[#9A6338] transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>返回顶部</span>
            </button>
          </div>
        </section>
      </main>
    </div>
  );
};

export default App;
