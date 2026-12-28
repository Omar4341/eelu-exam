import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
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
  Flame,
  Home,
  Languages,
  Layers,
  Lightbulb,
  Lock,
  RotateCcw,
  Scale,
  Search,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { RichMathText } from '../components/MathBlock';
import { translateText } from '../lib/translate';

type StudyTab = 'definitions' | 'keypoints' | 'flashcards';
type DeckFilter = 'all' | 'remaining' | 'review' | 'mastered';

const DEFS_PER_PAGE = 8;

function useIsDesktopMd(): boolean {
  const [isMd, setIsMd] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 768px)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (e: MediaQueryListEvent) => setIsMd(e.matches);
    setIsMd(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  return isMd;
}

function estimateKeyPointWeight(body: string, structured: ParsedComparisonItem[] | null): number {
  const base = 92;
  if (structured) {
    return (
      base +
      structured.reduce(
        (sum, part) => sum + 72 + Math.max(1, Math.ceil(part.body.length / 44)) * 22,
        0
      )
    );
  }
  const lineBreaks = (body.match(/\n/g) ?? []).length;
  return base + Math.max(1, Math.ceil(body.length / 46)) * 24 + lineBreaks * 18;
}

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

interface ParsedComparisonItem {
  label: string;
  body: string;
}

/**
 * Splits structured comparison paragraphs like:
 * "TCP: reliable و in-order... . UDP: unreliable و unordered..."
 * or multi-line "Label: details" into clean side-by-side comparison cards.
 */
