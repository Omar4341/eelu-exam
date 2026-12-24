import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Code2,
  Database,
  Folder as FolderIcon,
  Home,
  Layers,
  Network,
  Sigma,
  Star,
} from 'lucide-react';
import {
  BentoDiscussionCapArt,
  BentoNotebooksArt,
  BentoStudentDeskArt,
  HeroCurvedUnderline,
  HeroIllustrationScene,
} from '../components/BassthalkArt';
import { useApp } from '../context/AppContext';
import { ACADEMIC_YEARS } from '../data/seedData';
import type { Folder } from '../types/domain';

const FOLDER_ICONS: Record<Folder['icon'], React.FC<{ className?: string }>> = {
  code: Code2,
  database: Database,
  sigma: Sigma,
  book: BookOpen,
  network: Network,
  layers: Layers,
};

type ExplorerFilter = 'all' | 'favorites';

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
    toggleFavoriteFolder,
  } = useApp();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<ExplorerFilter>('all');
  const [showAllActive, setShowAllActive] = useState(false);
  const [guestYearFilter, setGuestYearFilter] = useState<number>(
    currentUser?.academicYearId ?? 2
  );

  const isSubjectsOnly = mode === 'subjects' || isGuest;
  const activeYearId = isGuest ? guestYearFilter : currentUser?.academicYearId ?? 2;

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
    return folders
      .filter(
        (f) =>
          !f.isArchived &&
          (currentUser?.role === 'admin' ||
            activeYearId === 0 ||
            f.academicYearId === activeYearId)
      )
      .map((folder) => {
        const folderExams = exams.filter((e) => e.folderId === folder.id && e.isPublished);
        const folderRes = resources.filter((r) => r.folderId === folder.id && !r.isArchived);
        const totalItems = folderExams.length + folderRes.length;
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
          progressPct,
        };
      })
      .filter((item) => {
        if (filter === 'favorites') return Boolean(item.folder.isFavorite);
        return true;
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
  }, [folders, exams, resources, myAttempts, currentUser, filter, searchQuery]);

  const filterButtons: Array<{
    id: ExplorerFilter;
    label: string;
    icon?: React.FC<{ className?: string }>;
  }> = [
    { id: 'all', label: 'كل المواد' },
    { id: 'favorites', label: 'المفضلة', icon: Star },
  ];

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
                  <span className="hero-enter-2 relative mt-1 inline-block">
                    <span dir="ltr" className="tracking-wide text-[#FACC15]">
                      EELU EXAMS
                    </span>
                    <HeroCurvedUnderline className="-mt-0.5 lg:mx-0" />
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
                    <span className="truncate">eelu-exams.edu.eg</span>
                    <span className="h-2 w-2 shrink-0 rounded-full bg-[#FACC15]" />
                  </div>

                  {/* Mascot Visual */}
                  <div className="relative z-10 my-5 flex justify-center">
                    <img
                      src="/eelu-logo.png?v=2"
                      alt="شعار EELU EXAMS"
                      className="hero-float-a h-32 w-auto object-contain drop-shadow-[0_14px_24px_rgba(0,0,0,0.35)] sm:h-36"
                    />
                  </div>

                  {/* Editorial Punchline + Real Data Micro Strip */}
                  <div className="relative z-10 text-center">
                    <div className="font-heading text-xl leading-tight font-black text-white">
                      جمعنالك كل حاجة
                      <span className="mt-0.5 block text-[#FACC15]">في حتة واحدة</span>
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-2 border-t border-white/15 pt-3.5 text-[11px]">
                      <div className="rounded-xl bg-white/10 px-2.5 py-1.5">
                        <div className="font-heading text-sm font-black text-white">
                          {folders.filter((f) => !f.isArchived).length}
                        </div>
                        <div className="text-blue-100/80">مادة دراسية</div>
                      </div>
                      <div className="rounded-xl bg-white/10 px-2.5 py-1.5">
                        <div className="font-heading text-sm font-black text-[#FACC15]">
                          {exams.filter((e) => e.isPublished).length}
                        </div>
                        <div className="text-blue-100/80">اختبار متاح</div>
                      </div>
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
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/80 px-5 py-3.5 text-sm font-bold text-[#0D549B] dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
            <span>
              أنت تتصفح المواد في <strong>وضع الزائر</strong> — يمكنك فتح أي مادة وتجربة الامتحانات، لكن درجاتك وإجاباتك لا تُحفظ وتُمسح تلقائياً بعد الخروج.
            </span>
            <Link
              to="/login"
              className="rounded-xl bg-[#0080FF] px-4 py-2 text-xs font-extrabold text-white transition hover:bg-[#0861C5]"
            >
              تسجيل الدخول لحفظ تقدمك
            </Link>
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

        {/* 3. Animated Subject Folder Explorer (Resource-Type Filters Live Inside Each Folder) */}
        <section id="subjects-explorer" className="scroll-mt-24 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center gap-2 rounded-2xl bg-[#EAF4FF] px-4 py-2 font-heading text-sm font-extrabold text-[#0080FF] dark:bg-blue-950/60 dark:text-[#83E2FF]">
                <Home className="h-4 w-4" />
                <span>مجلدات {yearShort}</span>
              </span>
              <span className="text-xs font-bold text-slate-400">
                ({folderSummaries.length} مادة)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(isGuest || currentUser?.role === 'admin') && (
                <select
                  value={guestYearFilter}
                  onChange={(e) => setGuestYearFilter(Number(e.target.value))}
                  className="touch-target rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-extrabold text-slate-700 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <option value={0}>كل الفرق</option>
                  {ACADEMIC_YEARS.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.shortLabel}
                    </option>
                  ))}
                </select>
              )}
              {filterButtons.map((btn) => {
                const Icon = btn.icon;
                const active = filter === btn.id;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => setFilter(btn.id)}
                    className={`touch-target inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-extrabold transition sm:text-sm ${
                      active
                        ? 'border-[#0E335D] bg-[#0E335D] text-white shadow-sm dark:border-[#0080FF] dark:bg-[#0080FF]'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                    }`}
                  >
                    {Icon && <Icon className="h-3.5 w-3.5" />}
                    <span>{btn.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3D Animated Folder Grid */}
          {folderSummaries.length === 0 ? (
            <div className="app-card rounded-3xl p-10 text-center text-sm text-slate-500">
              لا توجد مجلدات مواد في المفضلة حالياً.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {folderSummaries.map(({ folder, totalItems, progressPct }) => {
                const Icon = FOLDER_ICONS[folder.icon] ?? BookOpen;
                const targetUrl = `/subjects/${folder.id}`;
                const activeFilterCountLabel = formatArabicCount(totalItems);

                  return (
                    <div
                      key={folder.id}
                      onClick={() => navigate(targetUrl)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          navigate(targetUrl);
                        }
                      }}
                      className="eelu-folder-card app-card group relative cursor-pointer overflow-hidden rounded-3xl p-5 text-right focus:outline-none focus:ring-2 focus:ring-[#0080FF]"
                    >
                      {/* Top Row: Animated 3D Folder Icon (or Custom Cover Photo) + Favorite & Code */}
                      <div className="flex items-start justify-between gap-4">
                        {/* 3D Animated Folder Visual */}
                        <div className="relative h-20 w-24 shrink-0">
                          {/* Back Folder Tab */}
                          <div className="absolute top-0 right-0 h-4 w-11 rounded-t-lg bg-[#0D549B]" />
                          {/* Back Folder Body */}
                          <div className="absolute top-2.5 inset-x-0 bottom-0 rounded-2xl bg-[#0D549B] shadow-inner" />

                          {/* Peeking Sheet / Preview Paper inside folder (rises on hover!) */}
                          <div className="eelu-folder-sheet absolute top-3.5 right-2 left-2 h-11 rounded-xl border border-blue-100 bg-white shadow-xs dark:border-slate-600 dark:bg-slate-800">
                            <div className="mt-2 mx-2 h-1.5 w-10 rounded-full bg-[#4BF7A1]" />
                            <div className="mt-1.5 mx-2 h-1 w-14 rounded-full bg-slate-200 dark:bg-slate-600" />
                          </div>

                          {/* Front Folder Flap (tilts open on hover!) */}
                          <div className="eelu-folder-flap absolute top-6 inset-x-0 bottom-0 flex items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-[#0080FF] to-[#0694FF] text-white shadow-md">
                            {folder.coverImageUrl ? (
                              <img
                                src={folder.coverImageUrl}
                                alt={folder.title}
                                className="eelu-folder-cover h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <Icon className="h-6 w-6 text-white drop-shadow-xs" />
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Folder Title, Item Count & Favorite */}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="rounded-lg bg-[#EAF4FF] px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-[#0080FF] dark:bg-blue-950/60 dark:text-[#83E2FF]">
                              {folder.code}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleFavoriteFolder(folder.id);
                              }}
                              aria-label="إضافة للمفضلة"
                              className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Star
                                className={`h-4 w-4 ${
                                  folder.isFavorite ? 'fill-amber-400 text-amber-400' : ''
                                }`}
                              />
                            </button>
                          </div>

                          <h3 className="mt-2 truncate font-heading text-lg font-black text-slate-900 transition group-hover:text-[#0080FF] dark:text-white dark:group-hover:text-[#48CFFF]">
                            {folder.title}
                          </h3>

                          <div className="mt-1 flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400">
                            <FolderIcon className="h-3.5 w-3.5 text-[#0080FF]" />
                            <span>{activeFilterCountLabel}</span>
                          </div>
                        </div>
                      </div>

                      {/* Subtle Bottom Metadata & Progress */}
                      <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                        <div className="flex-1">
                          <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-slate-500">
                            <span>إنجاز الامتحانات {progressPct}%</span>
                            <span>{yearShort}</span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div
                              className="h-full rounded-full bg-[#0080FF] transition-all duration-300"
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        </div>

                        <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EAF4FF] text-[#0080FF] transition group-hover:-translate-x-1 group-hover:bg-[#0080FF] group-hover:text-white dark:bg-blue-950/60 dark:text-[#83E2FF]">
                          <ArrowLeft className="h-4 w-4" />
                        </span>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </section>

        {/* 4. Illustrated Bento Steps Section (Dashboard Mode Only) */}
        {!isSubjectsOnly && (
        <section className="space-y-6 pt-2">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-heading text-2xl font-black text-slate-900 sm:text-3xl dark:text-white">
                رحلتك في <span className="text-[#0080FF]">EELU EXAMS</span> خطوة بخطوة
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
