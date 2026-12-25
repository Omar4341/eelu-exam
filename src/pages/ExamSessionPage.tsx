import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudOff,
  FileText,
  Flag,
  Languages,
  Layers,
  LayoutGrid,
  Link2,
  Lock,
  RotateCcw,
  Save,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { AcademicBackdrop } from '../components/AcademicBackdrop';
import { MathBlock } from '../components/MathBlock';
import { ProtectedImage } from '../components/ProtectedImage';
import { useApp } from '../context/AppContext';
import { defaultEmptyPayload, isAllowedImageUpload } from '../lib/grading';
import { isSupabaseConfigured } from '../lib/supabase';
import { translateText } from '../lib/translate';
import { fileService } from '../services/fileService';
import type { AnswerPayload, Attempt, QuestionType } from '../types/domain';

type SyncState = 'saved' | 'syncing' | 'offline_local' | 'error';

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
};

export function isQuestionAnswered(a: AnswerPayload | undefined): boolean {
  if (!a) return false;
  switch (a.type) {
    case 'single_choice':
      return a.optionId !== null;
    case 'multiple_choice':
      return a.optionIds.length > 0;
    case 'true_false':
      return a.value !== null;
    case 'fill_blank':
      return a.text.trim().length > 0;
    case 'matching':
      return Object.values(a.pairs).some((v) => Boolean(v));
    case 'essay':
      return a.text.trim().length > 0 || Boolean(a.attachmentDataUrl);
  }
}

