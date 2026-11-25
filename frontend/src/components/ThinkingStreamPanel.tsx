import React, { useEffect, useState } from 'react';
import { BrainCircuit, ChevronDown, ChevronUp, Loader2, Sparkles } from 'lucide-react';
import type { LMMeta } from '../types/api';

interface ThinkingStreamPanelProps {
  thinkingText: string;
  contentStreamText: string;
  isStreaming: boolean;
  telemetry: LMMeta | null;
}

export const ThinkingStreamPanel: React.FC<ThinkingStreamPanelProps> = ({
  thinkingText,
  contentStreamText,
  isStreaming,
  telemetry,
}) => {
  const [expanded, setExpanded] = useState(true);

  useEffect(() => {
    if (isStreaming) {
      setExpanded(true);
    }
  }, [isStreaming]);

  if (!isStreaming && !thinkingText && !contentStreamText && !telemetry) {
    return null;
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[#D5CBBD] bg-[#FAF6EE] shadow-xs">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="touch-btn flex w-full items-center justify-between gap-3 bg-[#F4EFE6] px-4 py-3 text-left hover:bg-[#EDE6DA] cursor-pointer"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          {isStreaming ? (
            <Loader2 className="h-5 w-5 animate-spin text-[#B45309]" />
          ) : (
            <BrainCircuit className="h-5 w-5 text-[#B45309]" />
          )}
          <span className="text-sm font-bold text-[#1C1917]">
            {isStreaming
              ? 'Qwen 深度思考精算流 (<think> 实时推理中...)'
              : 'Qwen 化学配方深度思考过程 (<think> 可折叠核验)'}
          </span>
          {telemetry && (
            <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-xs font-semibold text-[#4D7C5F] tabular-nums">
              TTFT {telemetry.ttft_ms.toFixed(0)}ms · {telemetry.tokens_per_sec.toFixed(1)} tok/s ·{' '}
              {telemetry.lm_mode}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 text-xs font-semibold text-[#57534E]">
          <span>{expanded ? '收起思考流' : '展开查看'}</span>
          {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </div>
      </button>

      {expanded && (
        <div className="space-y-3 p-4">
          {thinkingText ? (
            <div className="max-h-60 overflow-y-auto rounded-xl border border-[#E6DFD5] bg-white p-3.5 font-mono text-xs leading-relaxed whitespace-pre-wrap text-[#57534E]">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-[#B45309]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>&lt;think&gt; 多段底色与碱性双氧平衡推导：</span>
              </div>
              {thinkingText}
              {isStreaming && (
                <span className="ml-1 inline-block h-3.5 w-2 animate-pulse bg-[#B45309] align-middle" />
              )}
            </div>
          ) : isStreaming ? (
            <div className="flex items-center gap-2 rounded-xl bg-white p-3.5 text-xs text-[#78716C]">
              <span className="inline-block h-2.5 w-2.5 animate-ping rounded-full bg-[#B45309]" />
              <span>已通过安全护栏预检，正在等待本地模型首字响应...</span>
            </div>
          ) : null}

          {isStreaming && contentStreamText && (
            <div className="max-h-40 overflow-y-auto rounded-xl border border-[#E6DFD5] bg-[#1C1917] p-3 font-mono text-[11px] text-[#E7E5E4]">
              <div className="mb-1 text-[10px] uppercase tracking-wider text-[#A8A29E]">
                结构化配方 JSON 生成流：
              </div>
              {contentStreamText}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
