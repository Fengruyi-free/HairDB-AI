import React from 'react';
import { AlertOctagon, AlertTriangle, CheckCircle2, ShieldAlert, TestTube2 } from 'lucide-react';
import type { FormulaValidateResponse } from '../types/api';

interface GuardrailAlertCardProps {
  validation: FormulaValidateResponse | null;
  loading?: boolean;
  isOfflinePreview?: boolean;
}

export const GuardrailAlertCard: React.FC<GuardrailAlertCardProps> = ({
  validation,
  loading = false,
  isOfflinePreview = false,
}) => {
  if (!validation) {
    return (
      <div className="rounded-2xl border border-[#E6DFD5] bg-white p-5">
        <div className="flex items-center gap-3 text-sm text-[#78716C]">
          <ShieldAlert className="h-5 w-5 text-[#B45309]" />
          <span>正在等待化学安全硬护栏 R01–R08 预检参数...</span>
        </div>
      </div>
    );
  }

  const { overall_level, safe_max_peroxide_vol, requires_strand_test, triggered_rules } =
    validation;

  const theme =
    overall_level === 'RED'
      ? {
          wrapper: 'border-2 border-[#EF4444] bg-[#FEF2F2]',
          badge: 'bg-[#DC2626] text-white',
          titleText: 'text-[#991B1B]',
          headline: '红牌硬护栏强制拦截 · 严禁直接上头操作！',
          subline: '确定性安全引擎命中高危红线，大模型不可绕过，必须先执行下方门店安全处方。',
          icon: <AlertOctagon className="h-7 w-7 shrink-0 text-[#DC2626]" />,
        }
      : overall_level === 'YELLOW'
        ? {
            wrapper: 'border-2 border-[#F59E0B] bg-[#FFFBEB]',
            badge: 'bg-[#D97706] text-white',
            titleText: 'text-[#92400E]',
            headline: '黄牌工艺风险预警 · 必须分段/混基色谨慎施工',
            subline: '虽未触发断发过敏死线，但直接一梳到底极易爆顶或盖不住白发，请严格按步骤操作。',
            icon: <AlertTriangle className="h-7 w-7 shrink-0 text-[#D97706]" />,
          }
        : {
            wrapper: 'border-2 border-[#22C55E] bg-[#F0FDF4]',
            badge: 'bg-[#15803D] text-white',
            titleText: 'text-[#166534]',
            headline: '绿牌安全放行 · 符合化学安全操作规范',
            subline: 'R01–R08 确定性规则全部校验通过，可放心启动深度思考精算色膏克重配比。',
            icon: <CheckCircle2 className="h-7 w-7 shrink-0 text-[#15803D]" />,
          };

  return (
    <div className={`rounded-2xl p-5 transition-all ${theme.wrapper}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3.5">
          {theme.icon}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-lg px-2.5 py-1 text-xs font-extrabold tracking-wide ${theme.badge}`}>
                {overall_level === 'RED'
                  ? 'RED 红牌拦截'
                  : overall_level === 'YELLOW'
                    ? 'YELLOW 黄牌预警'
                    : 'GREEN 绿牌安全'}
              </span>
              {loading && (
                <span className="text-xs font-medium text-[#78716C]">实时重算护栏中...</span>
              )}
              {isOfflinePreview && (
                <span className="rounded-md border border-[#D5CBBD] bg-white/90 px-2 py-0.5 text-[11px] font-medium text-[#57534E]">
                  离线本地 R01–R08 同构护栏校验
                </span>
              )}
            </div>
            <h3 className={`mt-1.5 text-base font-extrabold ${theme.titleText}`}>
              {theme.headline}
            </h3>
            <p className="mt-0.5 text-xs text-[#57534E]">{theme.subline}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="rounded-xl border border-black/10 bg-white px-3 py-2 text-xs">
            <span className="text-[#78716C]">最高安全双氧：</span>
            <strong className="font-mono text-sm text-[#1C1917] tabular-nums">
              ≤ {safe_max_peroxide_vol}%
            </strong>
          </div>
          {requires_strand_test && (
            <div className="inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-3 py-2 text-xs font-bold text-white">
              <TestTube2 className="h-3.5 w-3.5 text-[#FBBF24]" />
              <span>必做隐藏发束测试</span>
            </div>
          )}
        </div>
      </div>

      {triggered_rules.length > 0 && (
        <div className="mt-4 space-y-2.5">
          {triggered_rules.map((rule) => (
            <div
              key={rule.rule_id}
              className="rounded-xl border border-black/10 bg-white/95 p-3.5 shadow-2xs"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-md px-2 py-0.5 font-mono text-xs font-extrabold ${
                    rule.level === 'RED'
                      ? 'bg-[#FEE2E2] text-[#B91C1C]'
                      : 'bg-[#FEF3C7] text-[#B45309]'
                  }`}
                >
                  规则 {rule.rule_id}
                </span>
                <span className="text-sm font-bold text-[#1C1917]">{rule.title}</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-[#57534E]">
                <strong className="text-[#1C1917]">触发原因：</strong>
                {rule.reason}
              </p>
              <div
                className={`mt-2 rounded-lg px-3 py-2 text-xs font-semibold leading-relaxed ${
                  rule.level === 'RED'
                    ? 'bg-[#FEF2F2] text-[#991B1B]'
                    : 'bg-[#FFFBEB] text-[#92400E]'
                }`}
              >
                门店强制动作：{rule.action_required}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
