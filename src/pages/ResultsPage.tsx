import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Clock, FileCheck2, Hourglass } from 'lucide-react';
import { MathBlock } from '../components/MathBlock';
import { useApp } from '../context/AppContext';

export const ResultsPage: React.FC = () => {
  const { attemptId } = useParams<{ attemptId?: string }>();
  const { currentUser, attempts, exams, getQuestionsForExam, getReviewKeyForAttempt } = useApp();

  // Detail Review View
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

    return (
      <div className="mx-auto max-w-5xl space-y-6 px-4 pt-8 sm:px-6">
        <div className="app-card rounded-3xl p-6 sm:p-8">
          <Link
            to="/results"
            className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0080FF] hover:underline"
          >
            <ArrowRight className="h-4 w-4" />
            العودة إلى نتائجي
          </Link>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-heading text-2xl font-black text-slate-900 dark:text-white">
                {exam.title}
              </h1>
              <p className="mt-1 text-xs text-slate-500">
                المحاولة #{attempt.attemptNumber} •{' '}
                {attempt.submittedAt
                  ? new Date(attempt.submittedAt).toLocaleString('ar-EG')
                  : 'جارية'}
              </p>
            </div>

            <div className="flex items-center gap-3">
              {attempt.needsManualGrading && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3.5 py-1.5 text-xs font-extrabold text-amber-800">
                  <Hourglass className="h-3.5 w-3.5" />
                  بانتظار تصحيح المقالي
                </span>
              )}
              <div className="rounded-2xl bg-[#0080FF] px-5 py-3 text-center text-white shadow-md shadow-blue-500/20">
                <div className="font-heading text-2xl font-black">
                  {attempt.score ?? 0} / {attempt.maxScore}
                </div>
                <div className="text-[11px] text-blue-100">
                  {attempt.needsManualGrading ? 'الدرجة التلقائية حتى الآن' : 'الدرجة النهائية'}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Question-by-Question Review */}
        <div className="space-y-4">
          {ordered.map((q, idx) => {
            const ans = attempt.answers[q.id];
            const key = getReviewKeyForAttempt(attempt.id, q.id);
            const isEssay = q.questionType === 'essay';
            const isPendingEssay = isEssay && (ans?.manualRawScore === null || ans?.manualRawScore === undefined);

            return (
              <div key={q.id} className="app-card rounded-2xl p-5 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#0080FF] dark:text-blue-300">
                    سؤال {idx + 1}
                  </span>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-extrabold ${
                      isPendingEssay
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {isPendingEssay
                      ? 'بانتظار تصحيح المدرّس'
                      : `الدرجة الموزونة: ${ans?.weightedScore ?? 0}`}
                  </span>
                </div>

                <h3 className="mt-2 font-heading text-base font-extrabold text-slate-900 dark:text-white">
                  {q.prompt}
                </h3>
                {q.mathLatex && <MathBlock latex={q.mathLatex} />}
                {q.codeSnippet && (
                  <pre className="code-block my-3 overflow-x-auto rounded-xl bg-slate-900 p-3 text-xs text-slate-100">
                    <code>{q.codeSnippet}</code>
                  </pre>
                )}

                <div className="mt-3 rounded-xl bg-slate-50 p-3.5 text-sm dark:bg-slate-800/60">
                  <div className="text-xs font-bold text-slate-500">إجابتك:</div>
                  <div className="mt-1 font-semibold text-slate-900 dark:text-white">
                    {(() => {
                      if (!ans) return 'لم تُجب';
                      const p = ans.payload;
                      switch (p.type) {
                        case 'single_choice':
                          return q.options?.find((o) => o.id === p.optionId)?.text ?? '—';
                        case 'multiple_choice':
                          return (
                            p.optionIds
                              .map((id) => q.options?.find((o) => o.id === id)?.text)
                              .filter(Boolean)
                              .join(' ، ') || '—'
                          );
                        case 'true_false':
                          return p.value === true ? 'صح' : p.value === false ? 'خطأ' : '—';
                        case 'fill_blank':
                          return p.text || '—';
                        case 'matching':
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
                        case 'essay':
                          return p.text || '—';
                      }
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

                {ans?.graderFeedback && (
                  <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                    <span className="font-extrabold">ملاحظة المدرّس: </span>
                    {ans.graderFeedback}
                  </div>
                )}

                {key && (
                  <div className="mt-3 rounded-xl border border-emerald-200 bg-[#CBEFD0]/45 p-3.5 text-xs text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
                    {key.correctAnswer !== null && (
                      <div className="font-extrabold">
                        الإجابة الصحيحة:{' '}
                        {q.questionType === 'single_choice'
                          ? q.options?.find((o) => o.id === key.correctAnswer)?.text
                          : q.questionType === 'true_false'
                            ? key.correctAnswer
                              ? 'صح'
                              : 'خطأ'
                            : Array.isArray(key.correctAnswer)
                              ? key.correctAnswer
                                  .map((id) => q.options?.find((o) => o.id === id)?.text)
                                  .join(' ، ')
                              : typeof key.correctAnswer === 'object'
                                ? 'تم التحقق وفق أزواج التوصيل المعتمدة'
                                : String(key.correctAnswer)}
                      </div>
                    )}
                    {key.explanation && <div className="mt-1 font-medium">{key.explanation}</div>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Results List View
  const myAttempts = attempts.filter((a) => a.userId === currentUser?.userId);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 pt-8 sm:px-6">
      <div>
        <h1 className="font-heading text-2xl font-black text-slate-900 sm:text-3xl dark:text-white">
          نتائجي ومحاولاتي
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          تابع درجاتك وراجع إجاباتك وشروحات الأسئلة بعد التسليم.
        </p>
      </div>

      {myAttempts.length === 0 ? (
        <div className="app-card rounded-3xl p-10 text-center text-sm text-slate-500">
          لم تخض أي اختبار بعد. ابدأ من المواد الدراسية في الرئيسية!
        </div>
      ) : (
        <div className="space-y-3">
          {myAttempts.map((att) => {
            const exam = exams.find((e) => e.id === att.examId);
            return (
              <div
                key={att.id}
                className="app-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5"
              >
                <div className="flex items-start gap-3">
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
                          مكتمل ومصحح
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
                      className="touch-target inline-flex items-center rounded-xl bg-[#1F8A4C] px-4 py-2 text-xs font-extrabold text-white"
                    >
                      استكمال
                    </Link>
                  ) : (
                    <Link
                      to={`/results/${att.id}`}
                      className="touch-target inline-flex items-center rounded-xl bg-[#EAF4FF] px-4 py-2 text-xs font-extrabold text-[#0080FF] transition hover:bg-[#0080FF] hover:text-white dark:bg-blue-950/50 dark:text-blue-300"
                    >
                      مراجعة الإجابات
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
