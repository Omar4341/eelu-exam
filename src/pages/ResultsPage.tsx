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
        <div className="app-card rounded-3xl p-10 text-center text-sm text-slate-500">
          المحاولة غير موجودة.
        </div>
      );
    }

    const questions = getQuestionsForExam(exam.id);
    const ordered = attempt.questionOrder
      .map((id) => questions.find((q) => q.id === id))
      .filter((q): q is NonNullable<typeof q> => Boolean(q));

    return (
      <div className="space-y-6">
        <div className="app-card rounded-3xl p-6 sm:p-8">
          <Link
            to="/results"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline"
          >
            <ArrowRight className="h-4 w-4" />
            العودة إلى نتائجي
          </Link>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-heading text-2xl font-extrabold text-slate-900 dark:text-white">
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
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3.5 py-1.5 text-xs font-bold text-amber-800">
                  <Hourglass className="h-3.5 w-3.5" />
                  بانتظار تصحيح المقالي
                </span>
              )}
              <div className="rounded-2xl bg-gradient-to-l from-[#1255B0] to-[#1E75E5] px-5 py-3 text-center text-white">
                <div className="font-heading text-2xl font-extrabold">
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

            return (
              <div key={q.id} className="app-card rounded-2xl p-5 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-blue-700 dark:text-blue-300">
                    سؤال {idx + 1}
                  </span>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {isEssay && ans?.manualRawScore === undefined
                      ? 'بانتظار التصحيح'
                      : `الدرجة الموزونة: ${ans?.weightedScore ?? 0}`}
                  </span>
                </div>

                <h3 className="mt-2 font-heading text-base font-bold text-slate-900 dark:text-white">
                  {q.prompt}
                </h3>
                {q.mathLatex && <MathBlock latex={q.mathLatex} />}
                {q.codeSnippet && (
                  <pre className="code-block my-3 overflow-x-auto rounded-xl bg-slate-900 p-3 text-xs text-slate-100">
                    <code>{q.codeSnippet}</code>
                  </pre>
                )}

                <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
                  <div className="text-xs font-semibold text-slate-500">إجابتك:</div>
                  <div className="mt-1 font-medium text-slate-900 dark:text-white">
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
                </div>

                {ans?.graderFeedback && (
                  <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                    <span className="font-bold">ملاحظة المدرّس: </span>
                    {ans.graderFeedback}
                  </div>
                )}

                {key && (
                  <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
                    {key.correctAnswer !== null && (
                      <div className="font-bold">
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
                    {key.explanation && <div className="mt-1">{key.explanation}</div>}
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
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-extrabold text-slate-900 dark:text-white">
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
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-50 text-[#1565C0] dark:bg-blue-950/60 dark:text-blue-300">
                    <FileCheck2 className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-heading text-base font-bold text-slate-900 dark:text-white">
                      {exam?.title ?? 'اختبار'}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>المحاولة #{att.attemptNumber}</span>
                      <span>•</span>
                      {att.status === 'in_progress' ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-blue-600">
                          <Clock className="h-3.5 w-3.5" />
                          قيد الحل
                        </span>
                      ) : att.needsManualGrading ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-600">
                          <Hourglass className="h-3.5 w-3.5" />
                          بانتظار تصحيح المقالي
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-600">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          مكتمل ومصحح
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {att.score !== null && (
                    <span className="font-heading text-lg font-extrabold text-[#1565C0] dark:text-blue-400">
                      {att.score} / {att.maxScore}
                    </span>
                  )}
                  {att.status === 'in_progress' ? (
                    <Link
                      to={`/exam/${att.examId}`}
                      className="touch-target rounded-xl bg-[#1F8A4C] px-4 py-2 text-xs font-bold text-white"
                    >
                      استكمال
                    </Link>
                  ) : (
                    <Link
                      to={`/results/${att.id}`}
                      className="touch-target rounded-xl bg-[#EEF4FD] px-4 py-2 text-xs font-bold text-[#1565C0] hover:bg-[#1565C0] hover:text-white dark:bg-blue-950/50 dark:text-blue-300"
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