export const ExamSessionPage: React.FC = () => {
  const { examId } = useParams<{ examId: string }>();
  const navigate = useNavigate();
  const {
    currentUser,
    isGuest,
    exams,
    attempts,
    getQuestionsForExam,
    startOrResumeAttempt,
    saveAttemptAnswers,
    lockAndCheckAnswer,
    submitAttempt,
  } = useApp();

  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedUnit, setSelectedUnit] = useState<string>('ALL');
  const [localAnswers, setLocalAnswers] = useState<
    Record<string, { payload: AnswerPayload; clientSeq: number }>
  >({});
  const [syncState, setSyncState] = useState<SyncState>('saved');
  const [lastSavedTime, setLastSavedTime] = useState<string>(() =>
    new Date().toLocaleTimeString('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  );
  const [justSavedFeedback, setJustSavedFeedback] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [questionMapOpen, setQuestionMapOpen] = useState(false);

  // Lock page scroll & allow Esc when Question Map is open
  useEffect(() => {
    if (!questionMapOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQuestionMapOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [questionMapOpen]);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeMatchLeftId, setActiveMatchLeftId] = useState<string | null>(null);

  // Translation state for question prompt & instant explanation
  const [translatedPrompts, setTranslatedPrompts] = useState<Record<string, string>>({});
  const [translatedExplanations, setTranslatedExplanations] = useState<Record<string, string>>({});
  const [translatingTarget, setTranslatingTarget] = useState<string | null>(null);

  const seqRef = useRef<number>(1);
  const dirtyRef = useRef<boolean>(false);
  const latestAnswersRef = useRef<Record<string, { payload: AnswerPayload; clientSeq: number }>>({});

  const exam = exams.find((e) => e.id === examId);
  const questions = useMemo(
    () => (examId ? getQuestionsForExam(examId) : []),
    [examId, getQuestionsForExam]
  );

  // Start or resume attempt on mount (StrictMode-safe)
  useEffect(() => {
    if (!examId) return;
    const res = startOrResumeAttempt(examId);
    if (res.error) {
      setInitError(res.error);
      return;
    }
    if (res.attempt) {
      setAttemptId(res.attempt.id);
      const localKey = `etqan_draft_${res.attempt.id}`;
      const idxKey = `etqan_idx_${res.attempt.id}`;
      const hydrated: Record<string, { payload: AnswerPayload; clientSeq: number }> = {};

      for (const [qId, ans] of Object.entries(res.attempt.answers)) {
        hydrated[qId] = { payload: ans.payload, clientSeq: ans.clientSeq };
        seqRef.current = Math.max(seqRef.current, ans.clientSeq + 1);
      }

      if (!isGuest) {
        try {
          const rawDraft = localStorage.getItem(localKey);
          if (rawDraft) {
            const parsed = JSON.parse(rawDraft) as Record<
              string,
              { payload: AnswerPayload; clientSeq: number }
            >;
            for (const [qId, item] of Object.entries(parsed)) {
              // Respect locked answers from server attempt first!
              if (res.attempt.answers[qId]?.locked) continue;
              if (!hydrated[qId] || item.clientSeq > hydrated[qId].clientSeq) {
                hydrated[qId] = item;
                seqRef.current = Math.max(seqRef.current, item.clientSeq + 1);
                dirtyRef.current = true;
              }
            }
          }
          const savedIdx = Number(localStorage.getItem(idxKey));
          if (!Number.isNaN(savedIdx) && savedIdx >= 0 && savedIdx < res.attempt.questionOrder.length) {
            setCurrentIndex(savedIdx);
          }
        } catch {
          // Ignore storage read errors
        }
      }
      latestAnswersRef.current = hydrated;
      setLocalAnswers(hydrated);
    }
  }, [examId, startOrResumeAttempt, isGuest]);

  const activeAttempt: Attempt | undefined = useMemo(
    () => attempts.find((a) => a.id === attemptId),
    [attempts, attemptId]
  );

  const orderedQuestions = useMemo(() => {
    if (!activeAttempt) return questions;
    return activeAttempt.questionOrder
      .map((id) => questions.find((q) => q.id === id))
      .filter((q): q is NonNullable<typeof q> => Boolean(q));
  }, [activeAttempt, questions]);

  const unitTags = useMemo(() => {
    const tags = new Set<string>();
    orderedQuestions.forEach((q) => {
      if (q.unitTag) tags.add(q.unitTag);
    });
    return Array.from(tags);
  }, [orderedQuestions]);

  const currentQuestion = orderedQuestions[currentIndex];

  const syncNow = useCallback(
    (force = false) => {
      if (!attemptId) return;
      if (!navigator.onLine) {
        setSyncState('offline_local');
        return;
      }
      if (!dirtyRef.current && !force) return;
      setSyncState('syncing');
      const res = saveAttemptAnswers(attemptId, latestAnswersRef.current);
      if (res.ok) {
        dirtyRef.current = false;
        setSyncState('saved');
        setLastSavedTime(
          new Date().toLocaleTimeString('ar-EG', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        );
      } else {
        setSyncState('error');
      }
    },
    [attemptId, saveAttemptAnswers]
  );

  useEffect(() => {
    const id = window.setInterval(() => syncNow(), 12000);
    return () => window.clearInterval(id);
  }, [syncNow]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') syncNow();
    };
    const handleOnline = () => syncNow();
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
    };
  }, [syncNow]);

  const handleSubmit = useCallback(() => {
    if (!attemptId || isSubmitting) return;
    setIsSubmitting(true);
    const res = submitAttempt(attemptId, latestAnswersRef.current);
    if (res.attempt) {
      localStorage.removeItem(`etqan_draft_${attemptId}`);
      localStorage.removeItem(`etqan_idx_${attemptId}`);
      navigate(`/results/${res.attempt.id}`, { replace: true });
    } else {
      setIsSubmitting(false);
    }
  }, [attemptId, isSubmitting, navigate, submitAttempt]);

  useEffect(() => {
    if (!activeAttempt?.endsAt || activeAttempt.status !== 'in_progress') {
      setRemainingSeconds(null);
      return;
    }
    const updateTimer = () => {
      const diff = Math.max(
        0,
        Math.floor((new Date(activeAttempt.endsAt!).getTime() - Date.now()) / 1000)
      );
      setRemainingSeconds(diff);
      if (diff === 0) handleSubmit();
    };
    updateTimer();
    const timer = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(timer);
  }, [activeAttempt?.endsAt, activeAttempt?.status, handleSubmit]);

  const isQuestionLocked = (questionId: string): boolean => {
    return Boolean(activeAttempt?.answers[questionId]?.locked);
  };

  const updateAnswer = (questionId: string, payload: AnswerPayload, instantLock = false) => {
    // STRICT LOCK ENFORCEMENT: Once a question is answered & locked, NEVER allow changing it!
    if (isQuestionLocked(questionId)) return;

    const nextSeq = seqRef.current++;
    setUploadError(null);
    const next = { ...latestAnswersRef.current, [questionId]: { payload, clientSeq: nextSeq } };
    latestAnswersRef.current = next;
    setLocalAnswers(next);

    if (attemptId) {
      try {
        localStorage.setItem(`etqan_draft_${attemptId}`, JSON.stringify(next));
      } catch {
        // Ignore quota error
      }
    }

    if (instantLock && attemptId) {
      const res = lockAndCheckAnswer(attemptId, questionId, payload, nextSeq);
      if (res.ok) {
        dirtyRef.current = false;
        setSyncState('saved');
        setLastSavedTime(
          new Date().toLocaleTimeString('ar-EG', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        );
      }
      return;
    }

    dirtyRef.current = true;
    setSyncState(!navigator.onLine ? 'offline_local' : 'syncing');
  };

  const handleConfirmAndLock = (questionId: string) => {
    if (!attemptId || isQuestionLocked(questionId)) return;
    const item = latestAnswersRef.current[questionId];
    if (!item || !isQuestionAnswered(item.payload)) return;
    const res = lockAndCheckAnswer(attemptId, questionId, item.payload, item.clientSeq);
    if (res.ok) {
      dirtyRef.current = false;
      setSyncState('saved');
      setLastSavedTime(
        new Date().toLocaleTimeString('ar-EG', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    }
  };

  const goToQuestion = (idx: number) => {
    syncNow();
    setCurrentIndex(idx);
    setQuestionMapOpen(false);
    if (attemptId) {
      try {
        localStorage.setItem(`etqan_idx_${attemptId}`, String(idx));
      } catch {
        // Ignore
      }
    }
  };

  const handleUnitSelect = (unit: string) => {
    setSelectedUnit(unit);
    if (unit === 'ALL') return;
    const firstMatchIdx = orderedQuestions.findIndex((q) => q.unitTag === unit);
    if (firstMatchIdx >= 0) goToQuestion(firstMatchIdx);
  };

  const handleManualSave = () => {
    if (attemptId) {
      try {
        localStorage.setItem(`etqan_draft_${attemptId}`, JSON.stringify(latestAnswersRef.current));
        localStorage.setItem(`etqan_idx_${attemptId}`, String(currentIndex));
      } catch {
        // Ignore
      }
    }
    syncNow(true);
    setJustSavedFeedback(true);
    window.setTimeout(() => setJustSavedFeedback(false), 2200);
  };

  const handleSaveAndExit = () => {
    syncNow(true);
    if (attemptId) {
      try {
        localStorage.setItem(`etqan_idx_${attemptId}`, String(currentIndex));
      } catch {
        // Ignore
      }
    }
    navigate('/');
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

  const handleEssayImageUpload = async (questionId: string, file: File) => {
    const check = isAllowedImageUpload(file);
    if (!check.ok) {
      setUploadError(check.reason ?? 'ملف غير مسموح.');
      return;
    }
    setUploadError(null);
    if (isSupabaseConfigured) {
      const uploaded = await fileService.uploadFile(file, {
        purpose: 'essay_attachment',
        attemptId: attemptId ?? undefined,
        examId: examId ?? undefined,
      });
      if (!uploaded.ok || !uploaded.url) {
        setUploadError(uploaded.error ?? 'تعذر رفع الصورة إلى الخادم.');
        return;
      }
      const prevPayload = latestAnswersRef.current[questionId]?.payload;
      const currentText = prevPayload?.type === 'essay' ? prevPayload.text : '';
      updateAnswer(questionId, {
        type: 'essay',
        text: currentText,
        attachmentDataUrl: uploaded.url,
        attachmentName: uploaded.originalFilename ?? file.name,
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const prevPayload = latestAnswersRef.current[questionId]?.payload;
      const currentText = prevPayload?.type === 'essay' ? prevPayload.text : '';
      updateAnswer(questionId, {
        type: 'essay',
        text: currentText,
        attachmentDataUrl: String(reader.result),
        attachmentName: file.name,
      });
    };
    reader.readAsDataURL(file);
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

  if (!exam || !currentQuestion) {
    return <div className="p-10 text-center text-sm text-slate-500">جاري تجهيز الاختبار...</div>;
  }

  const currentPayload =
    localAnswers[currentQuestion.id]?.payload ?? defaultEmptyPayload(currentQuestion.questionType);
  const currentServerAnswer = activeAttempt?.answers[currentQuestion.id];
  const isLocked = Boolean(currentServerAnswer?.locked);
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
      return idx >= 0 ? `${OPTION_LETTERS[idx]} — ${opt?.text}` : String(feedback.correctAnswer);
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

  return (
    <div className="relative min-h-screen bg-[#D8ECFA] pb-16 dark:bg-[#0B111E]">
      <AcademicBackdrop subtle />
      {/* Clean Distraction-Free Top Bar (Sits cleanly below any active urgent top bar) */}
      <header
        style={{ top: 'var(--urgent-bar-h, 0px)' }}
        className="sticky z-30 border-b border-[#B9D7EE]/85 bg-[#E6F3FC]/92 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95"
      >
        <div className="mx-auto max-w-5xl px-4 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleSaveAndExit}
                title="العودة للرئيسية (مع حفظ التقدم)"
                aria-label="العودة للرئيسية"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-[#0080FF] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <ArrowRight className="h-4 w-4" />
              </button>
              <div>
                <h1 className="font-heading text-base font-black text-slate-900 sm:text-lg dark:text-white">
                  {exam.title}
                </h1>
                <div className="text-xs font-semibold text-slate-500">
                  {currentUser?.fullName ?? 'طالب'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {remainingSeconds !== null && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 font-mono text-xs font-extrabold ${
                    remainingSeconds < 300
                      ? 'bg-rose-100 text-rose-700'
                      : 'bg-blue-50 text-[#0080FF] dark:bg-blue-950/60 dark:text-blue-300'
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" />
                  {formatTimer(remainingSeconds)}
                </span>
              )}

              <button
                type="button"
                onClick={handleManualSave}
                className={`touch-target inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-extrabold transition ${
                  justSavedFeedback
                    ? 'border-emerald-400 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {justSavedFeedback ? (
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
              </button>

              <button
                type="button"
                onClick={() => setQuestionMapOpen(true)}
                className="touch-target inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 font-mono text-xs font-extrabold text-slate-800 transition hover:border-blue-300 hover:bg-blue-50/60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-sky-500/50 dark:hover:bg-slate-700"
              >
                <LayoutGrid className="h-3.5 w-3.5 text-[#0080FF] dark:text-sky-400" />
                <span>
                  {answeredCount}/{orderedQuestions.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  syncNow();
                  setConfirmSubmitOpen(true);
                }}
                className="touch-target inline-flex items-center gap-1.5 rounded-full bg-[#10B981] px-5 py-2 font-heading text-xs font-extrabold text-white shadow-sm transition hover:bg-[#059669] sm:text-sm"
              >
                <Flag className="h-3.5 w-3.5" />
                <span>إنهاء وتسليم</span>
              </button>
            </div>
          </div>

          {/* Slim Progress Bar + Last Saved Time */}
          <div className="mt-3 flex items-center gap-3">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-[#10B981] transition-all duration-300"
                style={{ width: `${Math.max(progressPct, 3)}%` }}
              />
            </div>
            <span className="shrink-0 text-[11px] font-bold text-slate-500 dark:text-slate-400">
              {syncState === 'offline_local' ? (
                <span className="inline-flex items-center gap-1 text-amber-600">
                  <CloudOff className="h-3 w-3" />
                  محفوظ على جهازك (بدون نت) — {lastSavedTime}
                </span>
              ) : syncState === 'syncing' ? (
                'جاري الحفظ...'
              ) : (
                <span className={justSavedFeedback ? 'text-emerald-600 dark:text-emerald-400' : ''}>
                  آخر حفظ: {lastSavedTime}
                </span>
              )}
            </span>
          </div>
        </div>
      </header>

      {/* Centered Single-Column Exam Workspace */}
      <div className="relative z-10 mx-auto mt-6 max-w-3xl space-y-5 px-4">
        {isGuest && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <span>
              أنت تمتحن الآن في <strong>وضع الزائر</strong> — إجاباتك ودرجتك مؤقتة وتُمسح فوراً بعد الخروج أو تحديث الصفحة.
            </span>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="rounded-lg bg-amber-600 px-3 py-1 text-[11px] font-extrabold text-white transition hover:bg-amber-700"
            >
              سجّل دخولك لحفظ تقدمك
            </button>
          </div>
        )}
        {/* Unit Filter Pills */}
        {unitTags.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Layers className="h-4 w-4 text-slate-400" />
            <button
              type="button"
              onClick={() => handleUnitSelect('ALL')}
              className={`rounded-full border px-4 py-1.5 text-xs font-extrabold transition ${
                selectedUnit === 'ALL'
                  ? 'border-[#0E335D] bg-[#0E335D] text-white dark:border-[#0080FF] dark:bg-[#0080FF]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              كل الوحدات
            </button>
            {unitTags.map((unit) => (
              <button
                key={unit}
                type="button"
                onClick={() => handleUnitSelect(unit)}
                className={`rounded-full border px-4 py-1.5 text-xs font-extrabold transition ${
                  selectedUnit === unit
                    ? 'border-[#0E335D] bg-[#0E335D] text-white dark:border-[#0080FF] dark:bg-[#0080FF]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                {unit}
              </button>
            ))}
          </div>
        )}

        {/* Main Centered Question Card */}
        <div className="app-card rounded-3xl p-6 sm:p-8">
          {/* Card Header */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#10B981] font-mono text-base font-black text-white shadow-xs">
                {currentIndex + 1}
              </span>
              <div>
                <div className="font-heading text-sm font-black text-slate-900 dark:text-white">
                  سؤال {currentIndex + 1} من {orderedQuestions.length}
                </div>
                <div className="text-xs font-semibold text-slate-500">
                  {QUESTION_TYPE_AR[currentQuestion.questionType]}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {isLocked && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-extrabold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <Lock className="h-3 w-3" />
                  تم تثبيت الإجابة
                </span>
              )}
              {currentQuestion.unitTag && (
                <span className="rounded-full bg-slate-100 px-3.5 py-1 text-xs font-extrabold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {currentQuestion.unitTag}
                </span>
              )}
            </div>
          </div>

          {/* Soft Tinted Inner Prompt Box + "ترجمة السؤال" Button */}
          <div className="mt-6 rounded-2xl bg-slate-50/90 p-5 sm:p-6 dark:bg-slate-800/50">
            <h2 className="font-heading text-lg font-extrabold leading-relaxed text-slate-900 sm:text-xl dark:text-white">
              {translatedPrompts[currentQuestion.id] ?? currentQuestion.prompt}
            </h2>

            <button
              type="button"
              onClick={() => handleTranslatePrompt(currentQuestion.id, currentQuestion.prompt)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/70 bg-white px-3.5 py-1.5 text-xs font-extrabold text-emerald-700 transition hover:bg-emerald-50 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-300"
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
              <img
                src={currentQuestion.imageUrl}
                alt="صورة السؤال"
                className="mt-4 max-h-72 rounded-xl border border-slate-200 object-contain dark:border-slate-700"
              />
            )}

            {currentQuestion.mathLatex && <MathBlock latex={currentQuestion.mathLatex} />}

            {currentQuestion.codeSnippet && (
              <pre className="code-block mt-4 overflow-x-auto rounded-2xl bg-slate-900 p-4 text-xs leading-relaxed text-slate-100 sm:text-sm">
                <code>{currentQuestion.codeSnippet}</code>
              </pre>
            )}
          </div>

          {/* Answer Input Area (Single-Column Stacked Options + Permanent Lock on Check) */}
          <div className="mt-6">
            {currentQuestion.questionType === 'single_choice' && (
              <div className="space-y-3">
                {currentQuestion.options?.map((opt, idx) => {
                  const selected =
                    currentPayload.type === 'single_choice' && currentPayload.optionId === opt.id;
                  const isCorrectOpt = isLocked && feedback?.correctAnswer === opt.id;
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
                      className={`touch-target flex w-full items-center justify-between gap-3 rounded-2xl border-2 p-4 text-right text-sm font-bold transition disabled:cursor-default ${cardCls}`}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-black ${badgeCls}`}
                        >
                          {OPTION_LETTERS[idx] ?? idx + 1}
                        </span>
                        <span>{opt.text}</span>
                      </div>
                      {isCorrectOpt && <Check className="h-5 w-5 shrink-0 text-emerald-600" />}
                      {isWrongSelected && <X className="h-5 w-5 shrink-0 text-rose-500" />}
                    </button>
                  );
                })}
              </div>
            )}

            {currentQuestion.questionType === 'multiple_choice' && (
              <div className="space-y-3">
                {currentQuestion.options?.map((opt, idx) => {
                  const selectedIds =
                    currentPayload.type === 'multiple_choice' ? currentPayload.optionIds : [];
                  const checked = selectedIds.includes(opt.id);
                  const isCorrectOpt =
                    isLocked &&
                    Array.isArray(feedback?.correctAnswer) &&
                    feedback.correctAnswer.includes(opt.id);

                  const cardCls = isCorrectOpt
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-950 dark:border-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-100'
                    : isLocked && checked && !isCorrectOpt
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
                      className={`touch-target flex w-full items-center justify-between gap-3 rounded-2xl border-2 p-4 text-right text-sm font-bold transition disabled:cursor-default ${cardCls}`}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-black ${
                            checked
                              ? 'bg-[#0080FF] text-white'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {checked ? '✓' : OPTION_LETTERS[idx] ?? idx + 1}
                        </span>
                        <span>{opt.text}</span>
                      </div>
                      {isCorrectOpt && <Check className="h-5 w-5 shrink-0 text-emerald-600" />}
                    </button>
                  );
                })}

                {!isLocked && (
                  <button
                    type="button"
                    disabled={!isQuestionAnswered(currentPayload)}
                    onClick={() => handleConfirmAndLock(currentQuestion.id)}
                    className="touch-target mt-2 w-full rounded-2xl bg-[#0080FF] py-3 font-heading text-sm font-extrabold text-white transition hover:bg-[#0861C5] disabled:opacity-40"
                  >
                    تأكيد الإجابة والتحقق الفوري
                  </button>
                )}
              </div>
            )}

            {/* True / False: Instant Lock & Check on Click! */}
            {currentQuestion.questionType === 'true_false' && (
              <div className="grid grid-cols-2 gap-4">
                {[
                  { value: true, label: 'صح', icon: Check },
                  { value: false, label: 'خطأ', icon: X },
                ].map((item) => {
                  const Icon = item.icon;
                  const selected =
                    currentPayload.type === 'true_false' && currentPayload.value === item.value;
                  const isCorrectOpt = isLocked && feedback?.correctAnswer === item.value;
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
                      className={`touch-target flex items-center justify-center gap-2 rounded-2xl border-2 py-5 font-heading text-lg font-black transition disabled:cursor-default ${cls}`}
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
                {!isLocked && (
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

                    {!isLocked && (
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

            {currentQuestion.questionType === 'essay' && (
              <div className="space-y-3">
                <textarea
                  rows={6}
                  value={currentPayload.type === 'essay' ? currentPayload.text : ''}
                  onChange={(e) =>
                    updateAnswer(currentQuestion.id, {
                      type: 'essay',
                      text: e.target.value,
                      attachmentDataUrl:
                        currentPayload.type === 'essay'
                          ? currentPayload.attachmentDataUrl
                          : undefined,
                      attachmentName:
                        currentPayload.type === 'essay' ? currentPayload.attachmentName : undefined,
                    })
                  }
                  placeholder="اكتب إجابتك المقالية هنا بوضوح (يصححها المدرّس بعد التسليم)..."
                  className="w-full rounded-2xl border-2 border-slate-200 bg-white p-4 text-sm leading-relaxed focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-dashed border-slate-300 p-3 dark:border-slate-700">
                  <div className="text-xs text-slate-500">
                    إرفاق صورة للحل (PNG/JPG/WebP حتى 3MB — يُمنع SVG)
                  </div>
                  <label className="touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-blue-50 px-3.5 py-2 text-xs font-extrabold text-[#0080FF] hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-300">
                    <Upload className="h-4 w-4" />
                    رفع صورة
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleEssayImageUpload(currentQuestion.id, f);
                      }}
                    />
                  </label>
                </div>
                {uploadError && <p className="text-xs font-bold text-rose-600">{uploadError}</p>}
                {currentPayload.type === 'essay' && currentPayload.attachmentDataUrl && (
                  <div className="rounded-2xl border border-slate-200 p-2 dark:border-slate-700">
                    <div className="mb-1 text-xs font-bold text-emerald-700">
                      تم إرفاق: {currentPayload.attachmentName}
                    </div>
                    <ProtectedImage
                      src={currentPayload.attachmentDataUrl}
                      alt="مرفق إجابة المقالي"
                      className="max-h-48 rounded-xl object-contain"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Helper Line Before Answering */}
          {!isLocked && currentQuestion.questionType !== 'essay' && (
            <p className="mt-5 text-xs font-bold text-slate-400">
              اختر إجابة وهنقولك صح ولا غلط على طول (لا يمكن تعديل الإجابة بعد اختيارها)
            </p>
          )}

          {/* Instant Feedback Block (Matches Reference Screenshot 6!) */}
          {isLocked && feedback && (
            <div className="mt-6 space-y-3">
              {/* Green Correct / Red Wrong Banner */}
              <div
                className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm font-extrabold ${
                  feedback.isCorrect
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-200'
                }`}
              >
                {feedback.isCorrect ? (
                  <>
                    <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                    <span>إجابة صحيحة! أحسنت</span>
                  </>
                ) : (
                  <>
                    <XCircle className="h-5 w-5 text-rose-500" />
                    <span>إجابة خاطئة</span>
                  </>
                )}
              </div>

              {/* Warm Amber "تصحيح السؤال" Card with "ترجمة التصحيح" */}
              {feedback.explanation && (
                <div className="overflow-hidden rounded-2xl border border-amber-300/80 bg-amber-50/80 dark:border-amber-800/70 dark:bg-amber-950/25">
                  <div className="flex items-center gap-2 border-b border-amber-200/80 bg-amber-100/60 px-4 py-2.5 text-xs font-black text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-200">
                    <FileText className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                    <span>تصحيح السؤال</span>
                  </div>
                  <div className="space-y-3 p-4 text-sm leading-relaxed font-medium text-amber-950 dark:text-amber-100">
                    <p>{translatedExplanations[currentQuestion.id] ?? feedback.explanation}</p>
                    <button
                      type="button"
                      onClick={() =>
                        handleTranslateExplanation(currentQuestion.id, feedback.explanation!)
                      }
                      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/70 bg-white px-3.5 py-1.5 text-xs font-extrabold text-emerald-700 transition hover:bg-emerald-50 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-300"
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
              )}

              {/* Correct Answer Pill (when wrong) */}
              {!feedback.isCorrect && correctAnswerDisplay && (
                <div className="flex items-center gap-2 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm font-extrabold text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
                  <CheckCircle2 className="h-5 w-5 text-[#0080FF]" />
                  <span>الإجابة الصحيحة: {correctAnswerDisplay}</span>
                </div>
              )}
            </div>
          )}

          {/* Bottom Navigation inside Centered Card */}
          <div className="mt-8 flex items-center justify-between border-t border-slate-100 pt-5 dark:border-slate-800">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => goToQuestion(currentIndex - 1)}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-bold text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
            >
              <ChevronRight className="h-4 w-4" />
              السابق
            </button>

            {currentIndex < orderedQuestions.length - 1 ? (
              <button
                type="button"
                onClick={() => goToQuestion(currentIndex + 1)}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-[#10B981] px-6 py-2.5 text-sm font-extrabold text-white hover:bg-[#059669]"
              >
                التالي
                <ChevronLeft className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  syncNow();
                  setConfirmSubmitOpen(true);
                }}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-[#10B981] px-6 py-2.5 text-sm font-extrabold text-white hover:bg-[#059669]"
              >
                إنهاء وتسليم
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Smooth Bottom-Up Question Map Sheet (Matches Reference — Rises from Bottom on Desktop & Mobile) */}
      {questionMapOpen && (() => {
        const hasAnyWrong = orderedQuestions.some(
          (q) => activeAttempt?.answers[q.id]?.instantFeedback?.isCorrect === false
        );
        return (
          <div
            dir="rtl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="question-map-title"
            onClick={() => setQuestionMapOpen(false)}
            className="qmap-backdrop fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 sm:px-4"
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

              {/* Smooth Scrollable Question Number Grid (5 cols on mobile, 8 cols on desktop) */}
              <div className="tickets-scroll flex-1 overflow-y-auto overscroll-y-contain border-t border-slate-100 px-5 py-4 sm:px-7 sm:py-5 dark:border-slate-800/90">
                <div className="grid grid-cols-5 gap-2.5 sm:grid-cols-8 sm:gap-2.5">
                  {orderedQuestions.map((q, idx) => {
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
                        onClick={() => goToQuestion(idx)}
                        aria-label={`السؤال ${idx + 1}`}
                        aria-current={isCurrent ? 'step' : undefined}
                        className={`flex aspect-square min-h-[48px] items-center justify-center gap-0.5 rounded-2xl border font-mono text-sm font-bold transition-all duration-150 active:scale-95 ${tileCls}`}
                      >
                        {showCheck && <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} />}
                        {!isCurrent && isWrong && (
                          <X className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} />
                        )}
                        <span>{idx + 1}</span>
                      </button>
                    );
                  })}
                </div>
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
          </div>
        );
      })()}

      {/* Confirm Submit Modal */}
      {confirmSubmitOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="app-card w-full max-w-md rounded-3xl p-6 text-center">
            <h3 className="font-heading text-xl font-black">تأكيد تسليم الاختبار</h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              أجبت على {answeredCount} من أصل {orderedQuestions.length} أسئلة. بعد التسليم لا يمكنك
              تعديل الإجابات.
            </p>
            <div className="mt-6 flex gap-3">
              <button
                type="button"
                onClick={() => setConfirmSubmitOpen(false)}
                className="touch-target flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-bold dark:border-slate-700"
              >
                رجوع للأسئلة
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleSubmit}
                className="touch-target flex-1 rounded-xl bg-[#10B981] py-2.5 text-sm font-extrabold text-white hover:bg-[#059669] disabled:opacity-50"
              >
                {isSubmitting ? 'جاري التسليم...' : 'تأكيد التسليم'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
