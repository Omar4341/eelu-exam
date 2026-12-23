import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Code2,
  Database,
  Layers,
  MessageSquare,
  Network,
  Sigma,
  Star,
  Trophy,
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

export const DashboardPage: React.FC = () => {
  const {
    currentUser,
    folders,
    resources,
    exams,
    attempts,
    tickets,
    searchQuery,
    toggleFavoriteFolder,
  } = useApp();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<'all' | 'new' | 'favorites'>('all');
  const [cardTheme, setCardTheme] = useState<'clean' | 'vivid'>('clean');

  const firstName = currentUser?.fullName.split(' ')[0] ?? 'طالبنا';
  const yearShort =
    ACADEMIC_YEARS.find((y) => y.id === currentUser?.academicYearId)?.shortLabel ?? 'الفرقة 2';

  const myAttempts = useMemo(
    () => attempts.filter((a) => a.userId === currentUser?.userId),
    [attempts, currentUser]
  );

  const activeAttempt = useMemo(
    () => myAttempts.find((a) => a.status === 'in_progress'),
    [myAttempts]
  );
  const activeExam = activeAttempt ? exams.find((e) => e.id === activeAttempt.examId) : null;
  const activeAnsweredCount = activeAttempt ? Object.keys(activeAttempt.answers).length : 0;
  const activeTotalCount = activeAttempt ? activeAttempt.questionOrder.length : 0;
  const activePercent =
    activeTotalCount > 0 ? Math.round((activeAnsweredCount / activeTotalCount) * 100) : 0;

  const completedAttempts = myAttempts.filter(
    (a) => a.status === 'graded' || a.status === 'submitted'
  );
  const gradedAttempts = myAttempts.filter((a) => a.score !== null && a.maxScore > 0);
  const avgPercent =
    gradedAttempts.length > 0
      ? Math.round(
          (gradedAttempts.reduce((acc, a) => acc + (a.score ?? 0) / a.maxScore, 0) /
            gradedAttempts.length) *
            100
        )
      : 88;

  const repliedTicketsCount = tickets.filter(
    (t) => t.userId === currentUser?.userId && t.status === 'replied'
  ).length;

  const visibleFolders = useMemo(() => {
    return folders
      .filter(
        (f) =>
          !f.isArchived &&
          (currentUser?.role === 'admin' || f.academicYearId === currentUser?.academicYearId)
      )
      .filter((f) => {
        if (filter === 'new') return Boolean(f.hasNewExams);
        if (filter === 'favorites') return Boolean(f.isFavorite);
        return true;
      })
      .filter((f) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.trim().toLowerCase();
        return (
          f.title.toLowerCase().includes(q) ||
          f.code.toLowerCase().includes(q) ||
          f.description.toLowerCase().includes(q)
        );
      });
  }, [folders, currentUser, filter, searchQuery]);

  return (
    <div className="space-y-12">
      {/* 1. Bassthalk Sky Hero + Subtle Background Vector Doodles + Active Exam Resume */}
      <section className="hero-sky-bg relative -mt-4 overflow-hidden pb-10 pt-10 sm:pt-14">
        {/* Background Geometric & Academic SVG Shapes (5-12% opacity) */}
        <svg
          viewBox="0 0 1200 320"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.14] dark:opacity-[0.09]"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="170" cy="95" r="46" stroke="#0080FF" strokeWidth="2.5" />
          <rect
            x="195"
            y="205"
            width="56"
            height="42"
            rx="10"
            transform="rotate(-10 195 205)"
            stroke="#0080FF"
            strokeWidth="2.5"
          />
          {/* Floating Graduation Cap silhouette on right */}
          <g transform="translate(940, 72) rotate(10)">
            <polygon points="56,0 112,24 56,48 0,24" stroke="#0080FF" strokeWidth="2.5" />
            <path d="M24 34 V56 C24 66 88 66 88 56 V34" stroke="#0080FF" strokeWidth="2.5" />
            <path d="M106 24 V58" stroke="#48B856" strokeWidth="2.5" />
          </g>
          <path
            d="M915 225 C955 198, 985 250, 1030 220"
            stroke="#0080FF"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>

        <div className="relative z-10 mx-auto max-w-4xl px-4 text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-blue-200/80 bg-white/90 px-4 py-1.5 text-xs font-extrabold text-[#0D549B] shadow-xs dark:border-slate-700 dark:bg-slate-900/80 dark:text-[#83E2FF]">
            <span className="h-2 w-2 rounded-full bg-[#4BF7A1]" />
            <span>أهلاً يا {firstName} • {yearShort}</span>
          </div>

          <h1 className="font-heading text-4xl leading-[1.3] font-black text-slate-900 sm:text-5xl lg:text-6xl dark:text-white">
            <span className="block">مرحباً بك في</span>
            <span className="relative mt-1 inline-block">
              <span
                dir="ltr"
                className="bg-gradient-to-l from-[#0080FF] via-[#0D549B] to-[#0080FF] bg-clip-text font-black tracking-wide text-transparent dark:from-[#FACC15] dark:via-[#FDE047] dark:to-[#F59E0B]"
              >
                EELU EXAMS
              </span>
              <HeroCurvedUnderline className="-mt-1" />
            </span>
          </h1>

          <p className="mx-auto mt-3 max-w-2xl font-heading text-lg leading-relaxed font-extrabold text-[#0D549B] sm:text-2xl dark:text-[#93C5FD]">
            تجميع شامل{' '}
            <span className="text-[#0080FF] dark:text-[#FACC15]">للامتحانات السابقة</span>{' '}
            والكويزات والاسايمنتات الحالية
          </p>

          {activeAttempt && activeExam ? (
            <div className="mx-auto mt-4 max-w-xl">
              <p className="text-sm leading-relaxed font-medium text-slate-600 sm:text-base dark:text-slate-300">
                عندك اختبار مفتوح في{' '}
                <span className="font-extrabold text-slate-900 dark:text-white">
                  {activeExam.title}
                </span>{' '}
                — أجبت على {activeAnsweredCount} من {activeTotalCount} أسئلة، وكل إجاباتك محفوظة
                تلقائياً.
              </p>

              {/* Progress Pill */}
              <div className="mx-auto mt-5 flex max-w-md items-center justify-between gap-4 rounded-full border border-blue-100 bg-white px-5 py-3 shadow-md shadow-blue-900/5 dark:border-slate-700 dark:bg-slate-900">
                <span className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                  محفوظ تلقائياً
                </span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                  <div
                    className="h-full rounded-full bg-[#0080FF] transition-all duration-300"
                    style={{ width: `${Math.max(activePercent, 10)}%` }}
                  />
                </div>
                <span className="font-mono text-xs font-extrabold text-slate-700 dark:text-slate-200">
                  {activeAnsweredCount} / {activeTotalCount}
                </span>
              </div>

              <button
                type="button"
                onClick={() => navigate(`/exam/${activeExam.id}`)}
                className="touch-target mt-5 inline-flex items-center gap-2 rounded-full bg-[#1F8A4C] px-8 py-3.5 font-heading text-sm font-extrabold text-white shadow-lg shadow-emerald-700/25 transition hover:scale-[1.02] hover:bg-[#19743F]"
              >
                <span>كمّل الاختبار الآن</span>
                <ArrowLeft className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <p className="mx-auto mt-3 max-w-lg text-sm font-medium text-slate-600 sm:text-base dark:text-slate-300">
              اختر أي مادة من موادك الدراسية بالأسفل لبدء المذاكرة أو خوض اختبار جديد — إجاباتك
              تُحفظ لحظياً حتى لو انقطع الإنترنت.
            </p>
          )}
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-14 px-4 sm:px-6">
        {/* 2. Three Bassthalk Bento KPI Cards (#0080FF, #B5ECFF, #CBEFD0) */}
        <section className="grid grid-cols-1 gap-5 sm:grid-cols-3">
          {/* Card 1: Electric Dodger Blue */}
          <Link
            to="/results"
            className="app-card-hover flex items-center justify-between rounded-2xl bg-[#0080FF] p-6 text-white shadow-md shadow-blue-500/20"
          >
            <div>
              <div className="font-heading text-4xl font-black">{avgPercent}%</div>
              <div className="mt-1 text-sm font-bold text-blue-50">متوسط درجاتك</div>
            </div>
            <div className="flex h-13 w-13 items-center justify-center rounded-2xl bg-white/20">
              <Trophy className="h-7 w-7 text-white" />
            </div>
          </Link>

          {/* Card 2: Bassthalk Sky Blue (#B5ECFF) */}
          <Link
            to="/results"
            className="app-card-hover flex items-center justify-between rounded-2xl bg-[#B5ECFF] p-6 text-slate-900 dark:bg-[#0861C5] dark:text-white"
          >
            <div>
              <div className="font-heading text-4xl font-black">{completedAttempts.length}</div>
              <div className="mt-1 text-sm font-bold opacity-85">اختبار مكتمل</div>
            </div>
            <div className="flex h-13 w-13 items-center justify-center rounded-2xl bg-[#0080FF]/15 text-[#0D549B] dark:bg-white/15 dark:text-white">
              <CheckCircle2 className="h-7 w-7" />
            </div>
          </Link>

          {/* Card 3: Bassthalk Pastel Mint (#CBEFD0) */}
          <Link
            to="/tickets"
            className="app-card-hover flex items-center justify-between rounded-2xl bg-[#CBEFD0] p-6 text-slate-900 dark:bg-[#14532D] dark:text-white"
          >
            <div>
              <div className="font-heading text-4xl font-black">{repliedTicketsCount}</div>
              <div className="mt-1 text-sm font-bold opacity-85">شكوى تم الرد عليها</div>
            </div>
            <div className="flex h-13 w-13 items-center justify-center rounded-2xl bg-emerald-700/15 text-emerald-800 dark:bg-white/15 dark:text-emerald-200">
              <MessageSquare className="h-7 w-7" />
            </div>
          </Link>
        </section>

        {/* 3. Student Subjects Grid (Toggleable between Clean White & Bassthalk Vivid Blue Cards) */}
        <section className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-heading text-2xl font-black text-slate-900 sm:text-3xl dark:text-white">
              موادك الدراسية
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              {[
                { id: 'all', label: 'الكل' },
                { id: 'new', label: 'فيها اختبارات جديدة' },
                { id: 'favorites', label: 'المفضلة' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id as typeof filter)}
                  className={`touch-target rounded-full px-4 py-1.5 text-xs font-extrabold transition sm:text-sm ${
                    filter === tab.id
                      ? 'bg-[#0080FF] text-white shadow-sm'
                      : 'bg-[#EEF5FD] text-slate-700 hover:bg-[#DCEBFC] dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}

              <button
                type="button"
                onClick={() => setCardTheme((t) => (t === 'clean' ? 'vivid' : 'clean'))}
                className="touch-target rounded-full border border-blue-200 bg-white px-3.5 py-1.5 text-xs font-bold text-[#0080FF] transition hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-[#83E2FF]"
              >
                {cardTheme === 'clean' ? 'عرض البطاقات الملونة' : 'عرض البطاقات الكلاسيكية'}
              </button>
            </div>
          </div>

          {visibleFolders.length === 0 ? (
            <div className="app-card rounded-3xl p-10 text-center text-sm text-slate-500">
              لا توجد مواد مطابقة للفلتر أو البحث الحالي.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {visibleFolders.map((folder) => {
                const Icon = FOLDER_ICONS[folder.icon] ?? BookOpen;
                const folderExams = exams.filter((e) => e.folderId === folder.id && e.isPublished);
                const folderPdfs = resources.filter(
                  (r) => r.folderId === folder.id && r.resourceType === 'pdf'
                );
                const completedInFolder = folderExams.filter((e) =>
                  myAttempts.some(
                    (a) => a.examId === e.id && (a.status === 'graded' || a.status === 'submitted')
                  )
                ).length;
                const progressPct =
                  folderExams.length > 0
                    ? Math.round((completedInFolder / folderExams.length) * 100)
                    : 0;

                if (cardTheme === 'vivid') {
                  return (
                    <div
                      key={folder.id}
                      className="group flex flex-col justify-between rounded-3xl bg-[#0694FF] p-6 text-white shadow-md transition duration-200 hover:-translate-y-1 hover:bg-[#0D549B]"
                    >
                      <div>
                        <div className="mb-4 flex h-28 flex-col items-center justify-center gap-2 rounded-2xl bg-white/20">
                          <Icon className="h-10 w-10 text-white transition group-hover:scale-110" />
                          <span className="font-heading text-xs font-extrabold">{folder.code}</span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-heading text-xl font-extrabold">{folder.title}</h3>
                          <span className="text-xs font-black text-[#4BF7A1]">{yearShort}</span>
                        </div>
                        <p className="mt-2 text-xs text-blue-50/90">
                          {folderExams.length} اختبارات • {folderPdfs.length} ملفات PDF • إنجاز{' '}
                          {progressPct}%
                        </p>
                      </div>
                      <Link
                        to={`/subjects/${folder.id}`}
                        className="touch-target mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-white py-2.5 font-heading text-sm font-extrabold text-[#0080FF] transition hover:bg-[#4BF7A1] hover:text-[#0E335D]"
                      >
                        <span>فتح المادة</span>
                        <ArrowLeft className="h-4 w-4" />
                      </Link>
                    </div>
                  );
                }

                return (
                  <div
                    key={folder.id}
                    className="app-card app-card-hover flex flex-col justify-between rounded-3xl p-6"
                  >
                    <div>
                      <div className="flex items-start justify-between">
                        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EAF4FF] text-[#0080FF] dark:bg-blue-950/60 dark:text-[#48CFFF]">
                          <Icon className="h-6 w-6" />
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleFavoriteFolder(folder.id)}
                            aria-label="إضافة للمفضلة"
                            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Star
                              className={`h-4 w-4 ${
                                folder.isFavorite ? 'fill-amber-400 text-amber-400' : ''
                              }`}
                            />
                          </button>
                          <span className="rounded-full bg-[#EAF4FF] px-3 py-1 text-xs font-extrabold text-[#0080FF] dark:bg-blue-950/60 dark:text-[#83E2FF]">
                            {yearShort}
                          </span>
                        </div>
                      </div>

                      <h3 className="mt-4 font-heading text-xl font-extrabold text-slate-900 dark:text-white">
                        {folder.title}
                      </h3>
                      <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                        {folderExams.length} اختبارات • {folderPdfs.length} ملفات PDF
                      </p>

                      <div className="mt-4">
                        <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
                          <span>تم إنجاز {progressPct}%</span>
                          <span className="text-slate-400">{folder.code}</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full bg-[#0080FF] transition-all duration-300"
                            style={{ width: `${Math.max(progressPct, 8)}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <Link
                      to={`/subjects/${folder.id}`}
                      className="touch-target mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#EAF4FF] py-2.5 font-heading text-sm font-extrabold text-[#0080FF] transition hover:bg-[#0080FF] hover:text-white dark:bg-blue-950/50 dark:text-[#83E2FF] dark:hover:bg-[#0080FF] dark:hover:text-white"
                    >
                      <span>فتح المادة</span>
                      <ArrowLeft className="h-4 w-4" />
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 4. Bassthalk Illustrated Bento Steps Section ("خطوات التفوق في المنصة") */}
        <section className="space-y-6 pt-2">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-heading text-2xl font-black text-slate-900 sm:text-3xl dark:text-white">
                رحلتك في <span className="text-[#0080FF]">EELU Exams</span> خطوة بخطوة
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
            {/* Illustrated Bento Card A: Pastel Mint Notebooks */}
            <div className="flex min-h-[210px] flex-col justify-between overflow-hidden rounded-2xl bg-[#CBEFD0] text-slate-900 sm:flex-row md:col-span-2 dark:bg-[#14532D] dark:text-white">
              <div className="flex flex-1 flex-col justify-between p-5">
                <span className="font-heading text-3xl font-black">1</span>
                <div className="mt-4">
                  <h3 className="font-heading text-base font-extrabold">ملخصات ومصادر</h3>
                  <p className="mt-1 text-xs leading-relaxed opacity-90">
                    ملفات PDF وفيديوهات مرتبة لكل محاضرة في مادتك.
                  </p>
                </div>
              </div>
              <div className="flex items-end justify-end sm:w-5/12">
                <BentoNotebooksArt />
              </div>
            </div>

            {/* Illustrated Bento Card B: Turquoise Student at Desk */}
            <div className="flex min-h-[210px] flex-col justify-between overflow-hidden rounded-2xl bg-[#4EE6DF] text-slate-950 sm:flex-row md:col-span-2 dark:bg-[#0E7490] dark:text-white">
              <div className="flex flex-1 flex-col justify-between p-5">
                <span className="font-heading text-3xl font-black">2</span>
                <div className="mt-4">
                  <h3 className="font-heading text-base font-extrabold">ذاكر واتمرّن</h3>
                  <p className="mt-1 text-xs leading-relaxed opacity-90">
                    امتحانات تفاعلية تدعم الكود والمعادلات والحفظ بدون نت.
                  </p>
                </div>
              </div>
              <div className="flex items-end justify-end sm:w-5/12">
                <BentoStudentDeskArt />
              </div>
            </div>

            {/* Illustrated Bento Card C: Seafoam Discussion & Cap */}
            <div className="flex min-h-[210px] flex-col justify-between overflow-hidden rounded-2xl bg-[#D2F2DF] text-slate-900 sm:flex-row md:col-span-2 dark:bg-[#134E4A] dark:text-white">
              <div className="flex flex-1 flex-col justify-between p-5">
                <span className="font-heading text-3xl font-black">3</span>
                <div className="mt-4">
                  <h3 className="font-heading text-base font-extrabold">راجع وتابع مع الدكتور</h3>
                  <p className="mt-1 text-xs leading-relaxed opacity-90">
                    شوف شرح كل إجابة وابعت أي استفسار أو مراجعة درجة.
                  </p>
                </div>
              </div>
              <div className="flex items-end justify-end sm:w-5/12">
                <BentoDiscussionCapArt />
              </div>
            </div>
          </div>
        </section>

        {/* 5. Bassthalk Subtle Watermark Banner Strip (Exact Match to User's 3rd Image) */}
        <HeroIllustrationScene variant="watermark" />
      </div>
    </div>
  );
};
