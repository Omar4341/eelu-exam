import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  ClipboardList,
  Edit3,
  Eye,
  EyeOff,
  FileDown,
  Home,
  Languages,
  Lightbulb,
  Lock,
  RotateCcw,
  Search,
  Sparkles,
  Table2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { RichMathText } from '../components/MathBlock';
import { StudyGuidePdfSheet } from '../components/StudyGuidePdfSheet';
import { translateText } from '../lib/translate';
import { parseKeyPointVisual } from '../lib/studyGuideFormat';

type StudyTab = 'definitions' | 'keypoints';

const DEFS_PER_PAGE = 8;

function isPurelyLatin(text: string): boolean {
  const arabic = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  return latin > 0 && arabic === 0;
}

function getParagraphDir(text: string): 'ltr' | 'rtl' {
  const arabic = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  // Mixed Arabic + English always flows RTL with <bdi dir="ltr"> isolating English phrases.
  if (arabic > 0) return 'rtl';
  return latin > 0 ? 'ltr' : 'rtl';
}

function renderBoldLeadLine(line: string, accentClass = 'text-[#0B3C7D] dark:text-sky-300'): React.ReactNode {
  const m = /^([^:：]{2,44})([:：])\s+(.+)$/.exec(line);
  if (!m) return <RichMathText text={line} />;
  return (
    <>
      <strong className={`font-black ${accentClass}`}>
        <RichMathText text={m[1]} />
        {m[2]}
      </strong>{' '}
      <RichMathText text={m[3]} />
    </>
  );
}

