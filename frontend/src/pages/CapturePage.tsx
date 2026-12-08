import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  CalendarClock,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  History,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Send,
  Sparkles,
  Star,
  UserPlus,
  Users,
  WifiOff,
} from 'lucide-react';
import { SEED_DEMO_CUSTOMERS_FALLBACK } from '../constants/dictionary';
import {
  ApiRequestError,
  createCustomer,
  createSampleSalonCanvasFile,
  fetchCustomerDetail,
  fetchCustomers,
  parseCaptureRecipe,
  submitCustomerFeedback,
} from '../services/api';
import type {
  CaptureParseResponse,
  CustomerDetailNormalized,
  CustomerProfile,
  LMMeta,
} from '../types/api';
import type { FormulaToCaptureHandoff } from '../types/handoff';
import { CopyCommandButton } from '../components/CopyCommandButton';

interface CapturePageProps {
  isMobilePreview: boolean;
  onRecordTelemetry: (meta: LMMeta) => void;
  onOpenConnectionModal: () => void;
  incomingFormulaDraft?: FormulaToCaptureHandoff | null;
  onNavigateStore?: () => void;
}

const VOICE_PRESET_EXAMPLES: Array<{
  label: string;
  customerUid: string;
  customerName: string;
  text: string;
}> = [
  {
    label: '示例1：张姐盖白发配比',
    customerUid: 'CUST-1001',
    customerName: '张姐（老客）',
    text: '张姐今天威娜6/77加0/11四比一，总计50克，6度双氧一比一温和盖白发，收了198',
  },
  {
    label: '示例2：李同学免漂茶棕',
    customerUid: 'CUST-1004',
    customerName: '李同学',
    text: '李同学施华蔻6-65焦糖茶棕60克配6度双氧60克，免漂一步到位，收了168',
  },
  {
    label: '示例3：王阿姨离头皮染护',
    customerUid: 'CUST-1003',
    customerName: '王阿姨',
    text: '王阿姨欧莱雅5.0基色30克加6.35暖茶30克，6度双氧离头皮1公分涂抹，收了228',
  },
  {
    label: '示例4：小林低双氧护色压深',
    customerUid: 'CUST-1002',
    customerName: '小林',
    text: '小林菲灵6-CB冷茶棕50克配3度双氧温和压深加蛋白护理，收了268',
  },
];

const FEEDBACK_QUICK_COMMENTS = [
  '洗完随便吹干就很蓬松，家里人都说显年轻！',
  '发色很自然不显老，早上不用夹板2分钟搞定',
  '白发盖得很稳，头皮完全没发痒，下次还按这个方子染',
];

