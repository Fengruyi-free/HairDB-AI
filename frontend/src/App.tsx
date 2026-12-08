import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Compass,
  Cpu,
  DatabaseZap,
  ExternalLink,
  FlaskConical,
  Mic,
  Monitor,
  Settings2,
  Smartphone,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import { getApiBaseUrl, pingHealthWithLatency } from './services/api';
import type { HealthResponse, LMMeta } from './types/api';
import type {
  DiagnosisToFormulaHandoff,
  FormulaToCaptureHandoff,
} from './types/handoff';
import { ConnectionModal } from './components/ConnectionModal';
import { CopyCommandButton } from './components/CopyCommandButton';
import { TelemetryDrawer } from './components/TelemetryDrawer';
import { CapturePage } from './pages/CapturePage';
import { DiagnosisPage } from './pages/DiagnosisPage';
import { FactoryPage } from './pages/FactoryPage';
import { FormulaPage } from './pages/FormulaPage';
import { StoreTelemetryPage } from './pages/StoreTelemetryPage';

type ModuleKey = 'diagnosis' | 'formula' | 'capture' | 'factory' | 'store';

const NAV_MODULES: Array<{
  key: ModuleKey;
  title: string;
  shortTitle: string;
  subtitle: string;
  roleBadge: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    key: 'diagnosis',
    title: 'AI 拍照诊发',
    shortTitle: '诊发',
    subtitle: '18维骨相 · 去滤镜设计单',
    roleBadge: '顾客端',
    icon: Sparkles,
  },
  {
    key: 'formula',
    title: '染烫精算护栏',
    shortTitle: '配方',
    subtitle: 'R01-R08拦截 · 思考流',
    roleBadge: '发型师',
    icon: FlaskConical,
  },
  {
    key: 'capture',
    title: '无感采集建档',
    shortTitle: '一人一档',
    subtitle: '语音拍碗 · 7天回访闭环',
    roleBadge: '发型师',
    icon: Mic,
  },
  {
    key: 'factory',
    title: 'AI 清洗建库厂',
    shortTitle: '建库厂',
    subtitle: '照骗鉴定 · 18维自动打标',
    roleBadge: '冷启动',
    icon: DatabaseZap,
  },
  {
    key: 'store',
    title: '店长赋能与遥测',
    shortTitle: '店长台',
    subtitle: '代理商协同ROI · 4.2实测台',
    roleBadge: '店长端',
    icon: BarChart3,
  },
];

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ModuleKey>('diagnosis');
  const [viewportMode, setViewportMode] = useState<'desktop' | 'mobile390'>('desktop');
  const [connectionModalOpen, setConnectionModalOpen] = useState(false);
  const [telemetryDrawerOpen, setTelemetryDrawerOpen] = useState(false);
  const [demoGuideOpen, setDemoGuideOpen] = useState(true);
  const [diagnosisDraft, setDiagnosisDraft] = useState<DiagnosisToFormulaHandoff | null>(null);
  const [formulaDraft, setFormulaDraft] = useState<FormulaToCaptureHandoff | null>(null);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthLatencyMs, setHealthLatencyMs] = useState<number | null>(null);
  const [backendOffline, setBackendOffline] = useState<boolean>(false);
  const [currentBaseUrl, setCurrentBaseUrl] = useState<string>(getApiBaseUrl());
  const [latestSessionMeta, setLatestSessionMeta] = useState<LMMeta | null>(null);

  const checkHealth = useCallback(async () => {
    try {
      const { health: h, latencyMs } = await pingHealthWithLatency();
      setHealth(h);
      setHealthLatencyMs(latencyMs);
      setBackendOffline(false);
    } catch {
      setHealth(null);
      setHealthLatencyMs(null);
      setBackendOffline(true);
    }
  }, []);

  useEffect(() => {
    void checkHealth();
    const interval = window.setInterval(() => {
      void checkHealth();
    }, 15000);

    const onUrlChanged = () => {
      setCurrentBaseUrl(getApiBaseUrl());
      void checkHealth();
    };
    window.addEventListener('hairdb:baseurl-changed', onUrlChanged);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('hairdb:baseurl-changed', onUrlChanged);
    };
  }, [checkHealth]);

  const activeModel =
    health?.lm_studio.active_model ||
    (health?.lm_studio.loaded_models && health.lm_studio.loaded_models.length > 0
      ? health.lm_studio.loaded_models[0]
      : null);

  const isNoModelLoaded = Boolean(health && !activeModel);
  const isMobilePreview = viewportMode === 'mobile390';

  const renderActivePage = () => {
    switch (activeTab) {
      case 'diagnosis':
        return (
          <DiagnosisPage
            isMobilePreview={isMobilePreview}
            onRecordTelemetry={(m) => setLatestSessionMeta(m)}
            onOpenConnectionModal={() => setConnectionModalOpen(true)}
            onForwardToFormula={(draft) => {
              setDiagnosisDraft(draft);
              setActiveTab('formula');
            }}
          />
        );
      case 'formula':
        return (
          <FormulaPage
            isMobilePreview={isMobilePreview}
            onRecordTelemetry={(m) => setLatestSessionMeta(m)}
            onOpenConnectionModal={() => setConnectionModalOpen(true)}
            incomingDiagnosisDraft={diagnosisDraft}
            onForwardToCapture={(draft) => {
              setFormulaDraft(draft);
              setActiveTab('capture');
            }}
          />
        );
      case 'capture':
        return (
          <CapturePage
            isMobilePreview={isMobilePreview}
            onRecordTelemetry={(m) => setLatestSessionMeta(m)}
            onOpenConnectionModal={() => setConnectionModalOpen(true)}
            incomingFormulaDraft={formulaDraft}
            onNavigateStore={() => setActiveTab('store')}
          />
        );
      case 'factory':
        return (
          <FactoryPage
            isMobilePreview={isMobilePreview}
            onRecordTelemetry={(m) => setLatestSessionMeta(m)}
            onOpenConnectionModal={() => setConnectionModalOpen(true)}
            onJumpToDiagnosis={() => setActiveTab('diagnosis')}
          />
        );
      case 'store':
        return (
          <StoreTelemetryPage
            isMobilePreview={isMobilePreview}
            onOpenConnectionModal={() => setConnectionModalOpen(true)}
          />
        );
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1C1917] flex flex-col">
      {/* ==================== GLOBAL TOP TOOLBAR ==================== */}
      <header className="sticky top-0 z-40 border-b border-[#E6DFD5] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 lg:px-6">
          {/* Brand Identity */}
          <div className="flex items-center gap-3">
            <img
              src="./logo-icon.png"
              alt="发智通 HairDB-AI"
              className="h-11 w-11 shrink-0 rounded-2xl border border-[#E6DFD5] object-contain shadow-xs"
            />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-extrabold tracking-tight text-[#1C1917]">
                  发智通 HairDB-AI
                </span>
                <span className="hidden rounded-md bg-[#F4F1EC] px-2 py-0.5 text-[11px] font-bold text-[#57534E] sm:inline-block">
                  阶段1 Web ➔ 阶段2 Capacitor APK
                </span>
              </div>
              <p className="text-xs text-[#78716C]">
                县域美发门店零门槛多模态数据库与化学安全工作台
              </p>
            </div>
          </div>

          {/* Right Toolbar Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Real-time Backend & LM Studio Health Capsule */}
            {backendOffline ? (
              <button
                type="button"
                onClick={() => setConnectionModalOpen(true)}
                className="touch-btn inline-flex items-center gap-2 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] px-3.5 text-xs font-extrabold text-[#991B1B] hover:bg-[#FEE2E2] cursor-pointer"
              >
                <WifiOff className="h-4 w-4 shrink-0 text-[#DC2626]" />
                <span>后端离线 · 引导配置 ({currentBaseUrl.replace(/^https?:\/\//, '')})</span>
              </button>
            ) : isNoModelLoaded ? (
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-1 pl-3">
                <span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-[#D97706]" />
                <span className="text-xs font-bold text-[#92400E]">
                  {health?.lm_studio.server_reachable
                    ? '后端已连 · 未加载模型'
                    : '后端已连 · LM Studio待加载'}
                </span>
                <CopyCommandButton
                  command="lms load qwen4-35b-a3b"
                  label="复制 lms load qwen4-35b-a3b"
                  compact
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConnectionModalOpen(true)}
                className="touch-btn inline-flex items-center gap-2 rounded-xl border border-[#86EFAC] bg-[#F0FDF4] px-3.5 text-xs font-extrabold text-[#166534] hover:bg-[#DCFCE7] cursor-pointer"
              >
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#15803D]" />
                <span className="font-mono">{activeModel || '加载探活中...'}</span>
                {healthLatencyMs !== null && (
                  <span className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#15803D]">
                    {healthLatencyMs}ms
                  </span>
                )}
              </button>
            )}

            {/* PC Tablet Mode / Mobile 390px Preview Switcher */}
            <div
              className="hidden items-center rounded-xl border border-[#E6DFD5] bg-[#FAF8F5] p-1 md:flex"
              role="group"
              aria-label="视口模式切换"
            >
              <button
                type="button"
                onClick={() => setViewportMode('desktop')}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors cursor-pointer ${
                  viewportMode === 'desktop'
                    ? 'bg-[#1C1917] text-white shadow-2xs'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                <Monitor className="h-3.5 w-3.5" />
                <span>PC 平板模式</span>
              </button>
              <button
                type="button"
                onClick={() => setViewportMode('mobile390')}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors cursor-pointer ${
                  viewportMode === 'mobile390'
                    ? 'bg-[#B45309] text-white shadow-2xs'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>手机 390px 预览</span>
              </button>
            </div>

            {/* Classroom Demo Guide Toggle & 3D Showcase Jump */}
            <button
              type="button"
              onClick={() => setDemoGuideOpen((p) => !p)}
              className={`touch-btn inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-bold cursor-pointer ${
                demoGuideOpen
                  ? 'border-[#B45309] bg-[#FFFBEB] text-[#92400E]'
                  : 'border-[#E6DFD5] bg-[#FAF8F5] text-[#57534E] hover:bg-[#F4F1EC]'
              }`}
              title="展开或收起课堂答辩 5 步闭环演示导览条"
            >
              <Compass className="h-4 w-4 text-[#B45309]" />
              <span className="hidden sm:inline">答辩导览</span>
            </button>

            <a
              href="http://localhost:5175"
              target="_blank"
              rel="noreferrer"
              className="touch-btn hidden items-center gap-1.5 rounded-xl border border-[#E6DFD5] bg-[#FAF8F5] px-3 text-xs font-bold text-[#1C1917] hover:bg-[#FEF3C7] hover:text-[#92400E] xl:inline-flex"
              title="打开配套超模环绕上色展示台 (http://localhost:5175)"
            >
              <span>超模展示台</span>
              <ExternalLink className="h-3.5 w-3.5 text-[#B45309]" />
            </a>

            {/* Connection Settings Button */}
            <button
              type="button"
              onClick={() => setConnectionModalOpen(true)}
              className="touch-btn inline-flex items-center gap-1.5 rounded-xl border border-[#E6DFD5] bg-[#FAF8F5] px-3.5 text-xs font-bold text-[#1C1917] hover:bg-[#F4F1EC] cursor-pointer"
              title="修改动态 BaseURL 与局域网联调测速"
            >
              <Settings2 className="h-4 w-4 text-[#B45309]" />
              <span className="hidden sm:inline">连接设置</span>
            </button>

            {/* Right LM Studio Telemetry Drawer Button */}
            <button
              type="button"
              onClick={() => setTelemetryDrawerOpen(true)}
              className="touch-btn inline-flex items-center gap-1.5 rounded-xl bg-[#1C1917] px-3.5 text-xs font-bold text-white hover:bg-[#292524] cursor-pointer"
            >
              <Cpu className="h-4 w-4 text-[#4ADE80]" />
              <span>遥测抽屉</span>
              {latestSessionMeta && (
                <span className="rounded-md bg-white/15 px-1.5 py-0.5 font-mono text-[10px] text-[#FDE047] tabular-nums">
                  {latestSessionMeta.tokens_per_sec.toFixed(1)}t/s
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Collapsible 5-Step Classroom Demo Walkthrough Bar */}
        {demoGuideOpen && !isMobilePreview && (
          <div className="border-t border-[#ECE5DA] bg-[#FAF6EE]">
            <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2 px-4 py-2 lg:px-6">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="mr-1 rounded-md bg-[#1C1917] px-2 py-0.5 font-bold text-[#FDE68A]">
                  课堂实操 5 步流
                </span>
                {[
                  { key: 'diagnosis' as ModuleKey, num: '1', label: '素颜诊发开单', tip: '出设计单一键传配方' },
                  { key: 'formula' as ModuleKey, num: '2', label: '红牌熔断与配膏', tip: '试张姐R02拦截+发束显色' },
                  { key: 'capture' as ModuleKey, num: '3', label: '语音拍碗归档', tip: '存一人一档+7天回访' },
                  { key: 'factory' as ModuleKey, num: '4', label: '高P照骗拦截厂', tip: '失真≥0.7阻断入库' },
                  { key: 'store' as ModuleKey, num: '5', label: '代理商与ROI账本', tip: '保留赊账补货+导出CSV' },
                ].map((step, idx) => {
                  const isCurrent = activeTab === step.key;
                  return (
                    <React.Fragment key={step.key}>
                      <button
                        type="button"
                        onClick={() => setActiveTab(step.key)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 transition-colors cursor-pointer ${
                          isCurrent
                            ? 'border-[#B45309] bg-white font-extrabold text-[#92400E] shadow-2xs'
                            : 'border-transparent text-[#57534E] hover:bg-white/80 hover:text-[#1C1917]'
                        }`}
                        title={step.tip}
                      >
                        <span
                          className={`flex h-4 w-4 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                            isCurrent ? 'bg-[#B45309] text-white' : 'bg-[#E6DFD5] text-[#57534E]'
                          }`}
                        >
                          {step.num}
                        </span>
                        <span>{step.label}</span>
                      </button>
                      {idx < 4 && <span className="text-[#C7BBAF]">/</span>}
                    </React.Fragment>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setDemoGuideOpen(false)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-[#78716C] hover:bg-[#EDE6DA] hover:text-[#1C1917] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                <span>收起</span>
              </button>
            </div>
          </div>
        )}
      </header>

      {/* ==================== WORKSPACE SHELL ==================== */}
      {isMobilePreview ? (
        /* Simulated 390px Capacitor Android Salon Handheld Viewport */
        <div className="flex-1 bg-[#EDE8DF] px-2 py-6">
          <div className="mx-auto mb-3 flex max-w-[390px] items-center justify-between px-2 text-xs text-[#57534E]">
            <span className="font-bold text-[#1C1917]">
              阶段 2 Android 手持端 390px 仿真容器
            </span>
            <button
              type="button"
              onClick={() => setViewportMode('desktop')}
              className="font-bold text-[#B45309] underline cursor-pointer"
            >
              返回桌面宽屏
            </button>
          </div>

          <div className="mx-auto flex h-[812px] w-[390px] max-w-full flex-col overflow-hidden rounded-[38px] border-[8px] border-[#1C1917] bg-[#FAF8F5] shadow-2xl">
            {/* Phone Status Notch Bar */}
            <div className="flex items-center justify-between border-b border-[#E6DFD5] bg-white px-5 py-2.5 text-[11px] font-bold text-[#1C1917]">
              <span>发智通 Android App</span>
              <span className="h-1.5 w-14 rounded-full bg-[#1C1917]/20" />
              <span className="font-mono text-[#4D7C5F]">
                {backendOffline ? '离线模式' : '5G/WiFi'}
              </span>
            </div>

            {/* Scrollable Single-Column Mobile Content */}
            <main className="flex-1 overflow-y-auto p-3.5 pb-6">{renderActivePage()}</main>

            {/* Mobile Bottom Fixed Large-Touch Tab Bar */}
            <nav
              className="grid grid-cols-5 border-t border-[#E6DFD5] bg-white px-1 py-1.5"
              aria-label="移动端底部导航"
            >
              {NAV_MODULES.map((mod) => {
                const Icon = mod.icon;
                const active = activeTab === mod.key;
                return (
                  <button
                    key={mod.key}
                    type="button"
                    onClick={() => setActiveTab(mod.key)}
                    className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#FEF3C7] text-[#92400E] font-extrabold'
                        : 'text-[#78716C] font-semibold'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                    <span className="text-[11px] leading-tight">{mod.shortTitle}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      ) : (
        /* Desktop / Salon iPad Landscape Workspace */
        <div className="mx-auto flex w-full max-w-[1600px] flex-1">
          {/* Desktop Left Sidebar */}
          <aside className="hidden w-72 shrink-0 flex-col justify-between border-r border-[#E6DFD5] bg-[#F4F1EC]/65 p-4 lg:flex">
            <div className="space-y-2">
              <div className="px-2 pb-1 text-[11px] font-extrabold uppercase tracking-wider text-[#78716C]">
                五大门店核心业务台
              </div>
              {NAV_MODULES.map((mod) => {
                const Icon = mod.icon;
                const active = activeTab === mod.key;
                return (
                  <button
                    key={mod.key}
                    type="button"
                    onClick={() => setActiveTab(mod.key)}
                    className={`touch-btn flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
                      active
                        ? 'border-[#B45309] bg-white shadow-sm'
                        : 'border-transparent bg-transparent hover:border-[#E6DFD5] hover:bg-white/70'
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        active
                          ? 'bg-[#B45309] text-white'
                          : 'bg-white text-[#57534E] border border-[#E6DFD5]'
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-sm font-extrabold text-[#1C1917]">{mod.title}</span>
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                            active
                              ? 'bg-[#FEF3C7] text-[#92400E]'
                              : 'bg-[#E6DFD5]/70 text-[#57534E]'
                          }`}
                        >
                          {mod.roleBadge}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-[#78716C]">{mod.subtitle}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Sidebar Seed DB Status Card */}
            <div className="rounded-2xl border border-[#E6DFD5] bg-white p-4 text-xs">
              <div className="font-extrabold text-[#1C1917]">本地三库融合底座状态</div>
              {health ? (
                <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-[#57534E]">
                  <div>
                    素颜案例：<strong className="text-[#1C1917]">{health.database.cases_count}</strong>
                  </div>
                  <div>
                    染膏字典：<strong className="text-[#1C1917]">{health.database.dye_codes_count}</strong>
                  </div>
                  <div>
                    标准配方：<strong className="text-[#1C1917]">{health.database.formulas_count}</strong>
                  </div>
                  <div>
                    私域顾客：<strong className="text-[#1C1917]">{health.database.customers_count}</strong>
                  </div>
                  <div className="col-span-2 pt-1 border-t border-[#F4F1EC]">
                    语义向量：
                    <strong className={health.lm_studio.supports_embedding ? 'text-[#15803D]' : 'text-[#78716C]'}>
                      {health.lm_studio.embedding_model ? 'Nomic 已就绪' : '18维本地规则回退'}
                    </strong>
                  </div>
                </div>
              ) : (
                <p className="mt-1.5 text-[11px] leading-relaxed text-[#78716C]">
                  当前处于离线防白屏保护态。启动 `start-backend.ps1` 后将自动点亮三库实时计数。
                </p>
              )}
              {health?.lm_studio.hint && (
                <div className="mt-2.5 rounded-lg bg-[#FFFBEB] p-2 text-[11px] text-[#92400E]">
                  {health.lm_studio.hint}
                </div>
              )}
            </div>
          </aside>

          {/* Main Content Area */}
          <main className="min-w-0 flex-1 p-4 pb-24 lg:p-6 lg:pb-10">{renderActivePage()}</main>

          {/* Real Mobile Screen Bottom Fixed Tab Bar (< lg) */}
          <nav
            className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-[#E6DFD5] bg-white/95 px-1.5 py-1.5 backdrop-blur-md lg:hidden"
            aria-label="移动端底部导航栏"
          >
            {NAV_MODULES.map((mod) => {
              const Icon = mod.icon;
              const active = activeTab === mod.key;
              return (
                <button
                  key={mod.key}
                  type="button"
                  onClick={() => setActiveTab(mod.key)}
                  className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl cursor-pointer ${
                    active
                      ? 'bg-[#FEF3C7] text-[#92400E] font-extrabold'
                      : 'text-[#78716C] font-semibold'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span className="text-[11px]">{mod.shortTitle}</span>
                </button>
              );
            })}
          </nav>
        </div>
      )}

      {/* Global Modals & Drawers */}
      <ConnectionModal
        open={connectionModalOpen}
        onClose={() => setConnectionModalOpen(false)}
        onSaved={(h, lat) => {
          setCurrentBaseUrl(getApiBaseUrl());
          setHealth(h);
          setHealthLatencyMs(lat);
          setBackendOffline(!h);
        }}
      />

      <TelemetryDrawer
        open={telemetryDrawerOpen}
        onClose={() => setTelemetryDrawerOpen(false)}
        latestSessionMeta={latestSessionMeta}
        onNavigateTelemetryPage={() => setActiveTab('store')}
      />
    </div>
  );
};

export default App;