function loadMasteredIds(examId: string): Set<string> {
  try {
    const raw = localStorage.getItem(`etqan_study_mastered_${examId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveMasteredIds(examId: string, ids: Set<string>) {
  try {
    localStorage.setItem(`etqan_study_mastered_${examId}`, JSON.stringify([...ids]));
  } catch {
    // ignore storage quota errors
  }
}

export const ChapterSummaryPage: React.FC = () => {
  const { examId } = useParams<{ examId: string }>();
  const navigate = useNavigate();
  const { currentUser, isGuest, authLoading, catalogLoading, folders, studyGuides, exams } = useApp();

  const exam = exams.find((e) => e.id === examId);
  const folder = exam ? folders.find((f) => f.id === exam.folderId) : undefined;
  const guide = studyGuides.find(
    (g) => g.examId === examId && (g.isPublished || currentUser?.role === 'admin')
  );

  const [activeTab, setActiveTab] = useState<StudyTab>('definitions');
  const [search, setSearch] = useState('');
  const [kpSearch, setKpSearch] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('ALL');
  const [hideDefinitions, setHideDefinitions] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());
  const [unmasteredOnly, setUnmasteredOnly] = useState(false);
  const [expandedAll, setExpandedAll] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [defPage, setDefPage] = useState(1);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [masteredIds, setMasteredIds] = useState<Set<string>>(() =>
    examId ? loadMasteredIds(examId) : new Set()
  );

  // Bilingual definition translation state (Arabic explanation while keeping English terms)
  const [translatedDefs, setTranslatedDefs] = useState<Record<string, string>>({});
  const [translatingId, setTranslatingId] = useState<string | null>(null);

  const handleTranslateDefinition = async (id: string, definition: string) => {
    if (translatedDefs[id]) {
      setTranslatedDefs((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      return;
    }
    setTranslatingId(id);
    const translated = await translateText(definition, 'ar');
    setTranslatingId(null);
    if (translated) {
      setTranslatedDefs((prev) => ({ ...prev, [id]: translated }));
    }
  };

  const handleDownloadPdf = () => {
    if (!guide) return;
    const prevTitle = document.title;
    const safeTitle = `${guide.title.replace(/[\\/:*?"<>|]+/g, ' ').trim()} - ETQAN`;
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
    window.setTimeout(restore, 3000);
  };

  useEffect(() => {
    if (examId) {
      setMasteredIds(loadMasteredIds(examId));
      setRevealedIds(new Set());
      setExpandedIds(new Set());
      setExpandedAll(false);
      setDefPage(1);
      setSearch('');
      setKpSearch('');
    }
  }, [examId]);

  // If a guide has no definitions yet but has key points, start directly on keypoints tab
  useEffect(() => {
    if (guide && guide.definitions.length === 0 && guide.keyPoints.length > 0) {
      setActiveTab('keypoints');
    }
  }, [guide]);

  // Reset pagination when filters change
  useEffect(() => {
    setDefPage(1);
  }, [search, selectedTag, unmasteredOnly]);

  const breadcrumbFolders = useMemo(() => {
    if (!folder) return [];
    const chain = [];
    const seen = new Set<string>();
    let curr: typeof folder | undefined = folder;
    while (curr && !seen.has(curr.id)) {
      chain.unshift(curr);
      seen.add(curr.id);
      curr = curr.parentId ? folders.find((f) => f.id === curr?.parentId) : undefined;
    }
    return chain;
  }, [folder, folders]);

  const allDefinitions = guide?.definitions ?? [];
  const allKeyPoints = guide?.keyPoints ?? [];

  // Auto-open the very first definition so new students immediately see how cards look
  useEffect(() => {
    if (allDefinitions.length > 0 && expandedIds.size === 0 && !expandedAll) {
      setExpandedIds(new Set([allDefinitions[0].id]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allDefinitions.length, examId]);

  const availableTags = useMemo(() => {
    const tags = new Set<string>();
    for (const d of allDefinitions) {
      if (d.tag?.trim()) tags.add(d.tag.trim());
    }
    return [...tags];
  }, [allDefinitions]);

  const filteredDefinitions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allDefinitions.filter((d) => {
      if (selectedTag !== 'ALL' && (d.tag?.trim() || '') !== selectedTag) return false;
      if (unmasteredOnly && masteredIds.has(d.id)) return false;
      if (!q) return true;
      return (
        d.term.toLowerCase().includes(q) ||
        d.definition.toLowerCase().includes(q) ||
        (d.arabicNote ?? '').toLowerCase().includes(q) ||
        (d.tag ?? '').toLowerCase().includes(q)
      );
    });
  }, [allDefinitions, search, selectedTag, unmasteredOnly, masteredIds]);

  const parsedKeyPoints = useMemo(
    () => allKeyPoints.map((kp, idx) => ({ kp, idx, visual: parseKeyPointVisual(kp) })),
    [allKeyPoints]
  );

  const filteredKeyPoints = useMemo(() => {
    const q = kpSearch.trim().toLowerCase();
    if (!q) return parsedKeyPoints;
    return parsedKeyPoints.filter(({ kp, visual }) => {
      if (kp.title.toLowerCase().includes(q) || kp.body.toLowerCase().includes(q)) return true;
      if (visual.table) {
        if (visual.table.headers.some((h) => h.toLowerCase().includes(q))) return true;
        if (visual.table.rows.some((row) => row.some((c) => c.toLowerCase().includes(q)))) return true;
      }
      return false;
    });
  }, [parsedKeyPoints, kpSearch]);

  const totalDefPages = Math.max(1, Math.ceil(filteredDefinitions.length / DEFS_PER_PAGE));
  const safePage = Math.min(defPage, totalDefPages);
  const pagedDefinitions = useMemo(() => {
    const start = (safePage - 1) * DEFS_PER_PAGE;
    return filteredDefinitions.slice(start, start + DEFS_PER_PAGE);
  }, [filteredDefinitions, safePage]);

  const toggleMastered = (id: string, explicit?: boolean) => {
    if (!examId) return;
    const willBeMastered = explicit !== undefined ? explicit : !masteredIds.has(id);
    setMasteredIds((prev) => {
      const next = new Set(prev);
      if (willBeMastered) next.add(id);
      else next.delete(id);
      saveMasteredIds(examId, next);
      return next;
    });
  };

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleExpandCard = (id: string) => {
    if (expandedAll) {
      setExpandedAll(false);
      const allExceptThis = new Set(pagedDefinitions.map((d) => d.id).filter((x) => x !== id));
      setExpandedIds(allExceptThis);
      return;
    }
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if ((!exam || !guide) && (authLoading || catalogLoading)) {
    return (
      <div role="status" aria-live="polite" className="mx-auto max-w-5xl space-y-4 px-4 pt-5 pb-12 sm:px-6">
        <div className="app-card space-y-3 rounded-3xl p-5 sm:p-6">
          <div className="h-4 w-40 animate-pulse rounded-full bg-slate-200/80 dark:bg-slate-800" />
          <div className="h-7 w-64 animate-pulse rounded-2xl bg-slate-200/80 dark:bg-slate-800" />
          <div className="h-3.5 w-full max-w-md animate-pulse rounded-full bg-slate-200/70 dark:bg-slate-800/80" />
        </div>
        <div className="space-y-2.5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="app-card h-16 animate-pulse rounded-2xl bg-slate-200/50 dark:bg-slate-800/40" />
          ))}
        </div>
      </div>
    );
  }

  if (!exam) {
    return (
      <div className="mx-auto max-w-4xl px-4 pt-8">
        <div className="app-card rounded-3xl p-10 text-center">
          <p className="text-slate-600 dark:text-slate-300">الاختبار غير موجود.</p>
          <Link to="/subjects" className="mt-4 inline-block text-sm font-extrabold text-[#0080FF] hover:underline">
            العودة إلى المواد
          </Link>
        </div>
      </div>
    );
  }

  if (isGuest && (!exam.allowGuest || (folder && !folder.allowGuest) || (guide && !guide.allowGuest))) {
    return (
      <div className="mx-auto max-w-xl px-4 pt-12 sm:px-6">
        <div className="app-card rounded-3xl p-8 text-center sm:p-10">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
            <Lock className="h-8 w-8" />
          </div>
          <h1 className="mt-4 font-heading text-xl font-black text-slate-900 dark:text-white">
            ملخص «{exam.title}» متاح للطلاب المسجلين فقط
          </h1>
          <p className="mt-2 text-sm font-semibold text-slate-500 dark:text-slate-400">
            سجّل دخولك للوصول إلى ملخصات الامتحانات والتعريفات والجداول والاختبارات.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <Link
              to="/login"
              className="touch-target inline-flex items-center justify-center rounded-xl bg-[#0080FF] px-6 py-3 font-heading text-sm font-extrabold text-white shadow-sm transition hover:bg-[#0861C5]"
            >
              تسجيل الدخول
            </Link>
            <Link
              to={folder ? `/subjects/${folder.id}` : '/subjects'}
              className="touch-target inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-3 font-heading text-sm font-extrabold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              العودة للمادة
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!guide) {
    return (
      <div className="mx-auto max-w-3xl px-4 pt-10">
        <div className="app-card space-y-4 rounded-3xl p-8 text-center">
          <BookMarked className="mx-auto h-12 w-12 text-slate-400" />
          <h1 className="font-heading text-xl font-black text-slate-900 dark:text-white">
            لا يوجد ملخص تعريفي لهذا الاختبار بعد
          </h1>
          <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">
            يمكنك بدء الاختبار مباشرة أو العودة لصفحة المادة.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate(`/exam/${exam.id}`)}
              className="touch-target inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#0080FF] px-5 py-2.5 text-sm font-extrabold text-white transition hover:bg-[#0861C5]"
            >
              <ClipboardList className="h-4 w-4" />
              ابدأ الاختبار الآن
            </button>
            {folder && (
              <Link
                to={`/subjects/${folder.id}`}
                className="touch-target inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-extrabold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <ArrowRight className="h-4 w-4" />
                العودة إلى {folder.title}
              </Link>
            )}
            {currentUser?.role === 'admin' && (
              <Link
                to={`/admin?tab=tests&examId=${exam.id}&editSummary=1`}
                className="touch-target inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-5 py-2.5 text-sm font-extrabold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
              >
                <Sparkles className="h-4 w-4" />
                إنشاء ملخص لهذا الاختبار
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  const totalDefs = allDefinitions.length;
  const totalKeyPoints = allKeyPoints.length;
  const masteredCount = allDefinitions.filter((d) => masteredIds.has(d.id)).length;
  const progressPct = totalDefs > 0 ? Math.round((masteredCount / totalDefs) * 100) : 0;

  return (
    <>
      <div
        data-summary-rev="3"
        className="mx-auto max-w-5xl space-y-4 px-3.5 pt-4 pb-16 sm:space-y-5 sm:px-6 sm:pt-6 print:hidden"
      >
        {/* Compact Top Navigation Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <nav
            aria-label="Breadcrumb"
            className="flex min-w-0 flex-wrap items-center gap-1 text-[11px] font-bold text-slate-500 sm:text-xs dark:text-slate-400"
          >
            <Link to="/subjects" className="inline-flex items-center gap-1 hover:text-[#0080FF]">
              <Home className="h-3.5 w-3.5" />
              <span>المواد</span>
            </Link>
            {breadcrumbFolders.slice(-2).map((crumb) => (
              <React.Fragment key={crumb.id}>
                <ChevronLeft className="h-3 w-3 shrink-0 text-slate-400" />
                <Link to={`/subjects/${crumb.id}`} className="truncate hover:text-[#0080FF]">
                  {crumb.title}
                </Link>
              </React.Fragment>
            ))}
            <ChevronLeft className="h-3 w-3 shrink-0 text-slate-400" />
            <span className="truncate text-[#0080FF] dark:text-sky-400">{exam.title}</span>
          </nav>

          <div className="flex items-center gap-1.5">
            {currentUser?.role === 'admin' && (
              <Link
                to={`/admin?tab=tests&examId=${exam.id}&editSummary=1`}
                className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-extrabold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>تعديل</span>
              </Link>
            )}
            <Link
              to={folder ? `/subjects/${folder.id}` : '/subjects'}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-extrabold text-slate-700 transition hover:border-[#0080FF] hover:text-[#0080FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <ArrowRight className="h-3.5 w-3.5" />
              <span>رجوع</span>
            </Link>
          </div>
        </div>

        {/* Sleek Compact Gradient Hero Card */}
        <div className="etqan-hero-dark relative overflow-hidden rounded-3xl border border-blue-300/40 bg-gradient-to-bl from-[#071D3E] via-[#0B3C7D] to-[#0073E6] p-4 text-white shadow-lg sm:p-6 dark:border-sky-500/30">
          <div className="pointer-events-none absolute -top-16 -left-16 h-48 w-48 rounded-full bg-sky-300/20 blur-3xl" />
          <div className="pointer-events-none absolute -right-12 -bottom-16 h-44 w-44 rounded-full bg-indigo-400/20 blur-3xl" />

          <div className="relative z-10 space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/12 px-2.5 py-0.5 text-[11px] font-extrabold backdrop-blur-xs">
                    <BookMarked className="h-3 w-3 text-amber-300" />
                    <span>ملخص قبل الامتحان</span>
                  </span>
                  {!guide.isPublished && (
                    <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black text-slate-950">
                      مسودة للأدمن
                    </span>
                  )}
                </div>
                <h1 className="mt-1.5 font-heading text-lg font-black leading-snug tracking-tight sm:text-2xl">
                  {guide.title}
                </h1>
                {guide.subtitle && (
                  <p className="mt-0.5 text-xs font-semibold text-sky-100/90 sm:text-sm">
                    <RichMathText text={guide.subtitle} />
                  </p>
                )}
              </div>

              <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:shrink-0 sm:items-center">
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  title="تحميل الملخص والتعريفات والجداول بصيغة PDF منظمة للمذاكرة"
                  className="touch-target inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-white/25 bg-white/15 px-3 py-2.5 font-heading text-xs font-black text-white backdrop-blur-xs transition hover:bg-white/25 sm:px-4 sm:text-sm"
                >
                  <FileDown className="h-4 w-4 text-sky-200" />
                  <span>تحميل PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/exam/${exam.id}`)}
                  className="touch-target inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-2xl bg-amber-400 px-3 py-2.5 font-heading text-xs font-black text-slate-950 shadow-md transition hover:bg-amber-300 sm:px-4 sm:text-sm"
                >
                  <ClipboardList className="h-4 w-4" />
                  <span>ابدأ الاختبار</span>
                  <ArrowLeft className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Collapsible Overview Pill */}
            {guide.overview && (
              <div className="rounded-2xl border border-white/15 bg-white/10 px-3.5 py-2.5 backdrop-blur-xs">
                <div
                  dir={getParagraphDir(guide.overview)}
                  className={`text-xs leading-relaxed font-medium text-white/95 sm:text-sm ${
                    overviewOpen ? '' : 'line-clamp-2'
                  }`}
                >
                  <RichMathText text={guide.overview} />
                </div>
                {guide.overview.length > 130 && (
                  <button
                    type="button"
                    onClick={() => setOverviewOpen((v) => !v)}
                    className="mt-1 cursor-pointer text-[11px] font-extrabold text-amber-300 hover:underline"
                  >
                    {overviewOpen ? 'إخفاء الملخص ▲' : 'اقرأ الملخص بالكامل ▼'}
                  </button>
                )}
              </div>
            )}

            {/* Compact Progress Strip */}
            {totalDefs > 0 && (
              <div className="flex flex-wrap items-center gap-3 pt-0.5">
                <div className="flex flex-1 items-center gap-2.5">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/20">
                    <div
                      className="h-full rounded-full bg-gradient-to-l from-emerald-300 to-emerald-400 transition-all duration-300"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <span className="shrink-0 font-mono text-[11px] font-black text-emerald-200">
                    {masteredCount}/{totalDefs} ({progressPct}%)
                  </span>
                </div>
                {masteredCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!examId) return;
                      const empty = new Set<string>();
                      setMasteredIds(empty);
                      saveMasteredIds(examId, empty);
                    }}
                    title="إعادة تصفير تقدم الحفظ"
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[10px] font-bold text-white/85 hover:bg-white/20"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>تصفير</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Clean 2-Tab Navigation Bar (Definitions + Structured Comparisons & Tables) */}
        {totalDefs > 0 && totalKeyPoints > 0 && (
          <div className="sticky top-2 z-20 rounded-2xl border border-slate-200/90 bg-white/95 p-1.5 shadow-sm backdrop-blur-md dark:border-slate-700/80 dark:bg-[#0E172A]/95">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('definitions')}
                className={`touch-target flex cursor-pointer items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-extrabold transition sm:text-sm ${
                  activeTab === 'definitions'
                    ? 'bg-[#0080FF] text-white shadow-sm shadow-blue-600/25'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <BookOpen className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">التعريفات</span>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-black ${
                    activeTab === 'definitions'
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {totalDefs}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('keypoints')}
                className={`touch-target flex cursor-pointer items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-extrabold transition sm:text-sm ${
                  activeTab === 'keypoints'
                    ? 'bg-gradient-to-l from-[#0B3C7D] to-[#0073E6] text-white shadow-sm shadow-blue-900/25'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Table2 className="h-4 w-4 shrink-0" />
                <span className="whitespace-nowrap">مقارنات وجداول</span>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-black ${
                    activeTab === 'keypoints'
                      ? 'bg-white/20 text-white'
                      : 'bg-blue-50 text-[#0B3C7D] dark:bg-sky-500/20 dark:text-sky-200'
                  }`}
                >
                  {totalKeyPoints}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* =================================================================== */}
        {/* TAB 1: DEFINITIONS — Sleek Single-Column Accordions + Pagination    */}
        {/* =================================================================== */}
        {activeTab === 'definitions' && totalDefs > 0 && (
          <section className="space-y-3.5">
            {/* Compact Search + Quick Study Controls */}
            <div className="app-card space-y-2.5 rounded-2xl p-3 sm:p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="ابحث عن مصطلح أو تعريف..."
                    className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-9 pl-3 text-xs font-semibold text-slate-800 outline-none transition focus:border-[#0080FF] sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (expandedAll) {
                        setExpandedAll(false);
                        setExpandedIds(new Set());
                      } else {
                        setExpandedAll(true);
                      }
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-extrabold text-slate-700 transition hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    {expandedAll ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    <span>{expandedAll ? 'طي الكل' : 'فتح الكل'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setHideDefinitions((prev) => !prev);
                      setRevealedIds(new Set());
                      if (!hideDefinitions) setExpandedAll(true);
                    }}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold transition ${
                      hideDefinitions
                        ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                    }`}
                  >
                    {hideDefinitions ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    <span>{hideDefinitions ? 'إظهار التعريفات' : 'وضع التسميع'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setUnmasteredOnly((prev) => !prev)}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold transition ${
                      unmasteredOnly
                        ? 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{unmasteredOnly ? 'الكل' : 'المتبقي بس'}</span>
                  </button>
                </div>
              </div>

              {availableTags.length > 0 && (
                <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto border-t border-slate-200/70 pt-2 pb-0.5 sm:flex-wrap dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setSelectedTag('ALL')}
                    className={`shrink-0 cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition ${
                      selectedTag === 'ALL'
                        ? 'bg-[#0080FF] text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-blue-50 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    الكل ({totalDefs})
                  </button>
                  {availableTags.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setSelectedTag(t)}
                      className={`shrink-0 cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition ${
                        selectedTag === t
                          ? 'bg-[#0080FF] text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-blue-50 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {filteredDefinitions.length === 0 ? (
              <div className="app-card rounded-3xl p-8 text-center">
                <p className="text-sm font-bold text-slate-500 dark:text-slate-400">
                  {unmasteredOnly && masteredCount === totalDefs
                    ? 'عاش! أنت خلّصت حفظ كل تعريفات الامتحان 🎉 دلوقتي جاهز تدخل تحل!'
                    : 'لا توجد تعريفات مطابقة للبحث أو الفلتر الحالي.'}
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-2.5">
                  {pagedDefinitions.map((item, idx) => {
                    const globalNum = (safePage - 1) * DEFS_PER_PAGE + idx + 1;
                    const isMastered = masteredIds.has(item.id);
                    const isOpen = expandedAll || expandedIds.has(item.id);
                    const isBlurred = hideDefinitions && !revealedIds.has(item.id);
                    const termDir = getParagraphDir(item.term);
                    const defDir = getParagraphDir(item.definition);

                    return (
                      <article
                        key={item.id}
                        className={`overflow-hidden rounded-2xl border transition ${
                          isMastered
                            ? 'border-emerald-300/90 bg-gradient-to-bl from-emerald-50/80 to-white shadow-xs dark:border-emerald-500/40 dark:from-emerald-950/25 dark:to-[#111B2E]'
                            : isOpen
                              ? 'border-[#0080FF]/45 bg-white shadow-sm dark:border-sky-500/40 dark:bg-[#111B2E]'
                              : 'border-slate-200/90 bg-white/95 hover:border-blue-300 dark:border-slate-800 dark:bg-[#111B2E]'
                        }`}
                      >
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => toggleExpandCard(item.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              toggleExpandCard(item.id);
                            }
                          }}
                          className="flex cursor-pointer items-center justify-between gap-2.5 px-3.5 py-2.5 select-none sm:px-4 sm:py-3"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <span
                              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-black ${
                                isMastered
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-gradient-to-br from-[#0B3C7D] to-[#0080FF] text-white'
                              }`}
                            >
                              {globalNum}
                            </span>
                            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1">
                              <h3
                                dir={termDir}
                                className={`font-heading text-sm font-black leading-snug break-words text-slate-900 sm:text-base dark:text-white ${
                                  isPurelyLatin(item.term) ? 'text-left' : 'text-right'
                                }`}
                              >
                                <RichMathText text={item.term} />
                              </h3>
                              {item.tag && (
                                <span className="inline-block shrink-0 rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-extrabold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                                  {item.tag}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleMastered(item.id);
                              }}
                              title={isMastered ? 'تم الحفظ' : 'علّم كمحفوظ'}
                              className={`inline-flex cursor-pointer items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-extrabold transition ${
                                isMastered
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">{isMastered ? 'حفظته' : 'احفظ'}</span>
                            </button>
                            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100/90 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                              {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                            </span>
                          </div>
                        </div>

                        {isOpen && (
                          <div className="space-y-2.5 border-t border-slate-100 px-3.5 pt-3 pb-3.5 sm:px-4 dark:border-slate-800/80">
                            {(() => {
                              const activeDefText = translatedDefs[item.id] ?? item.definition;
                              const activeDefDir = getParagraphDir(activeDefText);
                              return (
                                <div className="space-y-2">
                                  <div
                                    className={`relative ${isBlurred ? 'cursor-pointer' : ''}`}
                                    onClick={isBlurred ? () => toggleReveal(item.id) : undefined}
                                  >
                                    <div
                                      dir={activeDefDir}
                                      className={`rounded-xl bg-slate-50/90 p-3 text-xs leading-relaxed font-semibold text-slate-700 transition sm:px-4 sm:py-3 sm:text-sm dark:bg-slate-900/75 dark:text-slate-200 ${
                                        activeDefDir === 'ltr' ? 'text-left' : 'text-right'
                                      } ${isBlurred ? 'select-none blur-md opacity-45' : ''}`}
                                    >
                                      <RichMathText text={activeDefText} />
                                    </div>
                                    {isBlurred && (
                                      <div className="absolute inset-0 flex items-center justify-center">
                                        <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E335D] px-3 py-1.5 text-xs font-extrabold text-white shadow-md dark:bg-[#0080FF]">
                                          <Eye className="h-3.5 w-3.5" />
                                          اضغط لكشف التعريف
                                        </span>
                                      </div>
                                    )}
                                  </div>

                                  {!isBlurred && defDir === 'ltr' && (
                                    <div className="flex items-center justify-end">
                                      <button
                                        type="button"
                                        disabled={translatingId === item.id}
                                        onClick={() => void handleTranslateDefinition(item.id, item.definition)}
                                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-emerald-400/70 bg-white px-3 py-1 text-[11px] font-extrabold text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-60 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                                      >
                                        <Languages className="h-3.5 w-3.5" />
                                        <span>
                                          {translatingId === item.id
                                            ? 'جاري الترجمة...'
                                            : translatedDefs[item.id]
                                              ? 'عرض التعريف الأصلي'
                                              : 'ترجمة التعريف بالعربي'}
                                        </span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })()}

                            {!isBlurred && (item.arabicNote || item.example) && (
                              <div
                                className={`grid grid-cols-1 gap-2.5 ${
                                  item.arabicNote && item.example ? 'md:grid-cols-2' : ''
                                }`}
                              >
                                {item.arabicNote && (
                                  <div
                                    dir="rtl"
                                    className="flex items-start gap-2 rounded-xl border border-sky-200/80 bg-gradient-to-l from-sky-50 to-indigo-50/60 px-3 py-2.5 text-xs leading-relaxed font-bold text-sky-950 dark:border-sky-500/25 dark:from-sky-950/40 dark:to-indigo-950/30 dark:text-sky-100"
                                  >
                                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#0080FF] dark:text-sky-400" />
                                    <div className="min-w-0 flex-1 text-right">
                                      <RichMathText text={item.arabicNote} />
                                    </div>
                                  </div>
                                )}

                                {item.example && (
                                  <div
                                    dir={getParagraphDir(item.example)}
                                    className="flex items-center rounded-xl border border-slate-200/80 bg-white px-3 py-2.5 text-xs font-semibold text-slate-600 dark:border-slate-700/70 dark:bg-slate-900/60 dark:text-slate-300"
                                  >
                                    <div className="min-w-0 flex-1 overflow-x-auto">
                                      <span className="font-extrabold text-slate-900 dark:text-white">مثال: </span>
                                      <RichMathText text={item.example} />
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>

                {totalDefPages > 1 && (
                  <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/90 px-3.5 py-2.5 shadow-2xs dark:border-slate-800 dark:bg-[#111B2E]">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setDefPage((p) => Math.max(1, p - 1))}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-extrabold text-slate-700 transition hover:border-[#0080FF] hover:text-[#0080FF] disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                      <span>السابق</span>
                    </button>

                    <div className="flex items-center gap-1">
                      {Array.from({ length: totalDefPages }, (_, i) => i + 1).map((pageNum) => (
                        <button
                          key={pageNum}
                          type="button"
                          onClick={() => setDefPage(pageNum)}
                          className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl font-mono text-xs font-black transition ${
                            pageNum === safePage
                              ? 'bg-[#0080FF] text-white shadow-xs'
                              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                          }`}
                        >
                          {pageNum}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={safePage >= totalDefPages}
                      onClick={() => setDefPage((p) => Math.min(totalDefPages, p + 1))}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-extrabold text-slate-700 transition hover:border-[#0080FF] hover:text-[#0080FF] disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <span>التالي</span>
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {/* =================================================================== */}
        {/* TAB 2: STRUCTURED COMPARISONS, ACADEMIC TABLES & EXAM TRAPS         */}
        {/* =================================================================== */}
        {activeTab === 'keypoints' && totalKeyPoints > 0 && (
          <section className="space-y-4">
            {/* Search & Quick PDF Bar */}
            {totalKeyPoints >= 4 && (
              <div className="app-card flex flex-col gap-2 rounded-2xl p-3 sm:flex-row sm:items-center sm:justify-between sm:p-3.5">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={kpSearch}
                    onChange={(e) => setKpSearch(e.target.value)}
                    placeholder="ابحث داخل الجداول والمقارنات والنقاط..."
                    className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-9 pl-3 text-xs font-semibold text-slate-800 outline-none transition focus:border-[#0080FF] sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#0B3C7D]/25 bg-blue-50/90 px-3.5 py-2 text-xs font-extrabold text-[#0B3C7D] transition hover:bg-[#0B3C7D] hover:text-white dark:border-sky-500/35 dark:bg-sky-950/50 dark:text-sky-200 dark:hover:bg-sky-600 dark:hover:text-white"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  <span>تحميل الملخص PDF</span>
                </button>
              </div>
            )}

            {filteredKeyPoints.length === 0 ? (
              <div className="app-card rounded-3xl p-8 text-center">
                <p className="text-sm font-bold text-slate-500 dark:text-slate-400">
                  لا توجد مقارنات أو جداول مطابقة لبحثك.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                {filteredKeyPoints.map(({ kp, idx, visual }) => {
                  // 1) SIGNATURE EXAM TRAPS CALLOUT BOX (Like Reference PDF Orange Box)
                  if (visual.kind === 'trap') {
                    return (
                      <article
                        key={kp.id}
                        className="overflow-hidden rounded-3xl border-2 border-amber-300/90 bg-gradient-to-l from-amber-50/95 via-orange-50/75 to-white p-4 shadow-sm sm:p-5 dark:border-amber-500/40 dark:from-amber-950/35 dark:via-orange-950/25 dark:to-[#111B2E]"
                      >
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-xs">
                              <AlertTriangle className="h-4 w-4" />
                            </span>
                            <h3
                              dir={isPurelyLatin(kp.title) ? 'ltr' : 'rtl'}
                              className="font-heading text-base font-black leading-snug break-words text-orange-900 sm:text-lg dark:text-amber-200"
                            >
                              <RichMathText text={kp.title} />
                            </h3>
                          </div>
                          <span className="rounded-full bg-orange-500/15 px-2.5 py-0.5 font-mono text-[11px] font-black text-orange-800 dark:bg-amber-500/20 dark:text-amber-200">
                            #{idx + 1}
                          </span>
                        </div>

                        <ul className="space-y-2 text-xs leading-relaxed font-semibold text-orange-950/90 sm:text-sm dark:text-amber-100/90">
                          {(visual.bullets.length > 0 ? visual.bullets : [kp.body]).map((line, lIdx) => (
                            <li
                              key={lIdx}
                              dir={getParagraphDir(line)}
                              className="flex items-start gap-2.5"
                            >
                              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500 dark:bg-amber-400" />
                              <span className="min-w-0 flex-1">
                                {renderBoldLeadLine(line, 'text-orange-900 dark:text-amber-300')}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </article>
                    );
                  }

                  // 2) STRUCTURED ACADEMIC COMPARISON TABLE (Clean ETQAN Navy Table — Zero Float!)
                  if (visual.kind === 'table' && visual.table) {
                    return (
                      <article
                        key={kp.id}
                        className="overflow-hidden rounded-3xl border border-slate-200/95 bg-white shadow-sm dark:border-slate-800 dark:bg-[#111B2E]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-gradient-to-l from-blue-50/75 via-white to-white px-4 py-3 sm:px-5 dark:border-slate-800/80 dark:from-sky-950/35 dark:via-[#111B2E] dark:to-[#111B2E]">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="h-5 w-1.5 shrink-0 rounded-full bg-gradient-to-b from-[#0B3C7D] to-[#0080FF]" />
                            <h3
                              dir={isPurelyLatin(kp.title) ? 'ltr' : 'rtl'}
                              className="font-heading text-sm font-black leading-snug break-words text-[#0B1F3A] sm:text-base dark:text-white"
                            >
                              <RichMathText text={kp.title} />
                            </h3>
                            {visual.badge && (
                              <span className="inline-flex shrink-0 items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-black text-amber-800 dark:bg-amber-500/20 dark:text-amber-200">
                                ★ {visual.badge}
                              </span>
                            )}
                          </div>
                          <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[10px] font-black text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            #{idx + 1}
                          </span>
                        </div>

                        <div className="space-y-3 p-3.5 sm:p-5">
                          {visual.leadText && (
                            <p
                              dir={getParagraphDir(visual.leadText)}
                              className="text-xs leading-relaxed font-semibold text-slate-600 sm:text-sm dark:text-slate-300"
                            >
                              <RichMathText text={visual.leadText} />
                            </p>
                          )}

                          <div className="overflow-x-auto rounded-2xl border border-slate-200/95 shadow-2xs dark:border-slate-700/80">
                            <table className="w-full min-w-[440px] border-collapse text-xs sm:text-sm">
                              <thead>
                                <tr className="bg-gradient-to-l from-[#0B3C7D] to-[#0066CC] text-white">
                                  {visual.table.headers.map((header, hIdx) => (
                                    <th
                                      key={hIdx}
                                      dir={getParagraphDir(header)}
                                      className="px-3.5 py-2.5 text-right font-heading text-xs font-black tracking-tight sm:px-4 sm:py-3 sm:text-sm"
                                    >
                                      <RichMathText text={header} />
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200/85 dark:divide-slate-800">
                                {visual.table.rows.map((row, rIdx) => (
                                  <tr
                                    key={rIdx}
                                    className={`transition-colors ${
                                      rIdx % 2 === 1
                                        ? 'bg-sky-50/45 dark:bg-slate-900/55'
                                        : 'bg-white dark:bg-[#111B2E]'
                                    }`}
                                  >
                                    {row.map((cell, cIdx) => (
                                      <td
                                        key={cIdx}
                                        dir={getParagraphDir(cell)}
                                        className={`px-3.5 py-2.5 align-top leading-relaxed sm:px-4 sm:py-3 ${
                                          cIdx === 0
                                            ? 'w-[24%] min-w-[110px] font-heading font-black text-[#0B3C7D] dark:text-sky-300'
                                            : 'font-semibold text-slate-700 dark:text-slate-200'
                                        }`}
                                      >
                                        <RichMathText text={cell} />
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          {visual.trailingText && (
                            <p
                              dir={getParagraphDir(visual.trailingText)}
                              className="text-xs leading-relaxed font-semibold text-slate-600 sm:text-sm dark:text-slate-300"
                            >
                              <RichMathText text={visual.trailingText} />
                            </p>
                          )}
                        </div>
                      </article>
                    );
                  }

                  // 3) CLEAN EDITORIAL NOTE / KEY RULE SHEET (Zero Floating 2-Col Gaps!)
                  return (
                    <article
                      key={kp.id}
                      className="overflow-hidden rounded-3xl border border-slate-200/95 border-r-4 border-r-[#0080FF] bg-white shadow-sm dark:border-slate-800 dark:border-r-sky-500 dark:bg-[#111B2E]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3 sm:px-5 dark:border-slate-800/80 dark:bg-slate-900/50">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-[#0B3C7D] dark:bg-sky-500/20 dark:text-sky-300">
                            <Lightbulb className="h-4 w-4" />
                          </span>
                          <h3
                            dir={isPurelyLatin(kp.title) ? 'ltr' : 'rtl'}
                            className="font-heading text-sm font-black leading-snug break-words text-[#0B1F3A] sm:text-base dark:text-white"
                          >
                            <RichMathText text={kp.title} />
                          </h3>
                          {visual.badge && (
                            <span className="inline-flex shrink-0 items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-black text-amber-800 dark:bg-amber-500/20 dark:text-amber-200">
                              ★ {visual.badge}
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 font-mono text-[10px] font-black text-slate-500 ring-1 ring-slate-200/80 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
                          #{idx + 1}
                        </span>
                      </div>

                      <div className="p-4 sm:px-5">
                        {visual.bullets.length > 1 ? (
                          <ul className="space-y-2 text-xs leading-relaxed font-semibold text-slate-700 sm:text-sm dark:text-slate-200">
                            {visual.bullets.map((line, lIdx) => (
                              <li
                                key={lIdx}
                                dir={getParagraphDir(line)}
                                className="flex items-start gap-2.5"
                              >
                                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0080FF] dark:bg-sky-400" />
                                <span className="min-w-0 flex-1">{renderBoldLeadLine(line)}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p
                            dir={getParagraphDir(kp.body)}
                            className="whitespace-pre-line text-xs leading-loose font-semibold text-slate-700 sm:text-sm dark:text-slate-200"
                          >
                            <RichMathText text={kp.body} />
                          </p>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Sleek Bottom Exam + PDF CTA */}
        <div className="app-card flex flex-col items-start justify-between gap-3 rounded-3xl border border-[#0080FF]/30 bg-gradient-to-l from-blue-50/90 to-white p-4 sm:flex-row sm:items-center sm:p-5 dark:border-sky-500/30 dark:from-sky-950/35 dark:to-slate-900/90">
          <div>
            <p className="text-[11px] font-extrabold text-[#0080FF] dark:text-sky-400">
              جاهز تختبر نفسك؟
            </p>
            <h2 className="mt-0.5 font-heading text-base font-black text-slate-900 sm:text-lg dark:text-white">
              ابدأ «{exam.title}» دلوقتي أو حمّل الملخص PDF
            </h2>
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="touch-target inline-flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-[#0B3C7D]/25 bg-white px-4 py-3 font-heading text-xs font-extrabold text-[#0B3C7D] transition hover:bg-blue-50 sm:text-sm dark:border-sky-500/35 dark:bg-slate-900 dark:text-sky-300 dark:hover:bg-slate-800"
            >
              <FileDown className="h-4 w-4" />
              <span>تحميل PDF</span>
            </button>
            <button
              type="button"
              onClick={() => navigate(`/exam/${exam.id}`)}
              className="touch-target inline-flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0080FF] px-5 py-3 font-heading text-sm font-extrabold text-white shadow-md shadow-blue-600/20 transition hover:bg-[#0861C5]"
            >
              <span>ابدأ الاختبار الآن</span>
              <ArrowLeft className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Dedicated A4 Print/PDF Study Sheet (Hidden on Screen, Rendered Vector-Sharp on Print/Save as PDF) */}
      <StudyGuidePdfSheet guide={guide} exam={exam} folder={folder} />
    </>
  );
};
