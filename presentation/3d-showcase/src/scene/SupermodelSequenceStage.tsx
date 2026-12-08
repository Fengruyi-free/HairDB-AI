import React, { useEffect, useRef, useState } from 'react';
import { DyeSimulationState } from './SupermodelHeadStage';

export const TOTAL_SEQUENCE_FRAMES = 180;
/** Frame index (0-based) where bottom-half wine-red ombre reaches ~50% mid-length at ~42° head turn */
export const MID_OMBRE_FRAME_IDX = 85;

interface SequenceStageProps {
  /** Normalized 0..1 progress along the 180-frame Google Flow sequence */
  sequenceProgress: number;
  /** Normalized 0..1 dye progress from scroll or manual Act 06 override */
  dyeProgress: number;
  /** Whether the user actively touched Act 06 sliders */
  isManualDyeActive: boolean;
  scanRingOpacity: number;
  dyeState: DyeSimulationState;
  guardrailRed: boolean;
  reducedMotion: boolean;
  onFrameChange?: (info: { frameNumber: number; virtualAngleDeg: number }) => void;
}

function frameUrl(oneBasedIndex: number): string {
  const padded = String(oneBasedIndex).padStart(3, '0');
  return `./sequences/supermodel/frame_${padded}.webp`;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export const SupermodelSequenceStage: React.FC<SequenceStageProps> = ({
  sequenceProgress,
  dyeProgress,
  isManualDyeActive,
  scanRingOpacity,
  dyeState,
  guardrailRed,
  reducedMotion,
  onFrameChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imagesRef = useRef<Array<HTMLImageElement | null>>(
    Array.from({ length: TOTAL_SEQUENCE_FRAMES }, () => null),
  );
  const [loadedCount, setLoadedCount] = useState(0);

  // Manual pointer scrub offset (in normalized -1..1 units, decays or resets on scroll)
  const dragStateRef = useRef<{
    dragging: boolean;
    startX: number;
    startFrame: number;
    manualFrame: number | null;
  }>({
    dragging: false,
    startX: 0,
    startFrame: 0,
    manualFrame: null,
  });

  // Live props ref for the 60fps requestAnimationFrame loop
  const propsRef = useRef({
    sequenceProgress,
    dyeProgress,
    isManualDyeActive,
    scanRingOpacity,
    dyeState,
    guardrailRed,
    reducedMotion,
    onFrameChange,
  });
  propsRef.current = {
    sequenceProgress,
    dyeProgress,
    isManualDyeActive,
    scanRingOpacity,
    dyeState,
    guardrailRed,
    reducedMotion,
    onFrameChange,
  };

  // Clear manual drag frame override whenever user scrolls the page
  useEffect(() => {
    dragStateRef.current.manualFrame = null;
  }, [sequenceProgress]);

  // Progressive two-phase preloader: anchor keyframes first (<30ms), then full 180 frames
  useEffect(() => {
    let cancelled = false;
    const imgs = imagesRef.current;
    let count = 0;

    const loadOne = (zeroIdx: number): Promise<void> => {
      if (cancelled || imgs[zeroIdx]) return Promise.resolve();
      return new Promise((resolve) => {
        const img = new Image();
        img.decoding = 'async';
        img.src = frameUrl(zeroIdx + 1);
        const done = () => {
          if (cancelled) {
            resolve();
            return;
          }
          imgs[zeroIdx] = img;
          count += 1;
          if (count % 30 === 0 || count === TOTAL_SEQUENCE_FRAMES) {
            setLoadedCount(count);
          }
          resolve();
        };
        img.onload = () => {
          if (typeof img.decode === 'function') {
            img.decode().then(done).catch(done);
          } else {
            done();
          }
        };
        img.onerror = () => resolve();
      });
    };

    const runPreload = async () => {
      // Phase 1: Frame 0 + 15 stride keyframes so any scroll jump renders immediately
      const anchors: number[] = [0, MID_OMBRE_FRAME_IDX, TOTAL_SEQUENCE_FRAMES - 1];
      for (let i = 0; i < TOTAL_SEQUENCE_FRAMES; i += 12) {
        if (!anchors.includes(i)) anchors.push(i);
      }
      await Promise.all(anchors.map(loadOne));

      // Phase 2: Stream remaining frames in cooperative batches of 16
      const remaining: number[] = [];
      for (let i = 0; i < TOTAL_SEQUENCE_FRAMES; i += 1) {
        if (!imgs[i]) remaining.push(i);
      }
      const batchSize = 16;
      for (let b = 0; b < remaining.length; b += batchSize) {
        if (cancelled) break;
        await Promise.all(remaining.slice(b, b + batchSize).map(loadOne));
      }
    };

    void runPreload();
    return () => {
      cancelled = true;
    };
  }, []);

  // Nearest-loaded frame lookup so partial preload never flickers blank
  const getNearestLoadedImage = (zeroIdx: number): HTMLImageElement | null => {
    const imgs = imagesRef.current;
    const clamped = clamp(Math.round(zeroIdx), 0, TOTAL_SEQUENCE_FRAMES - 1);
    if (imgs[clamped]) return imgs[clamped];
    for (let offset = 1; offset < TOTAL_SEQUENCE_FRAMES; offset += 1) {
      if (clamped - offset >= 0 && imgs[clamped - offset]) return imgs[clamped - offset];
      if (clamped + offset < TOTAL_SEQUENCE_FRAMES && imgs[clamped + offset]) return imgs[clamped + offset];
    }
    return null;
  };

  // Main 60fps Canvas render & exponential playhead follower loop (handfeel.md §7)
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();
    let currentFrame = propsRef.current.sequenceProgress * (TOTAL_SEQUENCE_FRAMES - 1);
    let lastReportedInt = -1;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const computeTargetFrame = (): number => {
      const p = propsRef.current;
      if (dragStateRef.current.manualFrame !== null) {
        return dragStateRef.current.manualFrame;
      }
      // If R02/R05 chemical guardrail fires RED, block all dyeing and lock to un-dyed pure black hair!
      if (p.guardrailRed) {
        return 0;
      }
      // When presenter actively adjusts Act 06 dosage sliders, map dosage & peroxide directly to the bottom-to-top wine-red height (frames 48..176)!
      if (p.isManualDyeActive && p.sequenceProgress >= 0.45 && p.sequenceProgress <= 0.88) {
        const liftFactor = { 3: 0.36, 6: 0.78, 9: 1.0, 12: 0.0 }[p.dyeState.peroxideVol];
        const creamFactor = clamp((p.dyeState.mainColorGrams - 20) / 40, 0, 1);
        const upwardReach = clamp(liftFactor * (0.45 + 0.55 * creamFactor), 0.22, 1.0);
        return Math.round(42 + upwardReach * (TOTAL_SEQUENCE_FRAMES - 1 - 42));
      }
      return clamp(p.sequenceProgress, 0, 1) * (TOTAL_SEQUENCE_FRAMES - 1);
    };

    const drawCoverSubject = (
      img: HTMLImageElement,
      cw: number,
      ch: number,
      alpha: number,
      filterStr: string,
    ) => {
      const iw = img.naturalWidth || 864;
      const ih = img.naturalHeight || 720;
      // Restrained 1/3 companion stage framing with generous warm-ivory negative space
      const scale = Math.min((cw * 0.90) / iw, (ch * 0.68) / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      const dx = (cw - dw) * 0.5;
      const dy = (ch - dh) * 0.48;

      ctx.save();
      ctx.globalAlpha = alpha;
      if (filterStr !== 'none') {
        ctx.filter = filterStr;
      }
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();

      // Soft bottom bust vignette into #F1EBD9 so shoulders never show a hard floating cut edge
      const fadeH = Math.max(36, dh * 0.14);
      const grad = ctx.createLinearGradient(0, dy + dh - fadeH, 0, dy + dh + 2);
      grad.addColorStop(0, 'rgba(241, 235, 217, 0)');
      grad.addColorStop(1, '#F1EBD9');
      ctx.fillStyle = grad;
      ctx.fillRect(dx - 2, dy + dh - fadeH, dw + 4, fadeH + 4);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.064, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const p = propsRef.current;
      const targetFrame = computeTargetFrame();

      // Exponential follower (1 - exp(-k * dt)): frame-rate independent, zero overshoot
      const k = dragStateRef.current.dragging ? 26 : 13.5;
      const follow = p.reducedMotion ? 1 : 1 - Math.exp(-k * dt);
      currentFrame += (targetFrame - currentFrame) * follow;
      if (Math.abs(targetFrame - currentFrame) < 0.02) {
        currentFrame = targetFrame;
      }

      const cw = canvas.width;
      const ch = canvas.height;

      // Exact measured studio warm ivory background (#F1EBD9) — seamless zero-border integration
      ctx.fillStyle = '#F1EBD9';
      ctx.fillRect(0, 0, cw, ch);

      const baseIdx = Math.floor(currentFrame);
      const nextIdx = Math.min(TOTAL_SEQUENCE_FRAMES - 1, baseIdx + 1);
      const frac = currentFrame - baseIdx;

      // Subtle cool-plum burgundy vs warm-ruby berry shift when presenter tunes Corrector slider in Act 06
      let filterStr = 'none';
      if (!p.guardrailRed && currentFrame > 24) {
        const toneDelta = (p.dyeState.ashCorrectorGrams - 10) / 10; // -1 (warm berry red) .. +1 (cool plum burgundy)
        if (Math.abs(toneDelta) > 0.08) {
          const sat = (1 - toneDelta * 0.08).toFixed(3);
          const hue = (toneDelta * -7).toFixed(1);
          filterStr = `saturate(${sat}) hue-rotate(${hue}deg)`;
        }
      }

      const imgA = getNearestLoadedImage(baseIdx);
      const imgB = getNearestLoadedImage(nextIdx);

      if (imgA) {
        drawCoverSubject(imgA, cw, ch, 1, filterStr);
        if (imgB && imgB !== imgA && frac > 0.04 && frac < 0.96 && !p.reducedMotion) {
          drawCoverSubject(imgB, cw, ch, frac, filterStr);
        }
      }

      // Subtle AI VLM 18D facial/hair diagnostic scan ring during Act 02 / Act 05 / Act 06
      if (p.scanRingOpacity > 0.02 || p.guardrailRed) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cx = cw * 0.5;
        const cy = ch * 0.45;
        const rx = Math.min(cw, ch) * 0.27;
        const ry = Math.min(cw, ch) * 0.33;

        ctx.save();
        ctx.strokeStyle = p.guardrailRed
          ? 'rgba(201, 42, 42, 0.72)'
          : `rgba(154, 99, 56, ${(p.scanRingOpacity * 0.65).toFixed(3)})`;
        ctx.lineWidth = 1.5 * dpr;
        ctx.setLineDash([8 * dpr, 6 * dpr]);
        ctx.lineDashOffset = p.reducedMotion ? 0 : -(now * 0.025 * dpr);
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const roundedInt = clamp(Math.round(currentFrame) + 1, 1, TOTAL_SEQUENCE_FRAMES);
      if (roundedInt !== lastReportedInt) {
        lastReportedInt = roundedInt;
        // Map frames 1..86 -> 0°..42° turn, frames 87..180 -> 42°..82° side-profile turn
        const virtualAngleDeg =
          roundedInt <= MID_OMBRE_FRAME_IDX + 1
            ? Math.round(((roundedInt - 1) / MID_OMBRE_FRAME_IDX) * 42)
            : Math.round(42 + ((roundedInt - MID_OMBRE_FRAME_IDX - 1) / (TOTAL_SEQUENCE_FRAMES - MID_OMBRE_FRAME_IDX - 1)) * 40);
        p.onFrameChange?.({ frameNumber: roundedInt, virtualAngleDeg });
      }

      // Expose deterministic verification probe (verification-harness.md §1)
      (window as unknown as Record<string, unknown>).__hairShowcaseProbe = {
        loadedCount: imagesRef.current.filter(Boolean).length,
        totalFrames: TOTAL_SEQUENCE_FRAMES,
        targetFrame: Number(targetFrame.toFixed(2)),
        renderedFrame: roundedInt,
        sequenceProgress: Number(p.sequenceProgress.toFixed(4)),
        guardrailRed: p.guardrailRed,
      };

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  // Pointer drag-to-scrub interaction
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const startBase =
      dragStateRef.current.manualFrame ??
      clamp(sequenceProgress, 0, 1) * (TOTAL_SEQUENCE_FRAMES - 1);
    dragStateRef.current = {
      dragging: true,
      startX: e.clientX,
      startFrame: startBase,
      manualFrame: startBase,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStateRef.current.dragging) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const deltaRatio = (e.clientX - dragStateRef.current.startX) / Math.max(240, rect.width * 0.75);
    dragStateRef.current.manualFrame = clamp(
      dragStateRef.current.startFrame + deltaRatio * (TOTAL_SEQUENCE_FRAMES - 1),
      0,
      TOTAL_SEQUENCE_FRAMES - 1,
    );
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragStateRef.current.dragging = false;
  };

  const onDoubleClick = () => {
    dragStateRef.current.manualFrame = null;
  };

  return (
    <div ref={containerRef} className="relative h-full w-full select-none overflow-hidden bg-[#F1EBD9]" data-loaded={loadedCount}>
      <canvas
        ref={canvasRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={onDoubleClick}
        className="block h-full w-full cursor-grab active:cursor-grabbing touch-pan-y"
        aria-label="发型与发色展示舞台"
      />

      {guardrailRed && (
        <div className="pointer-events-none absolute inset-x-10 top-10 z-20 border-2 border-[#C92A2A] bg-[#FFF5F5]/95 px-4 py-2.5 shadow-sm">
          <div className="font-mono-num text-[11px] font-extrabold tracking-wider text-[#C92A2A]">
            R02 / R05 安全熔断 · 0.8ms 阻断高危配方
          </div>
        </div>
      )}
    </div>
  );
};
