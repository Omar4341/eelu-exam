import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  Bot,
  CheckCircle2,
  GraduationCap,
  Headset,
  Lock,
  Maximize2,
  Minimize2,
  RotateCcw,
  Send,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  buildHandoffDraft,
  createInitialBotMessages,
  getYearNameAr,
  isConfirmationText,
  supportBotService,
  type SupportBotMessage,
  type SupportBotMode,
  type SupportTicketDraft,
} from '../../services/supportBotService';

interface SupportBotModalProps {
  open: boolean;
  mode: SupportBotMode;
  onClose: () => void;
  onChooseHuman: (draft?: SupportTicketDraft | null) => void;
}

/** Safely renders simple **bold** inline segments without innerHTML */
function renderFormattedLines(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, lineIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <React.Fragment key={lineIdx}>
        {parts.map((part, i) => {
          if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            return (
              <strong key={i} className="font-extrabold">
                {part.slice(2, -2)}
              </strong>
            );
          }
          return <React.Fragment key={i}>{part}</React.Fragment>;
        })}
        {lineIdx < lines.length - 1 && <br />}
      </React.Fragment>
    );
  });
}

function formatArabicTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('ar-EG', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatTodayDivider(): string {
  const formatted = new Date().toLocaleDateString('ar-EG', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return `اليوم — ${formatted}`;
}

const QUICK_PROMPTS = [
  'اخترت فرقتي الدراسية بالغلط وعايز أغيّرها',
  'إيه حالة تصحيح الأسئلة المقالية عندي؟',
  'النت فصل وأنا بحل الامتحان، إجاباتي ضاعت؟',
  'ليه مش بيرضى يرفع الصورة في التذكرة؟',
];

export const SupportBotModal: React.FC<SupportBotModalProps> = ({
  open,
  mode,
  onClose,
  onChooseHuman,
}) => {
  const { currentUser, attempts, exams, autoChangeStudentAcademicYear } = useApp();
  const navigate = useNavigate();

  const [step, setStep] = useState<'choose' | 'chat'>('choose');
  const [expanded, setExpanded] = useState(false);
  const [messages, setMessages] = useState<SupportBotMessage[]>([]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [autoResolved, setAutoResolved] = useState(false);
  const [consumedActionIds, setConsumedActionIds] = useState<Record<string, boolean>>({});
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // Reset modal flow cleanly whenever opened
  useEffect(() => {
    if (!open) return;
    setStep('choose');
    setExpanded(false);
    setMessages([]);
    setInput('');
    setThinking(false);
    setAutoResolved(false);
    setConsumedActionIds({});
  }, [open, mode]);

  // Lock body scroll & close on Esc
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  // Smooth inner scroll when new messages arrive
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    });
  }, [messages, thinking]);

  // Auto-resize composer textarea cleanly like TicketsPage
  useEffect(() => {
    const ta = inputRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 96)}px`;
  }, [input]);

  const botUserContext = useMemo(() => {
    if (!currentUser) return null;
    const myAttempts = attempts.filter((a) => a.userId === currentUser.userId);
    const pendingEssayAttempts = myAttempts
      .filter((a) => a.status === 'submitted' && a.needsManualGrading)
      .map((a) => ({
        examTitle: exams.find((e) => e.id === a.examId)?.title ?? 'اختبار',
        submittedAt: a.submittedAt,
      }));
    const inProgressAttempts = myAttempts
      .filter((a) => a.status === 'in_progress')
      .map((a) => ({
        examTitle: exams.find((e) => e.id === a.examId)?.title ?? 'اختبار',
        answeredCount: Object.keys(a.answers).length,
      }));
    return { user: currentUser, pendingEssayAttempts, inProgressAttempts };
  }, [currentUser, attempts, exams]);

  if (!open || !currentUser || !botUserContext || typeof document === 'undefined') return null;

  const firstName = currentUser.fullName.split(' ')[0] || 'صديقي';
  const currentYearName = getYearNameAr(currentUser.academicYearId);

  const startAiChat = () => {
    setMessages(createInitialBotMessages(mode, currentUser));
    setAutoResolved(false);
    setConsumedActionIds({});
    setStep('chat');
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const handleDirectHuman = () => {
    if (mode === 'change_year') {
      onChooseHuman({
        subject: `طلب تغيير الفرقة الدراسية (الحالية: ${currentYearName})`,
        category: 'general',
        body: `أرغب في تغيير فرقتي الدراسية من ${currentYearName} إلى الفرقة: `,
      });
      return;
    }
    onChooseHuman(null);
  };

  const executeAutoYearChange = async (msgId: string, toYearId: number, toYearName: string) => {
    if (consumedActionIds[msgId]) return;
    setConsumedActionIds((prev) => ({ ...prev, [msgId]: true }));
    setThinking(true);
    let res: Awaited<ReturnType<typeof autoChangeStudentAcademicYear>>;
    try {
      res = await autoChangeStudentAcademicYear(toYearId);
    } finally {
      setThinking(false);
    }

    if (res.ok) {
      setAutoResolved(true);
      setMessages((prev) => [
        ...prev,
        {
          id: `sys-yr-ok-${Date.now()}`,
          sender: 'system',
          resolved: true,
          createdAt: new Date().toISOString(),
          text: `تم تحويلك إلى **${toYearName}** بنجاح، وتم إغلاق الطلب تلقائياً! مواد واختبارات ${toYearName} ظاهرة لك الآن على المنصة.`,
        },
      ]);
      return;
    }

    if (res.alreadyUsed) {
      setMessages((prev) => [
        ...prev,
        {
          id: `bot-yr-used-${Date.now()}`,
          sender: 'bot',
          createdAt: new Date().toISOString(),
          sourceLabel: 'سياسة الفرقة الدراسية',
          text:
            res.error ??
            'تم استخدام التصحيح التلقائي للفرقة مرة واحدة مسبقاً. يمكنك إرسال طلب لمراجعة أدمن المنصة.',
          action: {
            type: 'escalate_human',
            label: 'إرسال طلب تغيير الفرقة للأدمن',
            prefill: {
              subject: `طلب تغيير الفرقة الدراسية إلى ${toYearName}`,
              category: 'general',
              body: `أرغب في تعديل فرقتي الدراسية من ${currentYearName} إلى ${toYearName} (بعد استخدام ميزة التغيير التلقائي مسبقاً).`,
            },
          },
        },
      ]);
      return;
    }

    setMessages((prev) => [
      ...prev,
      {
        id: `bot-yr-err-${Date.now()}`,
        sender: 'bot',
        createdAt: new Date().toISOString(),
        text: res.error ?? 'تعذر تعديل الفرقة حالياً. يمكنك فتح تذكرة للتواصل مع الأدمن.',
      },
    ]);
  };

  const sendUserMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || thinking) return;

    const userMsg: SupportBotMessage = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text,
      createdAt: new Date().toISOString(),
    };

    // If the student types "نعم / تأكيد / موافق" right after a pending auto-year-change prompt, execute immediately!
    const pendingConfirmMsg = [...messages]
      .reverse()
      .find(
        (m) =>
          m.sender === 'bot' &&
          m.action?.type === 'confirm_auto_year_change' &&
          !consumedActionIds[m.id]
      );

    if (
      pendingConfirmMsg &&
      pendingConfirmMsg.action?.type === 'confirm_auto_year_change' &&
      isConfirmationText(text)
    ) {
      setMessages((prev) => [...prev, userMsg]);
      setInput('');
      await executeAutoYearChange(
        pendingConfirmMsg.id,
        pendingConfirmMsg.action.toYearId,
        pendingConfirmMsg.action.toYearName
      );
      return;
    }

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setThinking(true);

    try {
      const reply = await supportBotService.ask(text, botUserContext, nextHistory);
      const botMsg: SupportBotMessage = {
        id: `bot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sender: 'bot',
        text: reply.text,
        createdAt: new Date().toISOString(),
        action: reply.action,
        sourceLabel: reply.sourceLabel,
      };
      setMessages((prev) => [...prev, botMsg]);
    } finally {
      setThinking(false);
    }
  };

  const handleEscalateFromChat = (prefill?: SupportTicketDraft) => {
    const draft = prefill ?? buildHandoffDraft(messages, currentUser);
    onChooseHuman(draft);
  };

  return createPortal(
    <div
      dir="rtl"
      onClick={onClose}
      className={`qmap-backdrop fixed inset-0 z-[75] flex justify-center bg-slate-950/65 backdrop-blur-[3px] ${
        expanded ? 'items-center p-2 sm:p-4' : 'items-end p-0 sm:items-center sm:p-5'
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="support-bot-modal-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`ticket-modal-panel flex w-full flex-col overflow-hidden border border-slate-200/90 bg-white shadow-[0_28px_70px_-14px_rgba(14,51,93,0.45)] dark:border-slate-800 dark:bg-[#0E1627] dark:shadow-[0_28px_80px_-12px_rgba(0,0,0,0.85)] ${
          expanded
            ? 'h-[94dvh] max-w-4xl rounded-2xl'
            : step === 'chat'
              ? 'h-[88dvh] rounded-t-3xl sm:h-[min(84dvh,680px)] sm:max-w-2xl sm:rounded-2xl'
              : 'max-h-[88dvh] rounded-t-3xl sm:max-h-[84dvh] sm:max-w-xl sm:rounded-2xl'
        }`}
      >
        {/* Mobile Sheet Handle Pill */}
        {!expanded && (
          <div className="flex shrink-0 justify-center bg-slate-50/80 pt-2.5 pb-1 sm:hidden dark:bg-[#111B2E]" aria-hidden="true">
            <span className="h-1.5 w-11 rounded-full bg-slate-300 dark:bg-slate-700" />
          </div>
        )}

        {/* Ticket-Style Pinned Conversation Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-slate-50/80 px-4 py-3.5 sm:px-5 sm:py-4 dark:border-slate-800 dark:bg-[#111B2E]">
          <div className="flex min-w-0 items-center gap-3">
            <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-blue-200 bg-blue-50 text-[#0080FF] dark:border-sky-500/30 dark:bg-[#152540] dark:text-sky-400">
              {step === 'chat' ? <Bot className="h-5 w-5" /> : <Headset className="h-5 w-5" />}
              <span
                className={`absolute -bottom-0.5 -left-0.5 h-3 w-3 rounded-full border-2 border-white dark:border-[#111B2E] ${
                  autoResolved ? 'bg-slate-400' : 'bg-emerald-500'
                }`}
              />
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="support-bot-modal-title"
                  className="truncate font-heading text-sm font-black text-slate-900 sm:text-base dark:text-white"
                >
                  {step === 'chat'
                    ? mode === 'change_year'
                      ? 'طلب تغيير الفرقة الدراسية'
                      : 'محادثة المساعد الذكي'
                    : 'الدعم والمساعدة الفورية'}
                </h2>
                {step === 'chat' && (
                  <span
                    dir="ltr"
                    className="shrink-0 rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-slate-600 dark:border-slate-700 dark:bg-[#19263F] dark:text-slate-300"
                  >
                    #AI-ASSIST
                  </span>
                )}
              </div>

              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span>{currentYearName}</span>
                <span>•</span>
                <span>
                  {step === 'chat'
                    ? 'مساعد فوري (جاهز للربط مع Gemini)'
                    : 'اختر الطريقة الأنسب لحل مشكلتك'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {step === 'chat' && (
              <>
                <span
                  className={`hidden rounded-full border px-2.5 py-1 text-[11px] font-extrabold sm:inline-flex ${
                    autoResolved
                      ? 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                  }`}
                >
                  {autoResolved ? 'مغلقة تلقائياً' : 'محادثة نشطة'}
                </span>

                {!autoResolved && (
                  <button
                    type="button"
                    onClick={() => handleEscalateFromChat()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-extrabold text-slate-700 transition hover:border-[#0080FF] hover:text-[#0080FF] dark:border-slate-700 dark:bg-[#19263F] dark:text-slate-200 dark:hover:border-sky-400 dark:hover:text-sky-300"
                  >
                    <UserRound className="h-3.5 w-3.5" />
                    <span>عنصر بشري</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  title={expanded ? 'تصغير الشات' : 'تكبير الشات'}
                  aria-label={expanded ? 'تصغير الشات' : 'تكبير الشات'}
                  className="hidden h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-[#0080FF] hover:text-[#0080FF] sm:flex dark:border-slate-700 dark:bg-[#19263F] dark:text-slate-300 dark:hover:border-sky-400 dark:hover:text-sky-300"
                >
                  {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="touch-target flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:border-slate-700 dark:bg-[#19263F] dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* STEP 0: Choice Gate — AI Assistant vs Human Support */}
        {step === 'choose' ? (
          <div className="tickets-scroll flex-1 space-y-5 overflow-y-auto overscroll-y-contain px-5 py-5 sm:px-6 sm:py-6">
            <div className="rounded-2xl border border-blue-200/75 bg-blue-50/70 p-4 dark:border-sky-500/20 dark:bg-sky-950/25">
              <p className="font-heading text-sm font-black text-slate-900 sm:text-base dark:text-white">
                أهلاً يا {firstName} 👋 قبل ما نفتح تذكرة...
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
                هل تريد{' '}
                <strong className="text-slate-900 dark:text-white">
                  الاستكمال معايا (المساعد الذكي)
                </strong>{' '}
                لمحاولة حل مشكلتك فوراً، ولا تفضّل{' '}
                <strong className="text-slate-900 dark:text-white">
                  التواصل مباشرة مع عنصر بشري
                </strong>
                ؟
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3.5">
              <button
                type="button"
                onClick={startAiChat}
                className="group touch-target flex w-full cursor-pointer items-start gap-3.5 rounded-2xl border-2 border-[#0080FF]/55 bg-white p-4 text-right transition hover:border-[#0080FF] hover:bg-blue-50/40 dark:border-sky-500/45 dark:bg-[#111C31] dark:hover:border-sky-400 dark:hover:bg-[#152440]"
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#0080FF] text-white shadow-sm">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-heading text-sm font-black text-slate-900 sm:text-base dark:text-white">
                      الاستكمال مع المساعد الذكي
                    </span>
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                      حل فوري
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {mode === 'change_year'
                      ? 'لو اخترت فرقتك الدراسية بالغلط، أقدر أصححها لك تلقائياً في ثوانٍ وأقفل الطلب فوراً (متاحة مرة واحدة) — ولو محتاجة مراجعة هحوّلك للأدمن.'
                      : 'يرد عليك فوراً في استفسارات المنصة، يصحح فرقتك تلقائياً لو اخترتها بالغلط، ويتابع حالة المقالي — ولو المشكلة لسه قائمة يحوّلك لعنصر بشري.'}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={handleDirectHuman}
                className="group touch-target flex w-full cursor-pointer items-start gap-3.5 rounded-2xl border border-slate-200 bg-slate-50/75 p-4 text-right transition hover:border-slate-300 hover:bg-slate-100/80 dark:border-slate-700/80 dark:bg-[#131E33] dark:hover:border-slate-600 dark:hover:bg-slate-800/80"
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <Headset className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-heading text-sm font-black text-slate-900 sm:text-base dark:text-white">
                    التواصل مع عنصر بشري (أدمن المنصة)
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    افتح تذكرة دعم مباشرة لفريق الإدارة مع إمكانية إرفاق صورة، وهيوصلك إشعار أول ما يتم الرد.
                  </p>
                </div>
              </button>
            </div>
          </div>
        ) : (
          /* STEP 1: Authentic Ticket-Conversation Chat View */
          <div className="flex min-h-0 flex-1 flex-col">
            <div
              ref={scrollRef}
              className="tickets-scroll min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-y-contain bg-white px-4 py-5 sm:px-6 dark:bg-[#0E1627]"
            >
              {/* Date Divider Pill (Identical to TicketsPage) */}
              <div className="flex justify-center">
                <span className="rounded-full bg-slate-100 px-3.5 py-1 text-[11px] font-bold text-slate-500 dark:bg-[#141F35] dark:text-slate-400">
                  {formatTodayDivider()}
                </span>
              </div>

              {messages.map((msg) => {
                if (msg.sender === 'system') {
                  return (
                    <div
                      key={msg.id}
                      className="mx-auto max-w-lg rounded-2xl border border-emerald-200 bg-emerald-50/90 p-4 dark:border-emerald-700/60 dark:bg-emerald-950/35"
                    >
                      <div className="flex items-start gap-2.5">
                        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <div className="min-w-0 flex-1 space-y-2.5">
                          <div className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                            تم التنفيذ وإغلاق الطلب تلقائياً
                          </div>
                          <p className="text-xs leading-relaxed text-slate-800 sm:text-sm dark:text-slate-100">
                            {renderFormattedLines(msg.text)}
                          </p>
                          <div className="flex flex-wrap gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                navigate('/subjects');
                              }}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white transition hover:bg-emerald-700"
                            >
                              <GraduationCap className="h-4 w-4" />
                              <span>الانتقال إلى مواد فرقتي الجديدة</span>
                            </button>
                            <button
                              type="button"
                              onClick={onClose}
                              className="cursor-pointer rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-200"
                            >
                              إغلاق
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                }

                const isConsumed = Boolean(consumedActionIds[msg.id]);

                if (msg.sender === 'user') {
                  /* Student Message — Right-aligned Tinted Blue Bubble (Matches TicketsPage) */
                  return (
                    <div key={msg.id} className="flex justify-start">
                      <div className="max-w-[86%] space-y-1.5 sm:max-w-[78%]">
                        <div className="rounded-2xl rounded-br-sm border border-blue-200/90 bg-blue-50/90 px-4 py-3 text-sm leading-relaxed text-slate-900 dark:border-[#1D3F6E] dark:bg-[#102542] dark:text-slate-100">
                          <p className="whitespace-pre-wrap">{msg.text}</p>
                        </div>
                        <div className="px-1 text-right text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                          {currentUser.fullName} • {formatArabicTime(msg.createdAt)}
                        </div>
                      </div>
                    </div>
                  );
                }

                /* Assistant / Support Message — Left-aligned with Bot Avatar Circle (Matches TicketsPage Support Bubble) */
                return (
                  <div key={msg.id} className="flex items-end justify-end gap-2.5">
                    <div className="max-w-[86%] space-y-1.5 sm:max-w-[78%]">
                      <div className="space-y-2.5 rounded-2xl rounded-bl-sm border border-slate-200 bg-slate-50 px-4 py-3.5 text-sm leading-relaxed text-slate-800 shadow-xs dark:border-slate-700/80 dark:bg-[#152036] dark:text-slate-100">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-[#0080FF] dark:text-sky-400">
                            المساعد الذكي
                          </span>
                          {msg.sourceLabel && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-blue-100/75 px-2 py-0.5 text-[10px] font-extrabold text-[#0066CC] dark:bg-sky-500/15 dark:text-sky-300">
                              <Sparkles className="h-2.5 w-2.5" />
                              <span>{msg.sourceLabel}</span>
                            </span>
                          )}
                        </div>

                        <div>{renderFormattedLines(msg.text)}</div>

                        {/* Inline Action 1: Select Target Academic Year */}
                        {msg.action?.type === 'select_year' && !isConsumed && !autoResolved && (() => {
                          const selectAction = msg.action;
                          return (
                            <div className="grid grid-cols-2 gap-2 pt-1">
                              {selectAction.availableYears.map((yr) => {
                                const isCurrent = yr.id === selectAction.currentYearId;
                                return (
                                  <button
                                    key={yr.id}
                                    type="button"
                                    disabled={isCurrent}
                                    onClick={() => {
                                      setConsumedActionIds((prev) => ({
                                        ...prev,
                                        [msg.id]: true,
                                      }));
                                      void sendUserMessage(
                                        `اخترت فرقتي بالغلط وأريد التحويل إلى ${yr.nameAr}`
                                      );
                                    }}
                                    className={`touch-target rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                                      isCurrent
                                        ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-500'
                                        : 'cursor-pointer border-blue-200 bg-white text-[#0066CC] hover:border-[#0080FF] hover:bg-[#0080FF] hover:text-white dark:border-sky-500/35 dark:bg-slate-900 dark:text-sky-300 dark:hover:bg-sky-500 dark:hover:text-white'
                                    }`}
                                  >
                                    {yr.nameAr}
                                    {isCurrent ? ' (الحالية)' : ''}
                                  </button>
                                );
                              })}
                            </div>
                          );
                        })()}

                        {/* Inline Action 2: Confirm Immediate 1-Time Auto Year Correction */}
                        {msg.action?.type === 'confirm_auto_year_change' &&
                          !isConsumed &&
                          !autoResolved && (() => {
                            const confirmAction = msg.action;
                            return (
                              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/75 p-2.5 dark:border-emerald-700/50 dark:bg-emerald-950/30">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void executeAutoYearChange(
                                      msg.id,
                                      confirmAction.toYearId,
                                      confirmAction.toYearName
                                    )
                                  }
                                  className="touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white transition hover:bg-emerald-700"
                                >
                                  <ArrowLeftRight className="h-3.5 w-3.5" />
                                  <span>نعم، حوّلني إلى {confirmAction.toYearName} الآن</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConsumedActionIds((prev) => ({
                                      ...prev,
                                      [msg.id]: true,
                                    }))
                                  }
                                  className="cursor-pointer rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                                >
                                  إلغاء
                                </button>
                              </div>
                            );
                          })()}

                        {/* Inline Action 3: Escalate to Human Admin Ticket */}
                        {msg.action?.type === 'escalate_human' && (() => {
                          const escAction = msg.action;
                          return (
                            <div className="pt-1">
                              <button
                                type="button"
                                onClick={() => handleEscalateFromChat(escAction.prefill)}
                                className="touch-target inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#0E335D] px-4 py-2 text-xs font-extrabold text-white transition hover:bg-[#0080FF] dark:bg-[#0080FF] dark:hover:bg-[#0861C5]"
                              >
                                <Headset className="h-4 w-4" />
                                <span>{escAction.label}</span>
                              </button>
                            </div>
                          );
                        })()}
                      </div>

                      <div className="px-1 text-left text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                        {formatArabicTime(msg.createdAt)}
                      </div>
                    </div>

                    {/* Bot Avatar Circle (Mirrors TicketsPage Support Headset Circle) */}
                    <div
                      title="المساعد الذكي"
                      className="mb-5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-blue-200 bg-blue-50 text-[#0080FF] dark:border-sky-500/30 dark:bg-[#152540] dark:text-sky-400"
                    >
                      <Bot className="h-4 w-4" />
                    </div>
                  </div>
                );
              })}

              {thinking && (
                <div className="flex items-end justify-end gap-2.5">
                  <div className="rounded-2xl rounded-bl-sm border border-slate-200 bg-slate-50 px-4 py-3 text-xs font-bold text-slate-500 dark:border-slate-700/80 dark:bg-[#152036] dark:text-slate-300">
                    جاري التحقق وتجهيز الرد...
                  </div>
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-blue-200 bg-blue-50 text-[#0080FF] dark:border-sky-500/30 dark:bg-[#152540] dark:text-sky-400">
                    <Bot className="h-4 w-4" />
                  </div>
                </div>
              )}
            </div>

            {/* Quick Starter Suggestion Chips */}
            {!autoResolved && messages.length <= 2 && (
              <div className="flex shrink-0 flex-wrap gap-1.5 border-t border-slate-200/70 bg-slate-50/50 px-4 py-2.5 sm:px-5 dark:border-slate-800/80 dark:bg-[#10192B]">
                {QUICK_PROMPTS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => void sendUserMessage(chip)}
                    className="cursor-pointer rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 transition hover:border-[#0080FF] hover:bg-blue-50 hover:text-[#0066CC] dark:border-slate-700 dark:bg-[#141F35] dark:text-slate-200 dark:hover:border-sky-400 dark:hover:text-sky-300"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}

            {/* Ticket-Style Sticky Footer Composer / Closed Bar */}
            <div className="shrink-0 border-t border-slate-200/80 bg-slate-50/80 p-3.5 sm:p-4 dark:border-slate-800 dark:bg-[#111B2E]">
              {autoResolved ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs font-bold text-slate-600 dark:border-slate-800 dark:bg-[#0D1526] dark:text-slate-300">
                  <span className="inline-flex items-center gap-2">
                    <Lock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <span>تم إغلاق هذا الطلب تلقائياً بعد تنفيذ التحويل بنجاح.</span>
                  </span>
                  <button
                    type="button"
                    onClick={startAiChat}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-extrabold text-slate-700 transition hover:border-[#0080FF] hover:text-[#0080FF] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>استفسار آخر</span>
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void sendUserMessage(input);
                  }}
                  className="flex items-end gap-2.5"
                >
                  <div className="flex min-w-0 flex-1 items-center rounded-xl border border-slate-200 bg-white px-3 py-1.5 focus-within:border-[#0080FF] dark:border-slate-700/80 dark:bg-[#141F35]">
                    <textarea
                      ref={inputRef}
                      rows={1}
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void sendUserMessage(input);
                        }
                      }}
                      placeholder="اكتب رسالتك هنا (مثال: عملت فرقة تانية بالغلط وأنا فرقة أولى)..."
                      className="tickets-scroll max-h-24 min-h-[38px] w-full resize-none overflow-y-auto bg-transparent py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={thinking || !input.trim()}
                    className="touch-target inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl bg-[#0080FF] px-5 py-3 font-heading text-xs font-extrabold text-white shadow-sm transition hover:bg-[#0861C5] disabled:opacity-50 sm:text-sm"
                  >
                    <Send className="h-4 w-4" />
                    <span>إرسال</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