function parseStructuredKeyPoint(body: string): ParsedComparisonItem[] | null {
  const trimmed = body.trim();
  if (!trimmed) return null;

  // 1. Try splitting by lines or sentence-boundary before a short "Label:" prefix
  const normalized = trimmed.replace(
    /([.،؛\n])\s+([A-Za-z\u0600-\u06FF][A-Za-z0-9\u0600-\u06FF /+-]{0,28}):\s+/g,
    '$1\n$2: '
  );
  const rawLines = normalized
    .split(/\r?\n+/)
    .map((l) => l.replace(/^[-•*▪]\s*/, '').trim())
    .filter(Boolean);

  if (rawLines.length < 2) return null;

  const parsed: ParsedComparisonItem[] = [];
  for (const line of rawLines) {
    const m = /^([A-Za-z\u0600-\u06FF][A-Za-z0-9\u0600-\u06FF /+-]{0,30})\s*:\s*(.+)$/.exec(line);
    if (m) {
      parsed.push({ label: m[1].trim(), body: m[2].trim() });
    } else if (parsed.length > 0) {
      parsed[parsed.length - 1].body += ` ${line}`;
    } else {
      return null;
    }
  }

  return parsed.length >= 2 ? parsed : null;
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

function loadReviewIds(examId: string): Set<string> {
  try {
    const raw = localStorage.getItem(`etqan_study_review_${examId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveReviewIds(examId: string, ids: Set<string>) {
  try {
    localStorage.setItem(`etqan_study_review_${examId}`, JSON.stringify([...ids]));
  } catch {
    // ignore storage quota errors
  }
}

const COMPARE_ACCENTS = [
  {
    border: 'border-sky-200/90 dark:border-sky-500/30',
    bg: 'bg-sky-50/70 dark:bg-sky-950/30',
    pill: 'bg-[#0080FF] text-white',
  },
  {
    border: 'border-violet-200/90 dark:border-violet-500/30',
    bg: 'bg-violet-50/70 dark:bg-violet-950/30',
    pill: 'bg-violet-600 text-white',
  },
  {
    border: 'border-emerald-200/90 dark:border-emerald-500/30',
    bg: 'bg-emerald-50/70 dark:bg-emerald-950/30',
    pill: 'bg-emerald-600 text-white',
  },
  {
    border: 'border-amber-200/90 dark:border-amber-500/30',
    bg: 'bg-amber-50/70 dark:bg-amber-950/30',
    pill: 'bg-amber-500 text-slate-950',
  },
];

export const ChapterSummaryPage: React.FC = () => {
  const { examId } = useParams<{ examId: string }>();
  const navigate = useNavigate();
  const { currentUser, isGuest, authLoading, catalogLoading, folders, studyGuides, exams } = useApp();

  const exam = exams.find((e) => e.id === examId);
  const folder = exam ? folders.find((f) => f.id === exam.folderId) : undefined;
  const guide = studyGuides.find(
    (g) => g.examId === examId && (g.isPublished || currentUser?.role === 'admin')
  );

  const isDesktopMd = useIsDesktopMd();
  const [activeTab, setActiveTab] = useState<StudyTab>('definitions');
  const [search, setSearch] = useState('');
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
  const [reviewIds, setReviewIds] = useState<Set<string>>(() =>
    examId ? loadReviewIds(examId) : new Set()
  );

  // Flashcards state
  const [deckFilter, setDeckFilter] = useState<DeckFilter>('all');
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [shuffledOrder, setShuffledOrder] = useState<string[] | null>(null);
  const [streak, setStreak] = useState(0);
  const [roundComplete, setRoundComplete] = useState(false);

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

  useEffect(() => {
    if (examId) {
      setMasteredIds(loadMasteredIds(examId));
      setReviewIds(loadReviewIds(examId));
      setRevealedIds(new Set());
      setExpandedIds(new Set());
      setExpandedAll(false);
      setDefPage(1);
      setDeckFilter('all');
      setCardIndex(0);
      setFlipped(false);
      setShuffledOrder(null);
      setStreak(0);
      setRoundComplete(false);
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

  const totalDefPages = Math.max(1, Math.ceil(filteredDefinitions.length / DEFS_PER_PAGE));
  const safePage = Math.min(defPage, totalDefPages);
  const pagedDefinitions = useMemo(() => {
    const start = (safePage - 1) * DEFS_PER_PAGE;
    return filteredDefinitions.slice(start, start + DEFS_PER_PAGE);
  }, [filteredDefinitions, safePage]);

  const deckDefinitions = useMemo(() => {
    const base = allDefinitions.filter((d) => {
      if (selectedTag !== 'ALL' && (d.tag?.trim() || '') !== selectedTag) return false;
      if (deckFilter === 'mastered') return masteredIds.has(d.id);
      if (deckFilter === 'review') return reviewIds.has(d.id);
      if (deckFilter === 'remaining') return !masteredIds.has(d.id);
      return true;
    });
    if (!shuffledOrder) return base;
    const byId = new Map(base.map((d) => [d.id, d]));
    const ordered: typeof base = [];
    for (const id of shuffledOrder) {
      const hit = byId.get(id);
      if (hit) {
        ordered.push(hit);
        byId.delete(id);
      }
    }
    for (const rest of byId.values()) ordered.push(rest);
    return ordered;
  }, [allDefinitions, selectedTag, deckFilter, masteredIds, reviewIds, shuffledOrder]);

  useEffect(() => {
    if (deckDefinitions.length === 0) {
      setCardIndex(0);
      setFlipped(false);
    } else if (cardIndex >= deckDefinitions.length) {
      setCardIndex(deckDefinitions.length - 1);
      setFlipped(false);
    }
  }, [cardIndex, deckDefinitions.length]);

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
    if (willBeMastered) {
      setReviewIds((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Set(prev);
        next.delete(id);
        saveReviewIds(examId, next);
        return next;
      });
    }
  };

  const markCardReview = (id: string) => {
    if (!examId) return;
    setReviewIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      saveReviewIds(examId, next);
      return next;
    });
    setMasteredIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      saveMasteredIds(examId, next);
      return next;
    });
  };

  const getCardStatus = (id: string): 'mastered' | 'review' | 'new' => {
    if (masteredIds.has(id)) return 'mastered';
    if (reviewIds.has(id)) return 'review';
    return 'new';
  };

  const advanceDeck = (removedFromCurrentDeck = false) => {
    setFlipped(false);
    if (removedFromCurrentDeck) {
      // Current card leaves the filtered deck; next card shifts into cardIndex automatically
      if (deckDefinitions.length <= 1) {
        setRoundComplete(true);
      } else if (cardIndex >= deckDefinitions.length - 1) {
        setRoundComplete(true);
      }
      return;
    }
    if (cardIndex >= deckDefinitions.length - 1) {
      setRoundComplete(true);
    } else {
      setCardIndex((i) => i + 1);
    }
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

  const handleShuffleDeck = () => {
    const ids = deckDefinitions.map((d) => d.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    setShuffledOrder(ids);
    setCardIndex(0);
    setFlipped(false);
    setRoundComplete(false);
  };

  if ((!exam || !guide) && (authLoading || catalogLoading)) {
    return (
      <div role="status" aria-live="polite" className="mx-auto max-w-5xl space-y-4 px-4 pt-5 pb-12 sm:px-6">
        <div className="app-card space-y-3 rounded-3xl p-5 sm:p-6">
          <div className="h-4 w-40 animate-pulse rounded-full bg-slate-200/80 dark:bg-slate-800" />
          <div className="h-7 w-64 animate-pulse rounded-2xl bg-slate-200/80 dark:bg-slate-800" />
          <div className="h-3.5 w-full max-w-md animate-pulse rounded-full bg-slate-200/70 dark:bg-slate-800/80" />
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="app-card h-24 animate-pulse rounded-2xl bg-slate-200/50 dark:bg-slate-800/40" />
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
  const totalKeyPoints = guide.keyPoints.length;
  const masteredCount = allDefinitions.filter((d) => masteredIds.has(d.id)).length;
  const reviewCount = allDefinitions.filter((d) => reviewIds.has(d.id) && !masteredIds.has(d.id)).length;
  const remainingCount = totalDefs - masteredCount;
  const progressPct = totalDefs > 0 ? Math.round((masteredCount / totalDefs) * 100) : 0;
  const activeCard = deckDefinitions[cardIndex] ?? null;

  return (
    <div data-summary-rev="2" className="mx-auto max-w-5xl space-y-4 px-3.5 pt-4 pb-16 sm:space-y-5 sm:px-6 sm:pt-6">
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

      {/* Sleek Compact Gradient Hero Card (Zero Mobile Bloat) */}
      <div className="relative overflow-hidden rounded-3xl border border-blue-300/40 bg-gradient-to-bl from-[#071D3E] via-[#0B3C7D] to-[#0073E6] p-4 text-white shadow-lg sm:p-6 dark:border-sky-500/30">
        <div className="pointer-events-none absolute -top-16 -left-16 h-48 w-48 rounded-full bg-sky-300/20 blur-3xl" />
        <div className="pointer-events-none absolute -right-12 -bottom-16 h-44 w-44 rounded-full bg-indigo-400/20 blur-3xl" />

        <div className="relative z-10 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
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
              <h1 className="mt-1.5 font-heading text-xl font-black leading-snug tracking-tight sm:text-2xl">
                {guide.title}
              </h1>
              {guide.subtitle && (
                <p className="mt-0.5 text-xs font-semibold text-sky-100/90 sm:text-sm">
                  <RichMathText text={guide.subtitle} />
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => navigate(`/exam/${exam.id}`)}
              className="touch-target inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-2xl bg-amber-400 px-4 py-2.5 font-heading text-xs font-black text-slate-950 shadow-md transition hover:bg-amber-300 sm:text-sm"
            >
              <ClipboardList className="h-4 w-4" />
              <span>ابدأ الاختبار</span>
              <ArrowLeft className="h-4 w-4" />
            </button>
          </div>

          {/* Collapsible Overview Pill so mobile doesn't get pushed down */}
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
                  className="mt-1 text-[11px] font-extrabold text-amber-300 hover:underline"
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
              {(masteredCount > 0 || reviewCount > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    if (!examId) return;
                    const empty = new Set<string>();
                    setMasteredIds(empty);
                    setReviewIds(empty);
                    saveMasteredIds(examId, empty);
                    saveReviewIds(examId, empty);
                    setStreak(0);
                    setRoundComplete(false);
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

      {/* 3 Primary Interactive Study Tabs (Eliminates Endless Vertical Scrolling!) */}
      <div className="sticky top-2 z-20 rounded-2xl border border-slate-200/90 bg-white/95 p-1.5 shadow-sm backdrop-blur-md dark:border-slate-700/80 dark:bg-[#0E172A]/95">
        <div
          className={`grid gap-1.5 ${
            totalKeyPoints > 0 && totalDefs > 0
              ? 'grid-cols-3'
              : totalDefs > 0
                ? 'grid-cols-2'
                : 'grid-cols-1'
          }`}
        >
          {totalDefs > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('definitions')}
              className={`touch-target flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-2 text-[11px] font-extrabold transition sm:flex-row sm:gap-1.5 sm:px-3 sm:py-2.5 sm:text-sm ${
                activeTab === 'definitions'
                  ? 'bg-[#0080FF] text-white shadow-sm shadow-blue-600/25'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <span className="inline-flex items-center gap-1">
                <BookOpen className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-black leading-none sm:hidden ${
                    activeTab === 'definitions'
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {totalDefs}
                </span>
              </span>
              <span className="whitespace-nowrap">التعريفات</span>
              <span
                className={`hidden rounded-full px-1.5 py-0.5 font-mono text-[10px] font-black sm:inline-block ${
                  activeTab === 'definitions'
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {totalDefs}
              </span>
            </button>
          )}

          {totalKeyPoints > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('keypoints')}
              className={`touch-target flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-2 text-[11px] font-extrabold transition sm:flex-row sm:gap-1.5 sm:px-3 sm:py-2.5 sm:text-sm ${
                activeTab === 'keypoints'
                  ? 'bg-gradient-to-l from-amber-500 to-orange-500 text-white shadow-sm shadow-amber-500/25'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <span className="inline-flex items-center gap-1">
                <Scale className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-black leading-none sm:hidden ${
                    activeTab === 'keypoints'
                      ? 'bg-white/25 text-white'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200'
                  }`}
                >
                  {totalKeyPoints}
                </span>
              </span>
              <span className="whitespace-nowrap">مقارنات ونقاط</span>
              <span
                className={`hidden rounded-full px-1.5 py-0.5 font-mono text-[10px] font-black sm:inline-block ${
                  activeTab === 'keypoints'
                    ? 'bg-white/25 text-white'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200'
                }`}
              >
                {totalKeyPoints}
              </span>
            </button>
          )}

          {totalDefs > 0 && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('flashcards');
                setFlipped(false);
              }}
              className={`touch-target flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-2 text-[11px] font-extrabold transition sm:flex-row sm:gap-1.5 sm:px-3 sm:py-2.5 sm:text-sm ${
                activeTab === 'flashcards'
                  ? 'bg-gradient-to-l from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-600/25'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Layers className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
              <span className="whitespace-nowrap">بصمجة</span>
            </button>
          )}
        </div>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: DEFINITIONS — Compact Interactive Accordion + Pagination     */}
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
                      {/* Sleek Single-Row Tappable Header Bar (Zero Side Gaps!) */}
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

                      {/* Expandable Full-Width Definition Body */}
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

              {/* Clean Pagination Controls (Zero Endless Scrolling!) */}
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
      {/* TAB 2: KEY POINTS & COMPARISONS — Side-by-Side Comparisons + Masonry */}
      {/* =================================================================== */}
      {activeTab === 'keypoints' && totalKeyPoints > 0 && (() => {
        const prepared = guide.keyPoints.map((kp, idx) => {
          const structured = parseStructuredKeyPoint(kp.body);
          return { kp, idx, structured, weight: estimateKeyPointWeight(kp.body, structured) };
        });

        const renderKeyPointCard = (
          { kp, idx, structured }: (typeof prepared)[number],
          extraClass = ''
        ) => {
          const isVs = /\bvs\.?\b|مقارنة|الفرق/i.test(kp.title) || Boolean(structured);

          return (
            <article
              key={kp.id}
              className={`flex flex-col overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-sm transition hover:shadow-md dark:border-slate-800 dark:bg-[#111B2E] ${extraClass}`}
            >
              {/* Colorful Top Header Strip */}
              <div
                className={`flex items-center justify-between gap-2.5 border-b px-4 py-3 ${
                  isVs
                    ? 'border-indigo-100 bg-gradient-to-l from-indigo-50 via-sky-50/70 to-white dark:border-indigo-500/20 dark:from-indigo-950/50 dark:via-sky-950/30 dark:to-[#111B2E]'
                    : 'border-amber-100 bg-gradient-to-l from-amber-50 via-orange-50/50 to-white dark:border-amber-500/20 dark:from-amber-950/40 dark:via-orange-950/20 dark:to-[#111B2E]'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white shadow-xs ${
                      isVs
                        ? 'bg-gradient-to-br from-indigo-600 to-[#0080FF]'
                        : 'bg-gradient-to-br from-amber-500 to-orange-500'
                    }`}
                  >
                    {isVs ? <Scale className="h-4 w-4" /> : <Lightbulb className="h-4 w-4" />}
                  </div>
                  <h3
                    dir={isPurelyLatin(kp.title) ? 'ltr' : 'rtl'}
                    className="font-heading text-sm font-black leading-snug break-words text-slate-900 sm:text-base dark:text-white"
                  >
                    <RichMathText text={kp.title} />
                  </h3>
                </div>

                <span className="shrink-0 rounded-full bg-white/90 px-2.5 py-0.5 font-mono text-[10px] font-black text-slate-500 ring-1 ring-slate-200/80 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700">
                  #{idx + 1}
                </span>
              </div>

              {/* Body: Side-by-Side Comparison Sub-Cards OR Clean Isolated BiDi Paragraph */}
              <div className="flex-1 p-4">
                {structured ? (
                  <div
                    className={`grid grid-cols-1 gap-3 ${
                      structured.length === 3 ? 'md:grid-cols-3' : 'md:grid-cols-2'
                    }`}
                  >
                    {structured.map((part, pIdx) => {
                      const accent = COMPARE_ACCENTS[pIdx % COMPARE_ACCENTS.length];
                      return (
                        <div
                          key={pIdx}
                          className={`flex flex-col rounded-2xl border p-3.5 ${accent.border} ${accent.bg}`}
                        >
                          <div className="mb-2 flex items-center gap-2">
                            <span
                              dir={isPurelyLatin(part.label) ? 'ltr' : 'rtl'}
                              className={`inline-flex items-center rounded-lg px-2.5 py-0.5 font-heading text-xs font-black shadow-2xs ${accent.pill}`}
                            >
                              {part.label}
                            </span>
                          </div>
                          <p
                            dir={getParagraphDir(part.body)}
                            className="text-xs leading-relaxed font-semibold text-slate-700 sm:text-sm dark:text-slate-200"
                          >
                            <RichMathText text={part.body} />
                          </p>
                        </div>
                      );
                    })}
                  </div>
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
        };

        if (!isDesktopMd || prepared.length <= 1) {
          return (
            <section className="flex flex-col gap-3.5">
              {prepared.map((entry) => renderKeyPointCard(entry))}
            </section>
          );
        }

        // Group sequential runs: structured comparisons span full width side-by-side,
        // while consecutive regular points balance cleanly across 2 columns without gaps.
        type KpBlock =
          | { kind: 'full'; entry: (typeof prepared)[number] }
          | { kind: 'regular'; entries: typeof prepared };
        const blocks: KpBlock[] = [];
        for (const entry of prepared) {
          if (entry.structured) {
            blocks.push({ kind: 'full', entry });
          } else {
            const last = blocks[blocks.length - 1];
            if (last && last.kind === 'regular') {
              last.entries.push(entry);
            } else {
              blocks.push({ kind: 'regular', entries: [entry] });
            }
          }
        }

        return (
          <section className="flex flex-col gap-4">
            {blocks.map((block, bIdx) => {
              if (block.kind === 'full') {
                return renderKeyPointCard(block.entry);
              }
              if (block.entries.length === 1) {
                return renderKeyPointCard(block.entries[0]);
              }
              if (block.entries.length === 2) {
                return (
                  <div key={`pair-${bIdx}`} className="grid grid-cols-2 items-stretch gap-4">
                    {block.entries.map((entry) => renderKeyPointCard(entry, 'h-full'))}
                  </div>
                );
              }
              const rightCol: typeof prepared = [];
              const leftCol: typeof prepared = [];
              let rightWeight = 0;
              let leftWeight = 0;
              block.entries.forEach((entry, i) => {
                if (i === 0) {
                  rightCol.push(entry);
                  rightWeight += entry.weight;
                } else if (i === 1) {
                  leftCol.push(entry);
                  leftWeight += entry.weight;
                } else if (rightWeight <= leftWeight) {
                  rightCol.push(entry);
                  rightWeight += entry.weight;
                } else {
                  leftCol.push(entry);
                  leftWeight += entry.weight;
                }
              });
              return (
                <div key={`masonry-${bIdx}`} className="grid grid-cols-2 items-start gap-4">
                  <div className="flex min-w-0 flex-col gap-4">
                    {rightCol.map((entry) => renderKeyPointCard(entry))}
                  </div>
                  <div className="flex min-w-0 flex-col gap-4">
                    {leftCol.map((entry) => renderKeyPointCard(entry))}
                  </div>
                </div>
              );
            })}
          </section>
        );
      })()}

      {/* =================================================================== */}
      {/* TAB 3: GAMIFIED FLASHCARDS ("وضع البصمجة") — Smart 3-State Flow    */}
      {/* =================================================================== */}
      {activeTab === 'flashcards' && totalDefs > 0 && (
        <div className="mx-auto max-w-2xl space-y-3.5">
          {/* Smart 4-Way Deck Filter Chips with Live Counts */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/85 bg-white/95 p-2 shadow-2xs dark:border-slate-800 dark:bg-[#111B2E]">
            <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap">
              {(
                [
                  { id: 'all', label: 'الكل', count: totalDefs, activeCls: 'bg-[#0080FF] text-white' },
                  {
                    id: 'review',
                    label: 'للمراجعة',
                    count: reviewCount,
                    activeCls: 'bg-amber-500 text-slate-950',
                  },
                  {
                    id: 'remaining',
                    label: 'المتبقي',
                    count: remainingCount,
                    activeCls: 'bg-indigo-600 text-white',
                  },
                  {
                    id: 'mastered',
                    label: 'المحفوظ',
                    count: masteredCount,
                    activeCls: 'bg-emerald-600 text-white',
                  },
                ] as const
              ).map((f) => {
                const active = deckFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setDeckFilter(f.id);
                      setCardIndex(0);
                      setFlipped(false);
                      setRoundComplete(false);
                    }}
                    className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-extrabold transition ${
                      active
                        ? `${f.activeCls} shadow-2xs`
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <span>{f.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-black leading-none ${
                        active
                          ? 'bg-black/15 text-current'
                          : f.id === 'review' && f.count > 0
                            ? 'bg-amber-200 text-amber-900 dark:bg-amber-500/30 dark:text-amber-200'
                            : 'bg-white/90 text-slate-700 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      {f.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              {streak >= 2 && (
                <span className="inline-flex items-center gap-1 rounded-xl bg-amber-100 px-2.5 py-1 text-[11px] font-black text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                  <Flame className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                  <span>{streak}</span>
                </span>
              )}
              <button
                type="button"
                onClick={handleShuffleDeck}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-extrabold text-slate-700 hover:border-indigo-400 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Shuffle className="h-3.5 w-3.5" />
                <span>خلط</span>
              </button>
            </div>
          </div>

          {/* Segmented Mastery Bar (Green = Mastered, Amber = Review, Gray = New) */}
          <div className="space-y-1 px-1">
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-200/90 dark:bg-slate-800">
              {masteredCount > 0 && (
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${(masteredCount / totalDefs) * 100}%` }}
                />
              )}
              {reviewCount > 0 && (
                <div
                  className="h-full bg-amber-400 transition-all duration-300"
                  style={{ width: `${(reviewCount / totalDefs) * 100}%` }}
                />
              )}
            </div>
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  محفوظ {masteredCount}
                </span>
                <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                  <span className="h-2 w-2 rounded-full bg-amber-400" />
                  مراجعة {reviewCount}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-slate-300 dark:bg-slate-600" />
                  جديد {Math.max(0, totalDefs - masteredCount - reviewCount)}
                </span>
              </div>
              {deckDefinitions.length > 0 && !roundComplete && (
                <span className="font-mono font-black text-slate-700 dark:text-slate-200">
                  {cardIndex + 1} / {deckDefinitions.length}
                </span>
              )}
            </div>
          </div>

          {/* Empty State OR Round Complete Celebration OR Active Flashcard */}
          {deckDefinitions.length === 0 ? (
            <div className="app-card space-y-4 rounded-3xl p-8 text-center">
              <p className="text-sm font-extrabold text-slate-700 dark:text-slate-200">
                {deckFilter === 'remaining' && masteredCount === totalDefs
                  ? 'عاش يا بطل! خلّصت حفظ كل بطاقات الامتحان 100% 🎉'
                  : deckFilter === 'review'
                    ? 'ممتاز! مفيش أي بطاقات في قائمة المراجعة دلوقتي ✅'
                    : deckFilter === 'mastered'
                      ? 'لسه مفيش بطاقات محفوظة — ابدأ من «الكل» وجرّب نفسك!'
                      : 'لا توجد بطاقات للعرض حالياً.'}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {deckFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => {
                      setDeckFilter('all');
                      setCardIndex(0);
                      setRoundComplete(false);
                    }}
                    className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-extrabold text-slate-700 hover:border-[#0080FF] hover:text-[#0080FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    عرض كل البطاقات ({totalDefs})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => navigate(`/exam/${exam.id}`)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0080FF] px-5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#0861C5]"
                >
                  <span>ابدأ الاختبار الآن</span>
                  <ArrowLeft className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : roundComplete ? (
            <div className="app-card space-y-4 rounded-3xl border-2 border-emerald-300/80 bg-gradient-to-br from-emerald-50/80 via-white to-blue-50/70 p-6 text-center dark:border-emerald-500/40 dark:from-emerald-950/35 dark:via-[#111B2E] dark:to-sky-950/30">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-md">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div>
                <h3 className="font-heading text-xl font-black text-slate-900 dark:text-white">
                  خلّصت الجولة بنجاح! 🎉
                </h3>
                <p className="mt-1 text-xs font-bold text-slate-600 dark:text-slate-300">
                  حفظت {masteredCount} من {totalDefs} مصطلح
                  {reviewCount > 0 ? ` — وفيه ${reviewCount} محتاجين مراجعة سريعة` : ' — كلهم تمام!'}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                {reviewCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setDeckFilter('review');
                      setCardIndex(0);
                      setFlipped(false);
                      setRoundComplete(false);
                    }}
                    className="touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-2xl bg-amber-500 px-5 py-2.5 text-xs font-black text-slate-950 shadow-sm hover:bg-amber-400"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>راجع البطاقات الصعبة ({reviewCount})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setCardIndex(0);
                    setFlipped(false);
                    setRoundComplete(false);
                  }}
                  className="touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-extrabold text-slate-700 hover:border-[#0080FF] hover:text-[#0080FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>إعادة الجولة</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/exam/${exam.id}`)}
                  className="touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-2xl bg-[#0080FF] px-5 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#0861C5]"
                >
                  <span>ابدأ الاختبار الآن</span>
                  <ArrowLeft className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : activeCard ? (() => {
            const cardStatus = getCardStatus(activeCard.id);
            const statusMeta =
              cardStatus === 'mastered'
                ? {
                    label: 'محفوظة ✓',
                    pillCls: 'bg-emerald-600 text-white',
                    borderCls: flipped
                      ? 'border-emerald-500 bg-gradient-to-br from-emerald-50/90 via-white to-sky-50/60 dark:border-emerald-500/70 dark:from-emerald-950/40 dark:via-[#111B2E] dark:to-sky-950/25'
                      : 'border-emerald-300 bg-gradient-to-br from-emerald-50/50 via-white to-blue-50/40 dark:border-emerald-500/45 dark:from-emerald-950/25 dark:via-[#111B2E] dark:to-indigo-950/25',
                    stackCls: 'bg-emerald-200/70 dark:bg-emerald-950/60',
                  }
                : cardStatus === 'review'
                  ? {
                      label: 'في قائمة المراجعة 🔁',
                      pillCls: 'bg-amber-500 text-slate-950',
                      borderCls: flipped
                        ? 'border-amber-400 bg-gradient-to-br from-amber-50/90 via-white to-orange-50/60 dark:border-amber-500/70 dark:from-amber-950/35 dark:via-[#111B2E] dark:to-orange-950/25'
                        : 'border-amber-300 bg-gradient-to-br from-amber-50/55 via-white to-indigo-50/35 dark:border-amber-500/45 dark:from-amber-950/25 dark:via-[#111B2E] dark:to-indigo-950/25',
                      stackCls: 'bg-amber-200/70 dark:bg-amber-950/60',
                    }
                  : {
                      label: 'جديد ✨',
                      pillCls: 'bg-indigo-600 text-white',
                      borderCls: flipped
                        ? 'border-[#0080FF] bg-gradient-to-br from-blue-50/85 via-white to-indigo-50/60 dark:border-sky-500/70 dark:from-sky-950/35 dark:via-[#111B2E] dark:to-indigo-950/30'
                        : 'border-indigo-200 bg-gradient-to-br from-white via-blue-50/35 to-indigo-50/60 hover:border-[#0080FF] dark:border-indigo-500/35 dark:from-[#131F36] dark:via-[#111B2E] dark:to-indigo-950/30',
                      stackCls: 'bg-indigo-200/60 dark:bg-indigo-950/60',
                    };

            return (
              <>
                {/* Layered Flashcard Stack with Real Status Color Border */}
                <div className="relative">
                  <div className={`pointer-events-none absolute inset-x-4 -bottom-2 h-6 rounded-b-3xl ${statusMeta.stackCls}`} />
                  <button
                    type="button"
                    onClick={() => setFlipped((f) => !f)}
                    className={`relative z-10 flex min-h-[250px] w-full cursor-pointer flex-col justify-between rounded-3xl border-2 p-5 text-right shadow-md transition-all duration-200 sm:min-h-[285px] sm:p-7 ${statusMeta.borderCls}`}
                  >
                    <div className="flex w-full flex-wrap items-center justify-between gap-2">
                      <span className={`rounded-full px-3 py-1 text-[11px] font-black ${statusMeta.pillCls}`}>
                        {statusMeta.label}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {activeCard.tag && (
                          <span className="rounded-lg bg-slate-100 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {activeCard.tag}
                          </span>
                        )}
                        <span className="rounded-lg bg-white/80 px-2 py-0.5 text-[10px] font-extrabold text-slate-500 ring-1 ring-slate-200/80 dark:bg-slate-900 dark:text-slate-400 dark:ring-slate-700">
                          {flipped ? 'الوجه الخلفي (الإجابة)' : 'الوجه الأمامي (السؤال)'}
                        </span>
                      </div>
                    </div>

                    {!flipped ? (
                      <div className="my-auto py-6 text-center">
                        <div
                          dir={getParagraphDir(activeCard.term)}
                          className="font-heading text-2xl font-black leading-snug text-slate-900 sm:text-3xl dark:text-white"
                        >
                          <RichMathText text={activeCard.term} />
                        </div>
                        <p className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3.5 py-1 text-xs font-extrabold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                          <Eye className="h-3.5 w-3.5" />
                          <span>اختبر نفسك الأول وبعدين اضغط لاظهار الإجابة</span>
                        </p>
                      </div>
                    ) : (
                      <div className="my-auto space-y-3 py-3">
                        {(() => {
                          const fcDefText = translatedDefs[activeCard.id] ?? activeCard.definition;
                          const fcDefDir = getParagraphDir(fcDefText);
                          const isOrigEnglish = getParagraphDir(activeCard.definition) === 'ltr';
                          return (
                            <div className="space-y-2">
                              <div
                                dir={fcDefDir}
                                className={`text-sm leading-relaxed font-bold text-slate-800 sm:text-base dark:text-slate-100 ${
                                  fcDefDir === 'ltr' ? 'text-left' : 'text-right'
                                }`}
                              >
                                <RichMathText text={fcDefText} />
                              </div>
                              {isOrigEnglish && (
                                <div className="flex justify-end">
                                  <span
                                    role="button"
                                    tabIndex={0}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (translatingId !== activeCard.id) {
                                        void handleTranslateDefinition(activeCard.id, activeCard.definition);
                                      }
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        if (translatingId !== activeCard.id) {
                                          void handleTranslateDefinition(activeCard.id, activeCard.definition);
                                        }
                                      }
                                    }}
                                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-emerald-400/70 bg-white px-3 py-1 text-[11px] font-extrabold text-emerald-700 transition hover:bg-emerald-50 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-300"
                                  >
                                    <Languages className="h-3.5 w-3.5" />
                                    <span>
                                      {translatingId === activeCard.id
                                        ? 'جاري الترجمة...'
                                        : translatedDefs[activeCard.id]
                                          ? 'عرض التعريف الأصلي'
                                          : 'ترجمة التعريف بالعربي'}
                                    </span>
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                        {activeCard.arabicNote && (
                          <div
                            dir="rtl"
                            className="flex items-start gap-2 rounded-2xl border border-sky-200 bg-sky-50/90 p-3 text-xs leading-relaxed font-bold text-sky-950 sm:text-sm dark:border-sky-500/30 dark:bg-sky-950/40 dark:text-sky-100"
                          >
                            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#0080FF] dark:text-sky-400" />
                            <div className="min-w-0 flex-1 text-right">
                              <RichMathText text={activeCard.arabicNote} />
                            </div>
                          </div>
                        )}
                        {activeCard.example && (
                          <div
                            dir={getParagraphDir(activeCard.example)}
                            className="rounded-xl bg-white/90 px-3 py-2 text-xs font-semibold text-slate-600 dark:bg-slate-800/70 dark:text-slate-300"
                          >
                            <span className="font-extrabold text-slate-900 dark:text-white">مثال: </span>
                            <RichMathText text={activeCard.example} />
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex w-full items-center justify-between text-[11px] font-bold text-slate-400">
                      <span>{flipped ? 'هل كانت إجابتك صح؟ اختار تحت 👇' : 'اضغط في أي مكان لقلب البطاقة'}</span>
                      <span className="font-mono">{cardIndex + 1}/{deckDefinitions.length}</span>
                    </div>
                  </button>
                </div>

                {/* Smart Contextual Action Bar (ZERO Redundant Buttons!) */}
                {!flipped ? (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setFlipped(true)}
                      className="touch-target flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3.5 font-heading text-sm font-black text-white shadow-md shadow-indigo-600/20 transition hover:bg-indigo-700"
                    >
                      <Eye className="h-4.5 w-4.5" />
                      <span>اكشف الإجابة والتعريف</span>
                    </button>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        disabled={deckDefinitions.length <= 1}
                        onClick={() => {
                          setCardIndex((i) => (i - 1 + deckDefinitions.length) % deckDefinitions.length);
                          setFlipped(false);
                        }}
                        className="touch-target flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-extrabold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <ArrowRight className="h-4 w-4" />
                        السابق
                      </button>
                      <button
                        type="button"
                        disabled={deckDefinitions.length <= 1}
                        onClick={() => {
                          setCardIndex((i) => (i + 1) % deckDefinitions.length);
                          setFlipped(false);
                        }}
                        className="touch-target flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-extrabold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        تخطي للتالي
                        <ArrowLeft className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ) : cardStatus === 'new' ? (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => {
                        toggleMastered(activeCard.id, true);
                        setStreak((s) => s + 1);
                        advanceDeck(deckFilter === 'remaining');
                      }}
                      className="touch-target flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3.5 text-xs font-black text-white shadow-sm transition hover:bg-emerald-700 sm:text-sm"
                    >
                      <CheckCircle2 className="h-4.5 w-4.5" />
                      <span>عرفتها — حفظتها ✅</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        markCardReview(activeCard.id);
                        setStreak(0);
                        advanceDeck(false);
                      }}
                      className="touch-target flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-amber-400 bg-amber-50 px-5 py-3.5 text-xs font-black text-amber-900 transition hover:bg-amber-100 sm:text-sm dark:border-amber-500/50 dark:bg-amber-500/15 dark:text-amber-200"
                    >
                      <RotateCcw className="h-4.5 w-4.5" />
                      <span>لسه مش حافظها — ضيفها للمراجعة 🔁</span>
                    </button>
                  </div>
                ) : cardStatus === 'mastered' ? (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => {
                        setStreak((s) => s + 1);
                        advanceDeck(false);
                      }}
                      className="touch-target flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0080FF] px-5 py-3.5 text-xs font-black text-white shadow-sm transition hover:bg-[#0861C5] sm:text-sm"
                    >
                      <span>لسه حافظها — البطاقة التالية</span>
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        markCardReview(activeCard.id);
                        setStreak(0);
                        advanceDeck(deckFilter === 'mastered');
                      }}
                      className="touch-target flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-amber-400 bg-amber-50 px-5 py-3.5 text-xs font-black text-amber-900 transition hover:bg-amber-100 sm:text-sm dark:border-amber-500/50 dark:bg-amber-500/15 dark:text-amber-200"
                    >
                      <RotateCcw className="h-4 w-4" />
                      <span>نسيتها — انقلها للمراجعة 🔁</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => {
                        toggleMastered(activeCard.id, true);
                        setStreak((s) => s + 1);
                        advanceDeck(deckFilter === 'review' || deckFilter === 'remaining');
                      }}
                      className="touch-target flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3.5 text-xs font-black text-white shadow-sm transition hover:bg-emerald-700 sm:text-sm"
                    >
                      <CheckCircle2 className="h-4.5 w-4.5" />
                      <span>خلاص حفظتها ✅</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStreak(0);
                        advanceDeck(false);
                      }}
                      className="touch-target flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 text-xs font-extrabold text-slate-700 transition hover:bg-slate-50 sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <span>سيبها في المراجعة وكمل</span>
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </>
            );
          })() : null}
        </div>
      )}

      {/* Sleek Bottom Exam CTA */}
      <div className="app-card flex flex-col items-start justify-between gap-3 rounded-3xl border border-[#0080FF]/30 bg-gradient-to-l from-blue-50/90 to-white p-4 sm:flex-row sm:items-center sm:p-5 dark:border-sky-500/30 dark:from-sky-950/35 dark:to-slate-900/90">
        <div>
          <p className="text-[11px] font-extrabold text-[#0080FF] dark:text-sky-400">
            جاهز تختبر نفسك؟
          </p>
          <h2 className="mt-0.5 font-heading text-base font-black text-slate-900 sm:text-lg dark:text-white">
            ابدأ «{exam.title}» دلوقتي
          </h2>
        </div>
        <button
          type="button"
          onClick={() => navigate(`/exam/${exam.id}`)}
          className="touch-target inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0080FF] px-5 py-3 font-heading text-sm font-extrabold text-white shadow-md shadow-blue-600/20 transition hover:bg-[#0861C5] sm:w-auto"
        >
          <span>ابدأ الاختبار الآن</span>
          <ArrowLeft className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
