import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Database,
  Globe,
  Loader2,
  RotateCcw,
  Server,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import {
  API_BASE_URL_STORAGE_KEY,
  DEFAULT_API_BASE_URL,
  getApiBaseUrl,
  pingHealthWithLatency,
  resetApiBaseUrl,
  setApiBaseUrl,
} from '../services/api';
import type { HealthResponse } from '../types/api';
import { CopyCommandButton } from './CopyCommandButton';

interface ConnectionModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (health: HealthResponse | null, latencyMs: number | null) => void;
}

export const ConnectionModal: React.FC<ConnectionModalProps> = ({ open, onClose, onSaved }) => {
  const [inputUrl, setInputUrl] = useState<string>(getApiBaseUrl());
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    latencyMs: number | null;
    health: HealthResponse | null;
    errorMessage: string | null;
  } | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (open) {
      setInputUrl(getApiBaseUrl());
      setSavedNotice(false);
    }
  }, [open]);

  if (!open) return null;

  const runSpeedTest = async (targetUrl = inputUrl) => {
    setTesting(true);
    setSavedNotice(false);
    try {
      const { health, latencyMs } = await pingHealthWithLatency(targetUrl);
      setTestResult({
        ok: true,
        latencyMs,
        health,
        errorMessage: null,
      });
      return { health, latencyMs };
    } catch (err) {
      setTestResult({
        ok: false,
        latencyMs: null,
        health: null,
        errorMessage: err instanceof Error ? err.message : '连接测速失败',
      });
      return null;
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    const normalized = setApiBaseUrl(inputUrl);
    setInputUrl(normalized);
    setSavedNotice(true);
    const res = await runSpeedTest(normalized);
    onSaved(res?.health ?? null, res?.latencyMs ?? null);
  };

  const handleReset = async () => {
    const def = resetApiBaseUrl();
    setInputUrl(def);
    setSavedNotice(true);
    const res = await runSpeedTest(def);
    onSaved(res?.health ?? null, res?.latencyMs ?? null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl border border-[#E6DFD5] bg-[#FAF8F5] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E6DFD5] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FEF3C7] text-[#B45309]">
              <Server className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#1C1917]">
                中台连接设置 & 阶段 2 局域网联调
              </h2>
              <p className="text-xs text-[#78716C]">
                持久化存储键：<code className="font-mono text-[#57534E]">{API_BASE_URL_STORAGE_KEY}</code>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="touch-btn flex h-11 w-11 items-center justify-center rounded-xl border border-[#E6DFD5] bg-white text-[#57534E] hover:bg-[#F4F1EC] cursor-pointer"
            aria-label="关闭连接设置"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-4">
          <div>
            <label className="mb-2 block text-sm font-semibold text-[#1C1917]">
              本地/局域网 FastAPI 后端地址 (Base URL)
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Globe className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78716C]" />
                <input
                  type="url"
                  value={inputUrl}
                  onChange={(e) => setInputUrl(e.target.value)}
                  placeholder="http://127.0.0.1:8000"
                  className="min-h-[48px] w-full rounded-xl border border-[#D5CBBD] bg-white pl-10 pr-4 font-mono text-sm text-[#1C1917] focus:border-[#B45309] focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => runSpeedTest(inputUrl)}
                disabled={testing}
                className="touch-btn inline-flex items-center justify-center gap-2 rounded-xl border border-[#D5CBBD] bg-white px-4 font-semibold text-sm text-[#1C1917] hover:bg-[#F4F1EC] disabled:opacity-60 cursor-pointer"
              >
                {testing ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#B45309]" />
                ) : (
                  <Activity className="h-4 w-4 text-[#B45309]" />
                )}
                <span>一键测速 / 探活</span>
              </button>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-2">
              {[
                { label: '本机 127.0.0.1:8000', url: 'http://127.0.0.1:8000' },
                { label: '本机 localhost:8000', url: 'http://localhost:8000' },
                { label: '局域网手机联调示例', url: 'http://192.168.1.100:8000' },
              ].map((preset) => (
                <button
                  key={preset.url}
                  type="button"
                  onClick={() => setInputUrl(preset.url)}
                  className="min-h-[38px] rounded-lg border border-[#E6DFD5] bg-white px-3 py-1.5 text-xs font-medium text-[#57534E] hover:border-[#B45309] hover:text-[#B45309] cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Speed & Health Result Panel */}
          {testResult && (
            <div
              className={`rounded-xl border p-4 ${
                testResult.ok
                  ? 'border-[#86EFAC] bg-[#F0FDF4]'
                  : 'border-[#FCD34D] bg-[#FFFBEB]'
              }`}
            >
              {testResult.ok && testResult.health ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-[#166534]">
                      <CheckCircle2 className="h-5 w-5" />
                      <span>
                        后端连通正常 (v{testResult.health.backend_version})
                      </span>
                    </div>
                    <span className="rounded-full bg-white px-3 py-1 font-mono text-xs font-bold text-[#15803D] shadow-xs tabular-nums">
                      响应耗时 {testResult.latencyMs} ms
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="rounded-lg bg-white/90 p-2 text-center">
                      <div className="text-[11px] text-[#78716C]">素颜案例库</div>
                      <div className="font-mono text-sm font-bold text-[#1C1917]">
                        {testResult.health.database.cases_count} 条
                      </div>
                    </div>
                    <div className="rounded-lg bg-white/90 p-2 text-center">
                      <div className="text-[11px] text-[#78716C]">染膏标准码</div>
                      <div className="font-mono text-sm font-bold text-[#1C1917]">
                        {testResult.health.database.dye_codes_count} 款
                      </div>
                    </div>
                    <div className="rounded-lg bg-white/90 p-2 text-center">
                      <div className="text-[11px] text-[#78716C]">标准配方表</div>
                      <div className="font-mono text-sm font-bold text-[#1C1917]">
                        {testResult.health.database.formulas_count} 套
                      </div>
                    </div>
                    <div className="rounded-lg bg-white/90 p-2 text-center">
                      <div className="text-[11px] text-[#78716C]">顾客一人一档</div>
                      <div className="font-mono text-sm font-bold text-[#1C1917]">
                        {testResult.health.database.customers_count} 人
                      </div>
                    </div>
                  </div>

                  <div className="rounded-lg bg-white/90 p-3 text-xs text-[#57534E]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        LM Studio ({testResult.health.lm_studio.base_url})：
                        <strong className="ml-1 text-[#1C1917]">
                          {testResult.health.lm_studio.active_model ||
                            (testResult.health.lm_studio.server_reachable
                              ? '服务在线 · 尚未加载模型'
                              : '未连接 LM Studio')}
                        </strong>
                      </span>
                      <span className="text-[11px] text-[#57534E]">
                        语义向量：
                        <strong className={testResult.health.lm_studio.supports_embedding ? 'text-[#15803D]' : 'text-[#78716C]'}>
                          {testResult.health.lm_studio.embedding_model || '未加载（18维本地回退）'}
                        </strong>
                      </span>
                    </div>
                    {!testResult.health.lm_studio.active_model && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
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
                          label="轻量视觉 qwen3-vl-4b"
                          compact
                        />
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2 text-sm text-[#92400E]">
                  <div className="flex items-center gap-2 font-bold">
                    <WifiOff className="h-4 w-4 shrink-0" />
                    <span>后端暂未连通（前端已启用安全防白屏离线引导）</span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#78716C]">
                    {testResult.errorMessage}
                  </p>
                  <div className="rounded-lg bg-white/80 p-2.5 font-mono text-xs text-[#57534E]">
                    启动后端命令：.\scripts\start-backend.ps1
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Phase 2 Capacitor Hint */}
          <div className="flex items-start gap-3 rounded-xl border border-[#E6DFD5] bg-white p-3.5 text-xs text-[#57534E]">
            <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-[#4D7C5F]" />
            <div className="leading-relaxed">
              <strong className="text-[#1C1917]">阶段 2 Capacitor Android 真机联调说明：</strong>
              将电脑与安卓手机接入同一门店 Wi-Fi，把上方地址改为电脑局域网 IP（如{' '}
              <code className="font-mono">http://192.168.x.x:8000</code>），无需重新编译 APK 即可切换中台。
            </div>
          </div>

          {savedNotice && (
            <div className="flex items-center gap-2 text-xs font-semibold text-[#4D7C5F]">
              <Database className="h-4 w-4" />
              <span>已写入 localStorage[&quot;hairdb_api_base_url&quot;] 并刷新全局状态</span>
            </div>
          )}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#E6DFD5] pt-4">
          <button
            type="button"
            onClick={handleReset}
            className="touch-btn inline-flex items-center gap-2 rounded-xl border border-[#D5CBBD] bg-white px-4 text-sm font-medium text-[#57534E] hover:bg-[#F4F1EC] cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            <span>恢复默认 ({DEFAULT_API_BASE_URL})</span>
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="touch-btn rounded-xl border border-[#E6DFD5] bg-white px-4 text-sm font-medium text-[#57534E] hover:bg-[#F4F1EC] cursor-pointer"
            >
              关闭
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={testing}
              className="touch-btn rounded-xl bg-[#B45309] px-6 text-sm font-bold text-white shadow-sm hover:bg-[#92400E] disabled:opacity-60 cursor-pointer"
            >
              保存并测速生效
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
