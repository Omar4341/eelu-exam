import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  FileDown,
  FileText,
  Folder as FolderIcon,
  FolderOpen,
  Home,
  Hourglass,
  Languages,
  LayoutGrid,
  MessageSquareWarning,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Target,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import { FolderCoverImage } from '../components/FolderCoverImage';
import { getTextDirection, MathBlock, RichMathText, splitPromptOriginBadge } from '../components/MathBlock';
import { ProtectedImage } from '../components/ProtectedImage';
import { useApp } from '../context/AppContext';
import { translateText } from '../lib/translate';
import { isSupabaseConfigured } from '../lib/supabase';
import { examService } from '../services/examService';
import type { Attempt, AttemptAnswer, Folder, QuestionKey, StudentQuestion } from '../types/domain';

const SUBJECT_ACCENT: Record<
  Folder['icon'],
  { bar: string; mono: string; softBg: string; border: string; tab: string }
> = {
  code: {
    bar: 'bg-[#0080FF]',
    mono: 'text-[#0080FF] dark:text-sky-400',
    softBg: 'bg-blue-50/80 dark:bg-sky-500/10',
    border: 'border-blue-200/80 dark:border-sky-500/25',
    tab: 'bg-[#0080FF]/90 dark:bg-sky-500/80',
  },
  database: {
    bar: 'bg-indigo-500',
    mono: 'text-indigo-600 dark:text-indigo-400',
    softBg: 'bg-indigo-50/80 dark:bg-indigo-500/10',
    border: 'border-indigo-200/80 dark:border-indigo-500/25',
    tab: 'bg-indigo-500/90 dark:bg-indigo-400/80',
  },
  sigma: {
    bar: 'bg-emerald-500',
    mono: 'text-emerald-600 dark:text-emerald-400',
    softBg: 'bg-emerald-50/80 dark:bg-emerald-500/10',
    border: 'border-emerald-200/80 dark:border-emerald-500/25',
    tab: 'bg-emerald-500/90 dark:bg-emerald-400/80',
  },
  book: {
    bar: 'bg-amber-500',
    mono: 'text-amber-600 dark:text-amber-400',
    softBg: 'bg-amber-50/80 dark:bg-amber-500/10',
    border: 'border-amber-200/80 dark:border-amber-500/25',
    tab: 'bg-amber-500/90 dark:bg-amber-400/80',
  },
  network: {
    bar: 'bg-cyan-500',
    mono: 'text-cyan-600 dark:text-cyan-400',
    softBg: 'bg-cyan-50/80 dark:bg-cyan-500/10',
    border: 'border-cyan-200/80 dark:border-cyan-500/25',
    tab: 'bg-cyan-500/90 dark:bg-cyan-400/80',
  },
  layers: {
    bar: 'bg-rose-500',
    mono: 'text-rose-600 dark:text-rose-400',
    softBg: 'bg-rose-50/80 dark:bg-rose-500/10',
    border: 'border-rose-200/80 dark:border-rose-500/25',
    tab: 'bg-rose-500/90 dark:bg-rose-400/80',
  },
};

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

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

function getShortStudentAnswerLabel(q: StudentQuestion, ans: AttemptAnswer | undefined): string {
  if (!ans) return 'لم تُجب';
  const p = ans.payload;
  switch (p.type) {
    case 'single_choice': {
      if (!p.optionId) return 'لم تُجب';
      const idx = q.options?.findIndex((o) => o.id === p.optionId) ?? -1;
      return idx >= 0 ? OPTION_LETTERS[idx] : p.optionId;
    }
    case 'multiple_choice': {
      if (p.optionIds.length === 0) return 'لم تُجب';
      return p.optionIds
        .map((id) => {
          const idx = q.options?.findIndex((o) => o.id === id) ?? -1;
          return idx >= 0 ? OPTION_LETTERS[idx] : id;
        })
        .join('، ');
    }
    case 'true_false':
      return p.value === true ? 'صح' : p.value === false ? 'خطأ' : 'لم تُجب';
    case 'fill_blank':
      return p.text.trim() || 'لم تُجب';
    case 'matching':
      return Object.keys(p.pairs).length > 0 ? 'تم التوصيل' : 'لم تُجب';
    case 'essay':
      return p.text.trim() || p.attachmentDataUrl ? 'تمت الإجابة' : 'لم تُجب';
    case 'coding':
      return p.code.trim() ? 'تمت كتابة كود' : 'تدريب كود';
  }
}

function getShortCorrectAnswerLabel(q: StudentQuestion, key: QuestionKey | null): string | null {
  if (!key || key.correctAnswer === null || key.correctAnswer === undefined) return null;
  if (q.questionType === 'coding') return null;
  if (q.questionType === 'single_choice') {
    const idx = q.options?.findIndex((o) => o.id === key.correctAnswer) ?? -1;
    return idx >= 0 ? OPTION_LETTERS[idx] : String(key.correctAnswer);
  }
  if (q.questionType === 'multiple_choice' && Array.isArray(key.correctAnswer)) {
    return key.correctAnswer
      .map((id) => {
        const idx = q.options?.findIndex((o) => o.id === id) ?? -1;
        return idx >= 0 ? OPTION_LETTERS[idx] : id;
      })
      .join('، ');
  }
  if (q.questionType === 'true_false') {
    return key.correctAnswer ? 'صح' : 'خطأ';
  }
  if (q.questionType === 'fill_blank') {
    return String(key.correctAnswer);
  }
  return null;
}

export const ResultsPage: React.FC = () => {
  const { attemptId } = useParams<{ attemptId?: string }>();
  const { currentUser, authLoading, catalogLoading } = useApp();
  if (authLoading || catalogLoading) return <div role="status" className="p-10 text-center">جارٍ تحميل النتائج…</div>;
  return <ResultView key={(currentUser?.userId ?? 'guest') + '/' + (attemptId ?? '')} attemptId={attemptId} />;
};

interface ResultDetails {
  attempt: Attempt;
  keys: Record<string, QuestionKey>;
  keysUnavailable: boolean;
}

