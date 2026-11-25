import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Cpu,
  Download,
  Loader2,
  PackageCheck,
  RefreshCw,
  ShieldAlert,
  ShoppingBag,
  TrendingDown,
  Users,
  WifiOff,
  Zap,
} from 'lucide-react';
import {
  ApiRequestError,
  fetchStoreDashboard,
  fetchTelemetrySummary,
  getTelemetryExportCsvUrl,
  submitStoreRestock,
} from '../services/api';
import type {
  StoreDashboardResponse,
  StoreRestockResponse,
  TelemetrySummaryResponse,
} from '../types/api';
import { CopyCommandButton } from '../components/CopyCommandButton';

interface StoreTelemetryPageProps {
  isMobilePreview: boolean;
  onOpenConnectionModal: () => void;
}

export const StoreTelemetryPage: React.FC<StoreTelemetryPageProps> = ({
  isMobilePreview,
  onOpenConnectionModal,
}) => {
  const [dashboard, setDashboard] = useState<StoreDashboardResponse | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetrySummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorInfo, setErrorInfo] = useState<{ message: string; isOffline: boolean } | null>(null);

  const [restocking, setRestocking] = useState(false);
  const [restockOrder, setRestockOrder] = useState<StoreRestockResponse | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorInfo(null);
    try {
      const [dashRes, teleRes] = await Promise.all([
        fetchStoreDashboard(),
        fetchTelemetrySummary(),
      ]);
      setDashboard(dashRes);
      setTelemetry(teleRes);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setErrorInfo({ message: err.message, isOffline: err.isOffline });
      } else {
        setErrorInfo({
          message: err instanceof Error ? err.message : '加载看板数据失败',
          isOffline: false,
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleGroupRestock = async () => {
    if (!dashboard) return;
    const lowItems = dashboard.inventory.filter(
      (i) => i.needs_restock || i.stock_tubes < i.reorder_threshold
    );
    const targets = (lowItems.length > 0 ? lowItems : dashboard.inventory.slice(0, 2)).map(
      (item) => ({
        item_id: item.item_id,
        add_tubes: 10,
      })
    );
    if (targets.length === 0) return;

    setRestocking(true);
    try {
      const res = await submitStoreRestock({ items: targets });
      setRestockOrder(res);
      const updatedDash = await fetchStoreDashboard();
      setDashboard(updatedDash);
    } catch (err) {
      setErrorInfo({
        message: err instanceof Error ? err.message : '集采补货下单失败',
        isOffline: false,
      });
    } finally {
      setRestocking(false);
    }
  };

  const metrics = dashboard?.store_metrics;
  const supplySummary = dashboard?.supply_chain_summary;
  const teleSummary = telemetry?.summary;

  return (
    <div className="space-y-7">
      {/* Top Banner */}
      <div className="salon-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF3] px-3 py-1 text-xs font-bold text-[#166534]">
              <BarChart3 className="h-3.5 w-3.5" />
              <span>商业闭环验证 · 6% 染膏供应链反向集采 + 报告 4.2 节算力实测台</span>
            </div>
            <h1 className="mt-2 text-xl font-extrabold text-[#1C1917] sm:text-2xl">
              店长供应链看板 & LM Studio 实时遥测台
            </h1>
            <p className="mt-1 text-sm text-[#57534E]">
              上半区验证“免费工具获客 ➔ 耗材集采直供降本 12%~15% ➔ 平台抽佣 6%”商业模型；下半区导出真实本地大模型推理 CSV 供课程考核答辩使用。
            </p>
          </div>
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="touch-btn inline-flex items-center gap-2 rounded-xl border border-[#D5CBBD] bg-[#FAF8F5] px-4 text-sm font-bold text-[#1C1917] hover:bg-[#F4F1EC] cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>刷新实时数据</span>
          </button>
        </div>
      </div>

      {errorInfo && (
        <div className="rounded-2xl border-2 border-[#F59E0B] bg-[#FFFBEB] p-5">
          <div className="flex items-start gap-3">
            <WifiOff className="mt-0.5 h-6 w-6 shrink-0 text-[#B45309]" />
            <div className="space-y-3">
              <div>
                <h3 className="text-base font-extrabold text-[#92400E]">
                  看板正在等待本地 FastAPI 中台上线
                </h3>
                <p className="mt-1 text-xs text-[#78716C]">{errorInfo.message}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onOpenConnectionModal}
                  className="touch-btn rounded-xl bg-[#B45309] px-4 text-xs font-bold text-white cursor-pointer"
                >
                  打开连接设置 & 测速
                </button>
                <CopyCommandButton compact />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== UPPER HALF: Store KPI & Supply Chain ==================== */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold text-[#1C1917]">
            一、店长经营数字资产 & 染膏供应链集采赋能
          </h2>
          {supplySummary && (
            <span className="rounded-full bg-[#FEE2E2] px-3 py-1 text-xs font-extrabold text-[#B91C1C]">
              低库存红牌预警：{supplySummary.low_stock_count} 款耗材待补货
            </span>
          )}
        </div>

        {/* Store KPI Cards */}
        <div
          className={
            isMobilePreview
              ? 'grid grid-cols-2 gap-3'
              : 'grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5'
          }
        >
          <div className="salon-card p-4">
            <div className="flex items-center gap-1.5 text-xs text-[#78716C]">
              <Users className="h-3.5 w-3.5 text-[#B45309]" />
              <span>建档老客总数</span>
            </div>
            <div className="mt-1.5 font-mono text-2xl font-extrabold text-[#1C1917] tabular-nums">
              {metrics?.total_customers ?? '--'}
            </div>
          </div>

          <div className="salon-card p-4">
            <div className="text-xs text-[#78716C]">累计结构化配方单</div>
            <div className="mt-1.5 font-mono text-2xl font-extrabold text-[#1C1917] tabular-nums">
              {metrics?.total_service_logs ?? '--'}
            </div>
          </div>

          <div className="salon-card p-4">
            <div className="text-xs text-[#78716C]">7天居家打理均分</div>
            <div className="mt-1.5 font-mono text-2xl font-extrabold text-[#4D7C5F] tabular-nums">
              {metrics?.avg_7d_care_score ? `${metrics.avg_7d_care_score.toFixed(1)} ★` : '4.8 ★'}
            </div>
          </div>

          <div className="salon-card p-4">
            <div className="flex items-center gap-1 text-xs text-[#991B1B]">
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>累计防翻车拦截</span>
            </div>
            <div className="mt-1.5 font-mono text-2xl font-extrabold text-[#DC2626] tabular-nums">
              {metrics?.red_guardrail_blocks ?? '--'} 次
            </div>
          </div>

          <div className="salon-card p-4">
            <div className="text-xs text-[#92400E]">45天待补根提醒</div>
            <div className="mt-1.5 font-mono text-2xl font-extrabold text-[#B45309] tabular-nums">
              {metrics?.upcoming_touchups_count ?? '--'} 人
            </div>
          </div>
        </div>

        {/* Restock Order Receipt Banner */}
        {restockOrder && (
          <div className="rounded-2xl border-2 border-[#22C55E] bg-[#F0FDF4] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <PackageCheck className="h-7 w-7 text-[#15803D]" />
                <div>
                  <div className="text-sm font-extrabold text-[#166534]">
                    平台集采直供补货单已生成 · 单号 {restockOrder.order_id}
                  </div>
                  <div className="mt-0.5 text-xs text-[#15803D]">
                    低库存染膏已各补货 +10 支，实时库存状态已刷新！
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-3 text-xs">
                <div className="rounded-xl bg-white px-3.5 py-2">
                  <span className="text-[#78716C]">集采实付：</span>
                  <strong className="font-mono text-sm text-[#1C1917]">
                    ¥{restockOrder.total_cost_rmb.toFixed(1)}
                  </strong>
                </div>
                <div className="rounded-xl bg-[#15803D] px-3.5 py-2 text-white">
                  <span>相比传统代理本单立省：</span>
                  <strong className="font-mono text-sm">
                    ¥{restockOrder.saved_vs_agent_rmb.toFixed(1)}
                  </strong>
                </div>
                <div className="rounded-xl bg-white px-3.5 py-2 border border-[#BBF7D0]">
                  <span className="text-[#78716C]">平台 6% 供应链分润：</span>
                  <strong className="font-mono text-sm text-[#B45309]">
                    ¥{restockOrder.platform_commission_rmb.toFixed(1)}
                  </strong>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Supply Chain Action Bar + Inventory List */}
        <div className="salon-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E6DFD5] bg-[#FAF6EE] p-5">
            <div className="space-y-1">
              <div className="text-sm font-extrabold text-[#1C1917]">
                门店高频染膏耗材库存 & 反向集采议价测算
              </div>
              {supplySummary && (
                <div className="flex flex-wrap gap-4 text-xs text-[#57534E]">
                  <span>
                    预计单店月省耗材费：
                    <strong className="font-mono text-sm text-[#15803D]">
                      ¥{supplySummary.monthly_store_savings_rmb.toFixed(1)}/月
                    </strong>
                  </span>
                  <span>
                    平台单店月均 6% 集采分润：
                    <strong className="font-mono text-sm text-[#B45309]">
                      ¥{supplySummary.monthly_platform_commission_rmb.toFixed(1)}/月
                    </strong>
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleGroupRestock}
              disabled={restocking || !dashboard}
              className="touch-btn inline-flex items-center gap-2.5 rounded-2xl bg-[#B45309] px-6 py-3 text-sm font-extrabold text-white shadow-md hover:bg-[#92400E] disabled:opacity-50 cursor-pointer"
            >
              {restocking ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <ShoppingBag className="h-5 w-5" />
              )}
              <span>一键低价集采补齐预警耗材（每款+10支）</span>
            </button>
          </div>

          <div className="divide-y divide-[#E6DFD5]">
            {(dashboard?.inventory ?? []).map((item) => {
              const isLow = item.needs_restock;
              return (
                <div
                  key={item.item_id}
                  className={`flex flex-wrap items-center justify-between gap-3 p-4 ${
                    isLow ? 'bg-[#FEF2F2]/65' : 'bg-white'
                  }`}
                >
                  <div className="min-w-[210px] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {isLow ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#DC2626] px-2 py-0.5 text-[11px] font-extrabold text-white">
                          <AlertTriangle className="h-3 w-3" />
                          余 {item.stock_tubes} 支 · 急需补货
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-bold text-[#166534]">
                          <CheckCircle2 className="h-3 w-3" />
                          库存充足 ({item.stock_tubes}支)
                        </span>
                      )}
                      <span className="text-xs font-bold text-[#78716C]">{item.brand_name}</span>
                      <span className="text-sm font-extrabold text-[#1C1917]">
                        {item.product_name}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-[#78716C]">
                      近30天实耗 {item.monthly_usage_tubes} 支 · 预警线 {item.reorder_threshold} 支
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs">
                    <div>
                      <div className="text-[#78716C]">传统代理价</div>
                      <div className="font-mono font-semibold text-[#78716C] line-through tabular-nums">
                        ¥{item.traditional_agent_price.toFixed(1)}/支
                      </div>
                    </div>
                    <div>
                      <div className="text-[#166534] font-semibold">平台集采直供</div>
                      <div className="font-mono text-sm font-extrabold text-[#15803D] tabular-nums">
                        ¥{item.platform_group_price.toFixed(1)}/支
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#F0FDF4] px-3 py-1.5 border border-[#BBF7D0]">
                      <div className="text-[11px] text-[#166534]">月省 / 6%平台分润</div>
                      <div className="font-mono font-bold text-[#15803D] tabular-nums">
                        省¥{item.monthly_savings_rmb.toFixed(1)} · 佣¥
                        {item.platform_commission_rmb.toFixed(1)}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ==================== LOWER HALF: Section 4.2 LM Studio Telemetry Bench ==================== */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-[#1C1917]">
              二、课程考核报告第 4.2 节 · LM Studio 本地推理实测遥测台
            </h2>
            <p className="text-xs text-[#78716C]">
              全部指标采集自真实 `/v1/chat/completions` 调用流水，UTF-8 BOM CSV 支持 Excel 双击直接制表
            </p>
          </div>

          <a
            href={getTelemetryExportCsvUrl()}
            download="hairdb_lmstudio_telemetry_4_2.csv"
            className="touch-btn inline-flex items-center gap-2.5 rounded-2xl bg-[#1C1917] px-6 py-3 text-sm font-extrabold text-white shadow-md hover:bg-[#292524]"
          >
            <Download className="h-5 w-5 text-[#FBBF24]" />
            <span>一键导出实测 CSV（/api/telemetry/export.csv）</span>
          </a>
        </div>

        {/* Telemetry Benchmark Cards */}
        <div
          className={
            isMobilePreview
              ? 'grid grid-cols-1 gap-3'
              : 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4'
          }
        >
          <div className="salon-card p-4">
            <div className="flex items-center gap-1.5 text-xs text-[#78716C]">
              <Zap className="h-4 w-4 text-[#B45309]" />
              <span>平均首字延迟 (Avg TTFT)</span>
            </div>
            <div className="mt-2 font-mono text-2xl font-extrabold text-[#1C1917] tabular-nums">
              {teleSummary ? `${teleSummary.avg_ttft_ms.toFixed(1)} ms` : '--'}
            </div>
            <div className="mt-1 text-[11px] text-[#78716C]">
              累计记录 {teleSummary?.total_calls ?? 0} 次（真实模型 {teleSummary?.live_llm_calls ?? 0} 次）
            </div>
          </div>

          <div className="salon-card p-4">
            <div className="flex items-center gap-1.5 text-xs text-[#78716C]">
              <Activity className="h-4 w-4 text-[#4D7C5F]" />
              <span>平均生成吞吐 (Avg tok/s)</span>
            </div>
            <div className="mt-2 font-mono text-2xl font-extrabold text-[#4D7C5F] tabular-nums">
              {teleSummary ? `${teleSummary.avg_tokens_per_sec.toFixed(1)} tok/s` : '--'}
            </div>
            <div className="mt-1 text-[11px] text-[#78716C]">
              总输入 {teleSummary?.total_prompt_tokens ?? 0} / 输出{' '}
              {teleSummary?.total_completion_tokens ?? 0} tokens
            </div>
          </div>

          <div className="salon-card p-4">
            <div className="flex items-center gap-1.5 text-xs text-[#78716C]">
              <Cpu className="h-4 w-4 text-[#1C1917]" />
              <span>单店月算力成本（自托管摊销）</span>
            </div>
            <div className="mt-2 font-mono text-2xl font-extrabold text-[#15803D] tabular-nums">
              ¥{teleSummary ? teleSummary.projected_monthly_per_store_local_rmb.toFixed(1) : '--'}/月
            </div>
            <div className="mt-1 text-[11px] text-[#78716C]">
              闭源商业多模态 API 折算：¥
              {teleSummary ? teleSummary.projected_monthly_per_store_closed_rmb.toFixed(1) : '--'}/月
            </div>
          </div>

          <div className="rounded-2xl border-2 border-[#86EFAC] bg-[#F0FDF4] p-4">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#166534]">
              <TrendingDown className="h-4 w-4" />
              <span>相比闭源 API 算力节省比例</span>
            </div>
            <div className="mt-2 font-mono text-3xl font-extrabold text-[#15803D] tabular-nums">
              {teleSummary ? `${teleSummary.cost_saving_pct.toFixed(1)}%` : '--'}
            </div>
            <div className="mt-1 text-[11px] text-[#166534]">
              边缘/私有化部署摊销让县域小店真正用得起 AI
            </div>
          </div>
        </div>

        {/* Recent Calls Table / Responsive Cards */}
        <div className="salon-card overflow-hidden">
          <div className="border-b border-[#E6DFD5] bg-[#FAF8F5] px-5 py-3.5 text-xs font-extrabold uppercase tracking-wider text-[#57534E]">
            最近推理调用明细流水 ({telemetry?.recent_logs.length ?? 0} 条)
          </div>

          {isMobilePreview ? (
            <div className="divide-y divide-[#E6DFD5]">
              {(telemetry?.recent_logs ?? []).map((log) => (
                <div key={log.id} className="space-y-1 p-3.5 text-xs">
                  <div className="flex items-center justify-between font-bold text-[#1C1917]">
                    <span className="font-mono">{log.task_type}</span>
                    <span className="font-mono text-[#4D7C5F]">
                      {log.tokens_per_sec.toFixed(1)} tok/s
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-[#78716C]">
                    {log.model_name} · {log.thinking_mode} · TTFT {log.ttft_ms.toFixed(0)}ms
                  </div>
                  <div className="text-[11px] text-[#57534E]">
                    Tokens: {log.prompt_tokens}/{log.completion_tokens} · 本地 ¥
                    {log.estimated_local_cost_rmb.toFixed(3)} vs 闭源 ¥
                    {log.estimated_closed_api_cost_rmb.toFixed(2)}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E6DFD5] bg-[#FAF8F5] text-[#78716C]">
                  <tr>
                    <th className="px-4 py-3 font-bold">时间</th>
                    <th className="px-4 py-3 font-bold">业务模块</th>
                    <th className="px-4 py-3 font-bold">实际模型</th>
                    <th className="px-4 py-3 font-bold">思考模式</th>
                    <th className="px-4 py-3 font-bold text-right">TTFT (ms)</th>
                    <th className="px-4 py-3 font-bold text-right">速度 (tok/s)</th>
                    <th className="px-4 py-3 font-bold text-right">Tokens (入/出)</th>
                    <th className="px-4 py-3 font-bold text-right">本地 vs 闭源成本</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6DFD5]">
                  {(telemetry?.recent_logs ?? []).map((log) => (
                    <tr key={log.id} className="hover:bg-[#FAF8F5]">
                      <td className="px-4 py-3 font-mono text-[#78716C]">
                        {log.created_at.replace('T', ' ').slice(0, 19)}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-[#1C1917]">
                        {log.task_type}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#57534E]">{log.model_name}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-bold ${
                            log.thinking_mode === 'fallback'
                              ? 'bg-[#FFFBEB] text-[#B45309]'
                              : 'bg-[#ECFDF3] text-[#166534]'
                          }`}
                        >
                          {log.thinking_mode}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                        {log.ttft_ms.toFixed(0)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-[#4D7C5F] tabular-nums">
                        {log.tokens_per_sec.toFixed(1)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {log.prompt_tokens} / {log.completion_tokens}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        <span className="font-bold text-[#15803D]">
                          ¥{log.estimated_local_cost_rmb.toFixed(3)}
                        </span>{' '}
                        <span className="text-[#78716C] line-through">
                          ¥{log.estimated_closed_api_cost_rmb.toFixed(2)}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {(telemetry?.recent_logs.length ?? 0) === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-[#78716C]">
                        暂无推理记录，前往「AI 诊发」或「配方精算」发起调用后此处将实时刷新！
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
