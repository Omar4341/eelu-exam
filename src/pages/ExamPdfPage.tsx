import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileDown,
  FileText,
  Lock,
  Printer,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ExamPdfSheet } from '../components/ExamPdfSheet';
import { examService } from '../services/examService';
import { isSupabaseConfigured } from '../lib/supabase';
import type { ExamPdfBundle } from '../types/domain';

export const ExamPdfPage: React.FC = () => {
  const { examId } = useParams<{ examId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const {
    currentUser,
    catalogLoading,
    folders,
    exams,
    studyGuides,
    getQuestionsForExam,
    getAdminQuestionKey,
  } = useApp();

  const isAdmin = currentUser?.role === 'admin';
  const initialSolved = searchParams.get('mode') === 'solved';

  const [includeAnswers, setIncludeAnswers] = useState<boolean>(initialSolved);
  const [includeExplanations, setIncludeExplanations] = useState<boolean>(true);
  const [includeUnitReviews, setIncludeUnitReviews] = useState<boolean>(true);
  const [pageBreakPerChapter, setPageBreakPerChapter] = useState<boolean>(false);

  const [bundles, setBundles] = useState<{
    unsolved?: ExamPdfBundle;
    solved?: ExamPdfBundle;
  }>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeCacheKey = includeAnswers ? 'solved' : 'unsolved';
  const activeBundle = bundles[activeCacheKey];

  // Local fallback bundle when running without Supabase (dev/demo mode)
  const localFallbackBundle = useMemo<ExamPdfBundle | null>(() => {
    if (isSupabaseConfigured || !examId) return null;
    const exam = exams.find((e) => e.id === examId);
    if (!exam) return null;
    const folder = folders.find((f) => f.id === exam.folderId);
    const questions = getQuestionsForExam(exam.id);
    const keys: ExamPdfBundle['keys'] = {};
    if (includeAnswers) {
      for (const q of questions) {
        const k = getAdminQuestionKey(q.id);
        if (k) keys[q.id] = k;
      }
    }
    const guide = studyGuides.find((g) => g.examId === exam.id);
    return {
      exam,
      folder,
      includeAnswers,
      questions,
      keys,
      unitReviews: guide?.unitReviews ?? [],
    };
  }, [examId, exams, folders, getQuestionsForExam, getAdminQuestionKey, includeAnswers, studyGuides]);

  useEffect(() => {
    if (!examId) return;
    if (!isSupabaseConfigured) {
      setLoading(false);
      if (localFallbackBundle && !isAdmin && !localFallbackBundle.exam.allowPdfDownload) {
        setErrorCode('42501');
        setErrorMsg('تحميل هذا الامتحان بصيغة PDF غير مفعل حالياً من إدارة المنصة.');
      } else {
        setErrorCode(null);
        setErrorMsg(null);
      }
      return;
    }

    if (bundles[activeCacheKey]) {
      setLoading(false);
      setErrorCode(null);
      setErrorMsg(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorCode(null);
    setErrorMsg(null);

    examService
      .fetchExamPdfBundleRemote(examId, includeAnswers)
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.bundle) {
          setBundles((prev) => ({ ...prev, [activeCacheKey]: res.bundle }));
        } else {
          setErrorCode(res.code ?? 'ERROR');
          if (res.code === '42501') {
            setErrorMsg(
              res.error?.toLowerCase().includes('sign in')
                ? 'يرجى تسجيل الدخول أولاً لتحميل هذا الامتحان بصيغة PDF.'
                : 'تحميل هذا الامتحان بصيغة PDF غير مفعل حالياً من إدارة المنصة.'
            );
          } else if (res.code === 'P0002') {
            setErrorMsg('الامتحان المطلوب غير موجود أو تم حذفه.');
          } else {
            setErrorMsg(res.error ?? 'تعذر تجهيز ملف الامتحان حالياً.');
          }
        }
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setErrorCode('NETWORK');
        setErrorMsg('تعذر الاتصال بالخادم لتجهيز ملف PDF.');
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeCacheKey, bundles, examId, includeAnswers, isAdmin, localFallbackBundle]);

  const resolvedBundle = isSupabaseConfigured ? activeBundle : localFallbackBundle ?? undefined;

  const handleSwitchMode = (solved: boolean) => {
    setIncludeAnswers(solved);
    setSearchParams(solved ? { mode: 'solved' } : {}, { replace: true });
  };

  const handlePrintPdf = () => {
    if (!resolvedBundle) return;
    const prevTitle = document.title;
    const suffix = includeAnswers ? 'بالإجابات والشرح' : 'بدون إجابات';
    const safeTitle = `${resolvedBundle.exam.title.replace(/[\\/:*?"<>|]+/g, ' ').trim()} (${suffix}) - ETQAN`;
    document.title = safeTitle;

    let restored = false;
    const restore = () => {
      if (restored) return;
      restored = true;
      document.title = prevTitle;
      window.removeEventListener('afterprint', restore);
    };

    window.addEventListener('afterprint', restore);
    window.print();
    window.setTimeout(restore, 3500);
  };

  if ((loading || catalogLoading) && !resolvedBundle && !errorMsg) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <div className="app-card rounded-3xl p-10">
          <div className="mx-auto h-9 w-9 animate-spin rounded-full border-3 border-blue-200 border-t-[#0080FF] dark:border-slate-700 dark:border-t-sky-400" />
          <h2 className="mt-4 font-heading text-lg font-black text-slate-900 dark:text-white">
            جاري تجهيز نسخة الامتحان للطباعة PDF...
          </h2>
          <p className="mt-1 text-sm font-medium text-slate-500 dark:text-slate-400">
            يتم تنسيق الأسئلة والشباتر بنفس أسلوب المنصة
          </p>
        </div>
      </div>
    );
  }

  if (errorMsg || !resolvedBundle) {
    const needsLogin = errorMsg?.includes('تسجيل الدخول');
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="app-card rounded-3xl p-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
            <Lock className="h-7 w-7" />
          </div>
          <h2 className="mt-4 font-heading text-xl font-black text-slate-900 dark:text-white">
            {errorCode === '42501' ? 'تحميل PDF غير متاح حالياً' : 'تعذر فتح نسخة PDF'}
          </h2>
          <p className="mt-2 text-sm leading-relaxed font-semibold text-slate-600 dark:text-slate-300">
            {errorMsg ?? 'لم يتم العثور على بيانات هذا الامتحان.'}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {needsLogin && (
              <Link
                to="/login"
                className="touch-target inline-flex items-center gap-2 rounded-2xl bg-[#0080FF] px-6 py-3 font-heading text-sm font-extrabold text-white transition hover:bg-[#0861C5]"
              >
                تسجيل الدخول
              </Link>
            )}
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="touch-target inline-flex cursor-pointer items-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-extrabold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <ArrowRight className="h-4 w-4" />
              العودة
            </button>
          </div>
        </div>
      </div>
    );
  }

  const hasUnitReviews = resolvedBundle.unitReviews.length > 0;
  const backTarget = resolvedBundle.folder?.id
    ? `/subjects/${resolvedBundle.folder.id}`
    : '/subjects';

  return (
    <div className="min-h-screen pb-14 print:min-h-0 print:bg-white print:pb-0">
      {/* ================================================================= */}
      {/* FLOATING CONTROL TOOLBAR (SCREEN ONLY — HIDDEN ON PRINT/PDF)      */}
      {/* ================================================================= */}
      <div className="mx-auto max-w-5xl px-4 pt-4 pb-5 print:hidden">
        <div className="app-card rounded-3xl p-4 sm:p-5">
          {/* Top Row: Back + Title + Print CTA */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => navigate(backTarget)}
                className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-600 transition hover:border-[#0080FF] hover:text-[#0080FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                aria-label="العودة للمادة"
                title="العودة للمادة"
              >
                <ArrowRight className="h-4 w-4" />
              </button>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-extrabold text-[#0080FF] dark:bg-sky-500/15 dark:text-sky-300">
                    <FileDown className="h-3 w-3" />
                    تصدير الامتحان PDF
                  </span>
                  {isAdmin && !resolvedBundle.exam.allowPdfDownload && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                      <ShieldCheck className="h-3 w-3" />
                      معاينة أدمن — التحميل مغلق للطلاب حالياً
                    </span>
                  )}
                </div>
                <h1 className="mt-1 font-heading text-base font-black text-slate-900 sm:text-lg dark:text-white">
                  {resolvedBundle.exam.title}
                </h1>
              </div>
            </div>

            <button
              type="button"
              disabled={loading}
              onClick={handlePrintPdf}
              className="touch-target inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0B3C7D] px-5 py-3 font-heading text-sm font-black text-white shadow-md shadow-blue-900/20 transition hover:bg-[#0080FF] disabled:opacity-50 sm:w-auto"
            >
              <Printer className="h-4 w-4" />
              <span>حفظ / تحميل PDF الآن</span>
            </button>
          </div>

          {/* Second Row: Mode Switcher + Customization Options */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            {/* Unsolved vs Solved Segmented Control */}
            <div className="grid w-full grid-cols-1 gap-1 rounded-2xl bg-slate-100 p-1 sm:inline-flex sm:w-auto sm:gap-0 dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => handleSwitchMode(false)}
                className={`flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black transition sm:flex-initial ${
                  !includeAnswers
                    ? 'bg-white text-[#0B3C7D] shadow-xs dark:bg-slate-900 dark:text-sky-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                <span>بدون إجابات (ورقة امتحان)</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode(true)}
                className={`flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black transition sm:flex-initial ${
                  includeAnswers
                    ? 'bg-[#10B981] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>بالإجابات النموذجية والشرح</span>
              </button>
            </div>

            {/* Extra Clean Checkboxes */}
            <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-slate-700 dark:text-slate-200">
              {includeAnswers && (
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800/60">
                  <input
                    type="checkbox"
                    checked={includeExplanations}
                    onChange={(e) => setIncludeExplanations(e.target.checked)}
                    className="h-4 w-4 accent-[#0080FF]"
                  />
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                  <span>تضمين شرح التصحيح</span>
                </label>
              )}

              {hasUnitReviews && (
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800/60">
                  <input
                    type="checkbox"
                    checked={includeUnitReviews}
                    onChange={(e) => setIncludeUnitReviews(e.target.checked)}
                    className="h-4 w-4 accent-[#0080FF]"
                  />
                  <BookOpen className="h-3.5 w-3.5 text-[#0080FF]" />
                  <span>تضمين مراجعة الشباتر</span>
                </label>
              )}

              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-slate-800/60">
                <input
                  type="checkbox"
                  checked={pageBreakPerChapter}
                  onChange={(e) => setPageBreakPerChapter(e.target.checked)}
                  className="h-4 w-4 accent-[#0080FF]"
                />
                <span>كل شابتر في صفحة جديدة</span>
              </label>
            </div>
          </div>

          <p className="mt-3 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            نصيحة: عند الضغط على «حفظ / تحميل PDF الآن» اختر <strong>Save as PDF (حفظ كـ PDF)</strong> وفعّل خيار <strong>Background graphics</strong> عشان الألوان والجداول تنزل بأعلى جودة.
          </p>
        </div>
      </div>

      {/* ================================================================= */}
      {/* LIVE A4 PREVIEW & PRINT SHEET                                     */}
      {/* ================================================================= */}
      <div className="px-3 sm:px-6 print:px-0">
        {loading ? (
          <div className="mx-auto max-w-[210mm] rounded-3xl bg-white p-12 text-center shadow-sm">
            <div className="mx-auto h-8 w-8 animate-spin rounded-full border-3 border-blue-200 border-t-[#0080FF]" />
            <p className="mt-3 text-sm font-bold text-slate-500">جاري تحميل الإجابات النموذجية...</p>
          </div>
        ) : (
          <ExamPdfSheet
            exam={resolvedBundle.exam}
            folder={resolvedBundle.folder}
            questions={resolvedBundle.questions}
            keys={resolvedBundle.keys}
            unitReviews={resolvedBundle.unitReviews}
            includeAnswers={includeAnswers}
            includeExplanations={includeExplanations}
            includeUnitReviews={includeUnitReviews}
            pageBreakPerChapter={pageBreakPerChapter}
            preview
          />
        )}
      </div>
    </div>
  );
};
