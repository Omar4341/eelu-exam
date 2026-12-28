import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ClipboardList,
  Edit3,
  Eye,
  EyeOff,
  Home,
  Layers,
  Lightbulb,
  Lock,
  RotateCcw,
  Search,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { RichMathText } from '../components/MathBlock';

type StudyViewMode = 'sheet' | 'flashcards';

function isMostlyLatin(text: string): boolean {
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  const arabic = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  return latin > arabic;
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

  const [mode, setMode] = useState<StudyViewMode>('sheet');
  const [search, setSearch] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('ALL');
  const [hideDefinitions, setHideDefinitions] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());
  const [unmasteredOnly, setUnmasteredOnly] = useState(false);
  const [masteredIds, setMasteredIds] = useState<Set<string>>(() =>
    examId ? loadMasteredIds(examId) : new Set()
  );

  // Flashcards state
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [shuffledOrder, setShuffledOrder] = useState<string[] | null>(null);

  useEffect(() => {
    if (examId) {
      setMasteredIds(loadMasteredIds(examId));
      setRevealedIds(new Set());
      setCardIndex(0);
      setFlipped(false);
      setShuffledOrder(null);
    }
  }, [examId]);

  const exam = exams.find((e) => e.id === examId);
  const folder = exam ? folders.find((f) => f.id === exam.folderId) : undefined;
  const guide = studyGuides.find(
    (g) => g.examId === examId && (g.isPublished || currentUser?.role === 'admin')
  );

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

  const deckDefinitions = useMemo(() => {
    if (!shuffledOrder) return filteredDefinitions;
    const byId = new Map(filteredDefinitions.map((d) => [d.id, d]));
    const ordered: typeof filteredDefinitions = [];
    for (const id of shuffledOrder) {
      const hit = byId.get(id);
      if (hit) {
        ordered.push(hit);
        byId.delete(id);
      }
    }
    for (const rest of byId.values()) ordered.push(rest);
    return ordered;
  }, [filteredDefinitions, shuffledOrder]);

  useEffect(() => {
    if (cardIndex >= deckDefinitions.length && deckDefinitions.length > 0) {
      setCardIndex(0);
      setFlipped(false);
    }
  }, [cardIndex, deckDefinitions.length]);

  const toggleMastered = (id: string, explicit?: boolean) => {
    if (!examId) return;
    setMasteredIds((prev) => {
      const next = new Set(prev);
      const shouldAdd = explicit !== undefined ? explicit : !next.has(id);
      if (shouldAdd) next.add(id);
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

  const handleShuffleDeck = () => {
    const ids = filteredDefinitions.map((d) => d.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    setShuffledOrder(ids);
    setCardIndex(0);
    setFlipped(false);
  };

  if ((!exam || !guide) && (authLoading || catalogLoading)) {
    return (
      <div role="status" aria-live="polite" className="mx-auto max-w-5xl space-y-6 px-4 pt-6 pb-12 sm:px-6">
        <div className="app-card space-y-4 rounded-3xl p-6 sm:p-8">
          <div className="h-4 w-48 animate-pulse rounded-full bg-slate-200/80 dark:bg-slate-800" />
          <div className="h-8 w-72 animate-pulse rounded-2xl bg-slate-200/80 dark:bg-slate-800" />
          <div className="h-4 w-full max-w-xl animate-pulse rounded-full bg-slate-200/70 dark:bg-slate-800/80" />
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="app-card h-36 animate-pulse rounded-3xl bg-slate-200/50 dark:bg-slate-800/40" />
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
            سجّل دخولك للوصول إلى ملخصات الامتحانات وبطاقات التعريفات والاختبارات.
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
  const masteredCount = allDefinitions.filter((d) => masteredIds.has(d.id)).length;
  const progressPct = totalDefs > 0 ? Math.round((masteredCount / totalDefs) * 100) : 0;
  const activeCard = deckDefinitions[cardIndex] ?? null;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 pt-6 pb-14 sm:px-6">
      {/* Breadcrumb + Top Back Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400">
          <Link to="/subjects" className="inline-flex items-center gap-1 hover:text-[#0080FF]">
            <Home className="h-3.5 w-3.5" />
            <span>المواد</span>
          </Link>
          {breadcrumbFolders.map((crumb) => (
            <React.Fragment key={crumb.id}>
              <ChevronLeft className="h-3.5 w-3.5 text-slate-400" />
              <Link to={`/subjects/${crumb.id}`} className="hover:text-[#0080FF]">
                {crumb.title}
              </Link>
            </React.Fragment>
          ))}
          <ChevronLeft className="h-3.5 w-3.5 text-slate-400" />
          <span className="text-[#0080FF] dark:text-sky-400">ملخص: {exam.title}</span>
        </nav>

        <div className="flex items-center gap-2">
          {currentUser?.role === 'admin' && (
            <Link
              to={`/admin?tab=tests&examId=${exam.id}&editSummary=1`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-extrabold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
            >
              <Edit3 className="h-3.5 w-3.5" />
              تعديل الملخص
            </Link>
          )}
          <Link
            to={folder ? `/subjects/${folder.id}` : '/subjects'}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-extrabold text-slate-700 transition hover:border-[#0080FF] hover:text-[#0080FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <ArrowRight className="h-3.5 w-3.5" />
            رجوع للمادة
          </Link>
        </div>
      </div>

      {/* Hero Header Card */}
      <div className="relative overflow-hidden rounded-3xl border border-blue-200/80 bg-gradient-to-bl from-[#082247] via-[#0B3C7D] to-[#0073E6] p-6 text-white shadow-lg sm:p-8 dark:border-sky-500/30">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.12]"
          style={{
            backgroundImage: 'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.9) 1px, transparent 0)',
            backgroundSize: '22px 22px',
          }}
        />
        <div className="relative z-10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/15 px-3 py-1 text-xs font-extrabold backdrop-blur-xs">
              <BookMarked className="h-3.5 w-3.5" />
              <span>ملخص وتعريفات قبل الحل — {exam.title}</span>
              {!guide.isPublished && (
                <span className="rounded-md bg-amber-400 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                  مسودة
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => navigate(`/exam/${exam.id}`)}
              className="touch-target inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-amber-400 px-4 py-2 font-heading text-xs font-black text-slate-950 shadow-md transition hover:bg-amber-300 sm:text-sm"
            >
              <ClipboardList className="h-4 w-4" />
              <span>جاهز؟ ابدأ الاختبار الآن</span>
              <ArrowLeft className="h-4 w-4" />
            </button>
          </div>

          <div>
            <h1 className="font-heading text-2xl font-black tracking-tight sm:text-3xl">
              {guide.title}
            </h1>
            {guide.subtitle && (
              <p className="mt-1 text-sm font-semibold text-sky-100/95">{guide.subtitle}</p>
            )}
          </div>

          {guide.overview && (
            <p className="max-w-3xl rounded-2xl border border-white/15 bg-white/10 p-4 text-sm leading-relaxed font-medium text-white/95 backdrop-blur-xs">
              <RichMathText text={guide.overview} />
            </p>
          )}

          {/* Stats & Memorization Progress */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold">
              <span className="rounded-xl bg-white/15 px-3 py-1.5">
                {totalDefs} تعريف ومصطلح
              </span>
              {guide.keyPoints.length > 0 && (
                <span className="rounded-xl bg-white/15 px-3 py-1.5">
                  {guide.keyPoints.length} نقطة / مقارنة مهمة
                </span>
              )}
              {totalDefs > 0 && (
                <span className="rounded-xl bg-emerald-400/20 px-3 py-1.5 text-emerald-100 ring-1 ring-emerald-300/30">
                  تم حفظ {masteredCount} من {totalDefs} ({progressPct}%)
                </span>
              )}
            </div>

            {totalDefs > 0 && (
              <div className="flex w-full max-w-xs items-center gap-2.5 sm:w-56">
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/20">
                  <div
                    className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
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
                    className="cursor-pointer rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mode Switcher Bar */}
      {totalDefs > 0 && (
        <div className="app-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3 sm:p-4">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => setMode('sheet')}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-xs font-extrabold transition sm:text-sm ${
                mode === 'sheet'
                  ? 'bg-white text-[#0080FF] shadow-xs dark:bg-slate-900 dark:text-sky-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              <BookOpen className="h-4 w-4" />
              <span>قائمة التعريفات والمذاكرة</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('flashcards');
                setFlipped(false);
              }}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-xs font-extrabold transition sm:text-sm ${
                mode === 'flashcards'
                  ? 'bg-white text-[#0080FF] shadow-xs dark:bg-slate-900 dark:text-sky-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              <Layers className="h-4 w-4" />
              <span>وضع البصمجة (Flashcards)</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mode === 'sheet' && (
              <button
                type="button"
                onClick={() => {
                  setHideDefinitions((prev) => !prev);
                  setRevealedIds(new Set());
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
                  hideDefinitions
                    ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                {hideDefinitions ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                <span>{hideDefinitions ? 'إظهار كل التعريفات' : 'وضع التسميع (إخفاء التعريفات)'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setUnmasteredOnly((prev) => !prev)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
                unmasteredOnly
                  ? 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{unmasteredOnly ? 'عرض الكل' : 'اللي لسه محفظتهمش بس'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Key Points Section (Shown in Sheet mode) */}
      {mode === 'sheet' && guide.keyPoints.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
              <Lightbulb className="h-4.5 w-4.5" />
            </div>
            <h2 className="font-heading text-lg font-black text-slate-900 dark:text-white">
              أهم النقاط والمقارنات في الشابتر
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {guide.keyPoints.map((kp) => (
              <div
                key={kp.id}
                className="app-card rounded-2xl border-r-4 border-r-amber-400 p-4 sm:p-5 dark:border-r-amber-400/80"
              >
                <h3 className="font-heading text-sm font-black text-slate-900 sm:text-base dark:text-white">
                  {kp.title}
                </h3>
                <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  <RichMathText text={kp.body} />
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Search & Tag Filters */}
      {totalDefs > 0 && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-md">
            <Search className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث عن مصطلح أو تعريف..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-10 pl-4 text-sm font-semibold text-slate-800 outline-none transition focus:border-[#0080FF] focus:ring-2 focus:ring-[#0080FF]/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          {availableTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedTag('ALL')}
                className={`cursor-pointer rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                  selectedTag === 'ALL'
                    ? 'bg-[#0080FF] text-white'
                    : 'bg-white text-slate-600 hover:bg-blue-50 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                كل الأقسام ({totalDefs})
              </button>
              {availableTags.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setSelectedTag(t)}
                  className={`cursor-pointer rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                    selectedTag === t
                      ? 'bg-[#0080FF] text-white'
                      : 'bg-white text-slate-600 hover:bg-blue-50 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODE 1: Cheat Sheet Definitions Grid */}
      {mode === 'sheet' && totalDefs > 0 && (
        filteredDefinitions.length === 0 ? (
          <div className="app-card rounded-3xl p-10 text-center">
            <p className="text-sm font-bold text-slate-500 dark:text-slate-400">
              {unmasteredOnly && masteredCount === totalDefs
                ? 'عاش! أنت علّمت على كل تعريفات الشابتر كمحفوظة 🎉 دلوقتي جاهز تدخل الامتحان!'
                : 'لا توجد تعريفات مطابقة للبحث أو الفلتر الحالي.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredDefinitions.map((item, idx) => {
              const isMastered = masteredIds.has(item.id);
              const isBlurred = hideDefinitions && !revealedIds.has(item.id);
              const termLtr = isMostlyLatin(item.term);
              const defLtr = isMostlyLatin(item.definition);

              return (
                <article
                  key={item.id}
                  onClick={isBlurred ? () => toggleReveal(item.id) : undefined}
                  className={`app-card flex flex-col justify-between rounded-3xl border p-5 transition ${
                    isMastered
                      ? 'border-emerald-300/90 bg-emerald-50/35 dark:border-emerald-500/35 dark:bg-emerald-950/15'
                      : 'border-slate-200/80 dark:border-slate-800'
                  } ${isBlurred ? 'cursor-pointer hover:border-[#0080FF]' : ''}`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-lg bg-[#0080FF]/10 px-2 font-mono text-xs font-black text-[#0080FF] dark:bg-sky-500/15 dark:text-sky-300">
                          {idx + 1}
                        </span>
                        {item.tag && (
                          <span className="rounded-lg bg-slate-100 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {item.tag}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleMastered(item.id);
                        }}
                        className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-extrabold transition ${
                          isMastered
                            ? 'bg-emerald-600 text-white shadow-xs hover:bg-emerald-700'
                            : 'bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-emerald-500/15 dark:hover:text-emerald-300'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{isMastered ? 'حفظته' : 'علّم كمحفوظ'}</span>
                      </button>
                    </div>

                    <h3
                      dir={termLtr ? 'ltr' : 'rtl'}
                      className={`mt-3 font-heading text-lg font-black text-slate-900 dark:text-white ${
                        termLtr ? 'text-left' : 'text-right'
                      }`}
                    >
                      {item.term}
                    </h3>

                    <div className="relative mt-3">
                      <div
                        dir={defLtr ? 'ltr' : 'rtl'}
                        className={`rounded-2xl bg-slate-50/90 p-3.5 text-sm leading-relaxed font-medium text-slate-700 transition dark:bg-slate-900/70 dark:text-slate-200 ${
                          defLtr ? 'text-left' : 'text-right'
                        } ${isBlurred ? 'select-none blur-md opacity-45' : ''}`}
                      >
                        <RichMathText text={item.definition} />
                      </div>

                      {isBlurred && (
                        <div className="absolute inset-0 flex items-center justify-center">
                          <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E335D] px-3.5 py-2 text-xs font-extrabold text-white shadow-md dark:bg-[#0080FF]">
                            <Eye className="h-3.5 w-3.5" />
                            اضغط لإظهار التعريف
                          </span>
                        </div>
                      )}
                    </div>

                    {!isBlurred && item.arabicNote && (
                      <div className="mt-3 flex items-start gap-2 rounded-2xl border border-sky-200/80 bg-sky-50/75 px-3.5 py-2.5 text-xs leading-relaxed font-bold text-sky-950 dark:border-sky-500/25 dark:bg-sky-950/35 dark:text-sky-100">
                        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#0080FF] dark:text-sky-400" />
                        <RichMathText text={item.arabicNote} />
                      </div>
                    )}

                    {!isBlurred && item.example && (
                      <div className="mt-2.5 rounded-xl border border-slate-200/70 bg-white/80 px-3 py-2 text-xs font-semibold text-slate-600 dark:border-slate-700/70 dark:bg-slate-900/60 dark:text-slate-300">
                        <span className="font-extrabold text-slate-800 dark:text-slate-100">مثال: </span>
                        <span dir="auto">
                          <RichMathText text={item.example} />
                        </span>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )
      )}

      {/* MODE 2: Interactive Flashcards ("وضع البصمجة") */}
      {mode === 'flashcards' && totalDefs > 0 && (
        deckDefinitions.length === 0 ? (
          <div className="app-card rounded-3xl p-10 text-center">
            <p className="text-sm font-bold text-slate-500 dark:text-slate-400">
              {unmasteredOnly && masteredCount === totalDefs
                ? 'ألف مبروك! خلّصت حفظ كل بطاقات الشابتر 🎉 ادخل على الامتحان واختبر نفسك!'
                : 'لا توجد بطاقات للعرض حسب الفلتر الحالي.'}
            </p>
          </div>
        ) : activeCard ? (
          <div className="mx-auto max-w-2xl space-y-4">
            <div className="flex items-center justify-between text-xs font-extrabold text-slate-500 dark:text-slate-400">
              <span>
                بطاقة {cardIndex + 1} من {deckDefinitions.length}
              </span>
              <button
                type="button"
                onClick={handleShuffleDeck}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-extrabold text-slate-700 transition hover:border-[#0080FF] hover:text-[#0080FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Shuffle className="h-3.5 w-3.5" />
                خلط البطاقات
              </button>
            </div>

            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              className="app-card group relative flex min-h-[300px] w-full cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-blue-200/80 p-7 text-center shadow-md transition hover:border-[#0080FF] sm:p-10 dark:border-sky-500/30 dark:hover:border-sky-400"
            >
              <div className="absolute top-4 right-4 left-4 flex items-center justify-between">
                <span className="rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-extrabold text-[#0080FF] dark:bg-sky-500/15 dark:text-sky-300">
                  {flipped ? 'الإجابة والتعريف' : 'المصطلح — اختبر نفسك'}
                </span>
                {activeCard.tag && (
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {activeCard.tag}
                  </span>
                )}
              </div>

              {!flipped ? (
                <div className="space-y-4 py-8">
                  <h2
                    dir={isMostlyLatin(activeCard.term) ? 'ltr' : 'rtl'}
                    className="font-heading text-2xl font-black text-slate-900 sm:text-3xl dark:text-white"
                  >
                    {activeCard.term}
                  </h2>
                  <p className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-4 py-1.5 text-xs font-bold text-slate-500 transition group-hover:bg-blue-50 group-hover:text-[#0080FF] dark:bg-slate-800 dark:text-slate-300">
                    <Eye className="h-3.5 w-3.5" />
                    اضغط على البطاقة لإظهار التعريف
                  </p>
                </div>
              ) : (
                <div className="w-full space-y-4 pt-8 text-right">
                  <div
                    dir={isMostlyLatin(activeCard.definition) ? 'ltr' : 'rtl'}
                    className={`rounded-2xl bg-slate-50 p-4 text-base leading-relaxed font-bold text-slate-800 dark:bg-slate-900/80 dark:text-slate-100 ${
                      isMostlyLatin(activeCard.definition) ? 'text-left' : 'text-right'
                    }`}
                  >
                    <RichMathText text={activeCard.definition} />
                  </div>
                  {activeCard.arabicNote && (
                    <div className="flex items-start gap-2 rounded-2xl border border-sky-200 bg-sky-50/80 p-3.5 text-sm font-bold text-sky-950 dark:border-sky-500/30 dark:bg-sky-950/40 dark:text-sky-100">
                      <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#0080FF] dark:text-sky-400" />
                      <RichMathText text={activeCard.arabicNote} />
                    </div>
                  )}
                  {activeCard.example && (
                    <div className="rounded-xl bg-white/80 px-3.5 py-2.5 text-xs font-semibold text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
                      <span className="font-extrabold text-slate-900 dark:text-white">مثال: </span>
                      <span dir="auto">
                        <RichMathText text={activeCard.example} />
                      </span>
                    </div>
                  )}
                </div>
              )}
            </button>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <button
                type="button"
                onClick={() => {
                  setCardIndex((i) => (i - 1 + deckDefinitions.length) % deckDefinitions.length);
                  setFlipped(false);
                }}
                className="touch-target flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-extrabold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <ArrowRight className="h-4 w-4" />
                السابق
              </button>

              <button
                type="button"
                onClick={() => {
                  toggleMastered(activeCard.id, false);
                  setCardIndex((i) => (i + 1) % deckDefinitions.length);
                  setFlipped(false);
                }}
                className="touch-target flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-extrabold text-amber-800 transition hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200"
              >
                <RotateCcw className="h-4 w-4" />
                راجعه تاني
              </button>

              <button
                type="button"
                onClick={() => {
                  toggleMastered(activeCard.id, true);
                  if (deckDefinitions.length > 1) {
                    setCardIndex((i) => (i + 1) % deckDefinitions.length);
                  }
                  setFlipped(false);
                }}
                className="touch-target flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl bg-emerald-600 px-4 py-3 text-xs font-extrabold text-white shadow-sm transition hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-4 w-4" />
                حفظته ✅
              </button>

              <button
                type="button"
                onClick={() => {
                  setCardIndex((i) => (i + 1) % deckDefinitions.length);
                  setFlipped(false);
                }}
                className="touch-target flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-extrabold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                التالي
                <ArrowLeft className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : null
      )}

      {/* Bottom Exam CTA */}
      <div className="app-card flex flex-col items-start justify-between gap-4 rounded-3xl border-2 border-[#0080FF]/30 bg-gradient-to-l from-blue-50/90 to-white p-6 sm:flex-row sm:items-center dark:border-sky-500/30 dark:from-sky-950/35 dark:to-slate-900/90">
        <div>
          <p className="text-xs font-extrabold text-[#0080FF] dark:text-sky-400">
            الخطوة التالية بعد مذاكرة الملخص
          </p>
          <h2 className="mt-1 font-heading text-xl font-black text-slate-900 dark:text-white">
            اختبر حفظك في «{exam.title}»
          </h2>
          <p className="mt-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
            ابدأ الحل الآن مع الحفظ التلقائي والتصحيح الفوري.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate(`/exam/${exam.id}`)}
          className="touch-target inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-[#0080FF] px-6 py-3 font-heading text-sm font-extrabold text-white shadow-md shadow-blue-600/20 transition hover:bg-[#0861C5]"
        >
          <span>ابدأ الاختبار الآن</span>
          <ArrowLeft className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
