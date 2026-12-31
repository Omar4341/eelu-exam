import React, { useEffect, useMemo, useState } from 'react';
import { ModalLayer } from '../components/ModalLayer';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Code2,
  Database,
  Folder as FolderIcon,
  Globe,
  GraduationCap,
  Home,
  Layers,
  Lock,
  Network,
  Sigma,
  X,
} from 'lucide-react';
import {
  BentoDiscussionCapArt,
  BentoNotebooksArt,
  BentoStudentDeskArt,
  EtqanDrawnWordmark,
  HeroIllustrationScene,
} from '../components/BassthalkArt';
import { FolderCoverImage } from '../components/FolderCoverImage';
import { useApp } from '../context/AppContext';
import { ACADEMIC_YEARS } from '../data/academicYears';
import {
  fetchPublicCatalogTeaser,
  type PublicCatalogTeaser,
} from '../lib/publicCatalogTeaser';
import type { Folder } from '../types/domain';

const YEAR_FOLDER_THEMES: Record<number, { gradient: string; tab: string; badge: string }> = {
  1: {
    gradient: 'from-[#062554] via-[#0B4B9E] to-[#0080FF]',
    tab: 'bg-[#0B4B9E]',
    badge: 'bg-sky-400/20 text-sky-100',
  },
  2: {
    gradient: 'from-[#171E54] via-[#2D3A8C] to-[#4F46E5]',
    tab: 'bg-[#2D3A8C]',
    badge: 'bg-indigo-300/20 text-indigo-100',
  },
  3: {
    gradient: 'from-[#0B2D48] via-[#0F5278] to-[#0284C7]',
    tab: 'bg-[#0F5278]',
    badge: 'bg-cyan-300/20 text-cyan-100',
  },
  4: {
    gradient: 'from-[#063A32] via-[#0B6656] to-[#0FA968]',
    tab: 'bg-[#0B6656]',
    badge: 'bg-emerald-300/20 text-emerald-100',
  },
};

const FOLDER_ICONS: Record<Folder['icon'], React.FC<{ className?: string }>> = {
  code: Code2,
  database: Database,
  sigma: Sigma,
  book: BookOpen,
  network: Network,
  layers: Layers,
};

const FOLDER_THEMES: Record<
  Folder['icon'],
  { gradient: string; tab: string }
> = {
  code: {
    gradient: 'from-[#062554] via-[#0B4B9E] to-[#0080FF]',
    tab: 'bg-[#0B4B9E]',
  },
  database: {
    gradient: 'from-[#171E54] via-[#2D3A8C] to-[#4F46E5]',
    tab: 'bg-[#2D3A8C]',
  },
  sigma: {
    gradient: 'from-[#0B2D48] via-[#0F5278] to-[#0284C7]',
    tab: 'bg-[#0F5278]',
  },
  book: {
    gradient: 'from-[#1C2A44] via-[#2B436B] to-[#3B669E]',
    tab: 'bg-[#2B436B]',
  },
  network: {
    gradient: 'from-[#072B3B] via-[#0D5870] to-[#0891B2]',
    tab: 'bg-[#0D5870]',
  },
  layers: {
    gradient: 'from-[#15224A] via-[#233E82] to-[#2563EB]',
    tab: 'bg-[#233E82]',
  },
};

function formatArabicCount(count: number, singular = 'عنصر', dual = 'عنصران', plural = 'عناصر') {
  if (count === 0) return 'فارغ حالياً';
  if (count === 1) return `${singular} واحد`;
  if (count === 2) return dual;
  if (count <= 10) return `${count} ${plural}`;
  return `${count} ${singular}`;
}

function formatCompletedExamUnit(count: number): string {
  if (count === 1) return 'اختبار واحد';
  if (count === 2) return 'اختباران';
  if (count <= 10) return 'اختبارات';
  return 'اختبار';
}

function formatOpenExamsLabel(count: number): string {
  if (count === 1) return 'اختبار واحد مفتوح';
  if (count === 2) return 'اختباران مفتوحان';
  if (count <= 10) return `${count} اختبارات مفتوحة`;
  return `${count} اختبار مفتوح`;
}

