import React, { useMemo, useState } from 'react';
import { ModalLayer } from '../components/ModalLayer';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudOff,
  Code2,
  Copy,
  Eye,
  EyeOff,
  FileText,
  Flag,
  Languages,
  Layers,
  LayoutGrid,
  Link2,
  Lock,
  RotateCcw,
  Save,
  Sparkles,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { AcademicBackdrop } from '../components/AcademicBackdrop';
import { getTextDirection, MathBlock, RichMathText, splitPromptOriginBadge } from '../components/MathBlock';
import { ProtectedImage } from '../components/ProtectedImage';
import { SqlCodeEditor } from '../components/SqlCodeEditor';
import { useApp } from '../context/AppContext';
import { defaultEmptyPayload } from '../lib/grading';
import { isQuestionAnswered, MAX_FILL_BLANK_LENGTH } from '../lib/examPayload';
import { translateText } from '../lib/translate';
import { examService } from '../services/examService';
import type { QuestionType, UnitQuickReview } from '../types/domain';
import { useExamSession } from './useExamSession';

export { isQuestionAnswered } from '../lib/examPayload';

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const ARABIC_CHOICE_LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح'];
const MATCH_PAIR_STYLES = [
  {
    badge: 'bg-[#0080FF] text-white',
    pill: 'border-blue-300 bg-blue-50 text-[#0066CC] dark:border-sky-500/45 dark:bg-sky-500/15 dark:text-sky-200',
    ring: 'border-[#0080FF] bg-blue-50/60 dark:border-sky-400 dark:bg-sky-500/10',
  },
  {
    badge: 'bg-emerald-600 text-white',
    pill: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/45 dark:bg-emerald-500/15 dark:text-emerald-200',
    ring: 'border-emerald-500 bg-emerald-50/60 dark:border-emerald-400 dark:bg-emerald-500/10',
  },
  {
    badge: 'bg-violet-600 text-white',
    pill: 'border-violet-300 bg-violet-50 text-violet-800 dark:border-violet-500/45 dark:bg-violet-500/15 dark:text-violet-200',
    ring: 'border-violet-500 bg-violet-50/60 dark:border-violet-400 dark:bg-violet-500/10',
  },
  {
    badge: 'bg-amber-600 text-white',
    pill: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/45 dark:bg-amber-500/15 dark:text-amber-200',
    ring: 'border-amber-500 bg-amber-50/60 dark:border-amber-400 dark:bg-amber-500/10',
  },
  {
    badge: 'bg-cyan-600 text-white',
    pill: 'border-cyan-300 bg-cyan-50 text-cyan-800 dark:border-cyan-500/45 dark:bg-cyan-500/15 dark:text-cyan-200',
    ring: 'border-cyan-500 bg-cyan-50/60 dark:border-cyan-400 dark:bg-cyan-500/10',
  },
  {
    badge: 'bg-rose-600 text-white',
    pill: 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/45 dark:bg-rose-500/15 dark:text-rose-200',
    ring: 'border-rose-500 bg-rose-50/60 dark:border-rose-400 dark:bg-rose-500/10',
  },
];

const QUESTION_TYPE_AR: Record<QuestionType, string> = {
  single_choice: 'اختيار من متعدد',
  multiple_choice: 'اختيارات متعددة',
  true_false: 'صح / خطأ',
  fill_blank: 'إكمال فراغ',
  matching: 'توصيل',
  essay: 'سؤال مقالي',
  coding: 'كودينج / برمجة (تدريب بدون درجات)',
};

export const ExamSessionPage: React.FC = () => {
  const { examId } = useParams<{ examId: string }>();
  const { currentUser, authLoading, catalogLoading } = useApp();
  if (authLoading || catalogLoading) return <div role="status" className="p-10 text-center">جارٍ تحميل الاختبار…</div>;
  if (!examId) return <div role="alert" className="p-10 text-center">الاختبار غير متاح.</div>;
  return <ExamWorkspace key={(currentUser?.userId ?? 'guest') + '/' + examId} examId={examId} />;
};

