import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileCheck2,
  Home,
  Hourglass,
  MessageSquare,
  RotateCcw,
  Target,
  Trophy,
  XCircle,
} from 'lucide-react';
import { MathBlock } from '../components/MathBlock';
import { useApp } from '../context/AppContext';

function formatDurationArabic(startedAt: string, submittedAt: string | null): string {
  if (!submittedAt) return '—';
  const diffSec = Math.max(
    1,
    Math.floor((new Date(submittedAt).getTime() - new Date(startedAt).getTime()) / 1000)
  );
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  if (mins === 0) return `${secs} ث`;
  return `${mins} د ${secs} ث`;
}

export const ResultsPage: React.FC = () => {
  const { attemptId } = useParams<{ attemptId?: string }>();
  const navigate = useNavigate();
  const { currentUser, attempts, exams, getQuestionsForExam, getReviewKeyForAttempt } = useApp();
  const [reviewFilter, setReviewFilter] = useState<'all' | 'correct' | 'wrong' | 'pending'>('all');
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});

  // =========================================================================
  // 1. Detail Result & Collapsible Question Review View (Matches Reference!)
  // =========================================================================
  if (attemptId) {
    const attempt = attempts.find((a) => a.id === attemptId);
    const exam = attempt ? exams.find((e) => e.id === attempt.examId) : null;

    if (!attempt || !exam) {
      return (
        <div className="mx-auto max-w-4xl px-4 pt-8">
          <div className="app-card rounded-3xl p-10 text-center text-sm text-slate-500">
            المحاولة غير موجودة.
          </div>
        </div>
      );
    }

    const questions = getQuestionsForExam(exam.id);
    const ordered = attempt.questionOrder
      .map((id) => questions.find((q) => q.id === id))
      .filter((q): q is NonNullable<typeof q> => Boolean(q));

    const earned = attempt.score ?? 0;
    const maxScore = attempt.maxScore || 10;
    const lost = Math.max(0, Math.round((maxScore - earned) * 100) / 100);
    const pct = maxScore > 0 ? Math.round((earned / maxScore) * 100) : 0;
    const timeTaken = formatDurationArabic(attempt.startedAt, attempt.submittedAt);

    const ringStroke = attempt.needsManualGrading
      ? '#FACC15'
      : pct >= 60
        ? '#4BF7A1'
        : '#FB7185';
    const badgeCls = attempt.needsManualGrading
      ? 'bg-amber-400/20 text-amber-200 border-amber-300/30'
      : pct >= 60
        ? 'bg-[#4BF7A1]/20 text-[#4BF7A1] border-[#4BF7A1]/30'
        : 'bg-rose-400/20 text-rose-200 border-rose-300/30';

    const ringRadius = 64;
    const ringCircumference = 2 * Math.PI * ringRadius;
    const ringOffset = ringCircumference * (1 - Math.min(100, Math.max(0, pct)) / 100);

    const statusMessage = attempt.needsManualGrading
      ? 'تم استلام إجاباتك بنجاح — بانتظار تصحيح الأسئلة المقالية من المدرّس'
      : pct >= 85
        ? 'أداء استثنائي! استمر على هذا المستوى الرائع'
        : pct >= 60
          ? 'نتيجة جيدة جداً! راجع تفاصيل الأسئلة لرفع مستواك أكثر'
          : 'لا بأس — راجع أخطاءك بالأسفل وجرّب المحاولة مجدداً';

    const toggleCollapse = (qId: string) => {
      setCollapsedIds((prev) => ({ ...prev, [qId]: !prev[qId] }));
    };

    const reviewItems = ordered.map((q, idx) => {
      const ans = attempt.answers[q.id];
      const key = getReviewKeyForAttempt(attempt.id, q.id);
      const isEssay = q.questionType === 'essay';
      const isPending =
        isEssay && (ans?.manualRawScore === null || ans?.manualRawScore === undefined);
      const isCorrect = !isPending && (ans?.weightedScore ?? 0) > 0 &&
        (isEssay
          ? (ans?.manualRawScore ?? 0) >= q.rawPoints * 0.5
          : (ans?.autoRawScore ?? 0) >= q.rawPoints);

      return { q, idx, ans, key, isEssay, isPending, isCorrect };
    });

    const filteredReview = reviewItems.filter((item) => {
      if (reviewFilter === 'correct') return item.isCorrect;
      if (reviewFilter === 'wrong') return !item.isCorrect && !item.isPending;
      if (reviewFilter === 'pending') return item.isPending;
      return true;
    });

    return (
      <div className="mx-auto max-w-4xl space-y-6 px-4 pt-6 sm:px-6">
        {/* Top Action Bar */}
        <div className="app-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-4">
          <div>
            <h1 className="font-heading text-lg font-black text-slate-900 dark:text-white">
              نتائج الاختبار
            </h1>
            <p className="text-xs font-semibold text-slate-500">{exam.title}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/tickets"
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2 text-xs font-extrabold text-[#0080FF] transition hover:bg-[#0080FF] hover:text-white dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              تواصل مع الأدمن
            </Link>
            <button
              type="button"
              onClick={() => navigate(`/subjects/${exam.folderId}`)}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              اختبار آخر
            </button>
            <Link
              to="/"
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Home className="h-3.5 w-3.5" />
              الرئيسية
            </Link>
          </div>
        </div>

        {/* Ultra-Modern Gradient Hero Score Card with SVG Circular Progress Ring */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-l from-[#0E335D] via-[#0952A8] to-[#0080FF] p-6 text-white shadow-[0_24px_50px_-16px_rgba(0,100,210,0.45)] sm:p-9">
          {/* Subtle Modern Background Orbs */}
          <div className="pointer-events-none absolute -top-20 -left-20 h-64 w-64 rounded-full bg-[#4BF7A1]/15 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 right-10 h-64 w-64 rounded-full bg-sky-300/15 blur-3xl" />

          <div className="relative z-10 flex flex-col items-center gap-8 md:flex-row md:justify-between">
            {/* Circular SVG Score Ring Gauge */}
            <div className="relative flex h-44 w-44 shrink-0 items-center justify-center">
              <svg viewBox="0 0 156 156" className="h-full w-full -rotate-90">
                <circle
                  cx="78"
                  cy="78"
                  r={ringRadius}
                  fill="none"
                  stroke="rgba(255,255,255,0.14)"
                  strokeWidth="12"
                />
                <circle
                  cx="78"
                  cy="78"
                  r={ringRadius}
                  fill="none"
                  stroke={ringStroke}
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="transition-all duration-700 ease-out"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-heading text-4xl font-black tracking-tight text-white">
                  {pct}%
                </span>
                <span className="mt-0.5 text-xs font-bold text-blue-100">
                  {earned} / {maxScore}
                </span>
              </div>
            </div>

            {/* Right Info + 3 Frosted-Glass Stat Tiles */}
            <div className="flex-1 space-y-5 text-center md:text-right">
              <div className="space-y-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-extrabold ${badgeCls}`}
                >
                  {attempt.needsManualGrading ? (
                    <>
                      <Hourglass className="h-3.5 w-3.5" />
                      بانتظار تصحيح المقالي
                    </>
                  ) : (
                    <>
                      <Trophy className="h-3.5 w-3.5" />
                      تم التصحيح النهائي
                    </>
                  )}
                </span>

                <h2 className="font-heading text-2xl font-black sm:text-3xl">
                  حصلت على {earned} من {maxScore} درجات
                </h2>
                <p className="text-sm font-medium text-blue-100/95">{statusMessage}</p>
              </div>

              {/* 3 Frosted-Glass Stat Cards */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-2xl border border-white/15 bg-white/10 p-3.5 backdrop-blur-md">
                  <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-blue-100 md:justify-start">
                    <Target className="h-4 w-4 text-[#4BF7A1]" />
                    <span>المكتسبة</span>
                  </div>
                  <div className="mt-1.5 font-heading text-2xl font-black text-white">{earned}</div>
                </div>

                <div className="rounded-2xl border border-white/15 bg-white/10 p-3.5 backdrop-blur-md">
                  <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-blue-100 md:justify-start">
                    <XCircle className="h-4 w-4 text-rose-300" />
                    <span>المفقودة</span>
                  </div>
                  <div className="mt-1.5 font-heading text-2xl font-black text-white">{lost}</div>
                </div>

                <div className="rounded-2xl border border-white/15 bg-white/10 p-3.5 backdrop-blur-md">
                  <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-blue-100 md:justify-start">
                    <Clock className="h-4 w-4 text-[#FFE866]" />
                    <span>الوقت</span>
                  </div>
                  <div className="mt-1.5 font-heading text-xl font-black text-white sm:text-2xl">
                    {timeTaken}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Review Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-lg font-black text-slate-900 dark:text-white">
            مراجعة الأسئلة ({filteredReview.length})
          </h2>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'all', label: `الكل (${reviewItems.length})` },
              { id: 'correct', label: `صحيحة (${reviewItems.filter((i) => i.isCorrect).length})` },
              {
                id: 'wrong',
                label: `خاطئة (${reviewItems.filter((i) => !i.isCorrect && !i.isPending).length})`,
              },
              ...(reviewItems.some((i) => i.isPending)
                ? [
                    {
                      id: 'pending',
                      label: `بانتظار التصحيح (${reviewItems.filter((i) => i.isPending).length})`,
                    },
                  ]
                : []),
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setReviewFilter(f.id as typeof reviewFilter)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-extrabold transition ${
                  reviewFilter === f.id
                    ? 'bg-[#0E335D] text-white dark:bg-[#0080FF]'
                    : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Collapsible Question Review Cards (Matches Reference Screenshot 2!) */}
        <div className="space-y-4">
          {filteredReview.map(({ q, idx, ans, key, isPending, isCorrect }) => {
            const isCollapsed = Boolean(collapsedIds[q.id]);
            const optionLetters = ['A', 'B', 'C', 'D', 'E', 'F'];

            return (
              <div key={q.id} className="app-card overflow-hidden rounded-3xl">
                {/* Accordion Header */}
                <button
                  type="button"
                  onClick={() => toggleCollapse(q.id)}
                  className="flex w-full items-center justify-between gap-3 p-5 text-right transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <span
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                        isPending
                          ? 'bg-amber-100 text-amber-600'
                          : isCorrect
                            ? 'bg-emerald-100 text-emerald-600'
                            : 'bg-rose-100 text-rose-600'
                      }`}
                    >
                      {isPending ? (
                        <Hourglass className="h-5 w-5" />
                      ) : isCorrect ? (
                        <CheckCircle2 className="h-5 w-5" />
                      ) : (
                        <XCircle className="h-5 w-5" />
                      )}
                    </span>

                    <div className="min-w-0">
                      <div className="font-heading text-base font-extrabold text-slate-900 dark:text-white">
                        {idx + 1}. {q.prompt}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-bold text-slate-500">
                        <span>
                          {isPending
                            ? 'بانتظار تصحيح المدرّس'
                            : `الدرجة الموزونة: ${ans?.weightedScore ?? 0}`}
                        </span>
                        {q.unitTag && (
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] dark:bg-slate-800">
                            {q.unitTag}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {isCollapsed ? (
                    <ChevronDown className="h-5 w-5 shrink-0 text-slate-400" />
                  ) : (
                    <ChevronUp className="h-5 w-5 shrink-0 text-slate-400" />
                  )}
                </button>

                {/* Accordion Body */}
                {!isCollapsed && (
                  <div className="space-y-4 border-t border-slate-100 px-5 pt-4 pb-6 dark:border-slate-800">
                    {q.imageUrl && (
                      <img
                        src={q.imageUrl}
                        alt="صورة السؤال"
                        className="max-h-72 rounded-2xl border border-slate-200 object-contain dark:border-slate-700"
                      />
                    )}
                    {q.mathLatex && <MathBlock latex={q.mathLatex} />}
                    {q.codeSnippet && (
                      <pre className="code-block overflow-x-auto rounded-2xl bg-slate-900 p-4 text-xs text-slate-100">
                        <code>{q.codeSnippet}</code>
                      </pre>
                    )}

                    {/* 2x2 Option Grid with A/B/C/D Circular Badges for Single/Multiple Choice */}
                    {(q.questionType === 'single_choice' || q.questionType === 'multiple_choice') &&
                      q.options && (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {q.options.map((opt, optIdx) => {
                            const letter = optionLetters[optIdx] ?? String(optIdx + 1);
                            const studentPicked =
                              ans?.payload.type === 'single_choice'
                                ? ans.payload.optionId === opt.id
                                : ans?.payload.type === 'multiple_choice'
                                  ? ans.payload.optionIds.includes(opt.id)
                                  : false;
                            const isRightOption =
                              key &&
                              (Array.isArray(key.correctAnswer)
                                ? key.correctAnswer.includes(opt.id)
                                : key.correctAnswer === opt.id);

                            const cardCls = isRightOption
                              ? 'border-emerald-400 bg-emerald-50/80 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200'
                              : studentPicked && !isRightOption
                                ? 'border-rose-400 bg-rose-50/80 text-rose-950 dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-200'
                                : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300';

                            const badgeCls = isRightOption
                              ? 'bg-[#10B981] text-white'
                              : studentPicked && !isRightOption
                                ? 'bg-rose-500 text-white'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';

                            return (
                              <div
                                key={opt.id}
                                className={`flex items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3.5 text-sm font-bold ${cardCls}`}
                              >
                                <div className="flex items-center gap-3">
                                  <span
                                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-black ${badgeCls}`}
                                  >
                                    {letter}
                                  </span>
                                  <span>{opt.text}</span>
                                </div>
                                {isRightOption && (
                                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                                )}
                                {studentPicked && !isRightOption && (
                                  <XCircle className="h-5 w-5 shrink-0 text-rose-500" />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                    {/* Other Question Types Summary Box */}
                    {q.questionType !== 'single_choice' && q.questionType !== 'multiple_choice' && (
                      <div className="rounded-2xl bg-slate-50 p-4 text-sm dark:bg-slate-800/60">
                        <div className="text-xs font-bold text-slate-500">إجابتك:</div>
                        <div className="mt-1 font-bold text-slate-900 dark:text-white">
                          {(() => {
                            if (!ans) return 'لم تُجب';
                            const p = ans.payload;
                            if (p.type === 'true_false')
                              return p.value === true ? 'صح ✓' : p.value === false ? 'خطأ ✗' : '—';
                            if (p.type === 'fill_blank') return p.text || '—';
                            if (p.type === 'matching')
                              return (
                                Object.entries(p.pairs)
                                  .map(
                                    ([l, r]) =>
                                      `${q.matchingLeft?.find((x) => x.id === l)?.text} ← ${
                                        q.matchingRight?.find((x) => x.id === r)?.text
                                      }`
                                  )
                                  .join(' | ') || '—'
                              );
                            if (p.type === 'essay') return p.text || '—';
                            return '—';
                          })()}
                        </div>
                        {ans?.payload.type === 'essay' && ans.payload.attachmentDataUrl && (
                          <img
                            src={ans.payload.attachmentDataUrl}
                            alt={ans.payload.attachmentName ?? 'مرفق المقالي'}
                            className="mt-3 max-h-48 rounded-xl object-contain"
                          />
                        )}
                      </div>
                    )}

                    {ans?.graderFeedback && (
                      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                        <span className="font-extrabold">ملاحظة المدرّس: </span>
                        {ans.graderFeedback}
                      </div>
                    )}

                    {key?.explanation && (
                      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs leading-relaxed text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
                        <span className="font-extrabold">الشرح: </span>
                        {key.explanation}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. Results List View (/results)
  // =========================================================================
  const myAttempts = attempts.filter((a) => a.userId === currentUser?.userId);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 pt-8 sm:px-6">
      <div>
        <h1 className="font-heading text-2xl font-black text-slate-900 sm:text-3xl dark:text-white">
          نتائجي ومحاولاتي
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          اضغط على أي محاولة لعرض بطاقة النتيجة التفصيلية ومراجعة كل سؤال وإجابته.
        </p>
      </div>

      {myAttempts.length === 0 ? (
        <div className="app-card rounded-3xl p-10 text-center text-sm text-slate-500">
          لم تخض أي اختبار بعد. ابدأ من مجلدات المواد في الرئيسية!
        </div>
      ) : (
        <div className="space-y-3.5">
          {myAttempts.map((att) => {
            const exam = exams.find((e) => e.id === att.examId);
            const pct =
              att.score !== null && att.maxScore > 0
                ? Math.round((att.score / att.maxScore) * 100)
                : null;
            return (
              <div
                key={att.id}
                className="app-card app-card-hover flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5"
              >
                <div className="flex items-start gap-3.5">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EAF4FF] text-[#0080FF] dark:bg-blue-950/60 dark:text-blue-300">
                    <FileCheck2 className="h-6 w-6" />
                  </div>
                  <div>
                    <div className="font-heading text-base font-extrabold text-slate-900 dark:text-white">
                      {exam?.title ?? 'اختبار'}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>المحاولة #{att.attemptNumber}</span>
                      <span>•</span>
                      {att.status === 'in_progress' ? (
                        <span className="inline-flex items-center gap-1 font-bold text-[#0080FF]">
                          <Clock className="h-3.5 w-3.5" />
                          قيد الحل
                        </span>
                      ) : att.needsManualGrading ? (
                        <span className="inline-flex items-center gap-1 font-bold text-amber-600">
                          <Hourglass className="h-3.5 w-3.5" />
                          بانتظار تصحيح المقالي
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-600">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          مكتمل ({pct}%)
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {att.score !== null && (
                    <span className="font-heading text-xl font-black text-[#0080FF] dark:text-[#48CFFF]">
                      {att.score} / {att.maxScore}
                    </span>
                  )}
                  {att.status === 'in_progress' ? (
                    <Link
                      to={`/exam/${att.examId}`}
                      className="touch-target inline-flex items-center rounded-xl bg-[#1F8A4C] px-5 py-2.5 text-xs font-extrabold text-white"
                    >
                      استكمال الاختبار
                    </Link>
                  ) : (
                    <Link
                      to={`/results/${att.id}`}
                      className="touch-target inline-flex items-center rounded-xl bg-[#0080FF] px-5 py-2.5 text-xs font-extrabold text-white transition hover:bg-[#0861C5]"
                    >
                      عرض النتيجة والمراجعة
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