export const DashboardPage: React.FC<{ mode?: 'dashboard' | 'subjects' }> = ({
  mode = 'dashboard',
}) => {
  const {
    currentUser,
    isGuest,
    folders,
    resources,
    exams,
    attempts,
    searchQuery,
  } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [showAllActive, setShowAllActive] = useState(false);

  const parseYearParam = (raw: string | null): number | null => {
    const n = Number(raw);
    return Number.isInteger(n) && ACADEMIC_YEARS.some((y) => y.id === n) ? n : null;
  };

  // Guests pick their Academic Year folder first (or jump directly via /subjects?year=X)
  const [guestSelectedYear, setGuestSelectedYearState] = useState<number | null>(() =>
    parseYearParam(searchParams.get('year'))
  );

  useEffect(() => {
    if (!isGuest) return;
    const fromUrl = parseYearParam(searchParams.get('year'));
    setGuestSelectedYearState(fromUrl);
  }, [isGuest, searchParams]);

  const setGuestSelectedYear = (yr: number | null) => {
    setGuestSelectedYearState(yr);
    if (yr === null) {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ year: String(yr) }, { replace: true });
    }
  };

  const [adminYearFilter, setAdminYearFilter] = useState<number>(
    currentUser?.academicYearId ?? 2
  );
  const [lockedFolderPrompt, setLockedFolderPrompt] = useState<Folder | null>(null);
  const [guestTeaser, setGuestTeaser] = useState<PublicCatalogTeaser | null>(null);

  useEffect(() => {
    if (!isGuest) return;
    let active = true;
    void fetchPublicCatalogTeaser().then((data) => {
      if (active && data) setGuestTeaser(data);
    });
    return () => {
      active = false;
    };
  }, [isGuest]);

  const isSubjectsOnly = mode === 'subjects' || isGuest;
  const activeYearId = isGuest
    ? (guestSelectedYear ?? 0)
    : currentUser?.role === 'admin'
      ? adminYearFilter
      : (currentUser?.academicYearId ?? 2);

  const yearShort =
    activeYearId === 0
      ? 'كل الفرق'
      : ACADEMIC_YEARS.find((y) => y.id === activeYearId)?.shortLabel ?? 'الفرقة 2';

  const myAttempts = useMemo(
    () => attempts.filter((a) => a.userId === currentUser?.userId),
    [attempts, currentUser]
  );

  const activeSessions = useMemo(() => {
    return myAttempts
      .filter((a) => a.status === 'in_progress')
      .sort((a, b) => (b.lastSyncedAt || b.startedAt).localeCompare(a.lastSyncedAt || a.startedAt))
      .map((attempt) => {
        const exam = exams.find((e) => e.id === attempt.examId);
        if (!exam) return null;
        const folder = folders.find((f) => f.id === exam.folderId);
        const answered = Object.keys(attempt.answers).length;
        const total = attempt.questionOrder.length;
        const pct = total > 0 ? Math.round((answered / total) * 100) : 0;
        return { attempt, exam, folder, answered, total, pct };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [myAttempts, exams, folders]);

  const completedAttempts = myAttempts.filter(
    (a) => a.status === 'graded' || a.status === 'submitted'
  );
  const gradedAttempts = completedAttempts.filter((a) => a.score !== null && a.maxScore > 0);
  const avgPercent =
    gradedAttempts.length > 0
      ? Math.round(
          (gradedAttempts.reduce((acc, a) => acc + (a.score ?? 0) / a.maxScore, 0) /
            gradedAttempts.length) *
            100
        )
      : null;

  const folderSummaries = useMemo(() => {
    const list = folders
      .filter(
        (f) =>
          !f.isArchived &&
          !f.parentId &&
          (isGuest
            ? guestSelectedYear !== null && f.academicYearId === guestSelectedYear
            : currentUser?.role === 'admin'
              ? activeYearId === 0 || f.academicYearId === activeYearId
              : activeYearId === 0 || f.academicYearId === activeYearId)
      )
      .map((folder) => {
        const folderExams = exams.filter((e) => e.folderId === folder.id && e.isPublished);
        const guestExamsCount = folderExams.filter((e) => Boolean(e.allowGuest)).length;
        const folderRes = resources.filter((r) => r.folderId === folder.id && !r.isArchived);
        const subFoldersCount = folders.filter(
          (sub) => sub.parentId === folder.id && !sub.isArchived
        ).length;
        const totalItems = folderExams.length + folderRes.length + subFoldersCount;
        const completedInFolder = folderExams.filter((e) =>
          myAttempts.some(
            (a) => a.examId === e.id && (a.status === 'graded' || a.status === 'submitted')
          )
        ).length;
        const progressPct =
          folderExams.length > 0 ? Math.round((completedInFolder / folderExams.length) * 100) : 0;

        return {
          folder,
          totalItems,
          guestExamsCount,
          progressPct,
        };
      })
      .filter(({ folder }) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.trim().toLowerCase();
        return (
          folder.title.toLowerCase().includes(q) ||
          folder.code.toLowerCase().includes(q) ||
          folder.description.toLowerCase().includes(q)
        );
      });

    // For guests, also include locked root subject teasers hidden by RLS so visitors know content exists
    if (isGuest && guestSelectedYear !== null) {
      const existingIds = new Set(list.map((item) => item.folder.id));
      const lockedTeasers = guestTeaser?.years[guestSelectedYear]?.lockedSubjects ?? [];
      const q = searchQuery.trim().toLowerCase();
      for (const t of lockedTeasers) {
        if (existingIds.has(t.id)) continue;
        if (q && !t.title.toLowerCase().includes(q) && !(t.code ?? '').toLowerCase().includes(q)) {
          continue;
        }
        const safeIcon: Folder['icon'] =
          t.icon === 'code' ||
          t.icon === 'sigma' ||
          t.icon === 'database' ||
          t.icon === 'network' ||
          t.icon === 'layers'
            ? t.icon
            : 'book';
        const syntheticFolder: Folder = {
          id: t.id,
          parentId: null,
          academicYearId: guestSelectedYear,
          title: t.title,
          code: t.code ?? '',
          description: 'محتوى هذه المادة متاح بالكامل للطلاب المسجلين — سجّل دخولك مجاناً للوصول إلى المحاضرات والامتحانات.',
          icon: safeIcon,
          allowGuest: false,
          isArchived: false,
        };
        list.push({
          folder: syntheticFolder,
          totalItems: t.examsCount + t.resourcesCount + t.subfoldersCount,
          guestExamsCount: 0,
          progressPct: 0,
        });
      }
      return [...list].sort(
        (a, b) => Number(Boolean(b.folder.allowGuest)) - Number(Boolean(a.folder.allowGuest))
      );
    }
    return list;
  }, [folders, exams, resources, myAttempts, currentUser, isGuest, guestSelectedYear, guestTeaser, activeYearId, searchQuery]);

  return (
    <div className="space-y-12">
      {/* 1. Contained Rounded Royal-Blue Hero Card (Dashboard Mode Only) */}
      {!isSubjectsOnly && (
        <section className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 sm:pt-8">
          <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-bl from-[#062454] via-[#0B4696] to-[#0073E6] px-6 py-10 text-white shadow-[0_24px_60px_-20px_rgba(6,36,84,0.45)] sm:px-10 sm:py-12 lg:px-14 lg:py-14 dark:from-[#061836] dark:via-[#0A316B] dark:to-[#0852A8] dark:shadow-[0_28px_64px_-18px_rgba(0,0,0,0.65)]">
            {/* Subtle Ambient Radial Depth */}
            <div
              aria-hidden="true"
              className="hero-glow-orb pointer-events-none absolute top-1/2 left-1/3 h-[340px] w-[520px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(56,189,248,0.22)_0%,rgba(6,36,84,0)_70%)]"
            />

            {/* Faint Geometric Background Outlines */}
            <svg
              viewBox="0 0 1200 420"
              className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.09]"
              fill="none"
              aria-hidden="true"
            >
              <g className="hero-float-a">
                <circle cx="980" cy="85" r="56" stroke="#FFFFFF" strokeWidth="2" />
              </g>
              <g className="hero-float-b">
                <rect
                  x="830"
                  y="270"
                  width="64"
                  height="48"
                  rx="12"
                  transform="rotate(-10 830 270)"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
              </g>
              <g className="hero-float-a">
                <path
                  d="M440 340 C485 310, 520 365, 575 332"
                  stroke="#FACC15"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </g>
            </svg>

            {/* Angled Golden Corner Ribbon (Top-Left in RTL) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-7 -left-11 z-20 w-44 -rotate-45 bg-[#FACC15] py-1.5 text-center font-heading text-xs font-black tracking-wide text-[#082046] shadow-md sm:top-7 sm:-left-10"
            >
              دليلك للتفوق
            </div>

            <div className="relative z-10 grid grid-cols-1 items-center gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:gap-12">
              {/* Right Side (RTL): Bold 2-Line Heading + Subtitle + 2 Crisp CTAs */}
              <div className="text-center lg:text-right">
                <h1 className="font-heading text-3xl leading-[1.28] font-black text-white sm:text-5xl lg:text-[3.35rem]">
                  <span className="hero-enter-1 block">مرحباً بك في</span>
                  <span className="hero-enter-2 relative mt-2 inline-flex justify-center lg:justify-start">
                    <EtqanDrawnWordmark variant="hero" />
                  </span>
                </h1>

                <p className="hero-enter-3 mx-auto mt-4 max-w-xl text-sm leading-relaxed font-semibold text-blue-100/90 sm:text-lg lg:mx-0">
                  تجميع شامل للامتحانات السابقة والكويزات والاسايمنتات الحالية — اختار مادتك، حل
                  الاختبار بحفظ تلقائي، وشوف درجتك وشرح كل سؤال فوراً.
                </p>

                <div className="hero-enter-3 mt-7 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
                  <a
                    href="#subjects-explorer"
                    className="touch-target inline-flex items-center justify-center rounded-xl bg-[#FACC15] px-7 py-3 font-heading text-sm font-black text-[#082046] shadow-lg shadow-black/15 transition hover:-translate-y-0.5 hover:bg-[#FDE047] sm:text-base"
                  >
                    ابدأ المذاكرة دلوقتي
                  </a>
                  <Link
                    to={currentUser?.role === 'admin' ? '/admin' : '/results'}
                    className="touch-target inline-flex items-center justify-center rounded-xl border border-white/55 bg-white/5 px-6 py-3 font-heading text-sm font-bold text-white backdrop-blur-xs transition hover:border-white hover:bg-white/15 sm:text-base"
                  >
                    {currentUser?.role === 'admin' ? 'لوحة تحكم الأدمن' : 'نتائجي ومراجعاتي'}
                  </Link>
                </div>
              </div>

              {/* Left Side (RTL): Framed Showcase Card (Mascot + Live Platform Snapshot) */}
              <div className="mx-auto w-full max-w-[290px] sm:max-w-[315px] lg:mr-auto lg:ml-0">
                <div className="relative overflow-hidden rounded-[24px] border border-white/30 bg-gradient-to-b from-[#072B63]/85 via-[#0B3F8A]/80 to-[#051B3E]/95 p-5 shadow-[0_24px_50px_-14px_rgba(3,14,36,0.55)] backdrop-blur-md">
                  {/* Soft glow behind mascot */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-1/2 h-44 w-44 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#38BDF8]/20 blur-2xl"
                  />

                  {/* Top Mini Browser Pill */}
                  <div
                    dir="ltr"
                    className="relative z-10 flex items-center justify-between rounded-full border border-white/25 bg-white/10 px-3.5 py-1.5 text-[11px] font-semibold text-blue-100/90"
                  >
                    <span className="truncate">etqan.etqan-ao.workers.dev</span>
                    <span className="h-2 w-2 shrink-0 rounded-full bg-[#FACC15]" />
                  </div>

                  {/* Mascot Visual */}
                  <div className="relative z-10 my-5 flex justify-center">
                    <img
                      src="/etqan-logo-180.webp"
                      srcSet="/etqan-logo-180.webp 180w, /etqan-logo.webp 256w"
                      sizes="144px"
                      width={144}
                      height={126}
                      alt="شعار منصة إتقان"
                      className="hero-float-a h-32 w-auto object-contain drop-shadow-[0_14px_24px_rgba(0,0,0,0.35)] sm:h-36"
                    />
                  </div>

                  {/* Editorial Punchline */}
                  <div className="relative z-10 pb-1 text-center">
                    <div className="font-heading text-xl leading-tight font-black text-white">
                      جمعنالك كل حاجة
                      <span className="mt-1 block text-[#FACC15]">في حتة واحدة</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Compact Multi-Exam Resume Dock (Below Hero Card when student has open exams) */}
          {activeSessions.length > 0 && (
            <div className="mt-5 overflow-hidden rounded-2xl border border-slate-200/85 bg-white/95 text-right shadow-[0_12px_30px_-16px_rgba(14,51,93,0.14)] dark:border-slate-800 dark:bg-[#0F172A]/95">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 dark:border-slate-800/90">
                <div className="flex items-center gap-2 text-xs">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                  <span className="font-bold text-slate-800 dark:text-slate-100">
                    {formatOpenExamsLabel(activeSessions.length)}
                  </span>
                  <span className="text-slate-300 dark:text-slate-600">·</span>
                  <span className="text-slate-500 dark:text-slate-400">محفوظ تلقائياً</span>
                </div>

                {activeSessions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setShowAllActive((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-[#0080FF] transition hover:bg-blue-50 dark:text-sky-400 dark:hover:bg-slate-800"
                  >
                    <span>
                      {showAllActive
                        ? 'عرض الأحدث فقط'
                        : `عرض الكل (${activeSessions.length})`}
                    </span>
                    {showAllActive ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(showAllActive ? activeSessions : activeSessions.slice(0, 1)).map(
                  ({ attempt, exam, folder, answered, total, pct }) => (
                    <div
                      key={attempt.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:flex-nowrap"
                    >
                      <div className="min-w-0 flex-1">
                        {folder && (
                          <div className="truncate text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            {folder.title}
                          </div>
                        )}
                        <div className="truncate font-heading text-sm font-bold text-slate-900 dark:text-white">
                          {exam.title}
                        </div>
                      </div>

                      <div className="flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-end">
                        <div className="flex items-center gap-2.5">
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                            <div
                              className="h-full rounded-full bg-[#0080FF] transition-all duration-300"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="font-mono text-xs font-bold text-slate-600 dark:text-slate-300">
                            {answered}/{total}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => navigate(`/exam/${exam.id}`)}
                          className="touch-target inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#1F8A4C] px-4 py-2 font-heading text-xs font-extrabold text-white transition hover:bg-[#19743F]"
                        >
                          <span>استكمال</span>
                          <ArrowLeft className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )
                )}
              </div>
            </div>
          )}
        </section>
      )}

      <div className={`mx-auto max-w-6xl space-y-12 px-4 sm:px-6 ${isSubjectsOnly ? 'pt-6' : ''}`}>
        {/* Guest Banner on /subjects */}
        {isGuest && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/85 px-5 py-3.5 text-xs font-bold text-[#0D549B] sm:text-sm dark:border-sky-500/30 dark:bg-sky-950/40 dark:text-sky-200">
            <span>
              أنت تتصفح في <strong>وضع الزائر</strong> — اختر فرقتك الدراسية وشاهد المواد والامتحانات
              المتاحة بدون تسجيل. باقي المواد وحفظ الدرجات متاح مجاناً بعد تسجيل الدخول.
            </span>
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className="rounded-xl bg-[#0080FF] px-4 py-2 text-xs font-extrabold text-white transition hover:bg-[#0861C5]"
              >
                تسجيل الدخول
              </Link>
              <Link
                to="/register"
                className="rounded-xl border border-blue-300 bg-white px-3.5 py-2 text-xs font-extrabold text-[#0066CC] transition hover:bg-blue-50 dark:border-sky-500/40 dark:bg-slate-900 dark:text-sky-300 dark:hover:bg-slate-800"
              >
                إنشاء حساب
              </Link>
            </div>
          </div>
        )}

        {/* 2. Minimal Editorial Stat Cards Above Subjects (Students with completed exams only) */}
        {!isSubjectsOnly && currentUser?.role !== 'admin' && completedAttempts.length > 0 && (
          <section>
            <div className="grid grid-cols-1 gap-3.5 sm:max-w-xl sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-200/85 bg-white px-5 py-4 dark:border-slate-800 dark:bg-[#0F172A]/90">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  الاختبارات المكتملة
                </div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="font-heading text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                    {completedAttempts.length}
                  </span>
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {formatCompletedExamUnit(completedAttempts.length)}
                  </span>
                </div>
              </div>

              {avgPercent !== null && (
                <div className="rounded-2xl border border-slate-200/85 bg-white px-5 py-4 dark:border-slate-800 dark:bg-[#0F172A]/90">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    متوسط الدرجات
                  </div>
                  <div className="mt-1.5 font-heading text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                    {avgPercent}%
                  </div>
                  <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-[#0080FF] transition-all duration-300"
                      style={{ width: `${avgPercent}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* 3. Subject Folder Explorer (Guest picks Academic Year Folder first; Logged-in sees their Year) */}
        <section id="subjects-explorer" className="scroll-mt-24 space-y-6">
          {isGuest && guestSelectedYear === null ? (
            /* Guest Step 1: 4 Academic Year Folders */
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="font-heading text-2xl font-black text-slate-900 sm:text-3xl dark:text-white">
                    اختر مجلد فرقتك الدراسية
                  </h1>
                  <p className="mt-1 text-sm font-semibold text-slate-500 dark:text-slate-400">
                    افتح فرقتك لمشاهدة المواد والامتحانات المتاحة للمعاينة بدون تسجيل دخول
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
                {ACADEMIC_YEARS.map((yr) => {
                  const yearRootFolders = folders.filter(
                    (f) => !f.isArchived && !f.parentId && f.academicYearId === yr.id
                  );
                  const guestAllowedFolders = yearRootFolders.filter((f) => Boolean(f.allowGuest));
                  const guestAllowedExams = exams.filter((e) => {
                    if (!e.isPublished || !e.allowGuest) return false;
                    const fld = folders.find((f) => f.id === e.folderId);
                    return fld?.academicYearId === yr.id;
                  });
                  const yrTeaser = guestTeaser?.years[yr.id];
                  const totalSubjectsCount = Math.max(
                    yearRootFolders.length,
                    yrTeaser?.totalSubjects ?? 0
                  );
                  const totalExamsCount = Math.max(
                    guestAllowedExams.length,
                    yrTeaser?.totalExams ?? 0
                  );
                  const totalResourcesCount = yrTeaser?.totalResources ?? 0;
                  const lockedSubjectsCount = Math.max(
                    0,
                    totalSubjectsCount - guestAllowedFolders.length
                  );
                  const yTheme = YEAR_FOLDER_THEMES[yr.id] ?? YEAR_FOLDER_THEMES[1];

                  return (
                    <button
                      key={yr.id}
                      type="button"
                      onClick={() => setGuestSelectedYear(yr.id)}
                      className="group relative flex cursor-pointer flex-col pt-2.5 text-right focus:outline-none"
                    >
                      {/* Folder Tab */}
                      <div
                        aria-hidden="true"
                        className={`mr-5 h-3 w-24 rounded-t-xl ${yTheme.tab} opacity-85 transition-opacity group-hover:opacity-100`}
                      />

                      <div className="etqan-folder-card flex flex-1 flex-col overflow-hidden rounded-3xl rounded-tr-xl border border-slate-200/90 bg-white shadow-[0_10px_28px_-14px_rgba(14,51,93,0.12)] group-focus-visible:ring-2 group-focus-visible:ring-[#0080FF] dark:border-slate-800 dark:bg-[#0E1627] dark:shadow-[0_14px_34px_-16px_rgba(0,0,0,0.5)]">
                        {/* Year Banner */}
                        <div
                          className={`relative flex h-36 w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-bl ${yTheme.gradient} p-5 text-white`}
                        >
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 opacity-[0.12]"
                            style={{
                              backgroundImage:
                                'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.85) 1px, transparent 0)',
                              backgroundSize: '18px 18px',
                            }}
                          />
                          <div className="relative z-10 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/25 bg-white/15 shadow-lg backdrop-blur-md transition-transform duration-300 group-hover:-translate-y-1 group-hover:scale-105">
                            <GraduationCap className="h-7 w-7 text-white" />
                          </div>
                          <span className="relative z-10 mt-2.5 rounded-full bg-white/15 px-3 py-0.5 font-mono text-xs font-black text-white backdrop-blur-xs">
                            YEAR {yr.id}
                          </span>
                        </div>

                        {/* Year Details */}
                        <div className="flex flex-1 flex-col justify-between p-5">
                          <div>
                            <h2 className="font-heading text-lg font-black text-slate-900 transition-colors group-hover:text-[#0080FF] dark:text-white dark:group-hover:text-sky-400">
                              {yr.nameAr}
                            </h2>
                            <p className="mt-1 text-xs font-bold text-slate-500 dark:text-slate-400">
                              {totalSubjectsCount === 0
                                ? 'قريباً — جاري تجهيز محتوى الفرقة'
                                : [
                                    `${totalSubjectsCount} مادة دراسية`,
                                    totalExamsCount > 0 ? `${totalExamsCount} اختبار` : null,
                                    totalResourcesCount > 0 ? `${totalResourcesCount} محاضرة وملف` : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                            </p>
                          </div>

                          <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800/90">
                            {guestAllowedFolders.length > 0 ? (
                              <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                                <Globe className="h-3 w-3" />
                                <span>
                                  {guestAllowedFolders.length} مادة متاحة
                                  {lockedSubjectsCount > 0
                                    ? ` + ${lockedSubjectsCount} للمسجلين`
                                    : guestAllowedExams.length > 0
                                      ? ` · ${guestAllowedExams.length} اختبار`
                                      : ''}
                                </span>
                              </span>
                            ) : lockedSubjectsCount > 0 ? (
                              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1 text-[11px] font-extrabold text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                                <Lock className="h-3 w-3" />
                                <span>سجّل الدخول لفتح المحتوى</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                                <Lock className="h-3 w-3" />
                                <span>قريباً</span>
                              </span>
                            )}

                            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EAF4FF] text-[#0080FF] transition group-hover:-translate-x-1 group-hover:bg-[#0080FF] group-hover:text-white dark:bg-blue-950/60 dark:text-sky-400 dark:group-hover:bg-[#0080FF] dark:group-hover:text-white">
                              <ArrowLeft className="h-4 w-4" />
                            </span>
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            /* Logged-in Student/Admin Subjects OR Guest inside chosen Academic Year */
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  {isGuest && (
                    <button
                      type="button"
                      onClick={() => setGuestSelectedYear(null)}
                      className="touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/60 hover:text-[#0080FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                      <span>كل الفرق الدراسية</span>
                    </button>
                  )}
                  <span className="inline-flex items-center gap-2 rounded-2xl bg-[#EAF4FF] px-4 py-2 font-heading text-sm font-extrabold text-[#0080FF] dark:bg-blue-950/60 dark:text-[#83E2FF]">
                    <Home className="h-4 w-4" />
                    <span>مجلدات {yearShort}</span>
                  </span>
                  <span className="text-xs font-bold text-slate-400">
                    ({folderSummaries.length} مادة)
                  </span>
                </div>

                {isGuest ? (
                  /* Quick Year Switcher Pills for Guest */
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ACADEMIC_YEARS.map((y) => (
                      <button
                        key={y.id}
                        type="button"
                        onClick={() => setGuestSelectedYear(y.id)}
                        className={`cursor-pointer rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                          guestSelectedYear === y.id
                            ? 'bg-[#0080FF] text-white shadow-xs'
                            : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        {y.shortLabel}
                      </button>
                    ))}
                  </div>
                ) : (
                  currentUser?.role === 'admin' && (
                    <div className="flex items-center gap-2">
                      <select
                        value={adminYearFilter}
                        onChange={(e) => setAdminYearFilter(Number(e.target.value))}
                        className="touch-target rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-700 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        <option value={0}>كل الفرق</option>
                        {ACADEMIC_YEARS.map((y) => (
                          <option key={y.id} value={y.id}>
                            {y.shortLabel}
                          </option>
                        ))}
                      </select>
                    </div>
                  )
                )}
              </div>

              {/* Inviting Locked-Content Banner for Guests inside a Year */}
              {isGuest && guestSelectedYear !== null && (() => {
                const yrStats = guestTeaser?.years[guestSelectedYear];
                const lockedCount = folderSummaries.filter((item) => !item.folder.allowGuest).length;
                if (lockedCount === 0) return null;
                return (
                  <div className="flex flex-col items-start justify-between gap-3 rounded-3xl border border-amber-300/80 bg-gradient-to-l from-amber-50/90 via-white to-blue-50/70 p-4 shadow-xs sm:flex-row sm:items-center sm:px-5 dark:border-amber-500/35 dark:from-amber-950/35 dark:via-[#0F182B] dark:to-sky-950/25">
                    <div className="flex items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                        <Lock className="h-5 w-5" />
                      </span>
                      <div>
                        <p className="font-heading text-sm font-black text-slate-900 dark:text-white">
                          يوجد {lockedCount} مادة جاهزة للمذاكرة في {yearShort} للمسجلين فقط
                          {yrStats && (yrStats.totalResources > 0 || yrStats.totalExams > 0)
                            ? ` (${[
                                yrStats.totalResources > 0 ? `${yrStats.totalResources} محاضرة وملف` : null,
                                yrStats.totalExams > 0 ? `${yrStats.totalExams} اختبار` : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')})`
                            : ''}
                        </p>
                        <p className="mt-0.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                          أنشئ حساباً مجانياً في ثوانٍ لفتح كل المحاضرات والملخصات والامتحانات وحفظ درجاتك!
                        </p>
                      </div>
                    </div>
                    <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
                      <Link
                        to="/register"
                        className="touch-target flex flex-1 items-center justify-center rounded-xl bg-[#0080FF] px-4 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#0861C5] sm:flex-none"
                      >
                        إنشاء حساب مجاني
                      </Link>
                      <Link
                        to="/login"
                        className="touch-target flex flex-1 items-center justify-center rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-700 transition hover:bg-slate-50 sm:flex-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        تسجيل الدخول
                      </Link>
                    </div>
                  </div>
                );
              })()}

              {/* Refined Folder Cards Grid */}
              {folderSummaries.length === 0 ? (
                <div className="app-card rounded-3xl p-10 text-center text-sm font-bold text-slate-500 dark:text-slate-400">
                  قريباً — جاري تجهيز وإضافة مواد هذه الفرقة الدراسية.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {folderSummaries.map(({ folder, totalItems, guestExamsCount, progressPct }) => {
                    const Icon = FOLDER_ICONS[folder.icon] ?? BookOpen;
                    const theme = FOLDER_THEMES[folder.icon] ?? FOLDER_THEMES.code;
                    const targetUrl = `/subjects/${folder.id}`;
                    const itemCountLabel = formatArabicCount(totalItems);
                    const folderYear =
                      ACADEMIC_YEARS.find((y) => y.id === folder.academicYearId)?.shortLabel ??
                      yearShort;
                    const isLockedForGuest = isGuest && !folder.allowGuest;

                    const handleFolderOpen = () => {
                      if (isLockedForGuest) {
                        setLockedFolderPrompt(folder);
                        return;
                      }
                      navigate(targetUrl);
                    };

                    return (
                      <div
                        key={folder.id}
                        onClick={handleFolderOpen}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleFolderOpen();
                          }
                        }}
                        className={`group relative flex cursor-pointer flex-col pt-2.5 text-right focus:outline-none ${
                          isLockedForGuest ? 'opacity-90' : ''
                        }`}
                      >
                        {/* Subtle Top Folder Tab */}
                        <div
                          aria-hidden="true"
                          className={`mr-5 h-3 w-24 rounded-t-xl transition-colors duration-200 ${
                            isLockedForGuest
                              ? 'bg-slate-300/80 dark:bg-slate-700/80'
                              : folder.coverImageUrl
                                ? 'bg-slate-300/90 group-hover:bg-[#0080FF] dark:bg-slate-700 dark:group-hover:bg-sky-500'
                                : `${theme.tab} opacity-85 group-hover:opacity-100`
                          }`}
                        />

                        {/* Main Folder Card Shell */}
                        <div className="etqan-folder-card flex flex-1 flex-col overflow-hidden rounded-3xl rounded-tr-xl border border-slate-200/90 bg-white shadow-[0_10px_28px_-14px_rgba(14,51,93,0.12)] group-focus-visible:ring-2 group-focus-visible:ring-[#0080FF] dark:border-slate-800 dark:bg-[#0E1627] dark:shadow-[0_14px_34px_-16px_rgba(0,0,0,0.5)]">
                          {/* Balanced Cover Visual */}
                          <div className="relative h-44 w-full overflow-hidden bg-slate-100 dark:bg-slate-900">
                            {folder.coverImageUrl ? (
                              <div className={`h-full w-full ${isLockedForGuest ? 'grayscale-[30%]' : ''}`}>
                                <FolderCoverImage
                                  src={folder.coverImageUrl}
                                  alt={folder.title}
                                  fit={folder.coverFit ?? 'auto'}
                                />
                              </div>
                            ) : (
                              <div
                                className={`relative flex h-full w-full items-center justify-center bg-gradient-to-bl ${theme.gradient} ${
                                  isLockedForGuest ? 'opacity-80' : ''
                                }`}
                              >
                                <div
                                  aria-hidden="true"
                                  className="pointer-events-none absolute inset-0 opacity-[0.12]"
                                  style={{
                                    backgroundImage:
                                      'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.85) 1px, transparent 0)',
                                    backgroundSize: '18px 18px',
                                  }}
                                />
                                <div className="relative z-10 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/25 bg-white/15 text-white shadow-lg backdrop-blur-md transition-transform duration-300 group-hover:-translate-y-1 group-hover:scale-105">
                                  {isLockedForGuest ? (
                                    <Lock className="h-7 w-7" />
                                  ) : (
                                    <Icon className="h-7 w-7" />
                                  )}
                                </div>
                              </div>
                            )}

                            {/* Top-Right: Optional Subject Code Pill */}
                            {folder.code.trim() && (
                              <span
                                dir="ltr"
                                className="absolute top-3 right-3 z-20 rounded-lg border border-white/25 bg-slate-950/65 px-2.5 py-1 font-mono text-[11px] font-extrabold text-white"
                              >
                                {folder.code}
                              </span>
                            )}

                            {/* Top-Left: Guest Access Status OR Item Count Pill */}
                            {isGuest ? (
                              isLockedForGuest ? (
                                <span className="absolute top-3 left-3 z-20 inline-flex items-center gap-1 rounded-lg border border-white/20 bg-slate-950/75 px-2.5 py-1 text-[11px] font-extrabold text-amber-200">
                                  <Lock className="h-3 w-3" />
                                  <span>للمسجلين فقط</span>
                                </span>
                              ) : (
                                <span className="absolute top-3 left-3 z-20 inline-flex items-center gap-1 rounded-lg border border-emerald-300/40 bg-emerald-600/95 px-2.5 py-1 text-[11px] font-extrabold text-white shadow-xs">
                                  <Globe className="h-3 w-3" />
                                  <span>متاح للزوار</span>
                                </span>
                              )
                            ) : (
                              <span className="absolute top-3 left-3 z-20 inline-flex items-center gap-1 rounded-lg border border-white/20 bg-slate-950/60 px-2.5 py-1 text-[11px] font-bold text-white/95">
                                <FolderIcon className="h-3 w-3 text-[#FACC15]" />
                                <span>{itemCountLabel}</span>
                              </span>
                            )}
                          </div>

                          {/* Card Content */}
                          <div className="flex flex-1 flex-col justify-between p-5">
                            <div>
                              <h3 className="font-heading text-lg leading-snug font-black text-slate-900 transition-colors group-hover:text-[#0080FF] dark:text-white dark:group-hover:text-sky-400">
                                {folder.title}
                              </h3>
                              {folder.description && (
                                <p className="mt-1.5 line-clamp-2 min-h-[2.5rem] text-[13px] leading-relaxed font-medium text-slate-500 dark:text-slate-400">
                                  {folder.description}
                                </p>
                              )}
                            </div>

                            {/* Bottom Bar: Locked Sign-In Hint vs Progress/Open */}
                            {isLockedForGuest ? (
                              <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800/90">
                                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-500 dark:text-slate-400">
                                  <Lock className="h-3.5 w-3.5 text-amber-500" />
                                  <span>سجّل دخولك لمشاهدة المادة</span>
                                </span>
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-blue-50 px-3 py-1.5 text-[11px] font-extrabold text-[#0080FF] transition group-hover:bg-[#0080FF] group-hover:text-white dark:bg-sky-500/15 dark:text-sky-300">
                                  تسجيل
                                </span>
                              </div>
                            ) : isGuest ? (
                              <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800/90">
                                <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                                  {guestExamsCount > 0
                                    ? `${guestExamsCount} اختبار متاح للتجربة`
                                    : itemCountLabel}
                                </div>
                                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EAF4FF] text-[#0080FF] transition group-hover:-translate-x-1 group-hover:bg-[#0080FF] group-hover:text-white dark:bg-blue-950/60 dark:text-sky-400 dark:group-hover:bg-[#0080FF] dark:group-hover:text-white">
                                  <ArrowLeft className="h-4 w-4" />
                                </span>
                              </div>
                            ) : (
                              <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-3.5 dark:border-slate-800/90">
                                <div className="flex-1">
                                  <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                    <span>إنجاز الامتحانات {progressPct}%</span>
                                    <span>{folderYear}</span>
                                  </div>
                                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                    <div
                                      className="h-full rounded-full bg-[#0080FF] transition-all duration-300"
                                      style={{ width: `${progressPct}%` }}
                                    />
                                  </div>
                                </div>

                                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EAF4FF] text-[#0080FF] transition group-hover:-translate-x-1 group-hover:bg-[#0080FF] group-hover:text-white dark:bg-blue-950/60 dark:text-sky-400 dark:group-hover:bg-[#0080FF] dark:group-hover:text-white">
                                  <ArrowLeft className="h-4 w-4" />
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>

        {/* Guest Locked Folder Sign-In Modal */}
        {lockedFolderPrompt &&
          typeof document !== 'undefined' &&
          (
            <ModalLayer onDismiss={() => setLockedFolderPrompt(null)}
              dir="rtl"
              onClick={() => setLockedFolderPrompt(null)}
              className="qmap-backdrop z-[75] flex items-center justify-center bg-slate-950/65 p-3 sm:p-4 backdrop-blur-[3px]"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="ticket-modal-panel relative w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-2xl dark:border-slate-700 dark:bg-[#0D1526]"
              >
                <button
                  type="button"
                  onClick={() => setLockedFolderPrompt(null)}
                  aria-label="إغلاق"
                  className="absolute top-4 left-4 flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>

                <div data-scroll-lock-allow className="modal-scroll py-1">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
                    <Lock className="h-7 w-7" />
                  </div>

                  <h3 className="mt-4 font-heading text-lg font-black text-slate-900 dark:text-white">
                    مادة «{lockedFolderPrompt.title}» للمسجلين فقط
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed font-semibold text-slate-500 dark:text-slate-400">
                    سجّل دخولك أو أنشئ حساباً مجاناً على إتقان لفتح جميع مواد فرقتك وحل
                    الامتحانات وحفظ درجاتك ومراجعتها في أي وقت.
                  </p>
                </div>

                <div className="modal-actions mt-4 flex flex-col gap-2.5 sm:flex-row">
                  <Link
                    to="/login"
                    onClick={() => setLockedFolderPrompt(null)}
                    className="touch-target flex flex-1 items-center justify-center rounded-xl bg-[#0080FF] px-4 py-2.5 font-heading text-xs font-extrabold text-white shadow-sm transition hover:bg-[#0861C5]"
                  >
                    تسجيل الدخول
                  </Link>
                  <Link
                    to="/register"
                    onClick={() => setLockedFolderPrompt(null)}
                    className="touch-target flex flex-1 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 font-heading text-xs font-extrabold text-slate-800 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                  >
                    إنشاء حساب جديد
                  </Link>
                </div>
              </div>
            </ModalLayer>
          )}

        {/* 4. Illustrated Bento Steps Section (Dashboard Mode Only) */}
        {!isSubjectsOnly && (
        <section className="space-y-6 pt-2">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-heading text-2xl font-black text-slate-900 sm:text-3xl dark:text-white">
                رحلتك في <span className="text-[#0080FF]">إتقان</span> خطوة بخطوة
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                كل الأدوات اللي محتاجها عشان تذاكر بذكاء وتضمن درجات أعمال السنة والفاينال:
              </p>
            </div>
            <Link
              to="/welcome"
              className="text-xs font-extrabold text-[#0080FF] hover:underline dark:text-[#83E2FF]"
            >
              عرض الصفحة التعريفية الكاملة ←
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-6">
            <div className="flex min-h-[210px] flex-col justify-between overflow-hidden rounded-2xl bg-[#CBEFD0] text-slate-900 sm:flex-row md:col-span-2 dark:bg-[#14532D] dark:text-white">
              <div className="flex flex-1 flex-col justify-between p-5">
                <span className="font-heading text-3xl font-black">1</span>
                <div className="mt-4">
                  <h3 className="font-heading text-base font-extrabold">امتحانات ومصادر</h3>
                  <p className="mt-1 text-xs leading-relaxed opacity-90">
                    شوف الامتحانات المرتبة ولو متاح فيديوهات أو ملخصات PDF هتلاقيها جوا المادة.
                  </p>
                </div>
              </div>
              <div className="flex items-end justify-end sm:w-5/12">
                <BentoNotebooksArt />
              </div>
            </div>

            <div className="flex min-h-[210px] flex-col justify-between overflow-hidden rounded-2xl bg-[#4EE6DF] text-slate-950 sm:flex-row md:col-span-2 dark:bg-[#0E7490] dark:text-white">
              <div className="flex flex-1 flex-col justify-between p-5">
                <span className="font-heading text-3xl font-black">2</span>
                <div className="mt-4">
                  <h3 className="font-heading text-base font-extrabold">تصحيح تلقائي فوري</h3>
                  <p className="mt-1 text-xs leading-relaxed opacity-90">
                    اختيار وكود ومعادلات وتوصيل — تعرف الإجابة الصح وشرحها وقتها فوراً.
                  </p>
                </div>
              </div>
              <div className="flex items-end justify-end sm:w-5/12">
                <BentoStudentDeskArt />
              </div>
            </div>

            <div className="flex min-h-[210px] flex-col justify-between overflow-hidden rounded-2xl bg-[#D2F2DF] text-slate-900 sm:flex-row md:col-span-2 dark:bg-[#134E4A] dark:text-white">
              <div className="flex flex-1 flex-col justify-between p-5">
                <span className="font-heading text-3xl font-black">3</span>
                <div className="mt-4">
                  <h3 className="font-heading text-base font-extrabold">تصحيح ومميزات بالـ AI</h3>
                  <p className="mt-1 text-xs leading-relaxed opacity-90">
                    تصحيح الأسئلة المقالية بالذكاء الاصطناعي (AI) مع ترجمة فورية للأسئلة والشرح ودعم أدمن المنصة.
                  </p>
                </div>
              </div>
              <div className="flex items-end justify-end sm:w-5/12">
                <BentoDiscussionCapArt />
              </div>
            </div>
          </div>
        </section>
        )}

        {/* 5. Actionable Quick-Launch Watermark Banner */}
        {!isSubjectsOnly && (
          <HeroIllustrationScene variant="watermark">
            <div className="mx-auto flex max-w-3xl flex-col items-center space-y-5 text-center">
              <div className="inline-flex flex-wrap items-center justify-center gap-2">
                <span className="rounded-full bg-white/85 px-3.5 py-1 text-xs font-extrabold text-[#0080FF] shadow-xs dark:bg-slate-900/80 dark:text-[#48CFFF]">
                  تصحيح تلقائي فوري
                </span>
                <span className="rounded-full bg-white/85 px-3.5 py-1 text-xs font-extrabold text-emerald-700 shadow-xs dark:bg-slate-900/80 dark:text-[#4BF7A1]">
                  ترجمة للأسئلة والشرح
                </span>
                <span className="rounded-full bg-white/85 px-3.5 py-1 text-xs font-extrabold text-amber-700 shadow-xs dark:bg-slate-900/80 dark:text-amber-300">
                  دعم بالـ AI للمقالي
                </span>
              </div>

              <h2 className="font-heading text-2xl leading-tight font-black text-slate-900 sm:text-3xl dark:text-white">
                مستعد تختبر مستواك وتقفّل الامتحان الجاي؟
              </h2>

              <p className="max-w-xl text-sm leading-relaxed font-medium text-slate-700 sm:text-base dark:text-slate-200">
                تصفح كل مواد فرقتك واختار امتحان جديد، أو ارجع راجع نتائجك السابقة وشرح كل سؤال
                عشان تضمن أعلى درجة.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <Link
                  to="/subjects"
                  className="touch-target inline-flex items-center gap-2 rounded-2xl bg-[#0080FF] px-7 py-3.5 font-heading text-sm font-extrabold text-white shadow-lg shadow-blue-600/25 transition hover:-translate-y-0.5 hover:bg-[#0861C5]"
                >
                  <span>تصفح المواد والامتحانات</span>
                  <ArrowLeft className="h-4 w-4" />
                </Link>
                <Link
                  to="/results"
                  className="touch-target inline-flex items-center gap-2 rounded-2xl border-2 border-[#0E335D]/20 bg-white/90 px-6 py-3 font-heading text-sm font-extrabold text-[#0E335D] backdrop-blur-xs transition hover:-translate-y-0.5 hover:bg-white dark:border-white/20 dark:bg-slate-900/80 dark:text-white dark:hover:bg-slate-900"
                >
                  <span>مراجعة نتائجي السابقة</span>
                </Link>
              </div>
            </div>
          </HeroIllustrationScene>
        )}
      </div>
    </div>
  );
};
