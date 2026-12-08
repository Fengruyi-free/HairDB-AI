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
  const channelEnablement = dashboard?.channel_enablement;
  const storeRoi = dashboard?.store_roi;
  const recentGuardrails = dashboard?.recent_guardrail_blocks ?? [];
  const teleSummary = telemetry?.summary;

  return (
    <div className="space-y-7">
      {/* Top Banner */}
      <div className="salon-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF3] px-3 py-1 text-xs font-bold text-[#166534]">
              <BarChart3 className="h-3.5 w-3.5" />
              <span>商业闭环验证 · 区域代理商渠道赋能 + 门店 ROI 算账板 + 报告 4.2 节实测台</span>
            </div>
            <h1 className="mt-2 text-xl font-extrabold text-[#1C1917] sm:text-2xl">
              店长经营 ROI / 代理商协同看板 & LM Studio 实时遥测台
            </h1>
            <p className="mt-1 text-sm text-[#57534E]">
              上半区落地“赋能而非对抗区域代理商”商业模式：保留原赊账账期一键协同补货，并用防翻车止损与科学配比减损（对标 Vish）算清门店真实 ROI；下半区导出本地大模型实测 CSV。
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

      {/* ==================== UPPER HALF: Store ROI & Regional Agent Enablement ==================== */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold text-[#1C1917]">
            一、店长经营数字资产、门店 ROI 算账板与区域代理商协同
          </h2>
          {supplySummary && (
            <span className="rounded-full bg-[#FEE2E2] px-3 py-1 text-xs font-extrabold text-[#B91C1C]">
              低库存预警：{supplySummary.low_stock_count} 款耗材待通知代理商补货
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
              {metrics?.avg_7d_care_score && metrics.avg_7d_care_score > 0
                ? `${metrics.avg_7d_care_score.toFixed(1)} ★`
                : '暂无反馈'}
            </div>
          </div>

          <div className="salon-card p-4">
            <div className="flex items-center gap-1 text-xs text-[#991B1B]">
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>持久化防翻车拦截</span>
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

        {/* Regional Agent Channel Enablement & Store ROI Breakdown */}
        {(channelEnablement || storeRoi) && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {channelEnablement && (
              <div className="salon-card p-5 lg:col-span-5 bg-[#FFFDF9] border-[#E8D8C3]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-md bg-[#FEF3C7] px-2.5 py-1 text-[11px] font-extrabold text-[#92400E]">
                    下沉渠道赋能合作模式
                  </span>
                  {channelEnablement.credit_terms_preserved && (
                    <span className="rounded-md bg-[#DCFCE7] px-2 py-0.5 text-[11px] font-bold text-[#166534]">
                      保留原赊账账期与送货
                    </span>
                  )}
                </div>
                <div className="mt-2.5 text-sm font-extrabold text-[#1C1917]">
                  绑定渠道：{channelEnablement.partner_agent_name}
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#57534E]">
                  {channelEnablement.enablement_note}
                </p>
                <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
                  <span className="rounded-lg bg-[#F4F1EC] px-2.5 py-1 font-bold text-[#1C1917]">
                    预置授权品牌：{channelEnablement.preloaded_brands_count} 大主流线
                  </span>
                  <span className="rounded-lg bg-[#F4F1EC] px-2.5 py-1 font-bold text-[#57534E]">
                    当前权益：{channelEnablement.store_subscription_tier}
                  </span>
                </div>
              </div>
            )}

            {storeRoi && (
              <div className="salon-card p-5 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-extrabold text-[#1C1917]">
                    门店月度真实 ROI 算账板（打破下沉 SaaS 不续费魔咒）
                  </div>
                  <span className="rounded-full bg-[#ECFDF3] px-3 py-1 font-mono text-xs font-extrabold text-[#15803D] tabular-nums">
                    预估综合月价值 ¥{storeRoi.estimated_monthly_total_value_rmb.toFixed(1)}
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2]/60 p-3">
                    <div className="text-[11px] font-bold text-[#991B1B]">红牌防翻车返工止损</div>
                    <div className="mt-1 font-mono text-lg font-extrabold text-[#DC2626] tabular-nums">
                      ¥{storeRoi.prevented_rework_savings_rmb.toFixed(1)}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#78716C]">
                      按持久化拦截 {metrics?.red_guardrail_blocks ?? 0} 次 × 150元
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#BBF7D0] bg-[#F0FDF4]/75 p-3">
                    <div className="text-[11px] font-bold text-[#166534]">科学配比染膏减损</div>
                    <div className="mt-1 font-mono text-lg font-extrabold text-[#15803D] tabular-nums">
                      ¥{storeRoi.waste_reduction_savings_rmb.toFixed(1)}/月
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#78716C]">
                      对标北美 Vish 模型（保守减损 15%）
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB]/80 p-3">
                    <div className="text-[11px] font-bold text-[#92400E]">45天补根回访潜在增收</div>
                    <div className="mt-1 font-mono text-lg font-extrabold text-[#B45309] tabular-nums">
                      ¥{storeRoi.upcoming_touchup_potential_rmb.toFixed(1)}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#78716C]">
                      近期 {metrics?.upcoming_touchups_count ?? 0} 位老客 × 168元客单
                    </div>
                  </div>
                </div>
                <p className="mt-2.5 text-[11px] text-[#78716C]">{storeRoi.assumptions_note}</p>
              </div>
            )}
          </div>
        )}

        {/* Recent Persisted Guardrail Audit Logs */}
        {recentGuardrails.length > 0 && (
          <div className="salon-card overflow-hidden">
            <div className="border-b border-[#E6DFD5] bg-[#FEF2F2]/70 px-5 py-3 text-xs font-extrabold text-[#991B1B]">
              最近持久化化学安全拦截审计记录（重启不归零 · 最近 {recentGuardrails.length} 条）
            </div>
            <div className="divide-y divide-[#E6DFD5]">
              {recentGuardrails.slice(0, 5).map((item) => (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-extrabold ${
                        item.overall_level === 'RED'
                          ? 'bg-[#DC2626] text-white'
                          : 'bg-[#F59E0B] text-white'
                      }`}
                    >
                      {item.overall_level}
                    </span>
                    <span className="font-mono font-bold text-[#1C1917]">
                      {item.triggered_rules.join(' / ') || '后检拦截'}
                    </span>
                    <span className="text-[#57534E]">{item.summary_reason}</span>
                  </div>
                  <div className="font-mono text-[11px] text-[#78716C]">
                    {item.customer_uid || '匿名试算'} · {item.brand_code} ·{' '}
                    {item.created_at.replace('T', ' ').slice(0, 19)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Restock Order Receipt Banner */}
        {restockOrder && (
          <div className="rounded-2xl border-2 border-[#22C55E] bg-[#F0FDF4] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <PackageCheck className="h-7 w-7 text-[#15803D]" />
                <div>
                  <div className="text-sm font-extrabold text-[#166534]">
                    区域合作代理商协同补货单已推送 · 单号 {restockOrder.order_id}
                  </div>
                  <div className="mt-0.5 text-xs text-[#15803D]">
                    {restockOrder.partner_agent_name || '绑定区域代理商'}已收到补货明细（保留原账期送货），低库存染膏已各补 +10 支！
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-3 text-xs">
                <div className="rounded-xl bg-white px-3.5 py-2">
                  <span className="text-[#78716C]">协同供货核计：</span>
                  <strong className="font-mono text-sm text-[#1C1917]">
                    ¥{restockOrder.total_cost_rmb.toFixed(1)}
                  </strong>
                </div>
                <div className="rounded-xl bg-[#15803D] px-3.5 py-2 text-white">
                  <span>渠道数字化返利/立省：</span>
                  <strong className="font-mono text-sm">
                    ¥{restockOrder.saved_vs_agent_rmb.toFixed(1)}
                  </strong>
                </div>
                <div className="rounded-xl bg-white px-3.5 py-2 border border-[#BBF7D0]">
                  <span className="text-[#78716C]">平台渠道技术服务核计：</span>
                  <strong className="font-mono text-sm text-[#B45309]">
                    ¥{restockOrder.platform_commission_rmb.toFixed(1)}
                  </strong>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Regional Agent Restock Collaboration Bar + Inventory List */}
        <div className="salon-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E6DFD5] bg-[#FAF6EE] p-5">
            <div className="space-y-1">
              <div className="text-sm font-extrabold text-[#1C1917]">
                门店高频染膏库存监控 & 区域代理商一键协同补货
              </div>
              {supplySummary && (
                <div className="flex flex-wrap gap-4 text-xs text-[#57534E]">
                  <span>
                    渠道赋能月度耗材返利测算：
                    <strong className="font-mono text-sm text-[#15803D]">
                      ¥{supplySummary.monthly_store_savings_rmb.toFixed(1)}/月
                    </strong>
                  </span>
                  <span>
                    科学称重/配比月度防浪费参考：
                    <strong className="font-mono text-sm text-[#B45309]">
                      ¥{(storeRoi?.waste_reduction_savings_rmb ?? 0).toFixed(1)}/月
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
              <span>一键发送协同补货单至绑定代理商（每款+10支）</span>
            </button>
          </div>

          <div className="divide-y divide-[#E6DFD5]">
            {(dashboard?.inventory ?? []).map((item) => {
              const isLow = item.needs_restock;
              const monthlyWasteSave = item.traditional_agent_price * item.monthly_usage_tubes * 0.15;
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
                          余 {item.stock_tubes} 支 · 急需通知补货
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
                      <div className="text-[#78716C]">区域代理商供货价</div>
                      <div className="font-mono font-semibold text-[#1C1917] tabular-nums">
                        ¥{item.traditional_agent_price.toFixed(1)}/支
                      </div>
                    </div>
                    <div>
                      <div className="text-[#166534] font-semibold">赋能签约协同价</div>
                      <div className="font-mono text-sm font-extrabold text-[#15803D] tabular-nums">
                        ¥{item.platform_group_price.toFixed(1)}/支
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#F0FDF4] px-3 py-1.5 border border-[#BBF7D0]">
                      <div className="text-[11px] text-[#166534]">科学减损 / 协同返利</div>
                      <div className="font-mono font-bold text-[#15803D] tabular-nums">
                        减损¥{monthlyWasteSave.toFixed(1)} · 返¥{item.monthly_savings_rmb.toFixed(1)}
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