export const CapturePage: React.FC<CapturePageProps> = ({
  isMobilePreview,
  onRecordTelemetry,
  onOpenConnectionModal,
  incomingFormulaDraft,
  onNavigateStore,
}) => {
  const [activeSubView, setActiveSubView] = useState<'capture' | 'profiles'>('capture');
  const lastHandledFormulaIdRef = useRef<number | null>(null);

  // Voice & Bowl Photo Capture States
  const [voiceText, setVoiceText] = useState<string>(VOICE_PRESET_EXAMPLES[0].text);
  const [selectedCustomerUid, setSelectedCustomerUid] = useState<string>('CUST-1001');
  const [customerNameInput, setCustomerNameInput] = useState<string>('张姐');
  const [stylistName, setStylistName] = useState<string>('主理发型师');
  const [bowlPhoto, setBowlPhoto] = useState<File | null>(null);
  const [bowlPreviewUrl, setBowlPreviewUrl] = useState<string | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(true);
  const [speechHint, setSpeechHint] = useState<string | null>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const [parsing, setParsing] = useState(false);
  const [parseResult, setParseResult] = useState<CaptureParseResponse | null>(null);
  const [parseError, setParseError] = useState<{ message: string; isOffline: boolean } | null>(
    null
  );
  const [copiedMsg, setCopiedMsg] = useState(false);

  // Customer One-Person-One-File States
  const [customers, setCustomers] = useState<CustomerProfile[]>([]);
  const [customersOffline, setCustomersOffline] = useState(false);
  const [activeProfileUid, setActiveProfileUid] = useState<string>('CUST-1001');
  const [customerDetail, setCustomerDetail] = useState<CustomerDetailNormalized | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Quick Create Customer Modal/Inline
  const [showNewCustomerForm, setShowNewCustomerForm] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustBlackDye, setNewCustBlackDye] = useState(false);
  const [newCustAllergy, setNewCustAllergy] = useState('');
  const [creatingCustomer, setCreatingCustomer] = useState(false);

  // 7-day Feedback States
  const [feedbackComment, setFeedbackComment] = useState<string>(FEEDBACK_QUICK_COMMENTS[0]);
  const [submittingLogId, setSubmittingLogId] = useState<string | null>(null);
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);

  useEffect(() => {
    const SpeechConstructor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechConstructor) {
      setSpeechSupported(false);
    }
  }, []);

  useEffect(() => {
    if (!bowlPhoto) {
      setBowlPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(bowlPhoto);
    setBowlPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [bowlPhoto]);

  const loadCustomerList = useCallback(async () => {
    try {
      const list = await fetchCustomers();
      setCustomers(list);
      setCustomersOffline(false);
      if (list.length > 0 && !list.some((c) => c.customer_uid === activeProfileUid)) {
        setActiveProfileUid(list[0].customer_uid);
      }
    } catch {
      setCustomers(SEED_DEMO_CUSTOMERS_FALLBACK);
      setCustomersOffline(true);
    }
  }, [activeProfileUid]);

  const loadCustomerTimeline = useCallback(async (uid: string) => {
    if (!uid) return;
    setLoadingDetail(true);
    try {
      const detail = await fetchCustomerDetail(uid);
      setCustomerDetail(detail);
    } catch {
      const fallback = SEED_DEMO_CUSTOMERS_FALLBACK.find((c) => c.customer_uid === uid);
      if (fallback) {
        setCustomerDetail({
          customer: fallback,
          service_logs: [],
        });
      }
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    void loadCustomerList();
  }, [loadCustomerList]);

  useEffect(() => {
    if (activeProfileUid) {
      void loadCustomerTimeline(activeProfileUid);
    }
  }, [activeProfileUid, loadCustomerTimeline]);

  useEffect(() => {
    if (
      !incomingFormulaDraft ||
      lastHandledFormulaIdRef.current === incomingFormulaDraft.handoffId
    ) {
      return;
    }
    lastHandledFormulaIdRef.current = incomingFormulaDraft.handoffId;
    setActiveSubView('capture');
    setSelectedCustomerUid(incomingFormulaDraft.customerUid);
    setCustomerNameInput(incomingFormulaDraft.customerName);
    setVoiceText(incomingFormulaDraft.synthesizedVoiceText);
    setParseResult(null);
    setParseError(null);
  }, [incomingFormulaDraft]);

  const toggleVoiceRecording = () => {
    const SpeechConstructor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechConstructor) {
      setSpeechSupported(false);
      setSpeechHint('当前浏览器内核暂未开启原生语音识别，请直接点选下方口语示例一键填入！');
      return;
    }

    if (isRecording && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsRecording(false);
      return;
    }

    try {
      const recognition = new SpeechConstructor();
      recognition.lang = 'zh-CN';
      recognition.continuous = true;
      recognition.interimResults = true;

      recognition.onstart = () => {
        setIsRecording(true);
        setSpeechHint('正在聆听理发师口述配方（中文识别中）...说完再次点击结束');
      };

      recognition.onresult = (event) => {
        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          transcript += event.results[i][0].transcript;
        }
        if (transcript.trim()) {
          setVoiceText((prev) => (prev ? `${prev} ${transcript.trim()}` : transcript.trim()));
        }
      };

      recognition.onerror = (event) => {
        setIsRecording(false);
        setSpeechHint(
          `麦克风未就绪 (${event.error}) · 已为您保留下方 4 条一键理发师口语预设，零卡壳演示！`
        );
      };

      recognition.onend = () => {
        setIsRecording(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsRecording(false);
      setSpeechHint('无法启动麦克风，请点击下方理发师口语预设按钮体验解析。');
    }
  };

  const handleLoadSampleBowl = async () => {
    const file = await createSampleSalonCanvasFile('dye_bowl');
    setBowlPhoto(file);
  };

  const handleParseCapture = async () => {
    if (!voiceText.trim() && !bowlPhoto) return;
    setParsing(true);
    setParseError(null);

    try {
      const res = await parseCaptureRecipe({
        customer_uid: selectedCustomerUid || undefined,
        customer_name: customerNameInput.trim() || undefined,
        voice_text: voiceText.trim(),
        photo: bowlPhoto,
        stylist_name: stylistName.trim() || '主理发型师',
        save_to_profile: true,
      });
      setParseResult(res);
      if (res.meta) {
        onRecordTelemetry(res.meta);
      }
      // Refresh customer timeline right away!
      await loadCustomerList();
      if (res.customer_uid) {
        setActiveProfileUid(res.customer_uid);
        await loadCustomerTimeline(res.customer_uid);
      }
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setParseError({ message: err.message, isOffline: err.isOffline });
      } else {
        setParseError({
          message: err instanceof Error ? err.message : '配方解析失败',
          isOffline: false,
        });
      }
    } finally {
      setParsing(false);
    }
  };

  const handleCreateQuickCustomer = async () => {
    if (!newCustName.trim()) return;
    setCreatingCustomer(true);
    try {
      const created = await createCustomer({
        name: newCustName.trim(),
        has_black_dye_history: newCustBlackDye,
        allergy_history: newCustAllergy.trim(),
      });
      setNewCustName('');
      setNewCustBlackDye(false);
      setNewCustAllergy('');
      setShowNewCustomerForm(false);
      await loadCustomerList();
      setSelectedCustomerUid(created.customer_uid);
      setCustomerNameInput(created.name);
      setActiveProfileUid(created.customer_uid);
    } catch (err) {
      setFeedbackToast(err instanceof Error ? err.message : '新建顾客失败，请确认后端已启动');
    } finally {
      setCreatingCustomer(false);
    }
  };

  const handleStarFeedback = async (logId: string, score: number) => {
    if (!activeProfileUid) return;
    setSubmittingLogId(logId);
    setFeedbackToast(null);
    try {
      await submitCustomerFeedback(activeProfileUid, {
        log_id: logId,
        score,
        comment: feedbackComment,
      });
      setFeedbackToast(`已记录顾客 7 天居家打理反馈：${score} 星好评闭环已写回数据库！`);
      await loadCustomerTimeline(activeProfileUid);
    } catch (err) {
      setFeedbackToast(err instanceof Error ? err.message : '提交反馈失败');
    } finally {
      setSubmittingLogId(null);
    }
  };

  const handleCopyFollowup = async (msg: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(msg);
      }
      setCopiedMsg(true);
      window.setTimeout(() => setCopiedMsg(false), 2000);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="space-y-6">
      {incomingFormulaDraft && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#86EFAC] bg-[#F0FDF4] px-5 py-3.5 text-xs">
          <div className="flex items-center gap-2 font-bold text-[#166534]">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#15803D]" />
            <span>
              已承接精算处方：《{incomingFormulaDraft.planTitle}》 · 顾客{' '}
              {incomingFormulaDraft.customerName}
            </span>
          </div>
          <span className="font-mono text-[11px] font-semibold text-[#15803D]">
            口述摘要已自动预填，点击「AI 提取配方并存入一人一档」即刻落库
          </span>
        </div>
      )}

      {/* Header + Sub-view Capsule Switcher */}
      <div className="salon-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF3] px-3 py-1 text-xs font-bold text-[#166534]">
              <Mic className="h-3.5 w-3.5" />
              <span>破除反人性手敲表单 · 5 秒语音+拍碗自动归档</span>
            </div>
            <h1 className="mt-2 text-xl font-extrabold text-[#1C1917] sm:text-2xl">
              无感配方采集与顾客「一人一档」闭环
            </h1>
            <p className="mt-1 text-sm text-[#57534E]">
              染膏调完顺嘴说一句、随手拍一下电子秤，AI 自动拆解色号克重归入老客档案，并生成 7 天居家打理回访与 45 天补根提醒。
            </p>
          </div>

          <div className="flex rounded-2xl border border-[#E6DFD5] bg-[#FAF8F5] p-1">
            <button
              type="button"
              onClick={() => setActiveSubView('capture')}
              className={`touch-btn inline-flex items-center gap-2 rounded-xl px-4 text-sm font-bold cursor-pointer ${
                activeSubView === 'capture'
                  ? 'bg-[#1C1917] text-white shadow-xs'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              <Mic className="h-4 w-4" />
              <span>无感记配方</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubView('profiles')}
              className={`touch-btn inline-flex items-center gap-2 rounded-xl px-4 text-sm font-bold cursor-pointer ${
                activeSubView === 'profiles'
                  ? 'bg-[#1C1917] text-white shadow-xs'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              <Users className="h-4 w-4" />
              <span>一人一档 & 7天回访 ({customers.length})</span>
            </button>
          </div>
        </div>
      </div>

      {activeSubView === 'capture' ? (
        <div
          className={
            isMobilePreview ? 'flex flex-col gap-5' : 'grid grid-cols-1 gap-6 xl:grid-cols-12'
          }
        >
          {/* Left: Voice + Photo Input */}
          <div className={isMobilePreview ? 'space-y-5' : 'space-y-5 xl:col-span-6'}>
            <div className="salon-card space-y-5 p-5">
              {/* Customer Quick Picker */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label className="text-sm font-bold text-[#1C1917]">
                    1. 归档顾客选择（点选老客或新建极简档）
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowNewCustomerForm((p) => !p)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#FAF8F5] px-2.5 py-1 text-xs font-bold text-[#B45309] border border-[#E6DFD5] hover:bg-[#FEF3C7] cursor-pointer"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>+ 快速建档</span>
                  </button>
                </div>

                {showNewCustomerForm && (
                  <div className="mb-3 space-y-2.5 rounded-xl border border-[#D5CBBD] bg-[#FAF8F5] p-3.5">
                    <div className="text-xs font-bold text-[#1C1917]">极简新建顾客档案</div>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        value={newCustName}
                        onChange={(e) => setNewCustName(e.target.value)}
                        placeholder="顾客称呼（如：陈姐）"
                        className="min-h-[48px] flex-1 rounded-xl border border-[#D5CBBD] bg-white px-3 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setNewCustBlackDye((p) => !p)}
                        className={`touch-btn rounded-xl border px-3 text-xs font-bold cursor-pointer ${
                          newCustBlackDye
                            ? 'border-[#DC2626] bg-[#FEF2F2] text-[#991B1B]'
                            : 'border-[#D5CBBD] bg-white text-[#57534E]'
                        }`}
                      >
                        {newCustBlackDye ? '✓ 有黑油史' : '标记黑油史'}
                      </button>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newCustAllergy}
                        onChange={(e) => setNewCustAllergy(e.target.value)}
                        placeholder="过敏史备注（选填）"
                        className="min-h-[44px] flex-1 rounded-xl border border-[#D5CBBD] bg-white px-3 text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleCreateQuickCustomer}
                        disabled={creatingCustomer || !newCustName.trim()}
                        className="touch-btn inline-flex items-center gap-1 rounded-xl bg-[#1C1917] px-4 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
                      >
                        <Plus className="h-4 w-4" />
                        <span>保存</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  {customers.map((c) => {
                    const active = selectedCustomerUid === c.customer_uid;
                    return (
                      <button
                        key={c.customer_uid}
                        type="button"
                        onClick={() => {
                          setSelectedCustomerUid(c.customer_uid);
                          setCustomerNameInput(c.name);
                        }}
                        className={`touch-btn rounded-xl border px-3.5 text-xs font-bold cursor-pointer ${
                          active
                            ? 'border-2 border-[#B45309] bg-[#FFFBEB] text-[#92400E]'
                            : 'border-[#E6DFD5] bg-[#FAF8F5] text-[#1C1917] hover:bg-white'
                        }`}
                      >
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Giant Voice Record Button */}
              <div>
                <label className="mb-2 block text-sm font-bold text-[#1C1917]">
                  2. 语音口述记配方（原生 Web Speech API zh-CN）
                </label>
                <button
                  type="button"
                  onClick={toggleVoiceRecording}
                  className={`touch-btn flex min-h-[68px] w-full items-center justify-center gap-3 rounded-2xl border-2 px-5 py-4 text-base font-extrabold transition-all cursor-pointer ${
                    isRecording
                      ? 'border-[#DC2626] bg-[#FEF2F2] text-[#991B1B] shadow-md'
                      : 'border-[#4D7C5F] bg-[#F0FDF4] text-[#166534] hover:bg-[#DCFCE7]'
                  }`}
                >
                  {isRecording ? (
                    <>
                      <div className="flex h-6 items-center gap-1">
                        {[0, 150, 300, 120, 260].map((delay, i) => (
                          <span
                            key={i}
                            style={{ animationDelay: `${delay}ms` }}
                            className="animate-voice-bar inline-block h-5 w-1 rounded-full bg-[#DC2626]"
                          />
                        ))}
                      </div>
                      <span>录音识别中... 再次点击完成口述</span>
                    </>
                  ) : speechSupported ? (
                    <>
                      <Mic className="h-6 w-6" />
                      <span>点击 / 按住说话语音记配方（湿手免打字）</span>
                    </>
                  ) : (
                    <>
                      <MicOff className="h-5 w-5 text-[#B45309]" />
                      <span>当前环境无麦克风 · 请点下方口语预设演示</span>
                    </>
                  )}
                </button>

                {speechHint && (
                  <p className="mt-1.5 text-xs text-[#78716C]">{speechHint}</p>
                )}

                {/* 4 One-click Barber Oral Presets */}
                <div className="mt-3">
                  <div className="mb-1.5 text-xs font-bold text-[#78716C]">
                    无麦克风一键填入典型理发师口语预设：
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {VOICE_PRESET_EXAMPLES.map((ex) => (
                      <button
                        key={ex.label}
                        type="button"
                        onClick={() => {
                          setVoiceText(ex.text);
                          if (!customersOffline) {
                            setSelectedCustomerUid(ex.customerUid);
                          }
                          setCustomerNameInput(ex.customerName);
                        }}
                        className="touch-btn flex flex-col items-start justify-center rounded-xl border border-[#E6DFD5] bg-[#FAF8F5] px-3 py-2 text-left hover:border-[#B45309] hover:bg-white cursor-pointer"
                      >
                        <span className="text-xs font-extrabold text-[#B45309]">{ex.label}</span>
                        <span className="mt-0.5 line-clamp-1 text-[11px] text-[#57534E]">
                          “{ex.text}”
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <textarea
                  rows={3}
                  value={voiceText}
                  onChange={(e) => setVoiceText(e.target.value)}
                  placeholder="语音转写结果或手输一句话，如：张姐今天6/77加0/11四比一，总计50克，9度双氧盖白发，收了198"
                  className="mt-3 w-full rounded-xl border border-[#D5CBBD] bg-white p-3.5 text-sm leading-relaxed text-[#1C1917] focus:border-[#B45309] focus:outline-none"
                />
              </div>

              {/* Dye Bowl / Tube Photo Picker */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label className="text-sm font-bold text-[#1C1917]">
                    3. 随手拍调配碗 / 电子秤 / 染膏管（可选）
                  </label>
                  <button
                    type="button"
                    onClick={handleLoadSampleBowl}
                    className="text-xs font-bold text-[#B45309] underline cursor-pointer"
                  >
                    载入示例电子秤照片
                  </button>
                </div>

                <div
                  onClick={() => photoInputRef.current?.click()}
                  className="flex min-h-[96px] cursor-pointer items-center justify-between gap-4 rounded-xl border-2 border-dashed border-[#D5CBBD] bg-[#FAF8F5] p-3.5 hover:border-[#B45309]"
                >
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => setBowlPhoto(e.target.files?.[0] ?? null)}
                    className="hidden"
                  />
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-[#B45309]">
                      <Camera className="h-5 w-5" />
                    </div>
                    <div className="text-xs">
                      <div className="font-bold text-[#1C1917]">
                        {bowlPhoto ? bowlPhoto.name : '点击拍摄调配碗或挤空染膏管'}
                      </div>
                      <div className="mt-0.5 text-[#78716C]">
                        多模态视觉辅助核对色号与电子秤克重
                      </div>
                    </div>
                  </div>
                  {bowlPreviewUrl && (
                    <img
                      src={bowlPreviewUrl}
                      alt="调配碗预览"
                      className="h-14 w-14 shrink-0 rounded-lg border border-[#E6DFD5] object-cover"
                    />
                  )}
                </div>
              </div>

              <div className="flex items-center gap-3">
                <input
                  type="text"
                  value={stylistName}
                  onChange={(e) => setStylistName(e.target.value)}
                  placeholder="主理发型师"
                  className="min-h-[48px] w-36 rounded-xl border border-[#E6DFD5] bg-[#FAF8F5] px-3 text-xs font-semibold text-[#1C1917]"
                />
                <button
                  type="button"
                  onClick={handleParseCapture}
                  disabled={parsing || (!voiceText.trim() && !bowlPhoto)}
                  className="touch-btn flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#B45309] px-5 py-3.5 text-base font-extrabold text-white shadow-md hover:bg-[#92400E] disabled:opacity-60 cursor-pointer"
                >
                  {parsing ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" />
                      <span>正在结构化提取配方并归档...</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-5 w-5" />
                      <span>AI 提取配方并存入一人一档</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Right: Parsed Structured Recipe + 7d Followup + 45d Root Touchup */}
          <div className={isMobilePreview ? 'space-y-5' : 'space-y-5 xl:col-span-6'}>
            {parseError && (
              <div className="rounded-2xl border-2 border-[#F59E0B] bg-[#FFFBEB] p-5 text-xs text-[#92400E]">
                <div className="flex items-start gap-2.5">
                  <WifiOff className="mt-0.5 h-5 w-5 shrink-0" />
                  <div className="space-y-2">
                    <div className="text-sm font-extrabold">无感采集请求提示</div>
                    <p>{parseError.message}</p>
                    <div className="flex flex-wrap gap-2">
                      {parseError.isOffline && (
                        <button
                          type="button"
                          onClick={onOpenConnectionModal}
                          className="touch-btn rounded-xl bg-[#B45309] px-4 font-bold text-white cursor-pointer"
                        >
                          配置后端连接
                        </button>
                      )}
                      <CopyCommandButton compact />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {parseResult ? (
              <div className="space-y-4">
                {/* Structured JSON Recipe Card */}
                <div className="salon-card p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6DFD5] pb-3.5">
                    <div>
                      <div className="font-mono text-xs text-[#78716C]">
                        施工单号：{parseResult.log_id} · 顾客：{parseResult.customer_name}
                      </div>
                      <h2 className="mt-0.5 text-lg font-extrabold text-[#1C1917]">
                        结构化配方提取结果（已自动写入档案）
                      </h2>
                    </div>
                    <span
                      className={`rounded-xl px-3 py-1 text-xs font-extrabold ${
                        parseResult.guardrail_level === 'RED'
                          ? 'bg-[#FEE2E2] text-[#B91C1C]'
                          : parseResult.guardrail_level === 'YELLOW'
                            ? 'bg-[#FEF3C7] text-[#92400E]'
                            : 'bg-[#DCFCE7] text-[#166534]'
                      }`}
                    >
                      安全评级：{parseResult.guardrail_level}
                    </span>
                  </div>

                  {parseResult.meta?.lm_mode === 'rule_fallback' && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FFFBEB] p-2.5 text-xs text-[#92400E]">
                      <span>规则正则提取兜底（加载本地模型可启用复杂口语语义理解）：</span>
                      <CopyCommandButton compact />
                    </div>
                  )}

                  <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-xl bg-[#FAF8F5] p-3">
                      <div className="text-[#78716C]">识别品牌</div>
                      <div className="mt-0.5 font-bold text-[#1C1917]">
                        {parseResult.parsed_recipe.brand_guess}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#FAF8F5] p-3">
                      <div className="text-[#78716C]">施工目的</div>
                      <div className="mt-0.5 font-bold text-[#1C1917]">
                        {parseResult.parsed_recipe.purpose_notes || parseResult.parsed_recipe.service_type}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#FAF8F5] p-3">
                      <div className="text-[#78716C]">实收金额</div>
                      <div className="mt-0.5 font-mono text-sm font-extrabold text-[#B45309] tabular-nums">
                        ¥{parseResult.parsed_recipe.total_price_rmb}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 space-y-2">
                    {parseResult.parsed_recipe.items.map((item, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between rounded-xl border border-[#E6DFD5] bg-white px-4 py-2.5"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="rounded-md bg-[#FEF3C7] px-2 py-0.5 text-xs font-bold text-[#92400E]">
                            {item.role}
                          </span>
                          <span className="font-mono text-sm font-extrabold text-[#1C1917]">
                            {item.code}
                          </span>
                        </div>
                        <span className="font-mono text-base font-extrabold text-[#4D7C5F] tabular-nums">
                          {item.grams} g
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 7-Day Home Care Followup Card & 45-Day Root Touchup Card */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl border border-[#86EFAC] bg-[#F0FDF4] p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-[#166534]">
                        7 天居家打理回访卡
                      </span>
                      <span className="font-mono text-xs font-bold text-[#15803D]">
                        {parseResult.followup_card.followup_7d_due_date}
                      </span>
                    </div>
                    <p className="mt-2 rounded-xl bg-white/90 p-3 text-xs leading-relaxed text-[#1C1917]">
                      {parseResult.followup_card.followup_7d_message}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyFollowup(parseResult.followup_card.followup_7d_message)
                      }
                      className="touch-btn mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#15803D] px-3 text-xs font-bold text-white hover:bg-[#166534] cursor-pointer"
                    >
                      {copiedMsg ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                      <span>{copiedMsg ? '已复制微信回访话术' : '一键复制微信回访话术'}</span>
                    </button>
                  </div>

                  <div className="rounded-2xl border border-[#FCD34D] bg-[#FFFBEB] p-4 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#92400E]">
                        <CalendarClock className="h-4 w-4" />
                        <span>45 天新生白发/黑根补染提醒卡</span>
                      </div>
                      <div className="mt-3 font-mono text-2xl font-extrabold text-[#B45309]">
                        {parseResult.followup_card.next_root_touchup_date}
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#78716C]">
                        新生发根约长出 1.5cm，系统已自动排入店长复购提醒池，锁住县域熟客年复购！
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveSubView('profiles')}
                      className="touch-btn mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#B45309] bg-white px-3 text-xs font-extrabold text-[#92400E] hover:bg-[#FEF3C7] cursor-pointer"
                    >
                      <History className="h-4 w-4" />
                      <span>查看该顾客时间轴并模拟 7 天评星</span>
                    </button>
                    {onNavigateStore && (
                      <button
                        type="button"
                        onClick={onNavigateStore}
                        className="touch-btn mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1C1917] px-3 text-xs font-extrabold text-white hover:bg-[#292524] cursor-pointer"
                      >
                        <BarChart3 className="h-4 w-4 text-[#FBBF24]" />
                        <span>查看店长 ROI 与复购看板实时跳字</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="salon-card flex min-h-[380px] flex-col items-center justify-center p-6 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FAF8F5] text-[#4D7C5F] border border-[#E6DFD5]">
                  <ClipboardCheck className="h-7 w-7" />
                </div>
                <h3 className="mt-4 text-base font-extrabold text-[#1C1917]">
                  等待语音或照片解析结构化配方
                </h3>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#78716C]">
                  点击左侧「AI 提取配方并存入一人一档」，系统将自动识别染膏色号、角色（主色/加强色/双氧）、克重与实收价，同步生成 7 天居家打理回访与 45 天补根计划。
                </p>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Subview 2: Customer One-Person-One-File & 7-Day Feedback Closed Loop */
        <div
          className={
            isMobilePreview ? 'flex flex-col gap-5' : 'grid grid-cols-1 gap-6 xl:grid-cols-12'
          }
        >
          {/* Left Customer Roster */}
          <div className={isMobilePreview ? 'space-y-3' : 'space-y-3 xl:col-span-4'}>
            <div className="salon-card p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-[#1C1917]">
                  门店私域「一人一档」名册 ({customers.length})
                </h2>
                {customersOffline && (
                  <span className="text-[11px] font-semibold text-[#B45309]">离线演示预览</span>
                )}
              </div>
              <div className="space-y-2.5">
                {customers.map((cust) => {
                  const selected = activeProfileUid === cust.customer_uid;
                  return (
                    <button
                      key={cust.customer_uid}
                      type="button"
                      onClick={() => setActiveProfileUid(cust.customer_uid)}
                      className={`touch-btn flex w-full flex-col items-start rounded-xl border p-3.5 text-left cursor-pointer ${
                        selected
                          ? 'border-2 border-[#1C1917] bg-[#FAF8F5]'
                          : 'border-[#E6DFD5] bg-white hover:bg-[#FAF8F5]'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between">
                        <span className="text-sm font-extrabold text-[#1C1917]">{cust.name}</span>
                        <span className="font-mono text-xs text-[#78716C]">
                          {cust.service_count !== undefined
                            ? `服务 ${cust.service_count} 次`
                            : cust.phone_masked || cust.customer_uid}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {cust.risk_tags && cust.risk_tags.length > 0 ? (
                          cust.risk_tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-md bg-[#FEE2E2] px-2 py-0.5 text-[10px] font-bold text-[#B91C1C]"
                            >
                              {tag}
                            </span>
                          ))
                        ) : (
                          <>
                            {Boolean(cust.has_black_dye_history) && (
                              <span className="rounded-md bg-[#FEE2E2] px-2 py-0.5 text-[10px] font-bold text-[#B91C1C]">
                                黑油史禁忌
                              </span>
                            )}
                            {cust.bleach_count_last_year > 0 && (
                              <span className="rounded-md bg-[#FEE2E2] px-2 py-0.5 text-[10px] font-bold text-[#B91C1C]">
                                漂发 {cust.bleach_count_last_year} 次
                              </span>
                            )}
                            {cust.allergy_history && (
                              <span className="rounded-md bg-[#FEE2E2] px-2 py-0.5 text-[10px] font-bold text-[#B91C1C]">
                                头皮过敏史
                              </span>
                            )}
                          </>
                        )}
                        <span className="rounded-md bg-[#F4F1EC] px-2 py-0.5 text-[10px] font-semibold text-[#57534E]">
                          受损 {cust.current_damage_level} 级
                        </span>
                        {cust.last_service_date && (
                          <span className="rounded-md bg-[#FAF8F5] px-2 py-0.5 font-mono text-[10px] text-[#78716C]">
                            最近 {cust.last_service_date.slice(0, 10)}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Timeline & 1-5 Star Feedback */}
          <div className={isMobilePreview ? 'space-y-4' : 'space-y-4 xl:col-span-8'}>
            {feedbackToast && (
              <div className="flex items-center gap-2 rounded-2xl border border-[#86EFAC] bg-[#F0FDF4] px-4 py-3 text-xs font-bold text-[#166534]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{feedbackToast}</span>
              </div>
            )}

            {loadingDetail ? (
              <div className="salon-card flex min-h-[240px] items-center justify-center p-6">
                <Loader2 className="h-6 w-6 animate-spin text-[#B45309]" />
              </div>
            ) : customerDetail ? (
              <div className="salon-card space-y-5 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E6DFD5] pb-4">
                  <div>
                    <div className="font-mono text-xs text-[#78716C]">
                      档案号：{customerDetail.customer.customer_uid}
                    </div>
                    <h2 className="mt-0.5 text-xl font-extrabold text-[#1C1917]">
                      {customerDetail.customer.name} · 化学安全底档与历次配方时间轴
                    </h2>
                    {customerDetail.customer.preference_notes && (
                      <p className="mt-1 text-xs text-[#57534E]">
                        偏好与叮嘱：{customerDetail.customer.preference_notes}
                      </p>
                    )}
                  </div>
                  {customerDetail.customer.next_visit_due_date && (
                    <div className="rounded-xl bg-[#FFFBEB] px-3.5 py-2 text-xs font-bold text-[#92400E] border border-[#FCD34D]">
                      下次补根提醒日：{customerDetail.customer.next_visit_due_date}
                    </div>
                  )}
                </div>

                {/* Quick Comment Picker for Simulated 7-day Feedback */}
                <div className="rounded-xl border border-[#E6DFD5] bg-[#FAF8F5] p-3.5">
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#1C1917]">
                    <Sparkles className="h-3.5 w-3.5 text-[#B45309]" />
                    <span>模拟顾客 7 天后居家打理评语预设（点击下方施工单星级即可一键回传闭环）：</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {FEEDBACK_QUICK_COMMENTS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setFeedbackComment(c)}
                        className={`min-h-[38px] rounded-lg border px-2.5 py-1 text-xs cursor-pointer ${
                          feedbackComment === c
                            ? 'border-[#4D7C5F] bg-[#F0FDF4] font-bold text-[#166534]'
                            : 'border-[#E6DFD5] bg-white text-[#57534E]'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Service Logs Timeline */}
                {customerDetail.service_logs.length > 0 ? (
                  <div className="space-y-4">
                    {customerDetail.service_logs.map((log) => (
                      <div
                        key={log.log_id}
                        className="rounded-2xl border border-[#E6DFD5] bg-white p-4 shadow-2xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-extrabold text-[#1C1917]">
                              {log.service_date?.slice(0, 10) || log.log_id}
                            </span>
                            <span className="rounded-md bg-[#F4F1EC] px-2 py-0.5 text-[11px] font-semibold text-[#57534E]">
                              {log.stylist_name}
                            </span>
                            <span
                              className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                log.guardrail_level === 'RED'
                                  ? 'bg-[#FEE2E2] text-[#B91C1C]'
                                  : log.guardrail_level === 'YELLOW'
                                    ? 'bg-[#FEF3C7] text-[#92400E]'
                                    : 'bg-[#DCFCE7] text-[#166534]'
                              }`}
                            >
                              {log.guardrail_level}
                            </span>
                          </div>
                          <span className="font-mono text-sm font-extrabold text-[#B45309]">
                            ¥{log.total_price_rmb}
                          </span>
                        </div>

                        {log.raw_voice_text && (
                          <p className="mt-2 rounded-lg bg-[#FAF8F5] px-3 py-2 text-xs text-[#57534E]">
                            口述原话：“{log.raw_voice_text}”
                          </p>
                        )}

                        {log.parsed_recipe?.items && (
                          <div className="mt-2.5 flex flex-wrap gap-1.5">
                            {log.parsed_recipe.items.map((it, idx) => (
                              <span
                                key={idx}
                                className="rounded-lg border border-[#E6DFD5] bg-white px-2.5 py-1 font-mono text-xs font-bold text-[#1C1917]"
                              >
                                {it.code} ({it.role}) · {it.grams}g
                              </span>
                            ))}
                          </div>
                        )}

                        {/* 7-Day Home Care 1-5 Star One-Click Feedback */}
                        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-[#E6DFD5] pt-3">
                          <div className="text-xs">
                            <span className="font-bold text-[#1C1917]">
                              7天居家打理满意度闭环：
                            </span>
                            {log.followup_7d_score ? (
                              <span className="ml-1.5 font-bold text-[#15803D]">
                                已评 {log.followup_7d_score}/5 星
                                {log.followup_7d_comment ? ` · “${log.followup_7d_comment}”` : ''}
                              </span>
                            ) : (
                              <span className="ml-1.5 text-[#78716C]">
                                待回访（到期 {log.followup_7d_due_date}）
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            {[1, 2, 3, 4, 5].map((star) => {
                              const active = (log.followup_7d_score ?? 0) >= star;
                              return (
                                <button
                                  key={star}
                                  type="button"
                                  disabled={submittingLogId === log.log_id}
                                  onClick={() => handleStarFeedback(log.log_id, star)}
                                  className={`touch-btn flex min-w-[44px] items-center justify-center gap-0.5 rounded-xl border px-2.5 text-xs font-bold cursor-pointer ${
                                    active
                                      ? 'border-[#F59E0B] bg-[#FEF3C7] text-[#92400E]'
                                      : 'border-[#E6DFD5] bg-[#FAF8F5] text-[#57534E] hover:border-[#F59E0B]'
                                  }`}
                                  title={`模拟顾客点击 ${star} 星反馈`}
                                >
                                  <Star
                                    className={`h-3.5 w-3.5 ${
                                      active ? 'fill-[#F59E0B] text-[#F59E0B]' : ''
                                    }`}
                                  />
                                  <span>{star}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-[#D5CBBD] bg-[#FAF8F5] p-6 text-center">
                    <p className="text-sm font-bold text-[#1C1917]">
                      该顾客暂无新增施工流水
                    </p>
                    <p className="mt-1 text-xs text-[#78716C]">
                      切回「无感记配方」点一下“AI 提取配方并存入一人一档”，即可在此查看施工记录并模拟 7 天评星！
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveSubView('capture')}
                      className="touch-btn mt-3 rounded-xl bg-[#B45309] px-5 text-xs font-extrabold text-white cursor-pointer"
                    >
                      立即为该顾客录入一条语音配方
                    </button>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
