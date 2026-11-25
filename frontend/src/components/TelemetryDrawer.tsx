import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Cpu,
  Download,
  RefreshCw,
  TrendingDown,
  X,
  Zap,
} from 'lucide-react';
import {
  fetchTelemetrySummary,
  getTelemetryExportCsvUrl,
} from '../services/api';
import type { LMMeta, TelemetrySummaryResponse } from '../types/api';
import { CopyCommandButton } from './CopyCommandButton';

interface TelemetryDrawerProps {
  open: boolean;
  onClose: () => void;
  latestSessionMeta: LMMeta | null;
  onNavigateTelemetryPage: () => void;
}

export const TelemetryDrawer: React.FC<TelemetryDrawerProps> = ({
  open,
  onClose,
  latestSessionMeta,
  onNavigateTelemetryPage,
}) => {
  const [data, setData] = useState<TelemetrySummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchTelemetrySummary();
      setData(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '暂无法拉取遥测统计');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      void loadSummary();
    }
  }, [open, latestSessionMeta, loadSummary]);

  if (!open) return null;

  const summary = data?.summary;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#1C1917]/35 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-full max-w-md flex-col border-l border-[#E6DFD5] bg-[#FAF8F5] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E6DFD5] bg-white px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ECFDF3] text-[#4D7C5F]">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#1C1917]">
                LM Studio 实时算力遥测抽屉
              </h2>
              <p className="text-xs text-[#78716C]">
                对应报告 4.2 节：TTFT · tok/s · 闭源成本对比
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadSummary}
              disabled={loading}
              className="touch-btn flex h-11 w-11 items-center justify-center rounded-xl border border-[#E6DFD5] bg-[#FAF8F5] text-[#57534E] hover:bg-[#F4F1EC] cursor-pointer"
              title="刷新遥测流水"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="touch-btn flex h-11 w-11 items-center justify-center rounded-xl border border-[#E6DFD5] bg-[#FAF8F5] text-[#57534E] hover:bg-[#F4F1EC] cursor-pointer"
              aria-label="关闭遥测抽屉"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Latest Session Inference Snapshot */}
          {latestSessionMeta && (
            <div className="rounded-2xl border border-[#D5CBBD] bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[#B45309]">
                  刚刚完成推理快照
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    latestSessionMeta.lm_mode === 'rule_fallback'
                      ? 'bg-[#FFFBEB] text-[#B45309]'
                      : 'bg-[#ECFDF3] text-[#166534]'
                  }`}
                >
                  {latestSessionMeta.lm_mode} · {latestSessionMeta.thinking_mode}
                </span>
              </div>
              <div className="mt-2 font-mono text-xs text-[#57534E]">
                模型：{latestSessionMeta.model_name}
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-[#FAF8F5] p-2.5">
                  <div className="text-[11px] text-[#78716C]">首字延迟 TTFT</div>
                  <div className="font-mono text-sm font-bold text-[#1C1917] tabular-nums">
                    {latestSessionMeta.ttft_ms.toFixed(0)} ms
                  </div>
                </div>
                <div className="rounded-xl bg-[#FAF8F5] p-2.5">
                  <div className="text-[11px] text-[#78716C]">生成速度</div>
                  <div className="font-mono text-sm font-bold text-[#4D7C5F] tabular-nums">
                    {latestSessionMeta.tokens_per_sec.toFixed(1)} tok/s
                  </div>
                </div>
                <div className="rounded-xl bg-[#FAF8F5] p-2.5">
                  <div className="text-[11px] text-[#78716C]">Tokens (入/出)</div>
                  <div className="font-mono text-sm font-bold text-[#1C1917] tabular-nums">
                    {latestSessionMeta.prompt_tokens}/{latestSessionMeta.completion_tokens}
                  </div>
                </div>
              </div>
              {latestSessionMeta.warning && (
                <div className="mt-3 space-y-2 rounded-xl bg-[#FFFBEB] p-2.5 text-xs text-[#92400E]">
                  <div>{latestSessionMeta.warning}</div>
                  <CopyCommandButton compact />
                </div>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-2xl border border-[#FCD34D] bg-[#FFFBEB] p-4 text-xs text-[#92400E]">
              <div className="font-bold">遥测接口暂未就绪（离线安全模式）</div>
              <p className="mt-1 text-[#78716C]">{errorMsg}</p>
            </div>
          )}

          {summary && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="salon-card p-3.5">
                  <div className="flex items-center gap-1.5 text-xs text-[#78716C]">
                    <Zap className="h-3.5 w-3.5 text-[#B45309]" />
                    <span>平均首字 TTFT</span>
                  </div>
                  <div className="mt-1 font-mono text-xl font-bold text-[#1C1917] tabular-nums">
                    {summary.avg_ttft_ms.toFixed(0)}{' '}
                    <span className="text-xs font-normal text-[#78716C]">ms</span>
                  </div>
                </div>

                <div className="salon-card p-3.5">
                  <div className="flex items-center gap-1.5 text-xs text-[#78716C]">
                    <Activity className="h-3.5 w-3.5 text-[#4D7C5F]" />
                    <span>平均吞吐速度</span>
                  </div>
                  <div className="mt-1 font-mono text-xl font-bold text-[#4D7C5F] tabular-nums">
                    {summary.avg_tokens_per_sec.toFixed(1)}{' '}
                    <span className="text-xs font-normal text-[#78716C]">tok/s</span>
                  </div>
                </div>
              </div>

              {/* Cost Comparison Card */}
              <div className="rounded-2xl border border-[#BBF7D0] bg-[#F0FDF4] p-4">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-sm font-bold text-[#166534]">
                    <TrendingDown className="h-4 w-4" />
                    相比闭源商业 API 省钱比
                  </span>
                  <span className="rounded-full bg-[#15803D] px-3 py-0.5 font-mono text-sm font-bold text-white tabular-nums">
                    立省 {summary.cost_saving_pct.toFixed(1)}%
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-white/90 p-2.5">
                    <div className="text-[#78716C]">单店月均本地摊销</div>
                    <div className="mt-0.5 font-mono text-base font-bold text-[#15803D] tabular-nums">
                      ¥{summary.projected_monthly_per_store_local_rmb.toFixed(1)}/月
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/90 p-2.5">
                    <div className="text-[#78716C]">同等调用闭源 API</div>
                    <div className="mt-0.5 font-mono text-base font-bold text-[#78716C] line-through tabular-nums">
                      ¥{summary.projected_monthly_per_store_closed_rmb.toFixed(1)}/月
                    </div>
                  </div>
                </div>
                <div className="mt-2.5 text-[11px] text-[#166534]/85">
                  累计调用 {summary.total_calls} 次（真实模型推理 {summary.live_llm_calls} 次）· 总输入{' '}
                  {summary.total_prompt_tokens} / 输出 {summary.total_completion_tokens} tokens
                </div>
              </div>

              {/* Recent Logs Stream */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#57534E]">
                    最近推理调用流水 ({data?.recent_logs.length ?? 0})
                  </h3>
                </div>
                <div className="space-y-2">
                  {(data?.recent_logs ?? []).slice(0, 8).map((log) => (
                    <div
                      key={log.id}
                      className="rounded-xl border border-[#E6DFD5] bg-white p-3 text-xs"
                    >
                      <div className="flex items-center justify-between font-semibold text-[#1C1917]">
                        <span className="font-mono">{log.task_type}</span>
                        <span className="font-mono text-[#4D7C5F] tabular-nums">
                          {log.tokens_per_sec.toFixed(1)} tok/s
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[11px] text-[#78716C]">
                        <span className="truncate max-w-[190px] font-mono">{log.model_name}</span>
                        <span className="font-mono tabular-nums">
                          TTFT {log.ttft_ms.toFixed(0)}ms · 总 {(log.total_ms / 1000).toFixed(2)}s
                        </span>
                      </div>
                    </div>
                  ))}
                  {(data?.recent_logs.length ?? 0) === 0 && (
                    <div className="rounded-xl border border-dashed border-[#D5CBBD] bg-white/70 p-5 text-center text-xs text-[#78716C]">
                      暂无调用流水，在任意业务模块发起一次诊发或配方精算即可实时捕获！
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="space-y-2 border-t border-[#E6DFD5] bg-white p-4">
          <a
            href={getTelemetryExportCsvUrl()}
            download="hairdb_telemetry_logs.csv"
            className="touch-btn flex w-full items-center justify-center gap-2 rounded-xl bg-[#1C1917] px-4 text-sm font-bold text-white hover:bg-[#292524]"
          >
            <Download className="h-4 w-4" />
            <span>一键导出实测 CSV（报告 4.2 节）</span>
          </a>
          <button
            type="button"
            onClick={() => {
              onNavigateTelemetryPage();
              onClose();
            }}
            className="touch-btn flex w-full items-center justify-center rounded-xl border border-[#D5CBBD] bg-[#FAF8F5] px-4 text-sm font-semibold text-[#1C1917] hover:bg-[#F4F1EC] cursor-pointer"
          >
            进入完整店长看板 & 遥测大屏
          </button>
        </div>
      </aside>
    </div>
  );
};
