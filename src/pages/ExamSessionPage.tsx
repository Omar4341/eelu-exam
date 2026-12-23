import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  CloudOff,
  Send,
  Upload,
  WifiOff,
} from 'lucide-react';
import { MathBlock } from '../components/MathBlock';
import { useApp } from '../context/AppContext';
import { defaultEmptyPayload, isAllowedImageUpload } from '../lib/grading';
import type { AnswerPayload, Attempt } from '../types/domain';

type SyncState = 'saved' | 'syncing' | 'offline_local' | 'error';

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
    exams,
    attempts,
    getQuestionsForExam,
    startOrResumeAttempt,
    saveAttemptAnswers,
    submitAttempt,
  } = useApp();

  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [localAnswers, setLocalAnswers] = useState<
    Record<string, { payload: AnswerPayload; clientSeq: number }>
  >({});
  const [syncState, setSyncState] = useState<SyncState>('saved');
  const [simulateOffline, setSimulateOffline] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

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
      const localKey = `eelu_draft_${res.attempt.id}`;
      const idxKey = `eelu_idx_${res.attempt.id}`;
      const hydrated: Record<string, { payload: AnswerPayload; clientSeq: number }> = {};

      for (const [qId, ans] of Object.entries(res.attempt.answers)) {
        hydrated[qId] = { payload: ans.payload, clientSeq: ans.clientSeq };
        seqRef.current = Math.max(seqRef.current, ans.clientSeq + 1);
      }

      try {
        const rawDraft = localStorage.getItem(localKey);
        if (rawDraft) {
          const parsed = JSON.parse(rawDraft) as Record<
            string,
            { payload: AnswerPayload; clientSeq: number }
          >;
          for (const [qId, item] of Object.entries(parsed)) {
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
      latestAnswersRef.current = hydrated;
      setLocalAnswers(hydrated);
    }
  }, [examId, startOrResumeAttempt]);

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

  const currentQuestion = orderedQuestions[currentIndex];

  // Sync function (only marks "تم الحفظ" after server confirmation)
  const syncNow = useCallback(() => {
    if (!attemptId) return;
    if (simulateOffline || !navigator.onLine) {
      setSyncState('offline_local');
      return;
    }
    if (!dirtyRef.current) return;
    setSyncState('syncing');
    const res = saveAttemptAnswers(attemptId, latestAnswersRef.current);
    if (res.ok) {
      dirtyRef.current = false;
      setSyncState('saved');
    } else {
      setSyncState('error');
    }
  }, [attemptId, saveAttemptAnswers, simulateOffline]);

  // Periodic sync every 12 seconds
  useEffect(() => {
    const id = window.setInterval(() => {
      syncNow();
    }, 12000);
    return () => window.clearInterval(id);
  }, [syncNow]);

  // Sync on page hide / tab switch & reconnect
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        syncNow();
      }
    };
    const handleOnline = () => syncNow();
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
    };
  }, [syncNow]);

  // Re-sync automatically when leaving simulated offline mode
  useEffect(() => {
    if (!simulateOffline) {
      syncNow();
    }
  }, [simulateOffline, syncNow]);

  // Server-based countdown timer & submit
  const handleSubmit = useCallback(() => {
    if (!attemptId || isSubmitting) return;
    setIsSubmitting(true);
    const res = submitAttempt(attemptId, latestAnswersRef.current);
    if (res.attempt) {
      localStorage.removeItem(`eelu_draft_${attemptId}`);
      localStorage.removeItem(`eelu_idx_${attemptId}`);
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
      if (diff === 0) {
        handleSubmit();
      }
    };
    updateTimer();
    const timer = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(timer);
  }, [activeAttempt?.endsAt, activeAttempt?.status, handleSubmit]);

  const updateAnswer = (questionId: string, payload: AnswerPayload) => {
    const nextSeq = seqRef.current++;
    setUploadError(null);
    const next = { ...latestAnswersRef.current, [questionId]: { payload, clientSeq: nextSeq } };
    latestAnswersRef.current = next;
    setLocalAnswers(next);

    if (attemptId) {
      try {
        localStorage.setItem(`eelu_draft_${attemptId}`, JSON.stringify(next));
      } catch {
        // Ignore quota error
      }
    }
    dirtyRef.current = true;
    setSyncState(simulateOffline || !navigator.onLine ? 'offline_local' : 'syncing');
  };

  const goToQuestion = (idx: number) => {
    syncNow();
    setCurrentIndex(idx);
    if (attemptId) {
      try {
        localStorage.setItem(`eelu_idx_${attemptId}`, String(idx));
      } catch {
        // Ignore
      }
    }
  };

  const handleSaveAndPause = () => {
    syncNow();
    if (attemptId) {
      try {
        localStorage.setItem(`eelu_idx_${attemptId}`, String(currentIndex));
      } catch {
        // Ignore
      }
    }
    navigate('/');
  };

  const handleEssayImageUpload = (questionId: string, file: File) => {
    const check = isAllowedImageUpload(file);
    if (!check.ok) {
      setUploadError(check.reason ?? 'ملف غير مسموح.');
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
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <div className="app-card rounded-3xl p-8">
          <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" />
          <h1 className="mt-3 font-heading text-xl font-bold">{initError}</h1>
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="touch-target mt-5 rounded-xl bg-[#0080FF] px-6 py-2.5 text-sm font-bold text-white"
          >
            رجوع
          </button>
        </div>
      </div>
    );
  }

  if (!exam || !currentQuestion) {
    return <div className="p-10 text-center text-sm text-slate-500">جاري تجهيز الاختبار...</div>;
  }

  const currentPayload =
    localAnswers[currentQuestion.id]?.payload ?? defaultEmptyPayload(currentQuestion.questionType);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const answeredCount = orderedQuestions.filter((q) =>
    isQuestionAnswered(localAnswers[q.id]?.payload)
  ).length;

  return (
    <div className="min-h-screen bg-[#F5F8FC] pb-12 dark:bg-[#0B111E]">
      {/* Clean Distraction-Free Exam Header (No background doodles per PLAN.md) */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleSaveAndPause}
              title="حفظ التقدم والعودة للرئيسية"
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ArrowRight className="h-3.5 w-3.5" />
              حفظ وخروج مؤقت
            </button>
            <div>
              <h1 className="font-heading text-base font-extrabold text-slate-900 sm:text-lg dark:text-white">
                {exam.title}
              </h1>
              <div className="mt-0.5 text-xs text-slate-500">
                سؤال {currentIndex + 1} من {orderedQuestions.length} • تمت الإجابة على {answeredCount}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Sync Status Indicator */}
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                syncState === 'saved'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : syncState === 'offline_local'
                    ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                    : 'bg-blue-50 text-[#0080FF] dark:bg-blue-950/50 dark:text-blue-300'
              }`}
            >
              {syncState === 'saved' ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  تم الحفظ
                </>
              ) : syncState === 'offline_local' ? (
                <>
                  <CloudOff className="h-3.5 w-3.5" />
                  محفوظ على جهازك (بدون نت)
                </>
              ) : (
                <>
                  <Cloud className="h-3.5 w-3.5" />
                  جاري المزامنة...
                </>
              )}
            </span>

            {/* Offline test toggle */}
            <button
              type="button"
              onClick={() => setSimulateOffline((v) => !v)}
              title="اختبار الحفظ عند انقطاع الإنترنت"
              className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                simulateOffline
                  ? 'border-amber-400 bg-amber-100 text-amber-900'
                  : 'border-slate-200 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300'
              }`}
            >
              <WifiOff className="ml-1 inline h-3.5 w-3.5" />
              {simulateOffline ? 'إعادة الاتصال' : 'تجربة انقطاع النت'}
            </button>

            {/* Server Countdown */}
            <div
              className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 font-mono text-sm font-bold ${
                remainingSeconds !== null && remainingSeconds < 300
                  ? 'bg-rose-100 text-rose-700'
                  : 'bg-blue-50 text-[#0080FF] dark:bg-blue-950/60 dark:text-blue-300'
              }`}
            >
              <Clock className="h-4 w-4" />
              {remainingSeconds !== null ? formatTimer(remainingSeconds) : 'وقت مفتوح'}
            </div>

            <button
              type="button"
              onClick={() => {
                syncNow();
                setConfirmSubmitOpen(true);
              }}
              className="touch-target inline-flex items-center gap-1.5 rounded-full bg-[#1F8A4C] px-4 py-1.5 text-xs font-extrabold text-white hover:bg-[#19743F] sm:text-sm"
            >
              <Send className="h-3.5 w-3.5" />
              تسليم الاختبار
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto mt-6 grid max-w-5xl grid-cols-1 gap-6 px-4 lg:grid-cols-12">
        {/* Main Question Card */}
        <div className="lg:col-span-8">
          <div className="app-card rounded-3xl p-6 sm:p-8">
            <div className="mb-4 flex items-center justify-between text-xs font-bold text-slate-500">
              <span className="rounded-full bg-blue-50 px-3 py-1 text-[#0080FF] dark:bg-blue-950/60 dark:text-blue-300">
                سؤال {currentIndex + 1}
              </span>
              <span>الدرجة الخام: {currentQuestion.rawPoints}</span>
            </div>

            <h2 className="font-heading text-lg font-extrabold leading-relaxed text-slate-900 sm:text-xl dark:text-white">
              {currentQuestion.prompt}
            </h2>

            {currentQuestion.mathLatex && <MathBlock latex={currentQuestion.mathLatex} />}

            {currentQuestion.codeSnippet && (
              <pre className="code-block my-4 overflow-x-auto rounded-2xl bg-slate-900 p-4 text-xs leading-relaxed text-slate-100 sm:text-sm">
                <code>{currentQuestion.codeSnippet}</code>
              </pre>
            )}

            {/* Answer Input by Question Type */}
            <div className="mt-6 space-y-3">
              {currentQuestion.questionType === 'single_choice' &&
                currentQuestion.options?.map((opt) => {
                  const selected =
                    currentPayload.type === 'single_choice' && currentPayload.optionId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        updateAnswer(currentQuestion.id, {
                          type: 'single_choice',
                          optionId: opt.id,
                        })
                      }
                      className={`touch-target flex w-full items-center gap-3 rounded-2xl border-2 p-4 text-right text-sm font-bold transition ${
                        selected
                          ? 'border-[#0080FF] bg-blue-50 text-[#0080FF] dark:bg-blue-950/50 dark:text-blue-200'
                          : 'border-slate-200 bg-white hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800/60'
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                          selected ? 'border-[#0080FF] bg-[#0080FF]' : 'border-slate-300'
                        }`}
                      >
                        {selected && <span className="h-2 w-2 rounded-full bg-white" />}
                      </span>
                      <span>{opt.text}</span>
                    </button>
                  );
                })}

              {currentQuestion.questionType === 'multiple_choice' &&
                currentQuestion.options?.map((opt) => {
                  const selectedIds =
                    currentPayload.type === 'multiple_choice' ? currentPayload.optionIds : [];
                  const checked = selectedIds.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        const nextIds = checked
                          ? selectedIds.filter((id) => id !== opt.id)
                          : [...selectedIds, opt.id];
                        updateAnswer(currentQuestion.id, {
                          type: 'multiple_choice',
                          optionIds: nextIds,
                        });
                      }}
                      className={`touch-target flex w-full items-center gap-3 rounded-2xl border-2 p-4 text-right text-sm font-bold transition ${
                        checked
                          ? 'border-[#0080FF] bg-blue-50 text-[#0080FF] dark:bg-blue-950/50 dark:text-blue-200'
                          : 'border-slate-200 bg-white hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800/60'
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 text-xs font-bold ${
                          checked
                            ? 'border-[#0080FF] bg-[#0080FF] text-white'
                            : 'border-slate-300'
                        }`}
                      >
                        {checked ? '✓' : ''}
                      </span>
                      <span>{opt.text}</span>
                    </button>
                  );
                })}

              {currentQuestion.questionType === 'true_false' && (
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { value: true, label: 'صح' },
                    { value: false, label: 'خطأ' },
                  ].map((item) => {
                    const selected =
                      currentPayload.type === 'true_false' && currentPayload.value === item.value;
                    return (
                      <button
                        key={String(item.value)}
                        type="button"
                        onClick={() =>
                          updateAnswer(currentQuestion.id, {
                            type: 'true_false',
                            value: item.value,
                          })
                        }
                        className={`touch-target rounded-2xl border-2 p-5 font-heading text-base font-extrabold transition ${
                          selected
                            ? 'border-[#0080FF] bg-blue-50 text-[#0080FF] dark:bg-blue-950/50 dark:text-blue-200'
                            : 'border-slate-200 bg-white hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800/60'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {currentQuestion.questionType === 'fill_blank' && (
                <div>
                  <label className="mb-2 block text-xs font-bold text-slate-500">
                    اكتب إجابتك في الفراغ:
                  </label>
                  <input
                    type="text"
                    value={currentPayload.type === 'fill_blank' ? currentPayload.text : ''}
                    onChange={(e) =>
                      updateAnswer(currentQuestion.id, {
                        type: 'fill_blank',
                        text: e.target.value,
                      })
                    }
                    placeholder="اكتب الإجابة هنا..."
                    className="touch-target w-full rounded-2xl border-2 border-slate-200 bg-white px-4 py-3 text-base focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              )}

              {currentQuestion.questionType === 'matching' &&
                currentQuestion.matchingLeft &&
                currentQuestion.matchingRight && (
                  <div className="space-y-3">
                    {currentQuestion.matchingLeft.map((left) => {
                      const pairs =
                        currentPayload.type === 'matching' ? currentPayload.pairs : {};
                      return (
                        <div
                          key={left.id}
                          className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-700 dark:bg-slate-800/50"
                        >
                          <span className="font-bold text-slate-800 dark:text-white">
                            {left.text}
                          </span>
                          <select
                            value={pairs[left.id] ?? ''}
                            onChange={(e) =>
                              updateAnswer(currentQuestion.id, {
                                type: 'matching',
                                pairs: { ...pairs, [left.id]: e.target.value },
                              })
                            }
                            className="touch-target rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-900"
                          >
                            <option value="">— اختر الوصف المناسب —</option>
                            {currentQuestion.matchingRight!.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.text}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                )}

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
                          currentPayload.type === 'essay'
                            ? currentPayload.attachmentName
                            : undefined,
                      })
                    }
                    placeholder="اكتب إجابتك المقالية هنا بوضوح..."
                    className="w-full rounded-2xl border-2 border-slate-200 bg-white p-4 text-sm leading-relaxed focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-dashed border-slate-300 p-3 dark:border-slate-700">
                    <div className="text-xs text-slate-500">
                      إرفاق صورة للحل (PNG/JPG/WebP حتى 3MB — يُمنع SVG)
                    </div>
                    <label className="touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-blue-50 px-3.5 py-2 text-xs font-bold text-[#0080FF] hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-300">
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
                  {uploadError && (
                    <p className="text-xs font-bold text-rose-600">{uploadError}</p>
                  )}
                  {currentPayload.type === 'essay' && currentPayload.attachmentDataUrl && (
                    <div className="rounded-2xl border border-slate-200 p-2 dark:border-slate-700">
                      <div className="mb-1 text-xs font-bold text-emerald-700">
                        تم إرفاق: {currentPayload.attachmentName}
                      </div>
                      <img
                        src={currentPayload.attachmentDataUrl}
                        alt="مرفق إجابة المقالي"
                        className="max-h-48 rounded-xl object-contain"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Prev / Next Controls */}
            <div className="mt-8 flex items-center justify-between border-t border-slate-100 pt-5 dark:border-slate-800">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => goToQuestion(currentIndex - 1)}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
              >
                <ChevronRight className="h-4 w-4" />
                السابق
              </button>

              {currentIndex < orderedQuestions.length - 1 ? (
                <button
                  type="button"
                  onClick={() => goToQuestion(currentIndex + 1)}
                  className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-[#0080FF] px-5 py-2 text-sm font-extrabold text-white hover:bg-[#0861C5]"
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
                  className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-[#1F8A4C] px-5 py-2 text-sm font-extrabold text-white hover:bg-[#19743F]"
                >
                  مراجعة وتسليم
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Question Map Sidebar (Uses Accurate isQuestionAnswered Check) */}
        <aside className="lg:col-span-4">
          <div className="app-card sticky top-24 rounded-3xl p-5">
            <h3 className="font-heading text-sm font-extrabold text-slate-900 dark:text-white">
              خريطة الأسئلة
            </h3>
            <div className="mt-4 grid grid-cols-5 gap-2">
              {orderedQuestions.map((q, idx) => {
                const isCurrent = idx === currentIndex;
                const hasAns = isQuestionAnswered(localAnswers[q.id]?.payload);
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => goToQuestion(idx)}
                    className={`touch-target flex items-center justify-center rounded-xl text-sm font-extrabold transition ${
                      isCurrent
                        ? 'bg-[#0080FF] text-white ring-2 ring-blue-300'
                        : hasAns
                          ? 'bg-[#CBEFD0] text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
            <div className="mt-4 flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>مُجاب: {answeredCount}</span>
              <span>متبقي: {orderedQuestions.length - answeredCount}</span>
            </div>
          </div>
        </aside>
      </div>

      {/* Confirm Submit Modal */}
      {confirmSubmitOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="app-card w-full max-w-md rounded-3xl p-6 text-center">
            <h3 className="font-heading text-xl font-extrabold">تأكيد تسليم الاختبار</h3>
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
                className="touch-target flex-1 rounded-xl bg-[#1F8A4C] py-2.5 text-sm font-extrabold text-white hover:bg-[#19743F] disabled:opacity-50"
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