const ExamWorkspace: React.FC<{ examId: string }> = ({ examId }) => {
  const navigate = useNavigate();
  const { currentUser, isGuest, studyGuides } = useApp();
  const {
    exam, questions, activeAttempt, currentIndex, localAnswers, moveTo, instantCheck, pendingLocks, lockErrors,
    initError, retryStart, syncNow, syncState, storageFailed, lastSavedTime, remainingSeconds,
    confirmSubmitOpen, setConfirmSubmitOpen, handleSubmit, isSubmitting, submitError, savingToExit,
    handleSaveAndExit, handleConfirmAndLock, updateAnswer, uploading, uploadError, handleEssayImageUpload,
  } = useExamSession(examId);
  const [selectedUnit, setSelectedUnit] = useState<string>('ALL');
  const [questionMapOpen, setQuestionMapOpen] = useState(false);

  const [activeMatchLeftId, setActiveMatchLeftId] = useState<string | null>(null);

  // Per-chapter quick-review gate & coding solution visibility
  const [seenUnitReviews, setSeenUnitReviews] = useState<Record<string, boolean>>({});
  const [manualReviewUnit, setManualReviewUnit] = useState<string | null>(null);
  const [hiddenCodingSolutions, setHiddenCodingSolutions] = useState<Record<string, boolean>>({});
  const [copiedCodingId, setCopiedCodingId] = useState<string | null>(null);
  const [essayDirectionByQ, setEssayDirectionByQ] = useState<Record<string, 'rtl' | 'ltr'>>({});

  // Translation & on-demand AI explanation state
  const [translatedPrompts, setTranslatedPrompts] = useState<Record<string, string>>({});
  const [translatedExplanations, setTranslatedExplanations] = useState<Record<string, string>>({});
  const [translatingTarget, setTranslatingTarget] = useState<string | null>(null);
  const [aiExplanations, setAiExplanations] = useState<Record<string, string>>({});
  const [aiExplainLoading, setAiExplainLoading] = useState<string | null>(null);
  const [aiExplainError, setAiExplainError] = useState<Record<string, string>>({});

  const assignedOrder = activeAttempt?.questionOrder;
  const orderedQuestions = useMemo(() => {
    if (!assignedOrder) return [];
    const byId = new Map(questions.map(q => [q.id, q]));
    return assignedOrder.map(id => byId.get(id)).filter((q): q is NonNullable<typeof q> => Boolean(q));
  }, [assignedOrder, questions]);

  const unitTags = useMemo(() => {
    const tags = new Set<string>();
    orderedQuestions.forEach((q) => {
      if (q.unitTag) tags.add(q.unitTag);
    });
    return Array.from(tags);
  }, [orderedQuestions]);

  // Per-chapter indices & live answered counts so both filtered-chapter mode and ALL mode show exact progress
  const unitProgressMap = useMemo(() => {
    const map = new Map<string, { indices: number[]; total: number; answered: number }>();
    orderedQuestions.forEach((q, idx) => {
      const tag = q.unitTag?.trim();
      if (!tag) return;
      let entry = map.get(tag);
      if (!entry) {
        entry = { indices: [], total: 0, answered: 0 };
        map.set(tag, entry);
      }
      entry.indices.push(idx);
      entry.total += 1;
      if (isQuestionAnswered(localAnswers[q.id]?.payload)) {
        entry.answered += 1;
      }
    });
    return map;
  }, [orderedQuestions, localAnswers]);

  const scopedIndices = useMemo(() => {
    if (selectedUnit === 'ALL') {
      return orderedQuestions.map((_, i) => i);
    }
    return unitProgressMap.get(selectedUnit)?.indices ?? orderedQuestions.map((_, i) => i);
  }, [orderedQuestions, selectedUnit, unitProgressMap]);

  const scopedPos = useMemo(() => {
    const pos = scopedIndices.indexOf(currentIndex);
    return pos >= 0 ? pos : 0;
  }, [scopedIndices, currentIndex]);

  const nextUnitAfterSelected = useMemo(() => {
    if (selectedUnit === 'ALL') return null;
    const idx = unitTags.indexOf(selectedUnit);
    if (idx < 0 || idx >= unitTags.length - 1) return null;
    return unitTags[idx + 1];
  }, [selectedUnit, unitTags]);

  const examStudyGuide = useMemo(
    () => (studyGuides ?? []).find((g) => g.examId === examId && g.isPublished),
    [studyGuides, examId]
  );

  const unitReviewMap = useMemo(() => {
    const map = new Map<string, UnitQuickReview>();
    for (const review of examStudyGuide?.unitReviews ?? []) {
      const key = review.unitTag.trim();
      if (key) map.set(key.toLowerCase(), review);
    }
    return map;
  }, [examStudyGuide]);

  const currentQuestion = orderedQuestions[currentIndex];
  const currentUnitTag = currentQuestion?.unitTag?.trim() ?? '';
  const currentUnitStats = currentUnitTag ? unitProgressMap.get(currentUnitTag) ?? null : null;
  const posInCurrentUnit = currentUnitStats ? currentUnitStats.indices.indexOf(currentIndex) : -1;
  const prevQuestionUnitTag = currentIndex > 0 ? orderedQuestions[currentIndex - 1]?.unitTag?.trim() ?? '' : '';
  const isChapterStartTransition =
    selectedUnit === 'ALL' &&
    Boolean(currentUnitTag) &&
    currentIndex > 0 &&
    posInCurrentUnit === 0 &&
    prevQuestionUnitTag !== currentUnitTag;
  const isLastInSelectedChapter =
    selectedUnit !== 'ALL' && scopedPos === scopedIndices.length - 1;

  const currentUnitReview = useMemo(() => {
    const tag = currentQuestion?.unitTag?.trim();
    if (!tag) return null;
    return unitReviewMap.get(tag.toLowerCase()) ?? null;
  }, [currentQuestion?.unitTag, unitReviewMap]);

  const activeUnitReviewGate: UnitQuickReview | null = useMemo(() => {
    if (manualReviewUnit) {
      return unitReviewMap.get(manualReviewUnit.toLowerCase()) ?? null;
    }
    if (!currentUnitReview || !currentQuestion?.unitTag) return null;
    const tagKey = currentQuestion.unitTag.trim().toLowerCase();
    if (!seenUnitReviews[tagKey]) {
      return currentUnitReview;
    }
    return null;
  }, [manualReviewUnit, currentUnitReview, currentQuestion?.unitTag, seenUnitReviews, unitReviewMap]);

  const dismissUnitReviewGate = () => {
    if (activeUnitReviewGate) {
      const tagKey = activeUnitReviewGate.unitTag.trim().toLowerCase();
      setSeenUnitReviews((prev) => ({ ...prev, [tagKey]: true }));
    }
    setManualReviewUnit(null);
  };

  const goToQuestion = (idx: number) => {
    setQuestionMapOpen(false);
    setActiveMatchLeftId(null);
    setManualReviewUnit(null);
    moveTo(idx);
  };

  const handleUnitSelect = (unit: string) => {
    setSelectedUnit(unit);
    if (unit === 'ALL') return;
    const firstMatchIdx = orderedQuestions.findIndex((q) => q.unitTag === unit);
    if (firstMatchIdx >= 0) goToQuestion(firstMatchIdx);
  };

  const handleTranslatePrompt = async (qId: string, text: string) => {
    if (translatedPrompts[qId]) {
      setTranslatedPrompts((prev) => {
        const next = { ...prev };
        delete next[qId];
        return next;
      });
      return;
    }
    setTranslatingTarget(`prompt_${qId}`);
    const translated = await translateText(text);
    setTranslatedPrompts((prev) => ({ ...prev, [qId]: translated }));
    setTranslatingTarget(null);
  };

  const handleTranslateExplanation = async (qId: string, text: string) => {
    if (translatedExplanations[qId]) {
      setTranslatedExplanations((prev) => {
        const next = { ...prev };
        delete next[qId];
        return next;
      });
      return;
    }
    setTranslatingTarget(`exp_${qId}`);
    const translated = await translateText(text);
    setTranslatedExplanations((prev) => ({ ...prev, [qId]: translated }));
    setTranslatingTarget(null);
  };

  const handleRequestAiExplanation = async (qId: string) => {
    if (!activeAttempt || isGuest || aiExplainLoading === qId) return;
    setAiExplainLoading(qId);
    setAiExplainError((prev) => {
      const next = { ...prev };
      delete next[qId];
      return next;
    });
    const res = await examService.explainQuestionRemote(activeAttempt.id, qId);
    setAiExplainLoading(null);
    if (res.ok && res.explanation) {
      setAiExplanations((prev) => ({ ...prev, [qId]: res.explanation! }));
    } else {
      setAiExplainError((prev) => ({ ...prev, [qId]: res.error ?? 'تعذر توليد الشرح حالياً.' }));
    }
  };

  if (initError) {
    const isGuestLockedError = initError.startsWith('GUEST_LOCKED:');
    const displayMsg = isGuestLockedError ? initError.replace('GUEST_LOCKED:', '') : initError;

    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <div className="app-card rounded-3xl p-8">
          {isGuestLockedError ? (
            <>
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
                <Lock className="h-7 w-7" />
              </div>
              <h1 className="mt-4 font-heading text-xl font-black text-slate-900 dark:text-white">
                هذا الامتحان متاح للطلاب المسجلين فقط
              </h1>
              <p className="mt-2 text-sm leading-relaxed font-semibold text-slate-500 dark:text-slate-400">
                {displayMsg}
              </p>
              <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onClick={() => navigate('/login')}
                  className="touch-target cursor-pointer rounded-xl bg-[#0080FF] px-6 py-2.5 text-sm font-extrabold text-white shadow-sm hover:bg-[#0861C5]"
                >
                  تسجيل الدخول
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/register')}
                  className="touch-target cursor-pointer rounded-xl border border-slate-200 bg-white px-6 py-2.5 text-sm font-extrabold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  إنشاء حساب مجاني
                </button>
              </div>
              <button
                type="button"
                onClick={() => navigate('/subjects')}
                className="mt-4 cursor-pointer text-xs font-extrabold text-[#0080FF] hover:underline dark:text-sky-400"
              >
                العودة للمواد المتاحة للزوار ←
              </button>
            </>
          ) : (
            <>
              <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" />
              <h1 className="mt-3 font-heading text-xl font-bold">{displayMsg}</h1>
              <button type="button" onClick={retryStart} className="touch-target mt-5 rounded-xl px-5 font-bold text-[#0080FF]">
                إعادة المحاولة
              </button>
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="touch-target mt-5 rounded-xl bg-[#0080FF] px-6 py-2.5 text-sm font-bold text-white"
              >
                رجوع
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  if (!exam || !activeAttempt || !currentQuestion) {
    return <div className="p-10 text-center text-sm text-slate-500">جاري تجهيز الاختبار...</div>;
  }

  const currentPayload =
    localAnswers[currentQuestion.id]?.payload ?? defaultEmptyPayload(currentQuestion.questionType);
  const currentServerAnswer = activeAttempt?.answers[currentQuestion.id];
  const isLocked = Boolean(currentServerAnswer?.locked);
  const checking = pendingLocks.has(currentQuestion.id);
  const checkError = lockErrors[currentQuestion.id];
  const busy = isSubmitting || savingToExit || remainingSeconds === 0;
  const saved = syncState === 'saved' && Boolean(lastSavedTime);
  const feedback = currentServerAnswer?.instantFeedback;

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const answeredCount = orderedQuestions.filter((q) =>
    isQuestionAnswered(localAnswers[q.id]?.payload)
  ).length;
  const progressPct =
    orderedQuestions.length > 0 ? Math.round((answeredCount / orderedQuestions.length) * 100) : 0;

  const correctAnswerDisplay = (() => {
    if (!feedback || feedback.correctAnswer === null || feedback.correctAnswer === undefined) {
      return null;
    }
    if (currentQuestion.questionType === 'single_choice') {
      const idx = currentQuestion.options?.findIndex((o) => o.id === feedback.correctAnswer) ?? -1;
      const opt = currentQuestion.options?.[idx];
      if (idx >= 0) {
        const txt = opt?.text ?? '';
        if (txt.includes('```') || txt.includes('\n')) {
          return `الاختيار ${OPTION_LETTERS[idx]} (مظلّل بالأخضر أعلاه)`;
        }
        return `${OPTION_LETTERS[idx]} — ${txt}`;
      }
      return String(feedback.correctAnswer);
    }
    if (currentQuestion.questionType === 'multiple_choice' && Array.isArray(feedback.correctAnswer)) {
      return feedback.correctAnswer
        .map((id) => {
          const idx = currentQuestion.options?.findIndex((o) => o.id === id) ?? -1;
          return idx >= 0 ? OPTION_LETTERS[idx] : id;
        })
        .join('، ');
    }
    if (currentQuestion.questionType === 'true_false') {
      return feedback.correctAnswer ? 'صح ✓' : 'خطأ ✗';
    }
    if (currentQuestion.questionType === 'fill_blank') {
      return String(feedback.correctAnswer);
    }
    return null;
  })();

  const submitPanel = confirmSubmitOpen && (
    <div className="app-card w-full max-w-md rounded-3xl p-6 text-center">
      <h3 className="shrink-0 font-heading text-xl font-black">تأكيد تسليم الاختبار</h3>
      <div data-scroll-lock-allow className="modal-scroll pb-2">
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          أجبت على {answeredCount} من أصل {orderedQuestions.length} أسئلة. بعد التسليم لا يمكنك
          تعديل الإجابات.
        </p>
        {remainingSeconds === 0 && <p className="mt-3 font-bold">انتهى وقت الاختبار.</p>}
        {uploading && <p role="status">{remainingSeconds === 0
          ? 'انتهى الوقت. يتم تسليم الإجابات المكتملة فقط.'
          : 'جارٍ رفع الصورة. تأكد من ظهور المرفق قبل التسليم.'}</p>}
        {submitError && <p role="alert" className="mt-3 font-bold text-rose-600">{submitError}</p>}
      </div>
      <div className="modal-actions mt-4 flex gap-3">
        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => setConfirmSubmitOpen(false)}
          className="touch-target flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-bold dark:border-slate-700"
        >
          رجوع للأسئلة
        </button>
        <button
          type="button"
          disabled={isSubmitting || uploading || savingToExit}
          onClick={handleSubmit}
          className="touch-target flex-1 rounded-xl bg-[#10B981] py-2.5 text-sm font-extrabold text-white hover:bg-[#059669] disabled:opacity-50"
        >
          {isSubmitting ? 'جارٍ التسليم…' : submitError ? 'إعادة محاولة التسليم' : 'تأكيد التسليم'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="relative min-h-screen bg-[#D8ECFA] pb-8 dark:bg-[#0B111E]">
      <AcademicBackdrop subtle />
      {/* Clean Distraction-Free Top Bar (Sits cleanly below any active urgent top bar) */}
      <header
        style={{ top: 'var(--urgent-bar-h, 0px)' }}
        className="sticky z-30 border-b border-[#B9D7EE]/85 bg-[#E6F3FC]/92 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95"
      >
        <div className="mx-auto max-w-5xl px-4 py-2 sm:py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleSaveAndExit}
                disabled={savingToExit || isSubmitting || uploading || pendingLocks.size > 0}
                title={isGuest ? 'الخروج من التدريب' : 'حفظ التقدم والعودة للرئيسية'}
                aria-label="العودة للرئيسية"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-[#0080FF] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <ArrowRight className="h-4 w-4" />
              </button>
              <div>
                <h1 className="font-heading text-sm font-black text-slate-900 sm:text-base dark:text-white">
                  {exam.title}
                </h1>
                <div className="text-[11px] font-semibold text-slate-500">
                  {currentUser?.fullName ?? 'طالب'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {remainingSeconds !== null && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 font-mono text-xs font-extrabold ${
                    remainingSeconds < 300
                      ? 'bg-rose-100 text-rose-700'
                      : 'bg-blue-50 text-[#0080FF] dark:bg-blue-950/60 dark:text-blue-300'
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" />
                  {formatTimer(remainingSeconds)}
                </span>
              )}

              {!isGuest && <button
                type="button"
                disabled={busy || syncState === 'syncing' || uploading}
                onClick={() => void syncNow()}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-extrabold transition ${
                  saved
                    ? 'border-emerald-400 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {saved ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    <span>تم الحفظ</span>
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5 text-[#0080FF]" />
                    <span>حفظ التقدم</span>
                  </>
                )}
              </button>}

              <button
                type="button"
                onClick={() => setQuestionMapOpen(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 font-mono text-xs font-extrabold text-slate-800 transition hover:border-blue-300 hover:bg-blue-50/60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-sky-500/50 dark:hover:bg-slate-700"
              >
                <LayoutGrid className="h-3.5 w-3.5 text-[#0080FF] dark:text-sky-400" />
                <span>
                  {answeredCount}/{orderedQuestions.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setConfirmSubmitOpen(true);
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#10B981] px-4 py-1.5 font-heading text-xs font-extrabold text-white shadow-sm transition hover:bg-[#059669] sm:text-sm"
              >
                <Flag className="h-3.5 w-3.5" />
                <span>إنهاء وتسليم</span>
              </button>
            </div>
          </div>

          {/* Slim Progress Bar + Last Saved Time */}
          <div className="mt-2 flex items-center gap-3">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-[#10B981] transition-all duration-300"
                style={{ width: `${Math.max(progressPct, 3)}%` }}
              />
            </div>
            <span className="shrink-0 text-[11px] font-bold text-slate-500 dark:text-slate-400">
              {isGuest ? 'تدريب مؤقت' : syncState === 'offline_local' ? (
                <span className="inline-flex items-center gap-1 text-amber-600">
                  <CloudOff className="h-3 w-3" /> مسودة على الجهاز
                </span>
              ) : syncState === 'error' ? 'لم يتأكد الحفظ'
                : syncState === 'syncing' ? 'جارٍ الحفظ…'
                : syncState === 'pending' ? 'تغييرات في انتظار الحفظ'
                : saved ? 'آخر حفظ ' + lastSavedTime : 'جاهز'}
            </span>
          </div>
        </div>
      </header>

      {/* Centered Responsive Exam Workspace (Fits cleanly inside desktop viewport without excess scrolling) */}
      <div className="relative z-10 mx-auto mt-3 max-w-4xl space-y-3 px-4 sm:mt-4">
        {isGuest && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <span>
              أنت تمتحن الآن في <strong>وضع الزائر</strong> — إجاباتك ودرجتك مؤقتة، ولن تنتقل لحسابك عند تسجيل الدخول.
            </span>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="rounded-lg bg-amber-600 px-3 py-1 text-[11px] font-extrabold text-white transition hover:bg-amber-700"
            >
              سجّل دخولك لبدء محاولة محفوظة
            </button>
          </div>
        )}
        {!isGuest && (storageFailed || syncState === 'error' || syncState === 'offline_local') && (
          <div role="alert" className="rounded-2xl bg-amber-50 p-3 text-sm font-bold text-amber-900">
            {storageFailed && <p>تعذّر حفظ نسخة على الجهاز. انتظر تأكيد الخادم قبل الخروج.</p>}
            {syncState === 'error' && <p>لم يؤكّد الخادم الحفظ. تأكد من الاتصال واضغط «حفظ التقدم» مرة أخرى.</p>}
            {syncState === 'offline_local' && <p>إجاباتك محفوظة على هذا الجهاز. هنحاول رفعها عند رجوع الاتصال.</p>}
          </div>
        )}
        {/* Unit Filter Pills (Single Swipeable Row on Mobile, Centered Wrap on Tablet/Desktop) */}
        {unitTags.length > 0 && (
          <div className="-mx-1 flex flex-nowrap items-center gap-1.5 overflow-x-auto px-1 pb-1 sm:mx-0 sm:flex-wrap sm:justify-center sm:overflow-visible sm:px-0 sm:pb-0">
            <Layers className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <button
              type="button"
              onClick={() => handleUnitSelect('ALL')}
              className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-[11px] font-extrabold transition sm:text-xs ${
                selectedUnit === 'ALL'
                  ? 'border-[#0E335D] bg-[#0E335D] text-white dark:border-[#0080FF] dark:bg-[#0080FF]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <span>كل الوحدات</span>
              <span
                className={`rounded-full px-1.5 py-0.2 font-mono text-[10px] ${
                  selectedUnit === 'ALL'
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {answeredCount}/{orderedQuestions.length}
              </span>
            </button>
            {unitTags.map((unit) => {
              const stat = unitProgressMap.get(unit);
              const done = Boolean(stat && stat.total > 0 && stat.answered >= stat.total);
              const isSelected = selectedUnit === unit;
              const isActiveInAll = selectedUnit === 'ALL' && currentUnitTag === unit;

              return (
                <button
                  key={unit}
                  type="button"
                  onClick={() => handleUnitSelect(unit)}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-[11px] font-extrabold transition sm:text-xs ${
                    isSelected
                      ? 'border-[#0E335D] bg-[#0E335D] text-white shadow-xs dark:border-[#0080FF] dark:bg-[#0080FF]'
                      : isActiveInAll
                        ? 'border-[#0080FF] bg-blue-50/95 text-[#0B3C7D] ring-2 ring-[#0080FF]/20 dark:border-sky-400 dark:bg-sky-500/20 dark:text-sky-200'
                        : done
                          ? 'border-emerald-300 bg-emerald-50/90 text-emerald-800 hover:bg-emerald-100/80 dark:border-emerald-700/70 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                  }`}
                >
                  {done && (
                    <Check
                      className={`h-3 w-3 shrink-0 ${
                        isSelected ? 'text-[#4BF7A1]' : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    />
                  )}
                  <span>{unit}</span>
                  {stat && (
                    <span
                      className={`rounded-full px-1.5 font-mono text-[10px] ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : done
                            ? 'bg-emerald-200/70 text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-200'
                            : isActiveInAll
                              ? 'bg-[#0080FF]/15 text-[#0066CC] dark:bg-sky-400/25 dark:text-sky-200'
                              : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {stat.answered}/{stat.total}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Main Centered Question Card OR Per-Chapter Quick Review Gate */}
        {activeUnitReviewGate ? (
          <div className="app-card overflow-hidden rounded-3xl">
            <div className="etqan-hero-dark bg-gradient-to-l from-[#0B2A4D] via-[#0A4A94] to-[#0080FF] px-4 py-5 text-white sm:px-8 sm:py-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-extrabold text-sky-100 backdrop-blur-sm">
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>مراجعة سريعة قبل الحل</span>
                </span>
                <span className="rounded-full bg-[#4BF7A1]/20 px-3 py-1 text-xs font-extrabold text-[#4BF7A1]">
                  {
                    orderedQuestions.filter(
                      (q) =>
                        q.unitTag?.trim().toLowerCase() ===
                        activeUnitReviewGate.unitTag.trim().toLowerCase()
                    ).length
                  }{' '}
                  أسئلة في هذا الشابتر
                </span>
              </div>
              <h2 className="mt-3 font-heading text-xl font-black sm:text-2xl">
                {activeUnitReviewGate.title}
              </h2>
              {activeUnitReviewGate.summary && (
                <p className="mt-2 text-sm leading-relaxed font-medium text-blue-100/95">
                  <RichMathText text={activeUnitReviewGate.summary} />
                </p>
              )}
            </div>

            <div className="space-y-4 p-4 sm:space-y-5 sm:p-8">
              {activeUnitReviewGate.bullets.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="flex items-center gap-2 font-heading text-sm font-black text-slate-900 dark:text-white">
                    <Sparkles className="h-4 w-4 text-[#0080FF]" />
                    <span>أهم نقاط المحاضرة قبل ما تبدأ</span>
                  </h3>
                  <ul className="space-y-2">
                    {activeUnitReviewGate.bullets.map((item, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/90 px-4 py-3 text-sm leading-relaxed font-semibold text-slate-800 dark:border-slate-700/80 dark:bg-slate-800/50 dark:text-slate-100"
                      >
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0080FF] font-mono text-[11px] font-black text-white">
                          {idx + 1}
                        </span>
                        <span className="flex-1">
                          <RichMathText text={item} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {activeUnitReviewGate.sqlSyntax && (
                <div className="space-y-2">
                  <h3 className="flex items-center gap-2 font-heading text-sm font-black text-slate-900 dark:text-white">
                    <Code2 className="h-4 w-4 text-sky-500" />
                    <span>أهم صيغ الـ SQL في الشابتر</span>
                  </h3>
                  <pre
                    dir="ltr"
                    className="overflow-x-auto rounded-2xl border border-slate-700 bg-[#0D1526] p-4 text-left font-mono text-xs leading-relaxed text-sky-100 sm:text-[13px]"
                  >
                    <code>{activeUnitReviewGate.sqlSyntax}</code>
                  </pre>
                </div>
              )}

              {activeUnitReviewGate.traps && activeUnitReviewGate.traps.length > 0 && (
                <div className="rounded-2xl border border-amber-300/85 bg-amber-50/85 p-4 dark:border-amber-700/70 dark:bg-amber-950/30">
                  <h3 className="flex items-center gap-2 font-heading text-xs font-black text-amber-950 dark:text-amber-200">
                    <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                    <span>فخاخ الامتحان الشائعة في الشابتر</span>
                  </h3>
                  <ul className="mt-2 space-y-1.5 text-xs leading-relaxed font-bold text-amber-950/90 dark:text-amber-100">
                    {activeUnitReviewGate.traps.map((trap, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-amber-600 dark:text-amber-400">•</span>
                        <span>
                          <RichMathText text={trap} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5 dark:border-slate-800">
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  تقدر ترجع للملخص ده في أي وقت من زرار «مراجعة الشابتر» أعلى السؤال
                </span>
                <button
                  type="button"
                  onClick={dismissUnitReviewGate}
                  className="touch-target inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-[#10B981] px-6 py-3 font-heading text-sm font-black text-white shadow-sm transition hover:bg-[#059669]"
                >
                  <span>
                    {manualReviewUnit
                      ? 'العودة للأسئلة'
                      : `فهمت — ابدأ أسئلة ${activeUnitReviewGate.unitTag}`}
                  </span>
                  <ChevronLeft className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        ) : (
        <div className="app-card rounded-3xl p-4 sm:p-5 lg:p-6">
          {/* Chapter Boundary Milestone Banner (in "كل الوحدات" mode when crossing into a new chapter) */}
          {isChapterStartTransition && currentUnitStats && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-200/90 bg-gradient-to-l from-blue-50 via-sky-50/90 to-emerald-50/70 px-3.5 py-2 text-xs font-extrabold text-[#0B3C7D] dark:border-sky-500/35 dark:from-sky-950/50 dark:via-blue-950/40 dark:to-emerald-950/30 dark:text-sky-200">
              <div className="flex flex-wrap items-center gap-2">
                {prevQuestionUnitTag && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100/90 px-2.5 py-0.5 text-[10px] font-black text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" />
                    انتهى {prevQuestionUnitTag}
                  </span>
                )}
                <span>
                  بداية قسم جديد: <strong>{currentUnitTag}</strong> ({currentUnitStats.total} سؤال)
                </span>
              </div>
              <span className="font-mono text-[11px] text-[#0080FF] dark:text-sky-300">
                سؤال 1 من {currentUnitStats.total}
              </span>
            </div>
          )}

          {/* Card Header */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#10B981] font-mono text-sm font-black text-white shadow-xs">
                {selectedUnit !== 'ALL' ? scopedPos + 1 : currentIndex + 1}
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-1.5 font-heading text-sm font-black text-slate-900 dark:text-white">
                  {selectedUnit !== 'ALL' ? (
                    <>
                      <span>
                        سؤال {scopedPos + 1} من {scopedIndices.length} في الشابتر
                      </span>
                      <span className="text-[11px] font-bold text-slate-400">
                        (#{currentIndex + 1} من {orderedQuestions.length})
                      </span>
                    </>
                  ) : (
                    <>
                      <span>
                        سؤال {currentIndex + 1} من {orderedQuestions.length}
                      </span>
                      {currentUnitStats && posInCurrentUnit >= 0 && unitTags.length > 1 && (
                        <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-extrabold text-[#0066CC] dark:bg-sky-500/15 dark:text-sky-300">
                          {posInCurrentUnit + 1}/{currentUnitStats.total} في الشابتر
                        </span>
                      )}
                    </>
                  )}
                </div>
                <div className="text-[11px] font-semibold text-slate-500">
                  {QUESTION_TYPE_AR[currentQuestion.questionType]}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {currentUnitReview && (
                <button
                  type="button"
                  onClick={() => setManualReviewUnit(currentUnitReview.unitTag)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-[11px] font-extrabold text-[#0080FF] transition hover:bg-[#0080FF] hover:text-white dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-500 dark:hover:text-white"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>مراجعة الشابتر</span>
                </button>
              )}
              {isLocked && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-extrabold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <Lock className="h-3 w-3" />
                  تم تثبيت الإجابة
                </span>
              )}
              {currentQuestion.unitTag && (
                <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-extrabold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {currentQuestion.unitTag}
                </span>
              )}
            </div>
          </div>

          {/* Compact Soft Tinted Inner Prompt Box + "ترجمة السؤال" Button */}
          {(() => {
            const { badge: originBadge, body: promptBody } = splitPromptOriginBadge(currentQuestion.prompt);
            const displayPrompt = translatedPrompts[currentQuestion.id] ?? promptBody;
            return (
          <div className="mt-3.5 rounded-2xl bg-slate-50/90 px-4 py-3.5 sm:px-5 sm:py-4 dark:bg-slate-800/50">
            {originBadge && (
              <div
                dir="rtl"
                className="mb-2.5 inline-flex items-center gap-1.5 rounded-full border border-amber-300/80 bg-amber-50 px-3 py-1 text-[11px] font-extrabold text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-300" />
                <span>{originBadge}</span>
              </div>
            )}
            <h2
              dir={getTextDirection(displayPrompt)}
              className="whitespace-pre-line font-heading text-base font-extrabold leading-relaxed text-slate-900 sm:text-[17px] dark:text-white"
            >
              <RichMathText text={displayPrompt} />
            </h2>

            <button
              type="button"
              onClick={() => handleTranslatePrompt(currentQuestion.id, promptBody)}
              className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/70 bg-white px-3 py-1 text-[11px] font-extrabold text-emerald-700 transition hover:bg-emerald-50 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-300"
            >
              <Languages className="h-3.5 w-3.5" />
              <span>
                {translatingTarget === `prompt_${currentQuestion.id}`
                  ? 'جاري الترجمة...'
                  : translatedPrompts[currentQuestion.id]
                    ? 'عرض السؤال الأصلي'
                    : 'ترجمة السؤال'}
              </span>
            </button>

            {currentQuestion.imageUrl && (
              <ProtectedImage
                src={currentQuestion.imageUrl}
                alt="صورة السؤال"
                className="mt-3 max-h-60 rounded-xl border border-slate-200 object-contain dark:border-slate-700"
              />
            )}

            {currentQuestion.mathLatex && <MathBlock latex={currentQuestion.mathLatex} />}

            {currentQuestion.codeSnippet && (
              <pre
                dir="ltr"
                className="code-block mt-3 overflow-x-auto rounded-2xl bg-slate-900 p-3.5 text-left font-mono text-xs leading-relaxed text-slate-100 sm:text-sm"
              >
                {currentQuestion.codeLanguage && (
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-sky-400">
                    {currentQuestion.codeLanguage}
                  </div>
                )}
                <code>{currentQuestion.codeSnippet}</code>
              </pre>
            )}
          </div>
            );
          })()}

          {/* Answer Input Area (Smart 2-Column MCQ Grid on Desktop when options are compact + Permanent Lock on Check) */}
          <fieldset disabled={busy || checking} className="mt-3.5 min-w-0">
            {currentQuestion.questionType === 'single_choice' && (() => {
              const opts = currentQuestion.options ?? [];
              const useTwoCols =
                opts.length >= 2 &&
                opts.length <= 6 &&
                opts.every((o) => o.text.length <= 105 && !o.text.includes('\n'));
              return (
              <div className={useTwoCols ? 'grid grid-cols-1 gap-2.5 md:grid-cols-2' : 'space-y-2.5'}>
                {opts.map((opt, idx) => {
                  const selected =
                    currentPayload.type === 'single_choice' && currentPayload.optionId === opt.id;
                  const isCorrectOpt = isLocked && (feedback?.correctAnswer === opt.id || (selected && feedback?.isCorrect));
                  const isWrongSelected = isLocked && selected && !isCorrectOpt;

                  const cardCls = isCorrectOpt
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-950 dark:border-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-100'
                    : isWrongSelected
                      ? 'border-rose-400 bg-rose-50 text-rose-950 dark:border-rose-600 dark:bg-rose-950/40 dark:text-rose-100'
                      : selected
                        ? 'border-[#0080FF] bg-blue-50 text-[#0080FF] dark:bg-blue-950/50 dark:text-blue-200'
                        : 'border-slate-200 bg-white hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900';

                  const badgeCls = isCorrectOpt
                    ? 'bg-[#10B981] text-white'
                    : isWrongSelected
                      ? 'bg-rose-500 text-white'
                      : selected
                        ? 'bg-[#0080FF] text-white'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isLocked}
                      onClick={() =>
                        updateAnswer(
                          currentQuestion.id,
                          { type: 'single_choice', optionId: opt.id },
                          true // Instant check & permanent lock!
                        )
                      }
                      className={`touch-target flex h-full w-full min-w-0 max-w-full items-start justify-between gap-2.5 overflow-hidden rounded-xl border-2 px-3.5 py-2.5 sm:py-3 text-right text-sm font-bold transition disabled:cursor-default ${cardCls}`}
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-black ${badgeCls}`}
                        >
                          {OPTION_LETTERS[idx] ?? idx + 1}
                        </span>
                        <span
                          dir={getTextDirection(opt.text)}
                          className="min-w-0 flex-1 whitespace-pre-line text-start leading-snug"
                        >
                          <RichMathText text={opt.text} />
                        </span>
                      </div>
                      {isCorrectOpt && <Check className="h-5 w-5 shrink-0 text-emerald-600" />}
                      {isWrongSelected && <X className="h-5 w-5 shrink-0 text-rose-500" />}
                    </button>
                  );
                })}
              </div>
              );
            })()}

            {currentQuestion.questionType === 'multiple_choice' && (() => {
              const opts = currentQuestion.options ?? [];
              const useTwoCols =
                opts.length >= 2 &&
                opts.length <= 6 &&
                opts.every((o) => o.text.length <= 105 && !o.text.includes('\n'));
              return (
              <div className="space-y-2.5">
                <div className={useTwoCols ? 'grid grid-cols-1 gap-2.5 md:grid-cols-2' : 'space-y-2.5'}>
                {opts.map((opt, idx) => {
                  const selectedIds =
                    currentPayload.type === 'multiple_choice' ? currentPayload.optionIds : [];
                  const checked = selectedIds.includes(opt.id);
                  const key = feedback?.correctAnswer;
                  const isCorrectOpt = isLocked && (Array.isArray(key) ? key.includes(opt.id) : checked && feedback?.isCorrect);

                  const cardCls = isCorrectOpt
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-950 dark:border-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-100'
                    : isLocked && checked && Array.isArray(key) && !isCorrectOpt
                      ? 'border-rose-400 bg-rose-50 text-rose-950 dark:border-rose-600 dark:bg-rose-950/40 dark:text-rose-100'
                      : checked
                        ? 'border-[#0080FF] bg-blue-50 text-[#0080FF] dark:bg-blue-950/50 dark:text-blue-200'
                        : 'border-slate-200 bg-white hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900';

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isLocked}
                      onClick={() => {
                        const nextIds = checked
                          ? selectedIds.filter((id) => id !== opt.id)
                          : [...selectedIds, opt.id];
                        updateAnswer(currentQuestion.id, {
                          type: 'multiple_choice',
                          optionIds: nextIds,
                        });
                      }}
                      className={`touch-target flex h-full w-full min-w-0 max-w-full items-start justify-between gap-2.5 overflow-hidden rounded-xl border-2 px-3.5 py-2.5 sm:py-3 text-right text-sm font-bold transition disabled:cursor-default ${cardCls}`}
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-black ${
                            checked
                              ? 'bg-[#0080FF] text-white'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {checked ? '✓' : OPTION_LETTERS[idx] ?? idx + 1}
                        </span>
                        <span
                          dir={getTextDirection(opt.text)}
                          className="min-w-0 flex-1 whitespace-pre-line text-start leading-snug"
                        >
                          <RichMathText text={opt.text} />
                        </span>
                      </div>
                      {isCorrectOpt && <Check className="h-5 w-5 shrink-0 text-emerald-600" />}
                    </button>
                  );
                })}
                </div>

                {instantCheck && !isLocked && (
                  <button
                    type="button"
                    disabled={!isQuestionAnswered(currentPayload)}
                    onClick={() => handleConfirmAndLock(currentQuestion.id)}
                    className="touch-target mt-1 w-full rounded-xl bg-[#0080FF] py-2.5 font-heading text-sm font-extrabold text-white transition hover:bg-[#0861C5] disabled:opacity-40"
                  >
                    تأكيد الإجابة والتحقق الفوري
                  </button>
                )}
              </div>
              );
            })()}

            {/* True / False: Instant Lock & Check on Click! */}
            {currentQuestion.questionType === 'true_false' && (
              <div className="grid grid-cols-2 gap-3">
                {[
                  { value: true, label: 'صح', icon: Check },
                  { value: false, label: 'خطأ', icon: X },
                ].map((item) => {
                  const Icon = item.icon;
                  const selected =
                    currentPayload.type === 'true_false' && currentPayload.value === item.value;
                  const isCorrectOpt = isLocked && (feedback?.correctAnswer === item.value || (selected && feedback?.isCorrect));
                  const isWrongSelected = isLocked && selected && !isCorrectOpt;

                  const cls = isCorrectOpt
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                    : isWrongSelected
                      ? 'border-rose-400 bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
                      : selected
                        ? 'border-[#0080FF] bg-blue-50 text-[#0080FF]'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';

                  return (
                    <button
                      key={String(item.value)}
                      type="button"
                      disabled={isLocked}
                      onClick={() =>
                        updateAnswer(
                          currentQuestion.id,
                          { type: 'true_false', value: item.value },
                          true // Instant check & permanent lock!
                        )
                      }
                      className={`touch-target flex items-center justify-center gap-2 rounded-xl border-2 py-3.5 sm:py-4 font-heading text-base sm:text-lg font-black transition disabled:cursor-default ${cls}`}
                    >
                      <span>{item.label}</span>
                      <Icon className="h-5 w-5" />
                    </button>
                  );
                })}
              </div>
            )}

            {currentQuestion.questionType === 'fill_blank' && (
              <div className="space-y-3">
                <input
                  type="text"
                  maxLength={MAX_FILL_BLANK_LENGTH}
                  disabled={isLocked}
                  value={currentPayload.type === 'fill_blank' ? currentPayload.text : ''}
                  onChange={(e) =>
                    updateAnswer(currentQuestion.id, {
                      type: 'fill_blank',
                      text: e.target.value,
                    })
                  }
                  placeholder="اكتب إجابتك هنا..."
                  className="touch-target w-full rounded-2xl border-2 border-slate-200 bg-white px-4 py-3.5 text-base font-bold focus:border-[#0080FF] focus:outline-none disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-900"
                />
                {instantCheck && !isLocked && (
                  <button
                    type="button"
                    disabled={!isQuestionAnswered(currentPayload)}
                    onClick={() => handleConfirmAndLock(currentQuestion.id)}
                    className="touch-target w-full rounded-2xl bg-[#0080FF] py-3 font-heading text-sm font-extrabold text-white transition hover:bg-[#0861C5] disabled:opacity-40"
                  >
                    تأكيد الإجابة والتحقق الفوري
                  </button>
                )}
              </div>
            )}

            {currentQuestion.questionType === 'matching' &&
              currentQuestion.matchingLeft &&
              currentQuestion.matchingRight &&
              (() => {
                const leftItems = currentQuestion.matchingLeft!;
                const rightItems = currentQuestion.matchingRight!;
                const pairs = currentPayload.type === 'matching' ? currentPayload.pairs : {};
                const matchedCount = leftItems.filter((l) => Boolean(pairs[l.id])).length;
                const allMatched = matchedCount === leftItems.length;

                // Auto-focus first unmatched left item for super fast sequential pairing
                const firstUnmatched = leftItems.find((l) => !pairs[l.id])?.id ?? null;
                const focusedLeftId =
                  !isLocked && activeMatchLeftId && leftItems.some((l) => l.id === activeMatchLeftId)
                    ? activeMatchLeftId
                    : !isLocked
                      ? firstUnmatched
                      : null;

                const correctMap =
                  isLocked &&
                  feedback?.correctAnswer &&
                  typeof feedback.correctAnswer === 'object' &&
                  !Array.isArray(feedback.correctAnswer)
                    ? (feedback.correctAnswer as Record<string, string>)
                    : null;

                const handlePickRight = (rightId: string) => {
                  if (isLocked) return;
                  const targetLeftId = focusedLeftId ?? leftItems[0]?.id;
                  if (!targetLeftId) return;

                  // Remove any previous link pointing to this rightId so every choice pairs cleanly 1-to-1
                  const nextPairs: Record<string, string> = {};
                  for (const [lId, rId] of Object.entries(pairs)) {
                    if (rId !== rightId) nextPairs[lId] = rId;
                  }
                  nextPairs[targetLeftId] = rightId;

                  updateAnswer(currentQuestion.id, {
                    type: 'matching',
                    pairs: nextPairs,
                  });

                  // Auto-advance focus to next unmatched prompt
                  const nextUnmatched = leftItems.find(
                    (l) => l.id !== targetLeftId && !nextPairs[l.id]
                  );
                  setActiveMatchLeftId(nextUnmatched ? nextUnmatched.id : null);
                };

                const handleUnlink = (leftId: string) => {
                  if (isLocked) return;
                  const nextPairs = { ...pairs };
                  delete nextPairs[leftId];
                  updateAnswer(currentQuestion.id, {
                    type: 'matching',
                    pairs: nextPairs,
                  });
                  setActiveMatchLeftId(leftId);
                };

                const handleResetAllPairs = () => {
                  if (isLocked) return;
                  updateAnswer(currentQuestion.id, { type: 'matching', pairs: {} });
                  setActiveMatchLeftId(leftItems[0]?.id ?? null);
                };

                return (
                  <div className="space-y-4">
                    {/* Pairing Status & Helper Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/90 bg-slate-50/90 px-4 py-2.5 dark:border-slate-700/80 dark:bg-slate-800/50">
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                        <Link2 className="h-4 w-4 text-[#0080FF] dark:text-sky-400" />
                        <span>
                          {isLocked
                            ? 'نتيجة التوصيل'
                            : 'اضغط على عنصر من العمود (أ) ثم اختر مقابله من العمود (ب)'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-extrabold ${
                            allMatched
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-blue-100/80 text-[#0066CC] dark:bg-sky-500/15 dark:text-sky-300'
                          }`}
                        >
                          {matchedCount} / {leftItems.length}
                        </span>
                        {!isLocked && matchedCount > 0 && (
                          <button
                            type="button"
                            onClick={handleResetAllPairs}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white"
                          >
                            <RotateCcw className="h-3 w-3" />
                            إعادة
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Two-Column Interactive Matching Board */}
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {/* Column A: Prompts */}
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between px-1 text-xs font-extrabold text-slate-500 dark:text-slate-400">
                          <span>العمود (أ) — العناصر</span>
                        </div>
                        {leftItems.map((left, idx) => {
                          const style = MATCH_PAIR_STYLES[idx % MATCH_PAIR_STYLES.length];
                          const selectedRightId = pairs[left.id];
                          const matchedRight = rightItems.find((r) => r.id === selectedRightId);
                          const isFocused = focusedLeftId === left.id;

                          const correctRightId = correctMap?.[left.id];
                          const correctRight = rightItems.find((r) => r.id === correctRightId);
                          const isPairRight =
                            Boolean(correctMap) && selectedRightId === correctRightId;
                          const isPairWrong = Boolean(correctMap) && !isPairRight;

                          const cardBorder = isPairRight
                            ? 'border-emerald-500 bg-emerald-50/75 dark:border-emerald-600 dark:bg-emerald-950/35'
                            : isPairWrong
                              ? 'border-rose-400 bg-rose-50/75 dark:border-rose-600 dark:bg-rose-950/35'
                              : isFocused
                                ? 'border-[#0080FF] bg-blue-50/70 ring-2 ring-[#0080FF]/20 dark:border-sky-400 dark:bg-sky-500/12 dark:ring-sky-400/20'
                                : matchedRight
                                  ? `${style.ring}`
                                  : 'border-slate-200 bg-white hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-sky-500/50';

                          return (
                            <div
                              key={left.id}
                              role="button"
                              tabIndex={isLocked ? -1 : 0}
                              onClick={() => {
                                if (!isLocked) setActiveMatchLeftId(left.id);
                              }}
                              onKeyDown={(e) => {
                                if (!isLocked && (e.key === 'Enter' || e.key === ' ')) {
                                  e.preventDefault();
                                  setActiveMatchLeftId(left.id);
                                }
                              }}
                              className={`rounded-2xl border-2 p-3.5 text-right transition ${
                                isLocked ? 'cursor-default' : 'cursor-pointer'
                              } ${cardBorder}`}
                            >
                              <div className="flex items-start justify-between gap-2.5">
                                <div className="flex items-start gap-2.5">
                                  <span
                                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-black shadow-xs ${
                                      isPairRight
                                        ? 'bg-emerald-600 text-white'
                                        : isPairWrong
                                          ? 'bg-rose-500 text-white'
                                          : style.badge
                                    }`}
                                  >
                                    {idx + 1}
                                  </span>
                                  <span className="text-sm leading-snug font-extrabold text-slate-900 dark:text-white">
                                    {left.text}
                                  </span>
                                </div>

                                {isPairRight && (
                                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                )}
                                {isPairWrong && (
                                  <XCircle className="h-5 w-5 shrink-0 text-rose-500 dark:text-rose-400" />
                                )}
                                {!isLocked && isFocused && !matchedRight && (
                                  <span className="shrink-0 rounded-full bg-[#0080FF] px-2 py-0.5 text-[10px] font-extrabold text-white">
                                    اختر المقابل
                                  </span>
                                )}
                              </div>

                              {/* Connected Pair Pill */}
                              {matchedRight ? (
                                <div className="mt-2.5 flex items-center justify-between gap-2">
                                  <div
                                    className={`inline-flex max-w-full items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-bold ${
                                      isPairRight
                                        ? 'border-emerald-300 bg-emerald-100/80 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-200'
                                        : isPairWrong
                                          ? 'border-rose-300 bg-rose-100/80 text-rose-900 dark:border-rose-700 dark:bg-rose-900/50 dark:text-rose-200'
                                          : style.pill
                                    }`}
                                  >
                                    <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                                    <span className="truncate">{matchedRight.text}</span>
                                  </div>

                                  {!isLocked && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleUnlink(left.id);
                                      }}
                                      title="فك الربط"
                                      aria-label="فك الربط"
                                      className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <div className="mt-2 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                                  {isLocked ? 'لم يتم التوصيل' : 'بانتظار اختيار المقابل...'}
                                </div>
                              )}

                              {/* Show exact right answer if wrong after lock */}
                              {isPairWrong && correctRight && (
                                <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-emerald-100/90 px-2.5 py-1 text-[11px] font-extrabold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                                  <Check className="h-3.5 w-3.5 shrink-0" />
                                  <span>الصحيح: {correctRight.text}</span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Column B: Clickable Target Choices */}
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between px-1 text-xs font-extrabold text-slate-500 dark:text-slate-400">
                          <span>العمود (ب) — الاختيارات المقابلة</span>
                        </div>
                        {rightItems.map((right, rIdx) => {
                          const linkedLeftIdx = leftItems.findIndex(
                            (l) => pairs[l.id] === right.id
                          );
                          const isLinked = linkedLeftIdx !== -1;
                          const linkedStyle = isLinked
                            ? MATCH_PAIR_STYLES[linkedLeftIdx % MATCH_PAIR_STYLES.length]
                            : null;

                          return (
                            <button
                              key={right.id}
                              type="button"
                              disabled={isLocked}
                              onClick={() => handlePickRight(right.id)}
                              className={`touch-target flex w-full items-center justify-between gap-3 rounded-2xl border-2 p-3.5 text-right text-sm font-bold transition disabled:cursor-default ${
                                isLinked && linkedStyle
                                  ? `${linkedStyle.ring} opacity-95`
                                  : !isLocked && focusedLeftId
                                    ? 'cursor-pointer border-slate-200 bg-white hover:-translate-y-0.5 hover:border-[#0080FF] hover:bg-blue-50/50 hover:shadow-xs dark:border-slate-700 dark:bg-slate-900 dark:hover:border-sky-400 dark:hover:bg-sky-500/10'
                                    : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
                              }`}
                            >
                              <div className="flex items-center gap-2.5">
                                <span
                                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-xs font-black ${
                                    isLinked && linkedStyle
                                      ? linkedStyle.badge
                                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                  }`}
                                >
                                  {ARABIC_CHOICE_LETTERS[rIdx] ?? rIdx + 1}
                                </span>
                                <span className="leading-snug text-slate-800 dark:text-slate-100">
                                  {right.text}
                                </span>
                              </div>

                              {isLinked && linkedStyle && (
                                <span
                                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-black ${linkedStyle.badge}`}
                                >
                                  #{linkedLeftIdx + 1}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {instantCheck && !isLocked && (
                      <button
                        type="button"
                        disabled={!allMatched}
                        onClick={() => handleConfirmAndLock(currentQuestion.id)}
                        className="touch-target w-full cursor-pointer rounded-2xl bg-[#0080FF] py-3 font-heading text-sm font-extrabold text-white shadow-xs transition hover:bg-[#0861C5] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {allMatched
                          ? 'تأكيد التوصيل والتحقق الفوري'
                          : `وصّل جميع العناصر أولاً (${matchedCount} من ${leftItems.length})`}
                      </button>
                    )}
                  </div>
                );
              })()}

            {currentQuestion.questionType === 'essay' && (() => {
              const essayText = currentPayload.type === 'essay' ? currentPayload.text : '';
              const essayAttachment =
                currentPayload.type === 'essay' ? currentPayload.attachmentDataUrl : undefined;
              const canInstantAiGrade =
                !isGuest && instantCheck && Boolean(currentQuestion.aiGradingEnabled) && !isLocked;
              const hasEssayContent = Boolean(essayText.trim() || essayAttachment);
              const essayDir: 'rtl' | 'ltr' = essayDirectionByQ[currentQuestion.id] ?? 'rtl';

              return (
                <div className="space-y-3">
                  {currentQuestion.aiGradingEnabled && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-200/90 bg-indigo-50/80 px-3.5 py-2 text-xs font-extrabold text-indigo-900 dark:border-indigo-800/70 dark:bg-indigo-950/35 dark:text-indigo-200">
                      <span className="inline-flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                        <span>
                          {isGuest
                            ? 'سؤال مقالي يدعم التصحيح بالـ AI (سجّل دخولك لتفعيل التصحيح الفوري)'
                            : instantCheck
                              ? 'سؤال مقالي بتصحيح فوري بالـ AI — تقدر تجاوب بالعربي أو بالإنجليزي عادي!'
                              : 'سؤال مقالي يُصحَّح تلقائياً بالـ AI فور التسليم — تقدر تجاوب بالعربي أو بالإنجليزي'}
                        </span>
                      </span>
                      <span className="rounded-full bg-white/80 px-2.5 py-0.5 font-mono text-[11px] font-black text-indigo-700 dark:bg-slate-900/70 dark:text-indigo-300">
                        {currentQuestion.rawPoints} {currentQuestion.rawPoints === 1 ? 'درجة' : 'درجات'}
                      </span>
                    </div>
                  )}

                  {/* Explicit RTL/LTR Direction Switcher so Arabic + English NEVER scramble */}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    <span>
                      تقدر تكتب إجابتك بالعربي أو الإنجليزي (أو الاتنين مع بعض) — اتجاه الكتابة الافتراضي من اليمين لليسار.
                    </span>
                    <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                      <button
                        type="button"
                        onClick={() =>
                          setEssayDirectionByQ((prev) => ({ ...prev, [currentQuestion.id]: 'rtl' }))
                        }
                        className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition ${
                          essayDir === 'rtl'
                            ? 'bg-[#0080FF] text-white'
                            : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        عربي (يمين ← يسار)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEssayDirectionByQ((prev) => ({ ...prev, [currentQuestion.id]: 'ltr' }))
                        }
                        className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition ${
                          essayDir === 'ltr'
                            ? 'bg-[#0080FF] text-white'
                            : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        كود / EN (يسار → يمين)
                      </button>
                    </div>
                  </div>

                  <textarea
                    rows={6}
                    dir={essayDir}
                    value={essayText}
                    onChange={(e) =>
                      updateAnswer(currentQuestion.id, {
                        type: 'essay',
                        text: e.target.value,
                        attachmentDataUrl: essayAttachment,
                        attachmentName:
                          currentPayload.type === 'essay' ? currentPayload.attachmentName : undefined,
                      })
                    }
                    placeholder={
                      isGuest
                        ? 'إجابة تدريبية فقط، لا تُرسل للتصحيح.'
                        : canInstantAiGrade
                          ? 'ممكن تجاوب بالعربي أو الإنجليزي (أو كود SQL) — اكتب إجابتك هنا ثم اضغط «صحّح إجابتي بالـ AI الآن».'
                          : currentQuestion.aiGradingEnabled
                            ? 'ممكن تجاوب بالعربي أو الإنجليزي — اكتب إجابتك المقالية هنا وسيتم تصحيحها تلقائياً بالـ AI.'
                            : 'ممكن تجاوب بالعربي أو الإنجليزي — اكتب إجابتك المقالية هنا ليصححها المدرّس بعد التسليم.'
                    }
                    className={`w-full rounded-2xl border-2 border-slate-200 bg-white p-4 text-sm leading-relaxed focus:border-[#0080FF] focus:outline-none disabled:bg-slate-50 disabled:text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:disabled:bg-slate-900/60 ${
                      essayDir === 'ltr' ? 'text-left font-mono text-[13px]' : 'text-right'
                    }`}
                    style={{ unicodeBidi: 'embed' }}
                  />

                  {!isGuest && !isLocked && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-dashed border-slate-300 p-3 dark:border-slate-700">
                      <div className="text-xs text-slate-500">
                        إرفاق صورة للحل (PNG/JPG/WebP حتى 3MB — يُمنع SVG)
                      </div>
                      <label className="touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-blue-50 px-3.5 py-2 text-xs font-extrabold text-[#0080FF] hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-300">
                        <Upload className="h-4 w-4" />
                        {uploading ? 'جارٍ رفع الصورة…' : 'رفع صورة'}
                        <input
                          type="file"
                          disabled={uploading}
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleEssayImageUpload(currentQuestion.id, f);
                          }}
                        />
                      </label>
                    </div>
                  )}
                  {uploadError && <p className="text-xs font-bold text-rose-600">{uploadError}</p>}
                  {essayAttachment && (
                    <div className="rounded-2xl border border-slate-200 p-2 dark:border-slate-700">
                      <div className="mb-1 text-xs font-bold text-emerald-700">
                        تم إرفاق: {currentPayload.type === 'essay' ? currentPayload.attachmentName : ''}
                      </div>
                      <ProtectedImage
                        src={essayAttachment}
                        alt="مرفق إجابة المقالي"
                        className="max-h-48 rounded-xl object-contain"
                      />
                    </div>
                  )}

                  {canInstantAiGrade && (
                    <button
                      type="button"
                      disabled={!hasEssayContent || checking || uploading || busy}
                      onClick={() => void handleConfirmAndLock(currentQuestion.id)}
                      className="touch-target inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-[#0080FF] to-indigo-600 px-5 py-3 font-heading text-sm font-extrabold text-white shadow-sm transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Sparkles className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} />
                      <span>
                        {checking
                          ? 'جارٍ تصحيح إجابتك بالذكاء الاصطناعي…'
                          : 'صحّح إجابتي بالـ AI الآن'}
                      </span>
                    </button>
                  )}
                </div>
              );
            })()}
            {currentQuestion.questionType === 'coding' && (() => {
              const codeVal = currentPayload.type === 'coding' ? currentPayload.code : '';
              const hasWrittenCode = codeVal.trim().length > 0;
              const codingRevealed = Boolean(feedback) && !hiddenCodingSolutions[currentQuestion.id];
              const modelSql =
                typeof feedback?.correctAnswer === 'string' ? feedback.correctAnswer.trim() : '';

              return (
                <div className="space-y-4">
                  <SqlCodeEditor
                    value={codeVal}
                    onChange={(nextCode) =>
                      updateAnswer(currentQuestion.id, { type: 'coding', code: nextCode })
                    }
                    language={currentQuestion.codeLanguage ?? 'sql'}
                    schemaHint={`${currentQuestion.prompt}\n${currentQuestion.codeSnippet ?? ''}`}
                    disabled={busy}
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    {!feedback ? (
                      <button
                        type="button"
                        disabled={busy || checking}
                        onClick={() => void handleConfirmAndLock(currentQuestion.id)}
                        className="touch-target inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0080FF] px-5 py-3 font-heading text-sm font-extrabold text-white shadow-sm transition hover:bg-[#0861C5] disabled:opacity-50"
                      >
                        <Eye className="h-4 w-4" />
                        <span>
                          {checking
                            ? 'جاري تجهيز الحل النموذجي...'
                            : hasWrittenCode
                              ? 'خلصت — أظهر الحل النموذجي'
                              : 'إظهار الحل النموذجي'}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setHiddenCodingSolutions((prev) => ({
                            ...prev,
                            [currentQuestion.id]: !prev[currentQuestion.id],
                          }))
                        }
                        className="touch-target inline-flex cursor-pointer items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-extrabold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        {codingRevealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        <span>{codingRevealed ? 'إخفاء الحل النموذجي' : 'إظهار الحل النموذجي'}</span>
                      </button>
                    )}

                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-[11px] font-extrabold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                      <Code2 className="h-3.5 w-3.5" />
                      <span>بدون درجات • المحرر يظل مفتوحاً للتعديل</span>
                    </span>
                  </div>

                  {codingRevealed && (
                    <div className="space-y-3 rounded-2xl border border-emerald-300/80 bg-emerald-50/70 p-4 dark:border-emerald-700/70 dark:bg-emerald-950/25">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-sm font-black text-emerald-900 dark:text-emerald-200">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          <span>الحل النموذجي (Model Solution)</span>
                        </span>
                        {modelSql && (
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(modelSql);
                              setCopiedCodingId(currentQuestion.id);
                              window.setTimeout(() => setCopiedCodingId(null), 1600);
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-extrabold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-300"
                          >
                            <Copy className="h-3 w-3" />
                            <span>{copiedCodingId === currentQuestion.id ? 'تم النسخ ✓' : 'نسخ الحل'}</span>
                          </button>
                        )}
                      </div>

                      {modelSql && (
                        <pre
                          dir="ltr"
                          className="overflow-x-auto rounded-xl border border-slate-700 bg-[#0D1526] p-4 text-left font-mono text-xs leading-relaxed text-emerald-200 sm:text-[13px]"
                        >
                          <code>{modelSql}</code>
                        </pre>
                      )}

                      {feedback?.explanation?.trim() && (
                        <div className="overflow-hidden rounded-xl border border-amber-300/80 bg-amber-50/90 dark:border-amber-800/70 dark:bg-amber-950/30">
                          <div className="flex items-center gap-2 border-b border-amber-200/80 bg-amber-100/60 px-3.5 py-2 text-xs font-black text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-200">
                            <FileText className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
                            <span>شرح الحل من المحاضرة</span>
                          </div>
                          <div
                            dir={getTextDirection(feedback.explanation)}
                            className="whitespace-pre-line p-3.5 text-sm leading-relaxed font-medium text-amber-950 dark:text-amber-100"
                          >
                            <RichMathText text={feedback.explanation} />
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
          </fieldset>

          {checking && currentQuestion.questionType !== 'coding' && (
            <p role="status" className="mt-4 text-sm font-bold text-[#0080FF] dark:text-sky-400">
              {currentQuestion.questionType === 'essay'
                ? 'جارٍ تقييم إجابتك المقالية بالذكاء الاصطناعي…'
                : 'جارٍ تثبيت الإجابة…'}
            </p>
          )}
          {checkError && !isLocked && (
            <p role="alert" className="mt-4 text-sm text-rose-600">
              {checkError}{' '}
              <button type="button" disabled={busy} className="font-bold underline"
                onClick={() => void handleConfirmAndLock(currentQuestion.id)}>أعد التحقق</button>
            </p>
          )}
          {!isLocked && !checking && currentQuestion.questionType !== 'essay' && currentQuestion.questionType !== 'coding' && (
            <p className="mt-3 text-[11px] font-bold text-slate-500 dark:text-slate-400">
              {!instantCheck ? 'يمكنك تعديل الإجابة حتى التسليم.'
                : ['single_choice', 'true_false'].includes(currentQuestion.questionType)
                  ? 'يتم التحقق من الإجابة وتثبيتها فور اختيارها.'
                  : 'يمكنك تعديل الإجابة حتى تضغط على زر التأكيد.'}
            </p>
          )}

          {/* Instant Feedback Block (Objective + Live AI Essay Grading!) */}
          {isLocked && feedback && (() => {
            const isEssayAi = currentQuestion.questionType === 'essay';
            const essayScore =
              typeof feedback.score === 'number'
                ? feedback.score
                : typeof currentServerAnswer?.manualRawScore === 'number'
                  ? currentServerAnswer.manualRawScore
                  : null;
            const essayMax =
              typeof feedback.maxPoints === 'number'
                ? feedback.maxPoints
                : currentQuestion.rawPoints;
            const isEssayPartial =
              isEssayAi && essayScore !== null && essayScore > 0 && essayScore < essayMax;
            const aiFeedbackText =
              feedback.aiFeedback?.trim() || currentServerAnswer?.graderFeedback?.trim() || '';
            const essayModelAnswer =
              isEssayAi && typeof feedback.correctAnswer === 'string'
                ? feedback.correctAnswer.trim()
                : '';
            const isModelSql =
              /^(CREATE|SELECT|ALTER|INSERT|UPDATE|DELETE|WITH|DROP)\b/i.test(essayModelAnswer);

            return (
              <div className="mt-4 space-y-2.5">
                {/* Green Correct / Amber Partial / Red Wrong Banner */}
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-sm font-extrabold ${
                    feedback.isCorrect
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200'
                      : isEssayPartial
                        ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200'
                        : 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-200'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    {feedback.isCorrect ? (
                      <>
                        <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                        <span>إجابة صحيحة! أحسنت</span>
                      </>
                    ) : isEssayPartial ? (
                      <>
                        <Sparkles className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                        <span>إجابة صحيحة جزئياً — أحسنت المحاولة</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="h-5 w-5 text-rose-500" />
                        <span>إجابة خاطئة</span>
                      </>
                    )}
                  </span>

                  {isEssayAi && essayScore !== null && (
                    <span className="rounded-full bg-white/90 px-3 py-1 font-mono text-xs font-black text-slate-900 shadow-xs dark:bg-slate-900/80 dark:text-white">
                      الدرجة: {essayScore} / {essayMax}
                    </span>
                  )}
                </div>

                {/* Live AI Essay Feedback Card */}
                {isEssayAi && aiFeedbackText && (
                  <div className="overflow-hidden rounded-2xl border border-indigo-200 bg-indigo-50/85 dark:border-indigo-800/70 dark:bg-indigo-950/35">
                    <div className="flex items-center gap-2 border-b border-indigo-200/80 bg-indigo-100/60 px-4 py-2 text-xs font-black text-indigo-950 dark:border-indigo-800/60 dark:bg-indigo-950/60 dark:text-indigo-200">
                      <Sparkles className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                      <span>تقييم وملاحظات الـ AI</span>
                    </div>
                    <div
                      dir={getTextDirection(aiFeedbackText)}
                      className="whitespace-pre-line p-4 text-sm leading-relaxed font-semibold text-indigo-950 dark:text-indigo-100"
                    >
                      <RichMathText text={aiFeedbackText} />
                    </div>
                  </div>
                )}

                {/* Essay Model Solution Card */}
                {isEssayAi && essayModelAnswer && (
                  <div className="overflow-hidden rounded-2xl border border-emerald-300/80 bg-emerald-50/75 dark:border-emerald-700/70 dark:bg-emerald-950/25">
                    <div className="flex items-center justify-between gap-2 border-b border-emerald-200/80 bg-emerald-100/60 px-4 py-2 text-xs font-black text-emerald-950 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-200">
                      <span className="inline-flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>الحل النموذجي (Model Answer)</span>
                      </span>
                      {isModelSql && (
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(essayModelAnswer);
                            setCopiedCodingId(currentQuestion.id);
                            window.setTimeout(() => setCopiedCodingId(null), 1600);
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-300"
                        >
                          <Copy className="h-3 w-3" />
                          <span>{copiedCodingId === currentQuestion.id ? 'تم النسخ ✓' : 'نسخ'}</span>
                        </button>
                      )}
                    </div>
                    <div className="p-3.5">
                      {isModelSql ? (
                        <pre
                          dir="ltr"
                          className="overflow-x-auto rounded-xl border border-slate-700 bg-[#0D1526] p-3.5 text-left font-mono text-xs leading-relaxed text-emerald-200 sm:text-[13px]"
                        >
                          <code>{essayModelAnswer}</code>
                        </pre>
                      ) : (
                        <div
                          dir={getTextDirection(essayModelAnswer)}
                          className="whitespace-pre-line text-sm leading-relaxed font-semibold text-emerald-950 dark:text-emerald-100"
                        >
                          <RichMathText text={essayModelAnswer} />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Warm Amber "شرح التصحيح" Card (Stored OR On-Demand AI Bilingual Explanation) */}
                {(() => {
                  const activeExplanation =
                    feedback.explanation?.trim() || aiExplanations[currentQuestion.id]?.trim() || '';
                  if (activeExplanation) {
                    return (
                      <div className="overflow-hidden rounded-2xl border border-amber-300/80 bg-amber-50/80 dark:border-amber-800/70 dark:bg-amber-950/25">
                        <div className="flex items-center justify-between gap-2 border-b border-amber-200/80 bg-amber-100/60 px-4 py-2.5 text-xs font-black text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-200">
                          <span className="inline-flex items-center gap-2">
                            <FileText className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                            <span>شرح التصحيح</span>
                          </span>
                          {!feedback.explanation?.trim() && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-200/80 px-2 py-0.5 text-[10px] font-extrabold text-amber-900 dark:bg-amber-900/60 dark:text-amber-200">
                              <Sparkles className="h-3 w-3" />
                              <span>شرح ذكي</span>
                            </span>
                          )}
                        </div>
                        <div className="space-y-3 p-4 text-sm leading-relaxed font-medium text-amber-950 dark:text-amber-100">
                          <div
                            dir={getTextDirection(translatedExplanations[currentQuestion.id] ?? activeExplanation)}
                            className="whitespace-pre-line"
                          >
                            <RichMathText
                              text={translatedExplanations[currentQuestion.id] ?? activeExplanation}
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleTranslateExplanation(currentQuestion.id, activeExplanation)
                            }
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-emerald-400/70 bg-white px-3.5 py-1.5 text-xs font-extrabold text-emerald-700 transition hover:bg-emerald-50 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-300"
                          >
                            <Languages className="h-3.5 w-3.5" />
                            <span>
                              {translatingTarget === `exp_${currentQuestion.id}`
                                ? 'جاري الترجمة...'
                                : translatedExplanations[currentQuestion.id]
                                  ? 'عرض النص الأصلي'
                                  : 'ترجمة التصحيح'}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  }
                  if (!isGuest && activeAttempt) {
                    return (
                      <div className="space-y-1.5">
                        <button
                          type="button"
                          disabled={aiExplainLoading === currentQuestion.id}
                          onClick={() => void handleRequestAiExplanation(currentQuestion.id)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50/90 px-3.5 py-2 text-xs font-extrabold text-amber-900 transition hover:bg-amber-100 disabled:opacity-60 dark:border-amber-700/80 dark:bg-amber-950/35 dark:text-amber-200 dark:hover:bg-amber-950/60"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                          <span>
                            {aiExplainLoading === currentQuestion.id
                              ? 'جاري تحضير شرح التصحيح...'
                              : 'اشرحلي التصحيح بالـ AI'}
                          </span>
                        </button>
                        {aiExplainError[currentQuestion.id] && (
                          <p className="text-xs font-bold text-rose-600 dark:text-rose-400">
                            {aiExplainError[currentQuestion.id]}
                          </p>
                        )}
                      </div>
                    );
                  }
                  return null;
                })()}

                {/* Correct Answer Pill (when wrong on objective questions) */}
                {!isEssayAi && !feedback.isCorrect && correctAnswerDisplay && (
                  <div className="flex items-center gap-2 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm font-extrabold text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-[#0080FF]" />
                    <span className="min-w-0 flex-1">
                      الإجابة الصحيحة: <RichMathText text={correctAnswerDisplay} />
                    </span>
                  </div>
                )}
              </div>
            );
          })()}

          {/* End-of-Chapter Notice when solving a filtered chapter */}
          {isLastInSelectedChapter && currentUnitStats && (
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/85 px-3.5 py-2.5 text-xs font-extrabold text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/35 dark:text-emerald-200">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  وصلت لآخر سؤال في <strong>{selectedUnit}</strong> — أجبت على{' '}
                  <span className="font-mono">
                    {currentUnitStats.answered}/{currentUnitStats.total}
                  </span>
                </span>
              </div>
              {nextUnitAfterSelected ? (
                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  جاهز تدخل على {nextUnitAfterSelected}؟
                </span>
              ) : (
                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  ده آخر شابتر في الامتحان!
                </span>
              )}
            </div>
          )}

          {/* Bottom Navigation inside Centered Card (Scoped to Selected Chapter OR Full Exam with Boundary Labels) */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
            <button
              type="button"
              disabled={scopedPos === 0}
              onClick={() => {
                if (scopedPos > 0) goToQuestion(scopedIndices[scopedPos - 1]);
              }}
              className="touch-target inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-bold text-slate-700 disabled:cursor-not-allowed disabled:opacity-40 sm:px-5 sm:text-sm dark:border-slate-700 dark:text-slate-200"
            >
              <ChevronRight className="h-4 w-4" />
              السابق
            </button>

            {scopedPos < scopedIndices.length - 1 ? (
              <button
                type="button"
                onClick={() => goToQuestion(scopedIndices[scopedPos + 1])}
                className="touch-target inline-flex min-w-0 max-w-[70%] cursor-pointer items-center gap-1.5 rounded-xl bg-[#10B981] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#059669] sm:max-w-none sm:px-6 sm:text-sm"
              >
                <span className="truncate">
                {(() => {
                  const nextQ = orderedQuestions[scopedIndices[scopedPos + 1]];
                  const nextTag = nextQ?.unitTag?.trim();
                  const curTag = currentQuestion.unitTag?.trim();
                  if (selectedUnit === 'ALL' && nextTag && nextTag !== curTag) {
                    if (
                      unitReviewMap.has(nextTag.toLowerCase()) &&
                      !seenUnitReviews[nextTag.toLowerCase()]
                    ) {
                      return `التالي: مراجعة ${nextTag}`;
                    }
                    return `التالي: بداية ${nextTag}`;
                  }
                  return 'التالي';
                })()}
                </span>
                <ChevronLeft className="h-4 w-4 shrink-0" />
              </button>
            ) : selectedUnit !== 'ALL' && nextUnitAfterSelected ? (
              <button
                type="button"
                onClick={() => handleUnitSelect(nextUnitAfterSelected)}
                className="touch-target inline-flex min-w-0 max-w-[72%] cursor-pointer items-center gap-1.5 rounded-xl bg-[#0080FF] px-4 py-2.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#0861C5] sm:max-w-none sm:px-5 sm:text-sm"
              >
                <span className="truncate">انتقل إلى {nextUnitAfterSelected}</span>
                <ChevronLeft className="h-4 w-4 shrink-0" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setConfirmSubmitOpen(true);
                }}
                className="touch-target inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-[#10B981] px-5 py-2.5 text-xs font-extrabold text-white hover:bg-[#059669] sm:px-6 sm:text-sm"
              >
                إنهاء وتسليم
              </button>
            )}
          </div>
        </div>
        )}
      </div>

      {/* Smooth Bottom-Up Question Map Sheet (Matches Reference — Rises from Bottom on Desktop & Mobile) */}
      {questionMapOpen && (() => {
        const hasAnyWrong = orderedQuestions.some(
          (q) => activeAttempt?.answers[q.id]?.instantFeedback?.isCorrect === false
        );
        return (
          <ModalLayer onDismiss={() => setQuestionMapOpen(false)}
            dir="rtl"
            aria-labelledby="question-map-title"
            onClick={() => setQuestionMapOpen(false)}
            className="qmap-backdrop z-50 flex items-end justify-center bg-slate-950/55 sm:px-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="qmap-sheet flex max-h-[82dvh] min-h-[340px] w-full flex-col overflow-hidden rounded-t-[24px] border border-b-0 border-slate-200/90 bg-white text-slate-900 shadow-[0_-16px_48px_-12px_rgba(15,23,42,0.28)] sm:max-w-[680px] sm:min-h-[380px] dark:border-slate-800 dark:bg-[#0E1627] dark:text-white dark:shadow-[0_-20px_56px_-12px_rgba(0,0,0,0.65)]"
            >
              {/* Subtle Top Handle Pill (Mobile) */}
              <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
                <div className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
              </div>

              {/* Pinned Header + Progress Bar */}
              <div className="shrink-0 px-5 pt-4 pb-4 sm:px-7 sm:pt-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3
                      id="question-map-title"
                      className="font-heading text-lg font-black text-slate-900 sm:text-xl dark:text-white"
                    >
                      خريطة الأسئلة
                    </h3>
                    <p className="mt-0.5 text-xs font-medium text-slate-500 sm:text-sm dark:text-slate-400">
                      تمت الإجابة على {answeredCount} من {orderedQuestions.length}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setQuestionMapOpen(false)}
                    aria-label="إغلاق خريطة الأسئلة"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border-2 border-slate-700/80 bg-white text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 dark:border-slate-500 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
                  >
                    <X className="h-4 w-4" strokeWidth={2.5} />
                  </button>
                </div>

                {/* Full-width Slim Progress Bar */}
                <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-[#009975] transition-all duration-300 dark:bg-emerald-500"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {/* Smooth Scrollable Question Number Grid (Grouped by Chapter when multiple chapters exist) */}
              <div data-scroll-lock-allow className="modal-scroll tickets-scroll space-y-4 border-t border-slate-100 px-5 py-4 sm:px-7 sm:py-5 dark:border-slate-800/90">
                {(() => {
                  const renderTile = (q: (typeof orderedQuestions)[number], idx: number) => {
                    const isCurrent = idx === currentIndex;
                    const ansObj = activeAttempt?.answers[q.id];
                    const fb = ansObj?.instantFeedback;
                    const hasAns = isQuestionAnswered(localAnswers[q.id]?.payload);
                    const isWrong = fb?.isCorrect === false;
                    const showCheck = !isCurrent && (fb?.isCorrect || (hasAns && !isWrong));

                    const tileCls = isCurrent
                      ? 'border-[#009975] bg-[#009975] text-white shadow-sm shadow-emerald-700/20 dark:border-emerald-500 dark:bg-emerald-500 dark:text-slate-950'
                      : isWrong
                        ? 'border-rose-200 bg-rose-50/90 text-rose-700 hover:bg-rose-100/80 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300'
                        : showCheck
                          ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857] hover:bg-[#D1FAE5] dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300'
                          : 'border-slate-200/90 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700/85 dark:bg-[#131E33] dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-[#1A2844]';

                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => {
                          if (selectedUnit !== 'ALL' && q.unitTag && q.unitTag !== selectedUnit) {
                            setSelectedUnit(q.unitTag);
                          }
                          goToQuestion(idx);
                        }}
                        aria-label={`السؤال ${idx + 1}`}
                        aria-current={isCurrent ? 'step' : undefined}
                        className={`flex aspect-square min-h-[48px] cursor-pointer items-center justify-center gap-0.5 rounded-2xl border font-mono text-sm font-bold transition-all duration-150 active:scale-95 ${tileCls}`}
                      >
                        {showCheck && <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} />}
                        {!isCurrent && isWrong && (
                          <X className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} />
                        )}
                        <span>{idx + 1}</span>
                      </button>
                    );
                  };

                  if (unitTags.length <= 1) {
                    return (
                      <div className="grid grid-cols-5 gap-2.5 sm:grid-cols-8 sm:gap-2.5">
                        {orderedQuestions.map((q, idx) => renderTile(q, idx))}
                      </div>
                    );
                  }

                  const sections: Array<{ tag: string; items: Array<{ q: (typeof orderedQuestions)[number]; idx: number }> }> = [];
                  orderedQuestions.forEach((q, idx) => {
                    const tag = q.unitTag?.trim() || 'عام';
                    const last = sections[sections.length - 1];
                    if (!last || last.tag !== tag) {
                      sections.push({ tag, items: [{ q, idx }] });
                    } else {
                      last.items.push({ q, idx });
                    }
                  });

                  return sections.map((sec, sIdx) => {
                    const secStat = unitProgressMap.get(sec.tag);
                    const secDone = Boolean(secStat && secStat.total > 0 && secStat.answered >= secStat.total);
                    return (
                      <div key={`${sec.tag}-${sIdx}`} className="space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs font-black">
                          <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                            <span className="inline-block h-3 w-1 rounded-full bg-[#0080FF]" />
                            {sec.tag}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-extrabold ${
                              secDone
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                            }`}
                          >
                            {secStat ? `${secStat.answered}/${secStat.total}` : sec.items.length}
                          </span>
                        </div>
                        <div className="grid grid-cols-5 gap-2.5 sm:grid-cols-8 sm:gap-2.5">
                          {sec.items.map(({ q, idx }) => renderTile(q, idx))}
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>

              {/* Pinned Clean Legend Footer */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-white px-5 py-3.5 text-xs font-semibold text-slate-500 sm:px-7 dark:border-slate-800/90 dark:bg-[#0B1220] dark:text-slate-400">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3.5 w-3.5 rounded-[5px] bg-[#009975] dark:bg-emerald-500" />
                    <span>الحالي</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3.5 w-3.5 rounded-[5px] border border-[#A7F3D0] bg-[#ECFDF5] dark:border-emerald-500/40 dark:bg-emerald-500/20" />
                    <span>تمت الإجابة</span>
                  </span>
                  {hasAnyWrong && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-3.5 w-3.5 rounded-[5px] border border-rose-200 bg-rose-50 dark:border-rose-500/40 dark:bg-rose-500/20" />
                      <span>خطأ</span>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full border border-slate-300 bg-white text-[9px] leading-none text-slate-400 dark:border-slate-600 dark:bg-[#131E33]">
                      −
                    </span>
                    <span>فارغ</span>
                  </span>
                </div>

                <span className="text-[11px] font-bold text-slate-400">
                  المتبقي: {orderedQuestions.length - answeredCount}
                </span>
              </div>
            </div>
          </ModalLayer>
        );
      })()}

      {/* Confirm Submit Modal */}
      {typeof document === 'undefined' ? submitPanel : submitPanel && (
        <ModalLayer
          onDismiss={() => { if (!isSubmitting) setConfirmSubmitOpen(false); }}
          className="z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4"
        >
          {submitPanel}
        </ModalLayer>
      )}
    </div>
  );
};