const ResultView: React.FC<{ attemptId?: string }> = ({ attemptId }) => {
  const navigate = useNavigate();
  const { currentUser, isGuest, attempts, exams, folders, users, getQuestionsForExam, getReviewKeyForAttempt, gradeEssayAnswer } =
    useApp();
  const [reviewFilter, setReviewFilter] = useState<'all' | 'correct' | 'wrong' | 'pending'>('all');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [highlightedQId, setHighlightedQId] = useState<string | null>(null);
  const [translatedExplanations, setTranslatedExplanations] = useState<Record<string, string>>({});
  const [translatingKey, setTranslatingKey] = useState<string | null>(null);
  const [aiExplanations, setAiExplanations] = useState<Record<string, string>>({});
  const [aiExplainLoading, setAiExplainLoading] = useState<string | null>(null);
  const [aiExplainError, setAiExplainError] = useState<Record<string, string>>({});
  const [inlineGrades, setInlineGrades] = useState<Record<string, { score: string; feedback: string }>>({});
  const [inlineSavedQId, setInlineSavedQId] = useState<string | null>(null);
  const [animatedPct, setAnimatedPct] = useState<number>(0);
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState<string>('all');
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});

  const userId = currentUser?.userId;
  const admin = currentUser?.role === 'admin';
  const cached = attemptId
    ? attempts.find(
        (a) =>
          a.id === attemptId &&
          (admin || a.userId === (userId ?? 'guest')) &&
          (a.status === 'graded' || a.status === 'submitted' || a.status === 'terminated')
      )
    : undefined;
  const [detail, setDetail] = useState<ResultDetails | null>(null);
  const [aiGradingPending, setAiGradingPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const loadRemote = isSupabaseConfigured && !admin && Boolean(userId && attemptId);
  useEffect(() => {
    if (!loadRemote || !userId || !attemptId) return;
    let cancelled = false;
    setFailed(false);
    setDetail(null);
    setAiGradingPending(false);
    async function load(id: string, owner: string) {
      let attempt = await examService.fetchAttemptRemote(id, owner);
      if (cancelled) return;
      if (
        !attempt ||
        attempt.id !== id ||
        attempt.userId !== owner ||
        (attempt.status !== 'submitted' &&
          attempt.status !== 'graded' &&
          attempt.status !== 'terminated') ||
        attempt.score === null
      ) {
        setFailed(true);
        return;
      }

      // If attempt has pending AI-graded essay questions, run server-side AI grading automatically
      if (attempt.status === 'submitted' && attempt.needsManualGrading) {
        const examQs = getQuestionsForExam(attempt.examId);
        const hasPendingAiEssay = examQs.some(
          (q) =>
            q.questionType === 'essay' &&
            q.aiGradingEnabled &&
            attempt!.questionOrder.includes(q.id) &&
            (attempt!.answers[q.id]?.manualRawScore === null ||
              attempt!.answers[q.id]?.manualRawScore === undefined)
        );
        if (hasPendingAiEssay) {
          setAiGradingPending(true);
          const aiRes = await examService.gradeAiEssaysRemote(id);
          if (!cancelled) setAiGradingPending(false);
          if (!cancelled && aiRes.ok && (aiRes.gradedCount ?? 0) > 0) {
            const refreshed = await examService.fetchAttemptRemote(id, owner);
            if (!cancelled && refreshed) {
              attempt = refreshed;
            }
          }
        }
      }

      const policy = exams.find(e => e.id === attempt!.examId)?.reviewPolicy;
      const allowed =
        policy === 'after_submit' ||
        (policy === 'after_grading' &&
          (attempt.status === 'graded' ||
            (attempt.status === 'terminated' && !attempt.needsManualGrading)));
      const keys = allowed ? await examService.fetchAttemptReviewKeysRemote(id).catch(() => null) : {};
      if (!cancelled) setDetail({ attempt, keys: keys ?? {}, keysUnavailable: keys === null });
    }
    void load(attemptId, userId).catch(() => { if (!cancelled) { setAiGradingPending(false); setFailed(true); } });
    return () => { cancelled = true; };
  }, [attemptId, exams, getQuestionsForExam, loadRemote, retry, userId]);

  const activeDetailAttempt = loadRemote ? detail?.attempt : cached;
  const targetDetailPct =
    activeDetailAttempt && activeDetailAttempt.maxScore > 0
      ? Math.round(((activeDetailAttempt.score ?? 0) / activeDetailAttempt.maxScore) * 100)
      : 0;

  useEffect(() => {
    if (!attemptId) return;
    let frameId = 0;
    const duration = 680;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setAnimatedPct(Math.round(targetDetailPct * eased));
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };
    setAnimatedPct(0);
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [attemptId, targetDetailPct]);

  const jumpToQuestion = (qId: string) => {
    setReviewFilter('all');
    setExpandedIds((prev) => ({ ...prev, [qId]: true }));
    setHighlightedQId(qId);
    setTimeout(() => {
      const el = document.getElementById(`review-q-${qId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 60);
    setTimeout(() => {
      setHighlightedQId((prev) => (prev === qId ? null : prev));
    }, 2000);
  };

  const handleTranslateExplanation = async (qId: string, originalText: string) => {
    if (translatedExplanations[qId]) {
      setTranslatedExplanations((prev) => {
        const next = { ...prev };
        delete next[qId];
        return next;
      });
      return;
    }
    setTranslatingKey(qId);
    const result = await translateText(originalText);
    setTranslatedExplanations((prev) => ({ ...prev, [qId]: result }));
    setTranslatingKey(null);
  };

  const handleRequestAiExplanation = async (attId: string, qId: string) => {
    if (isGuest || aiExplainLoading === qId) return;
    setAiExplainLoading(qId);
    setAiExplainError((prev) => {
      const next = { ...prev };
      delete next[qId];
      return next;
    });
    const res = await examService.explainQuestionRemote(attId, qId);
    setAiExplainLoading(null);
    if (res.ok && res.explanation) {
      setAiExplanations((prev) => ({ ...prev, [qId]: res.explanation! }));
    } else {
      setAiExplainError((prev) => ({ ...prev, [qId]: res.error ?? 'تعذر توليد الشرح حالياً.' }));
    }
  };

  // =========================================================================
  // 1. Detail Result & Collapsible Question Review View
  // =========================================================================
  if (attemptId) {
    if (loadRemote && !detail) {
      return (
        <div className="app-card mx-auto mt-8 max-w-lg space-y-4 rounded-3xl p-8 text-center" role="status">
          {cached?.score != null && <p className="font-bold">الدرجة المسجلة {cached.score} من {cached.maxScore}</p>}
          {failed ? (
            <>
              <p>تعذّر تحميل تفاصيل هذه المحاولة. يمكنك إعادة المحاولة أو العودة إلى نتائجك.</p>
              <button type="button" className="mx-3 font-bold underline" onClick={() => setRetry(n => n + 1)}>إعادة المحاولة</button>
              <Link to="/results" className="font-bold underline">كل النتائج</Link>
            </>
          ) : aiGradingPending ? (
            <div className="space-y-2">
              <Sparkles className="mx-auto h-7 w-7 animate-pulse text-[#0080FF]" />
              <p className="font-bold text-slate-800 dark:text-white">
                جارٍ تصحيح الأسئلة المقالية تلقائياً بالذكاء الاصطناعي…
              </p>
              <p className="text-xs text-slate-500">ثوانٍ قليلة وستظهر نتيجتك وملاحظات التصحيح فوراً.</p>
            </div>
          ) : <p>جارٍ تحميل تفاصيل النتيجة…</p>}
        </div>
      );
    }
    const attempt = activeDetailAttempt;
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

    if (isGuest && attempt.practiceSummaryOnly) {
      return (
        <section className="app-card mx-auto mt-10 max-w-xl space-y-5 rounded-3xl p-8 text-center">
          <h1 className="font-heading text-2xl font-black">نتيجة تدريب {exam.title}</h1>
          <p className="text-3xl font-black text-blue-600">{attempt.score} من {attempt.maxScore}</p>
          <p>التصحيح الفوري مغلق لهذا الاختبار. تظهر لك الدرجة الإجمالية فقط، ولا تُحفظ في حساب.</p>
          {attempt.needsManualGrading && <p>الجزء المقالي للتدريب فقط ولا يُرسل للمدرّس.</p>}
          <div className="flex justify-center gap-4">
            <Link className="font-bold underline" to="/subjects">الرجوع للمواد</Link>
            <Link className="font-bold underline" to="/register">إنشاء حساب</Link>
          </div>
        </section>
      );
    }

    const questions = getQuestionsForExam(exam.id);
    const ordered = attempt.questionOrder
      .map((id) => questions.find((q) => q.id === id))
      .filter((q): q is NonNullable<typeof q> => Boolean(q));

    const earned = attempt.score ?? 0;
    const maxScore = attempt.maxScore;
    const isPracticeOnlyCodingExam =
      maxScore === 0 && ordered.length > 0 && ordered.every((q) => q.questionType === 'coding');
    const lost = Math.max(0, Math.round((maxScore - earned) * 100) / 100);
    const pct = isPracticeOnlyCodingExam
      ? 100
      : maxScore > 0
        ? Math.round((earned / maxScore) * 100)
        : 0;
    const timeTaken = formatDurationArabic(attempt.startedAt, attempt.submittedAt);

    const isTerminated = attempt.status === 'terminated';
    const attemptOwner = admin ? users.find((u) => u.userId === attempt.userId) : null;

    const ringStroke = isTerminated
      ? '#FB7185'
      : attempt.needsManualGrading
        ? '#FACC15'
        : pct >= 60
          ? '#4BF7A1'
          : '#FB7185';
    const badgeCls = isTerminated
      ? 'bg-rose-400/25 text-rose-100 border-rose-300/45'
      : attempt.needsManualGrading
        ? 'bg-amber-400/20 text-amber-200 border-amber-300/30'
        : pct >= 60
          ? 'bg-[#4BF7A1]/20 text-[#4BF7A1] border-[#4BF7A1]/30'
          : 'bg-rose-400/20 text-rose-200 border-rose-300/30';

    const ringRadius = 64;
    const ringCircumference = 2 * Math.PI * ringRadius;
    const ringOffset = ringCircumference * (1 - Math.min(100, Math.max(0, animatedPct)) / 100);

    const statusMessage = isTerminated
      ? attempt.needsManualGrading
        ? 'تم إنهاء هذا الامتحان إدارياً وتصحيح الأسئلة الموضوعية المحفوظة — وما زالت هناك أسئلة مقالية بانتظار التصحيح.'
        : 'تم إنهاء هذا الامتحان إدارياً واعتماد الدرجة بناءً على الإجابات المحفوظة حتى لحظة الإغلاق.'
      : isPracticeOnlyCodingExam
        ? 'تدريب عملي على كتابة كود SQL بدون درجات — افتح أي سؤال بالأسفل لمقارنة كودك بالحل النموذجي والشرح'
        : attempt.needsManualGrading
          ? isGuest
            ? 'درجتك للأسئلة الموضوعية فقط. الإجابات المقالية للتدريب ولا تُرسل للمدرّس.'
            : 'تم استلام إجاباتك بنجاح، وهي بانتظار تصحيح الأسئلة المقالية من المدرّس'
          : pct >= 85
            ? 'أداء استثنائي! استمر على هذا المستوى الرائع'
            : pct >= 60
              ? 'نتيجة جيدة جداً! راجع تفاصيل الأسئلة لرفع مستواك أكثر'
              : 'لا بأس — راجع أخطاءك بالأسفل وجرّب المحاولة مجدداً';

    const toggleExpand = (qId: string) => {
      setExpandedIds((prev) => ({ ...prev, [qId]: !prev[qId] }));
    };

    const reviewItems = ordered.map((q, idx) => {
      const ans = attempt.answers[q.id];
      const key = loadRemote ? detail?.keys[q.id] ?? null : getReviewKeyForAttempt(attempt.id, q.id);
      const isCoding = q.questionType === 'coding';
      const isEssay = q.questionType === 'essay';
      const isPending =
        isEssay && (ans?.manualRawScore === null || ans?.manualRawScore === undefined);
      const isCorrect =
        !isCoding &&
        !isPending &&
        (ans?.weightedScore ?? 0) > 0 &&
        (isEssay
          ? (ans?.manualRawScore ?? 0) >= q.rawPoints * 0.5
          : (ans?.autoRawScore ?? 0) >= q.rawPoints);

      return { q, idx, ans, key, isCoding, isEssay, isPending, isCorrect };
    });

    const filteredReview = reviewItems.filter((item) => {
      if (reviewFilter === 'correct') return item.isCorrect;
      if (reviewFilter === 'wrong') return !item.isCorrect && !item.isPending && !item.isCoding;
      if (reviewFilter === 'pending') return item.isPending;
      return true;
    });

    const correctCount = reviewItems.filter((i) => i.isCorrect).length;
    const wrongCount = reviewItems.filter((i) => !i.isCorrect && !i.isPending && !i.isCoding).length;
    const pendingCount = reviewItems.filter((i) => i.isPending).length;
    const codingCount = reviewItems.filter((i) => i.isCoding).length;
    const totalCount = Math.max(1, reviewItems.length - codingCount);

    return (
      <div className="mx-auto max-w-4xl space-y-6 px-4 pt-6 sm:px-6">
        {/* Guest Ephemeral Result Notice */}
        {isGuest && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <span>
              أنت تشاهد نتيجتك في <strong>وضع الزائر</strong> — هذه النتيجة مؤقتة وستُمسح تلقائياً بمجرد الخروج أو تحديث الصفحة.
            </span>
            <Link
              to="/register"
              className="rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-extrabold text-white transition hover:bg-amber-700"
            >
              إنشاء حساب لحفظ درجاتك
            </Link>
          </div>
        )}

        {/* Terminated-by-Admin Notice Banner */}
        {isTerminated && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-300/90 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-950 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-100">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>
                <strong>تم إنهاء الامتحان إدارياً:</strong> تم إغلاق هذه المحاولة بواسطة إدارة المنصة وتصحيح الإجابات المحفوظة حتى لحظة الإغلاق.
              </span>
            </div>
            {admin && attempt.needsManualGrading && (
              <Link
                to="/admin"
                className="rounded-lg bg-rose-600 px-3 py-1 text-[11px] font-extrabold text-white transition hover:bg-rose-700"
              >
                فتح طابور التصحيح
              </Link>
            )}
          </div>
        )}

        {/* Top Action Bar */}
        <div className="app-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-heading text-lg font-black text-slate-900 dark:text-white">
                نتائج الاختبار
              </h1>
              {isTerminated && (
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-extrabold text-rose-700 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300">
                  <ShieldAlert className="h-3 w-3" />
                  <span>تم إنهاؤه إدارياً</span>
                </span>
              )}
            </div>
            <p className="text-xs font-semibold text-slate-500">
              {exam.title}
              {attemptOwner && attemptOwner.userId !== userId && (
                <span className="mr-2 font-extrabold text-[#0080FF] dark:text-sky-400">
                  · الطالب: {attemptOwner.fullName} ({attemptOwner.email})
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isGuest && (
              <Link
                to="/tickets"
                state={{
                  newTicketPrefill: {
                    examId: exam.id,
                    examTitle: exam.title,
                    attemptId: attempt.id,
                    attemptNumber: attempt.attemptNumber,
                    scoreSummary:
                      attempt.score !== null
                        ? `${attempt.score} / ${attempt.maxScore}`
                        : 'بانتظار تصحيح المقالي',
                  },
                }}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2 text-xs font-extrabold text-[#0080FF] transition hover:bg-[#0080FF] hover:text-white dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-[#0080FF] dark:hover:text-white"
              >
                <MessageSquareWarning className="h-3.5 w-3.5" />
                مشكلة في الامتحان
              </Link>
            )}
            {(exam.allowPdfDownload || currentUser?.role === 'admin') && (
              <Link
                to={`/exam/${exam.id}/pdf?mode=solved`}
                className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-extrabold text-[#0B3C7D] transition hover:bg-[#0080FF] hover:text-white dark:border-sky-500/35 dark:bg-sky-950/40 dark:text-sky-200 dark:hover:bg-sky-600 dark:hover:text-white"
              >
                <FileDown className="h-3.5 w-3.5" />
                تحميل PDF
              </Link>
            )}
            <button
              type="button"
              onClick={() => navigate(`/subjects/${exam.folderId}`)}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-700 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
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

        {/* Interactive Modern Gradient Hero Score Card */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-l from-[#0B2A4D] via-[#0952A8] to-[#0080FF] p-6 text-white shadow-[0_24px_50px_-16px_rgba(0,100,210,0.45)] sm:p-9">
          <div className="pointer-events-none absolute -top-20 -left-20 h-64 w-64 rounded-full bg-[#4BF7A1]/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 right-10 h-64 w-64 rounded-full bg-sky-300/20 blur-3xl" />

          {pct >= 80 && !attempt.needsManualGrading && (
            <div className="pointer-events-none absolute top-5 left-6 flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-extrabold text-[#FFE866] backdrop-blur-sm">
              <Sparkles className="h-3.5 w-3.5" />
              <span>أداء متميز!</span>
            </div>
          )}

          <div className="relative z-10 flex flex-col items-center gap-8 md:flex-row md:justify-between">
            {/* Animated Interactive Circular Gauge */}
            <button
              type="button"
              onClick={() => setReviewFilter('all')}
              title="اضغط لعرض كل الأسئلة"
              className="group relative flex h-44 w-44 shrink-0 items-center justify-center rounded-full transition-transform duration-300 hover:scale-105 focus:outline-none"
            >
              <svg viewBox="0 0 156 156" className="h-full w-full -rotate-90 drop-shadow-[0_0_14px_rgba(75,247,161,0.3)]">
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
                  className="transition-[stroke-dashoffset] duration-150 ease-out"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-heading text-4xl font-black tracking-tight text-white">
                  {animatedPct}%
                </span>
                <span className="mt-0.5 text-xs font-bold text-blue-100">
                  {earned} / {maxScore}
                </span>
                <span className="mt-1 text-[10px] font-bold text-blue-200/80 opacity-0 transition group-hover:opacity-100">
                  عرض الكل
                </span>
              </div>
            </button>

            <div className="flex-1 space-y-5 text-center md:text-right">
              <div className="space-y-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-extrabold ${badgeCls}`}
                >
                  {isTerminated ? (
                    <>
                      <ShieldAlert className="h-3.5 w-3.5" />
                      {attempt.needsManualGrading
                        ? 'تم إنهاء الامتحان إدارياً · بانتظار المقالي'
                        : 'تم إنهاء الامتحان إدارياً'}
                    </>
                  ) : attempt.needsManualGrading ? (
                    <>
                      <Hourglass className="h-3.5 w-3.5" />
                      {isGuest ? 'المقالي للتدريب' : 'بانتظار تصحيح المقالي'}
                    </>
                  ) : (
                    <>
                      <Trophy className="h-3.5 w-3.5" />
                      تم التصحيح النهائي
                    </>
                  )}
                </span>

                <h2 className="font-heading text-2xl font-black sm:text-3xl">
                  {isPracticeOnlyCodingExam
                    ? `أنهيت تدريب الكودينج (${codingCount} تمرين SQL)`
                    : `حصلت على ${earned} من ${maxScore} درجات`}
                </h2>
                <p className="text-sm font-medium text-blue-100/95">{statusMessage}</p>
              </div>

              {/* Interactive Clickable Stat Tiles (Click to Filter Review!) */}
              <div className="grid grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setReviewFilter((prev) => (prev === 'correct' ? 'all' : 'correct'))
                  }
                  className={`rounded-2xl border p-3.5 text-right backdrop-blur-md transition duration-200 hover:-translate-y-0.5 hover:bg-white/20 ${
                    reviewFilter === 'correct'
                      ? 'border-[#4BF7A1] bg-[#4BF7A1]/20 ring-2 ring-[#4BF7A1]/40'
                      : 'border-white/15 bg-white/10'
                  }`}
                >
                  <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-blue-100 md:justify-start">
                    <Target className="h-4 w-4 text-[#4BF7A1]" />
                    <span>المكتسبة</span>
                  </div>
                  <div className="mt-1.5 flex items-baseline justify-between">
                    <span className="font-heading text-2xl font-black text-white">{earned}</span>
                    <span className="text-[11px] font-bold text-[#4BF7A1]">{correctCount} صح</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setReviewFilter((prev) => (prev === 'wrong' ? 'all' : 'wrong'))
                  }
                  className={`rounded-2xl border p-3.5 text-right backdrop-blur-md transition duration-200 hover:-translate-y-0.5 hover:bg-white/20 ${
                    reviewFilter === 'wrong'
                      ? 'border-rose-300 bg-rose-400/25 ring-2 ring-rose-300/40'
                      : 'border-white/15 bg-white/10'
                  }`}
                >
                  <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-blue-100 md:justify-start">
                    <XCircle className="h-4 w-4 text-rose-300" />
                    <span>المفقودة</span>
                  </div>
                  <div className="mt-1.5 flex items-baseline justify-between">
                    <span className="font-heading text-2xl font-black text-white">{lost}</span>
                    <span className="text-[11px] font-bold text-rose-200">{wrongCount} خطأ</span>
                  </div>
                </button>

                <div className="rounded-2xl border border-white/15 bg-white/10 p-3.5 text-right backdrop-blur-md">
                  <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-blue-100 md:justify-start">
                    <Clock className="h-4 w-4 text-[#FFE866]" />
                    <span>الوقت</span>
                  </div>
                  <div className="mt-1.5 font-heading text-xl font-black text-white sm:text-2xl">
                    {timeTaken}
                  </div>
                </div>
              </div>

              {/* Segmented Accuracy Distribution Bar */}
              <div className="space-y-1.5">
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/15">
                  {correctCount > 0 && (
                    <div
                      className="h-full bg-[#4BF7A1] transition-all duration-500"
                      style={{ width: `${(correctCount / totalCount) * 100}%` }}
                    />
                  )}
                  {pendingCount > 0 && (
                    <div
                      className="h-full bg-[#FACC15] transition-all duration-500"
                      style={{ width: `${(pendingCount / totalCount) * 100}%` }}
                    />
                  )}
                  {wrongCount > 0 && (
                    <div
                      className="h-full bg-rose-400 transition-all duration-500"
                      style={{ width: `${(wrongCount / totalCount) * 100}%` }}
                    />
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px] font-bold text-blue-100/85">
                  <span>اضغط على «المكتسبة» أو «المفقودة» لفلترة الأسئلة بالأسفل</span>
                  <span>
                    {correctCount} صحيح • {wrongCount} خطأ
                    {pendingCount > 0 ? ` • ${pendingCount} مقالي` : ''}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {detail?.keysUnavailable && (
          <p role="alert" className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">
            تعذّر تحميل نموذج الإجابة. درجتك محفوظة.{' '}
            <button type="button" className="font-bold underline" onClick={() => setRetry(n => n + 1)}>أعد المحاولة</button>
          </p>
        )}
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
                      label: `${isGuest ? 'تدريب مقالي' : 'بانتظار التصحيح'} (${reviewItems.filter((i) => i.isPending).length})`,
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

        {/* Collapsible Question Review Cards (Clean "إجابتك / الصحيحة" Header + Translation) */}
        <div className="space-y-4">
          {filteredReview.map(({ q, idx, ans, key, isCoding, isPending, isCorrect }) => {
            const isExpanded = Boolean(expandedIds[q.id]);
            const shortYourAnswer = getShortStudentAnswerLabel(q, ans);
            const shortCorrectAnswer = getShortCorrectAnswerLabel(q, key);
            const translatedExp = translatedExplanations[q.id];

            return (
              <div
                key={q.id}
                id={`review-q-${q.id}`}
                className={`app-card overflow-hidden rounded-3xl transition-all duration-300 ${
                  highlightedQId === q.id ? 'ring-2 ring-[#0080FF] ring-offset-2' : ''
                }`}
              >
                {/* Accordion Header: "إجابتك: ... | الصحيحة: ..." (Collapsed by default) */}
                <button
                  type="button"
                  onClick={() => toggleExpand(q.id)}
                  className="flex w-full items-center justify-between gap-3 p-5 text-right transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <div className="flex min-w-0 items-start gap-3.5">
                    <span
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                        isCoding
                          ? 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                          : isPending
                          ? 'bg-amber-100 text-amber-600'
                          : isCorrect
                            ? 'bg-emerald-100 text-emerald-600'
                            : 'bg-rose-100 text-rose-600'
                      }`}
                    >
                      {isCoding ? (
                        <Code2 className="h-5 w-5" />
                      ) : isPending ? (
                        <Hourglass className="h-5 w-5" />
                      ) : isCorrect ? (
                        <CheckCircle2 className="h-5 w-5" />
                      ) : (
                        <XCircle className="h-5 w-5" />
                      )}
                    </span>

                    <div className="min-w-0">
                      {(() => {
                        const { badge: originBadge, body: promptBody } = splitPromptOriginBadge(q.prompt);
                        return (
                          <>
                            {originBadge && (
                              <span
                                dir="rtl"
                                className="mb-1.5 inline-flex items-center gap-1 rounded-full border border-amber-300/80 bg-amber-50 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200"
                              >
                                <Sparkles className="h-3 w-3 shrink-0 text-amber-600 dark:text-amber-300" />
                                <span>{originBadge}</span>
                              </span>
                            )}
                            <div
                              dir={getTextDirection(promptBody)}
                              className="whitespace-pre-line font-heading text-base font-extrabold text-slate-900 dark:text-white"
                            >
                              {idx + 1}. <RichMathText text={promptBody} />
                            </div>
                          </>
                        );
                      })()}
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs font-bold">
                        {isCoding ? (
                          <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300">
                            <span>تدريب كودينج بدون درجات ({shortYourAnswer})</span>
                          </span>
                        ) : isPending ? (
                          <span className="text-amber-600 dark:text-amber-400">
                            {isGuest ? 'تدريب بدون تصحيح' : 'بانتظار تصحيح المدرّس'}
                          </span>
                        ) : (
                          <>
                            <span className="text-slate-500">
                              إجابتك:{' '}
                              <span
                                className={
                                  isCorrect
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }
                              >
                                {shortYourAnswer}
                              </span>
                            </span>
                            {!isCorrect && shortCorrectAnswer && (
                              <span className="text-slate-500">
                                الإجابة الصحيحة:{' '}
                                <span className="text-emerald-600 dark:text-emerald-400">
                                  {shortCorrectAnswer}
                                </span>
                              </span>
                            )}
                            {Boolean(key?.explanation?.trim() || aiExplanations[q.id]?.trim()) && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2 py-0.5 text-[10px] font-extrabold text-amber-900 dark:bg-amber-950/60 dark:text-amber-300">
                                <FileText className="h-3 w-3" />
                                <span>شرح التصحيح</span>
                              </span>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {isExpanded ? (
                    <ChevronUp className="h-5 w-5 shrink-0 text-slate-400" />
                  ) : (
                    <ChevronDown className="h-5 w-5 shrink-0 text-slate-400" />
                  )}
                </button>

                {/* Accordion Body */}
                {isExpanded && (
                  <div className="space-y-4 border-t border-slate-100 px-5 pt-4 pb-6 dark:border-slate-800">
                    {q.imageUrl && (
                      <ProtectedImage
                        src={q.imageUrl}
                        alt="صورة السؤال"
                        className="max-h-72 rounded-2xl border border-slate-200 object-contain dark:border-slate-700"
                      />
                    )}
                    {q.mathLatex && <MathBlock latex={q.mathLatex} />}
                    {q.codeSnippet && (
                      <pre
                        dir="ltr"
                        className="code-block overflow-x-auto rounded-2xl bg-slate-900 p-4 text-left font-mono text-xs text-slate-100"
                      >
                        {q.codeLanguage && (
                          <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-sky-400">
                            {q.codeLanguage}
                          </div>
                        )}
                        <code>{q.codeSnippet}</code>
                      </pre>
                    )}

                    {/* Single / Multiple Choice Option Grid (1-col for long or multi-line SQL options) */}
                    {(q.questionType === 'single_choice' || q.questionType === 'multiple_choice') &&
                      q.options && (() => {
                        const useTwoCols =
                          q.options.length >= 2 &&
                          q.options.length <= 6 &&
                          q.options.every((o) => o.text.length <= 105 && !o.text.includes('\n'));
                        return (
                        <div className={useTwoCols ? 'grid grid-cols-1 gap-3 sm:grid-cols-2' : 'space-y-3'}>
                          {q.options.map((opt, optIdx) => {
                            const letter = OPTION_LETTERS[optIdx] ?? String(optIdx + 1);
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
                              : studentPicked && key && !isRightOption
                                ? 'border-rose-400 bg-rose-50/80 text-rose-950 dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-200'
                                : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300';

                            const badgeStyle = isRightOption
                              ? 'bg-[#10B981] text-white'
                              : studentPicked && key && !isRightOption
                                ? 'bg-rose-500 text-white'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300';

                            return (
                              <div
                                key={opt.id}
                                className={`flex items-start justify-between gap-3 rounded-2xl border-2 px-4 py-3.5 text-sm font-bold ${cardCls}`}
                              >
                                <div className="flex min-w-0 flex-1 items-start gap-3">
                                  <span
                                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-black ${badgeStyle}`}
                                  >
                                    {letter}
                                  </span>
                                  <span
                                    dir={getTextDirection(opt.text)}
                                    className="min-w-0 flex-1 whitespace-pre-line text-start leading-snug"
                                  >
                                    <RichMathText text={opt.text} />
                                  </span>
                                </div>
                                {isRightOption && (
                                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                                )}
                                {studentPicked && key && !isRightOption && (
                                  <XCircle className="h-5 w-5 shrink-0 text-rose-500" />
                                )}
                              </div>
                            );
                          })}
                        </div>
                        );
                      })()}

                    {/* True / False Side-by-Side Cards */}
                    {q.questionType === 'true_false' && (
                      <div className="grid grid-cols-2 gap-3">
                        {[
                          { value: true, label: 'صح', icon: Check },
                          { value: false, label: 'خطأ', icon: X },
                        ].map((item) => {
                          const Icon = item.icon;
                          const studentPicked =
                            ans?.payload.type === 'true_false' && ans.payload.value === item.value;
                          const isRight = key?.correctAnswer === item.value;

                          const cls = isRight
                            ? 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200'
                            : studentPicked && key && !isRight
                              ? 'border-rose-400 bg-rose-50 text-rose-800 dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-200'
                              : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300';

                          return (
                            <div
                              key={String(item.value)}
                              className={`flex items-center justify-center gap-2 rounded-2xl border-2 py-4 font-heading text-base font-black ${cls}`}
                            >
                              <span>{item.label}</span>
                              <Icon className="h-4 w-4" />
                              {isRight && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
                              {studentPicked && key && !isRight && (
                                <XCircle className="h-4 w-4 text-rose-500" />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Matching Visual Pair Review Cards */}
                    {q.questionType === 'matching' && q.matchingLeft && q.matchingRight && (
                      <div className="space-y-2.5">
                        {q.matchingLeft.map((left, pairIdx) => {
                          const studentPairs =
                            ans?.payload.type === 'matching' ? ans.payload.pairs : {};
                          const pickedRightId = studentPairs[left.id];
                          const pickedRight = q.matchingRight?.find((r) => r.id === pickedRightId);
                          const correctMap =
                            key?.correctAnswer &&
                            typeof key.correctAnswer === 'object' &&
                            !Array.isArray(key.correctAnswer)
                              ? (key.correctAnswer as Record<string, string>)
                              : null;
                          const correctRightId = correctMap?.[left.id];
                          const correctRight = q.matchingRight?.find(
                            (r) => r.id === correctRightId
                          );
                          const isPairCorrect =
                            Boolean(correctRightId) && pickedRightId === correctRightId;

                          return (
                            <div
                              key={left.id}
                              className={`rounded-2xl border-2 p-3.5 ${
                                isPairCorrect
                                  ? 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-700/80 dark:bg-emerald-950/30'
                                  : 'border-rose-300 bg-rose-50/70 dark:border-rose-700/80 dark:bg-rose-950/30'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2.5">
                                <div className="flex items-center gap-2.5">
                                  <span
                                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-black text-white ${
                                      isPairCorrect ? 'bg-emerald-600' : 'bg-rose-500'
                                    }`}
                                  >
                                    {pairIdx + 1}
                                  </span>
                                  <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                                    {left.text}
                                  </span>
                                </div>

                                <div className="flex items-center gap-2">
                                  <ArrowLeft className="h-4 w-4 shrink-0 text-slate-400" />
                                  <span
                                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1 text-xs font-extrabold ${
                                      isPairCorrect
                                        ? 'border-emerald-300 bg-emerald-100/90 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-200'
                                        : 'border-rose-300 bg-rose-100/90 text-rose-900 dark:border-rose-700 dark:bg-rose-900/50 dark:text-rose-200'
                                    }`}
                                  >
                                    {isPairCorrect ? (
                                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                    ) : (
                                      <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-500 dark:text-rose-400" />
                                    )}
                                    <span>{pickedRight?.text ?? 'لم يتم التوصيل'}</span>
                                  </span>
                                </div>
                              </div>

                              {!isPairCorrect && correctRight && (
                                <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-emerald-100/90 px-2.5 py-1 text-xs font-extrabold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                                  <Check className="h-3.5 w-3.5 shrink-0" />
                                  <span>التوصيل الصحيح: {correctRight.text}</span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Coding Question Review (Student Code + Model Solution) */}
                    {q.questionType === 'coding' && (
                      <div className="space-y-3">
                        <div className="space-y-1.5">
                          <div className="text-xs font-extrabold text-slate-500">كودك المكتوب:</div>
                          <pre
                            dir="ltr"
                            className="overflow-x-auto rounded-2xl border border-slate-700 bg-[#0D1526] p-4 text-left font-mono text-xs leading-relaxed text-slate-100"
                          >
                            <code>
                              {ans?.payload.type === 'coding' && ans.payload.code.trim()
                                ? ans.payload.code
                                : '-- لم تتم كتابة كود'}
                            </code>
                          </pre>
                        </div>

                        {typeof key?.correctAnswer === 'string' && key.correctAnswer.trim() && (
                          <div className="space-y-1.5">
                            <div className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                              الحل النموذجي (Model Solution):
                            </div>
                            <pre
                              dir="ltr"
                              className="overflow-x-auto rounded-2xl border border-emerald-500/40 bg-[#0B1B2B] p-4 text-left font-mono text-xs leading-relaxed text-emerald-200"
                            >
                              <code>{key.correctAnswer}</code>
                            </pre>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Other Question Types (Fill Blank, Essay) */}
                    {q.questionType !== 'single_choice' &&
                      q.questionType !== 'multiple_choice' &&
                      q.questionType !== 'true_false' &&
                      q.questionType !== 'matching' &&
                      q.questionType !== 'coding' && (
                        <div className="rounded-2xl bg-slate-50 p-4 text-sm dark:bg-slate-800/60">
                          <div className="text-xs font-bold text-slate-500">إجابتك:</div>
                          <div className="mt-1 font-bold text-slate-900 dark:text-white">
                            {(() => {
                              if (!ans) return 'لم تُجب';
                              const p = ans.payload;
                              if (p.type === 'fill_blank') return p.text || '—';
                              if (p.type === 'essay') return p.text || '—';
                              return '—';
                            })()}
                          </div>
                          {ans?.payload.type === 'essay' && ans.payload.attachmentDataUrl && (
                            <ProtectedImage
                              src={ans.payload.attachmentDataUrl}
                              alt={ans.payload.attachmentName ?? 'مرفق المقالي'}
                              className="mt-3 max-h-48 rounded-xl object-contain"
                            />
                          )}
                        </div>
                      )}

                    {ans?.graderFeedback && (
                      <div className="rounded-2xl border border-blue-200 bg-blue-50 p-3.5 text-xs leading-relaxed text-blue-950 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200">
                        <span className="font-extrabold">
                          {q.aiGradingEnabled && !ans.gradedBy ? 'ملاحظة التصحيح (AI): ' : 'ملاحظة المدرّس: '}
                        </span>
                        <RichMathText text={ans.graderFeedback} />
                      </div>
                    )}

                    {/* Inline Admin Essay Grading Box (works on submitted, graded, AND terminated attempts!) */}
                    {admin && q.questionType === 'essay' && (() => {
                      const draft = inlineGrades[q.id] ?? {
                        score:
                          ans?.manualRawScore !== null && ans?.manualRawScore !== undefined
                            ? String(ans.manualRawScore)
                            : '',
                        feedback: ans?.graderFeedback ?? '',
                      };
                      return (
                        <div className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 dark:border-indigo-800/70 dark:bg-indigo-950/30">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-black text-indigo-900 dark:text-indigo-200">
                              تصحيح الأدمن لهذا السؤال (من {q.rawPoints} درجة خام)
                            </span>
                            {inlineSavedQId === q.id && (
                              <span className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
                                تم حفظ الدرجة ✓
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                            <input
                              type="number"
                              min={0}
                              max={q.rawPoints}
                              step={0.5}
                              value={draft.score}
                              onChange={(e) =>
                                setInlineGrades((prev) => ({
                                  ...prev,
                                  [q.id]: { ...draft, score: e.target.value },
                                }))
                              }
                              placeholder={`الدرجة (0–${q.rawPoints})`}
                              className="rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-bold text-slate-900 focus:border-[#0080FF] focus:outline-none sm:col-span-3 dark:border-indigo-700 dark:bg-slate-900 dark:text-white"
                            />
                            <input
                              type="text"
                              value={draft.feedback}
                              onChange={(e) =>
                                setInlineGrades((prev) => ({
                                  ...prev,
                                  [q.id]: { ...draft, feedback: e.target.value },
                                }))
                              }
                              placeholder="ملاحظة للطالب (اختياري)..."
                              className="rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-[#0080FF] focus:outline-none sm:col-span-6 dark:border-indigo-700 dark:bg-slate-900 dark:text-white"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const parsed = Number(draft.score);
                                if (!Number.isFinite(parsed)) return;
                                const clamped = Math.max(0, Math.min(q.rawPoints, parsed));
                                gradeEssayAnswer(
                                  attempt.id,
                                  q.id,
                                  clamped,
                                  draft.feedback.trim(),
                                  isTerminated ? 'تصحيح محاولة مُنهاة إدارياً' : 'تصحيح مقالي'
                                );
                                setInlineSavedQId(q.id);
                                window.setTimeout(() => {
                                  setInlineSavedQId((prev) => (prev === q.id ? null : prev));
                                }, 2500);
                              }}
                              className="cursor-pointer rounded-xl bg-indigo-600 px-3 py-2 text-xs font-extrabold text-white transition hover:bg-indigo-700 sm:col-span-3"
                            >
                              حفظ الدرجة
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                    {q.questionType === 'essay' &&
                      typeof key?.correctAnswer === 'string' &&
                      key.correctAnswer.trim() && (() => {
                        const modelStr = key.correctAnswer.trim();
                        const isModelSql =
                          /^(CREATE|SELECT|ALTER|INSERT|UPDATE|DELETE|WITH|DROP)\b/i.test(modelStr);
                        return (
                          <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3.5 dark:border-emerald-800/70 dark:bg-emerald-950/30">
                            <div className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
                              الحل النموذجي (Model Answer):
                            </div>
                            {isModelSql ? (
                              <pre
                                dir="ltr"
                                className="overflow-x-auto rounded-xl border border-emerald-500/40 bg-[#0D1526] p-3.5 text-left font-mono text-xs leading-relaxed text-emerald-200"
                              >
                                <code>{modelStr}</code>
                              </pre>
                            ) : (
                              <div
                                dir={getTextDirection(modelStr)}
                                className="whitespace-pre-line text-sm leading-relaxed font-semibold text-emerald-950 dark:text-emerald-100"
                              >
                                <RichMathText text={modelStr} />
                              </div>
                            )}
                          </div>
                        );
                      })()}

                    {key?.answerImage && (
                      <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-3.5 dark:border-emerald-800/70 dark:bg-emerald-950/30">
                        <div className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
                          صورة الإجابة النموذجية:
                        </div>
                        <ProtectedImage
                          src={key.answerImage}
                          alt="صورة الإجابة النموذجية"
                          className="max-h-64 rounded-xl border border-emerald-200/80 object-contain dark:border-emerald-800"
                        />
                      </div>
                    )}

                    {/* Warm Amber "شرح التصحيح" Card (Stored OR On-Demand AI Bilingual Explanation — Visible for BOTH Correct & Wrong Answers!) */}
                    {(() => {
                      const activeExplanation =
                        key?.explanation?.trim() || aiExplanations[q.id]?.trim() || '';
                      if (activeExplanation) {
                        return (
                          <div className="overflow-hidden rounded-2xl border border-amber-300/80 bg-amber-50/75 dark:border-amber-800/70 dark:bg-amber-950/25">
                            <div className="flex items-center justify-between gap-2 border-b border-amber-200/80 bg-amber-100/60 px-4 py-2.5 text-xs font-black text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-200">
                              <span className="inline-flex items-center gap-2">
                                <FileText className="h-4 w-4 text-amber-700 dark:text-amber-400" />
                                <span>شرح التصحيح</span>
                              </span>
                              {!key?.explanation?.trim() && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-200/80 px-2 py-0.5 text-[10px] font-extrabold text-amber-900 dark:bg-amber-900/60 dark:text-amber-200">
                                  <Sparkles className="h-3 w-3" />
                                  <span>شرح ذكي</span>
                                </span>
                              )}
                            </div>
                            <div className="space-y-3 p-4 text-sm leading-relaxed font-medium text-amber-950 dark:text-amber-100">
                              <div
                                dir={getTextDirection(translatedExp ?? activeExplanation)}
                                className="whitespace-pre-line"
                              >
                                <RichMathText text={translatedExp ?? activeExplanation} />
                              </div>
                              <button
                                type="button"
                                onClick={() => handleTranslateExplanation(q.id, activeExplanation)}
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-emerald-400/70 bg-white px-3.5 py-1.5 text-xs font-extrabold text-emerald-700 transition hover:bg-emerald-50 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-300"
                              >
                                <Languages className="h-3.5 w-3.5" />
                                <span>
                                  {translatingKey === q.id
                                    ? 'جاري الترجمة...'
                                    : translatedExp
                                      ? 'عرض النص الأصلي'
                                      : 'ترجمة التصحيح'}
                                </span>
                              </button>
                            </div>
                          </div>
                        );
                      }
                      const canExplainWithAi =
                        !isGuest &&
                        isSupabaseConfigured &&
                        (exam.reviewPolicy === 'after_submit' ||
                          (exam.reviewPolicy === 'after_grading' && attempt.status === 'graded'));
                      if (canExplainWithAi) {
                        return (
                          <div className="space-y-1.5">
                            <button
                              type="button"
                              disabled={aiExplainLoading === q.id}
                              onClick={() => void handleRequestAiExplanation(attempt.id, q.id)}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50/90 px-3.5 py-2 text-xs font-extrabold text-amber-900 transition hover:bg-amber-100 disabled:opacity-60 dark:border-amber-700/80 dark:bg-amber-950/35 dark:text-amber-200 dark:hover:bg-amber-950/60"
                            >
                              <Sparkles className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                              <span>
                                {aiExplainLoading === q.id
                                  ? 'جاري تحضير شرح التصحيح...'
                                  : 'اشرحلي الإجابة بالـ AI'}
                              </span>
                            </button>
                            {aiExplainError[q.id] && (
                              <p className="text-xs font-bold text-rose-600 dark:text-rose-400">
                                {aiExplainError[q.id]}
                              </p>
                            )}
                          </div>
                        );
                      }
                      return null;
                    })()}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Answer Summary Grid ("ملخص الإجابات" — At the very bottom) */}
        <section className="app-card space-y-4 rounded-3xl p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <LayoutGrid className="h-5 w-5 text-[#0080FF]" />
              <h2 className="font-heading text-lg font-black text-slate-900 dark:text-white">
                ملخص الإجابات
              </h2>
            </div>
            <span className="text-xs font-bold text-slate-400">
              اضغط على أي سؤال للانتقال إلى شرحه مباشرة
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {reviewItems.map(({ q, idx, ans, key, isCoding, isPending, isCorrect }) => {
              const shortAns = getShortStudentAnswerLabel(q, ans);
              const displayStudentAns = shortAns === 'لم تُجب' ? '-' : shortAns;
              const shortCorrect = getShortCorrectAnswerLabel(q, key);

              const cardStyle = isCoding
                ? 'border-sky-200 bg-sky-50/70 hover:border-sky-400 dark:border-sky-800/70 dark:bg-sky-950/25'
                : isPending
                ? 'border-amber-200 bg-amber-50/70 hover:border-amber-400 dark:border-amber-800/70 dark:bg-amber-950/25'
                : isCorrect
                  ? 'border-emerald-200 bg-emerald-50/70 hover:border-emerald-400 dark:border-emerald-800/70 dark:bg-emerald-950/25'
                  : 'border-rose-200 bg-rose-50/70 hover:border-rose-400 dark:border-rose-800/70 dark:bg-rose-950/25';

              const answerColor = isCoding
                ? 'text-sky-600 dark:text-sky-400'
                : isPending
                ? 'text-amber-600 dark:text-amber-400'
                : isCorrect
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400';

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => jumpToQuestion(q.id)}
                  className={`flex flex-col items-center justify-between rounded-2xl border p-3.5 text-center transition duration-200 hover:-translate-y-0.5 hover:shadow-md ${cardStyle}`}
                >
                  <div className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                    السؤال {idx + 1}
                  </div>
                  <div className="mt-0.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    {isPending
                      ? 'تصحيح مقالي'
                      : shortCorrect
                        ? `الإجابة الصحيحة: ${shortCorrect}`
                        : 'مراجعة الشرح'}
                  </div>
                  <div
                    className={`my-2 line-clamp-1 font-heading text-lg font-black ${answerColor}`}
                  >
                    {displayStudentAns}
                  </div>
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    إجابتك
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    );
  }

  // =========================================================================
  // 2. Results List View (/results) — Grouped into Subject Folders
  // =========================================================================
  const myAttempts = attempts.filter((a) => a.userId === currentUser?.userId);

  const groupedBySubject = (() => {
    const map = new Map<
      string,
      {
        folderId: string;
        folder?: Folder;
        attempts: typeof myAttempts;
        latestTime: number;
      }
    >();

    for (const att of myAttempts) {
      const exam = exams.find((e) => e.id === att.examId);
      const folder = exam ? folders.find((f) => f.id === exam.folderId) : undefined;
      const key = folder?.id ?? 'uncategorized';
      const attTime = new Date(att.submittedAt ?? att.startedAt).getTime();

      const existing = map.get(key);
      if (existing) {
        existing.attempts.push(att);
        existing.latestTime = Math.max(existing.latestTime, attTime);
      } else {
        map.set(key, {
          folderId: key,
          folder,
          attempts: [att],
          latestTime: attTime,
        });
      }
    }

    return Array.from(map.values())
      .map((group) => {
        const sortedAttempts = [...group.attempts].sort(
          (a, b) =>
            new Date(b.submittedAt ?? b.startedAt).getTime() -
            new Date(a.submittedAt ?? a.startedAt).getTime()
        );
        const gradedAttempts = sortedAttempts.filter(
          (a) => a.status !== 'in_progress' && a.score !== null && a.maxScore > 0
        );
        const avgPct =
          gradedAttempts.length > 0
            ? Math.round(
                gradedAttempts.reduce((sum, a) => sum + ((a.score ?? 0) / a.maxScore) * 100, 0) /
                  gradedAttempts.length
              )
            : null;
        const inProgressCount = sortedAttempts.filter((a) => a.status === 'in_progress').length;
        return {
          ...group,
          attempts: sortedAttempts,
          avgPct,
          inProgressCount,
          completedCount: gradedAttempts.length,
        };
      })
      .sort((a, b) => b.latestTime - a.latestTime);
  })();

  const visibleGroups =
    selectedSubjectFilter === 'all'
      ? groupedBySubject
      : groupedBySubject.filter((g) => g.folderId === selectedSubjectFilter);

  const allExpanded =
    visibleGroups.length > 0 && visibleGroups.every((g) => Boolean(expandedFolders[g.folderId]));

  const toggleAllFolders = () => {
    if (allExpanded) {
      setExpandedFolders({});
    } else {
      const next: Record<string, boolean> = {};
      for (const g of visibleGroups) {
        next[g.folderId] = true;
      }
      setExpandedFolders(next);
    }
  };

  const toggleSubjectFolder = (folderId: string) => {
    setExpandedFolders((prev) => ({ ...prev, [folderId]: !prev[folderId] }));
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 pt-8 sm:px-6">
      {/* Header + Summary Counts */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-black text-slate-900 sm:text-3xl dark:text-white">
            نتائجي ومحاولاتي
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            نتائجك منظمة داخل مجلدات لكل مادة — اضغط على أي مجلد لفتحه أو طيّه ومراجعة اختباراتك.
          </p>
        </div>

        {myAttempts.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3 py-1.5 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
              <FolderIcon className="h-3.5 w-3.5 text-[#0080FF] dark:text-sky-400" />
              {groupedBySubject.length} {groupedBySubject.length === 1 ? 'مادة' : 'مواد'}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3 py-1.5 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
              <FileText className="h-3.5 w-3.5 text-emerald-500" />
              {myAttempts.length} {myAttempts.length === 1 ? 'محاولة' : 'محاولات'}
            </span>
          </div>
        )}
      </div>

      {/* Subject Filter Pills + Collapse/Expand All */}
      {groupedBySubject.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedSubjectFilter('all')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-extrabold transition ${
                selectedSubjectFilter === 'all'
                  ? 'bg-[#0080FF] text-white shadow-xs'
                  : 'border border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-[#0080FF] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-sky-500/40'
              }`}
            >
              كل المواد ({myAttempts.length})
            </button>
            {groupedBySubject.map((group) => {
              const isSelected = selectedSubjectFilter === group.folderId;
              return (
                <button
                  key={group.folderId}
                  type="button"
                  onClick={() => {
                    setSelectedSubjectFilter(group.folderId);
                    setExpandedFolders((prev) => ({ ...prev, [group.folderId]: true }));
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-extrabold transition ${
                    isSelected
                      ? 'bg-[#0080FF] text-white shadow-xs'
                      : 'border border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-[#0080FF] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-sky-500/40'
                  }`}
                >
                  <span>{group.folder?.title ?? 'مواد أخرى'}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {group.attempts.length}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={toggleAllFolders}
            className="text-xs font-bold text-slate-500 transition hover:text-[#0080FF] dark:text-slate-400 dark:hover:text-sky-400"
          >
            {allExpanded ? 'طي كل المجلدات' : 'فتح كل المجلدات'}
          </button>
        </div>
      )}

      {myAttempts.length === 0 ? (
        <div className="app-card rounded-3xl p-10 text-center text-sm text-slate-500">
          لم تخض أي اختبار بعد. ابدأ من مجلدات المواد في الرئيسية!
        </div>
      ) : (
        <div className="space-y-5">
          {visibleGroups.map((group) => {
            const folder = group.folder;
            const accent = folder ? SUBJECT_ACCENT[folder.icon] : SUBJECT_ACCENT.code;
            const monogram =
              (folder?.code ?? 'EX').replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase() || 'EX';
            const isExpanded = Boolean(expandedFolders[group.folderId]);

            return (
              <section key={group.folderId} className="relative pt-2.5">
                {/* Folder Top Tab Silhouette */}
                <div
                  className={`absolute top-0 right-5 flex h-3.5 w-28 items-center rounded-t-xl border border-b-0 border-slate-200/90 bg-white px-3 dark:border-slate-800 dark:bg-[#101A2F]`}
                >
                  <span className={`h-1 w-10 rounded-full ${accent.tab}`} />
                </div>

                {/* Subject Folder Container */}
                <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-[0_6px_24px_-12px_rgba(15,23,42,0.1)] transition-[border-color,box-shadow] duration-200 dark:border-slate-800/95 dark:bg-[#0F172A]/95">
                  {/* Clickable Folder Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition hover:bg-slate-50/70 dark:hover:bg-slate-800/35">
                    <button
                      type="button"
                      onClick={() => toggleSubjectFolder(group.folderId)}
                      className="flex min-w-0 flex-1 items-center gap-3.5 text-right"
                    >
                      {/* Subject Monogram / Cover + Folder State Badge */}
                      <div className="relative flex h-12 w-12 shrink-0 flex-col items-center justify-center overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50 dark:border-white/10 dark:bg-white/[0.04]">
                        {folder?.coverImageUrl ? (
                          <FolderCoverImage
                            src={folder.coverImageUrl}
                            alt={folder.title}
                            fit={folder.coverFit ?? 'auto'}
                            compact
                            zoomOnHover={false}
                          />
                        ) : (
                          <>
                            <span
                              className={`font-mono text-sm font-black tracking-wider ${accent.mono}`}
                            >
                              {monogram}
                            </span>
                            <span className={`mt-1 h-[2.5px] w-5 rounded-full ${accent.bar}`} />
                          </>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`inline-flex items-center ${accent.mono}`}>
                            {isExpanded ? (
                              <FolderOpen className="h-4 w-4" />
                            ) : (
                              <FolderIcon className="h-4 w-4" />
                            )}
                          </span>
                          <h2 className="truncate font-heading text-base font-black text-slate-900 sm:text-lg dark:text-white">
                            {folder?.title ?? 'اختبارات عامة'}
                          </h2>
                          {folder?.code && (
                            <span
                              dir="ltr"
                              className="rounded-md border border-slate-200/80 bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            >
                              {folder.code}
                            </span>
                          )}
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                          <span>
                            {group.attempts.length}{' '}
                            {group.attempts.length === 1 ? 'نتيجة / محاولة' : 'نتائج ومحاولات'}
                          </span>
                          {group.avgPct !== null && (
                            <>
                              <span className="text-slate-300 dark:text-slate-700">•</span>
                              <span className="text-emerald-600 dark:text-emerald-400">
                                متوسط الدرجات: {group.avgPct}%
                              </span>
                            </>
                          )}
                          {group.inProgressCount > 0 && (
                            <>
                              <span className="text-slate-300 dark:text-slate-700">•</span>
                              <span className="text-[#0080FF] dark:text-sky-400">
                                {group.inProgressCount} قيد الحل
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-2">
                      {folder && (
                        <Link
                          to={`/subjects/${folder.id}`}
                          className="hidden items-center gap-1 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-600 transition hover:border-[#0080FF] hover:text-[#0080FF] sm:inline-flex dark:border-slate-700/80 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:border-sky-400 dark:hover:text-sky-300"
                        >
                          <BookOpen className="h-3.5 w-3.5" />
                          <span>محتوى المادة</span>
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleSubjectFolder(group.folderId)}
                        aria-expanded={isExpanded}
                        aria-label={isExpanded ? 'طي مجلد المادة' : 'فتح مجلد المادة'}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-slate-50 text-slate-500 transition-colors duration-200 hover:border-slate-300 hover:text-slate-800 dark:border-slate-700/80 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:text-white"
                      >
                        <ChevronDown
                          className={`h-4 w-4 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            isExpanded ? 'rotate-180' : 'rotate-0'
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Nested Results Under Subject Folder (Smooth GPU-friendly Grid Accordion) */}
                  <div
                    aria-hidden={!isExpanded}
                    className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div
                        className={`space-y-2.5 border-t border-slate-100 bg-slate-50/55 p-3.5 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] sm:p-4 dark:border-slate-800/80 dark:bg-[#0B1222]/65 ${
                          isExpanded ? 'translate-y-0' : '-translate-y-2'
                        }`}
                      >
                        {group.attempts.map((att) => {
                        const exam = exams.find((e) => e.id === att.examId);
                        const pct =
                          att.score !== null && att.maxScore > 0
                            ? Math.round((att.score / att.maxScore) * 100)
                            : null;
                        const dateLabel = new Date(
                          att.submittedAt ?? att.startedAt
                        ).toLocaleDateString('ar-EG', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        });

                        return (
                          <div
                            key={att.id}
                            className="group relative flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200/85 bg-white px-4 py-3.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md dark:border-slate-800 dark:bg-[#111B30] dark:hover:border-slate-700"
                          >
                            {/* Subtle Subject Accent Strip */}
                            <div
                              className={`absolute top-3 right-0 bottom-3 w-1 rounded-l-full ${accent.bar}`}
                            />

                            <div className="min-w-0 flex-1 pr-2">
                              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                                <span>المحاولة {att.attemptNumber}</span>
                                <span className="text-slate-300 dark:text-slate-700">·</span>
                                <span>{dateLabel}</span>
                              </div>

                              <h3 className="mt-0.5 truncate font-heading text-[15px] font-bold tracking-tight text-slate-900 dark:text-slate-50">
                                {exam?.title ?? 'اختبار'}
                              </h3>

                              <div className="mt-1 flex items-center gap-2 text-xs font-semibold">
                                {att.status === 'in_progress' ? (
                                  <span className="inline-flex items-center gap-1.5 text-[#0080FF] dark:text-sky-400">
                                    <span className="h-1.5 w-1.5 rounded-full bg-[#0080FF] dark:bg-sky-400" />
                                    قيد الحل
                                  </span>
                                ) : att.status === 'terminated' ? (
                                  <span className="inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
                                    <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                                    {att.needsManualGrading
                                      ? 'تم إنهاؤه إدارياً · بانتظار المقالي'
                                      : `تم إنهاؤه إدارياً (${pct ?? 0}%)`}
                                  </span>
                                ) : att.needsManualGrading ? (
                                  <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                                    <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                                    بانتظار تصحيح المقالي
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                    مكتمل ({pct}%)
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Score Readout + Action */}
                            <div className="flex items-center gap-4">
                              {att.score !== null && (
                                <div className="text-left">
                                  <div className="font-mono text-base font-bold text-slate-900 dark:text-white">
                                    <span>{att.score}</span>
                                    <span className="text-xs font-normal text-slate-400">
                                      {' '}
                                      / {att.maxScore}
                                    </span>
                                  </div>
                                  <div className="mt-1 h-1.5 w-16 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                                    <div
                                      className={`h-full rounded-full ${accent.bar}`}
                                      style={{ width: `${Math.min(100, Math.max(4, pct ?? 0))}%` }}
                                    />
                                  </div>
                                </div>
                              )}

                              {att.status === 'in_progress' ? (
                                <Link
                                  to={`/exam/${att.examId}`}
                                  className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-emerald-700"
                                >
                                  <span>استكمال</span>
                                  <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
                                </Link>
                              ) : (
                                <Link
                                  to={`/results/${att.id}`}
                                  className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-800 transition hover:border-[#0080FF] hover:bg-[#0080FF] hover:text-white dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:border-[#0080FF] dark:hover:bg-[#0080FF]"
                                >
                                  <span>عرض المراجعة</span>
                                  <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
                                </Link>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
