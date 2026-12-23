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

  const completedAttempts = myAttempts.filter((a) => a.status === 'graded' || a.status === 'submitted');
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
    <div className="space-y-8">
      {/* Hero Section (Matches Mockup) */}
      <section className="relative overflow-hidden rounded-3xl px-4 py-8 text-center sm:py-10">
        <h1 className="font-heading text-3xl font-extrabold leading-tight text-slate-900 sm:text-4xl dark:text-white">
          أهلاً يا {firstName}! جاهز
          <br />
          تتفوق في امتحاناتك؟
        </h1>

        {activeAttempt && activeExam ? (
          <div className="mx-auto mt-4 max-w-xl">
            <p className="text-sm text-slate-600 sm:text-base dark:text-slate-300">
              عندك اختبار مفتوح في{' '}
              <span className="font-semibold text-slate-900 dark:text-white">
                {activeExam.title}
              </span>{' '}
              — وقفت عند سؤال {activeAnsweredCount} من {activeTotalCount}، وكل إجاباتك محفوظة
              تلقائياً.
            </p>

            {/* Progress Pill */}
            <div className="app-card mx-auto mt-5 flex max-w-md items-center justify-between gap-4 rounded-full px-5 py-2.5">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                محفوظ تلقائياً
              </span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div
                  className="h-full rounded-full bg-[#1565C0] transition-all duration-300"
                  style={{ width: `${Math.max(activePercent, 8)}%` }}
                />
              </div>
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                {activeAnsweredCount} / {activeTotalCount}
              </span>
            </div>

            <button
              type="button"
              onClick={() => navigate(`/exam/${activeExam.id}`)}
              className="touch-target mt-4 inline-flex items-center gap-2 rounded-full bg-[#1F8A4C] px-7 py-3 font-heading text-sm font-bold text-white shadow-lg shadow-emerald-700/25 transition hover:bg-[#19743F]"
            >
              <span>كمّل الاختبار الآن</span>
              <ArrowLeft className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <p className="mx-auto mt-3 max-w-lg text-sm text-slate-600 sm:text-base dark:text-slate-300">
            اختر أي مادة من موادك الدراسية بالأسفل لبدء المذاكرة أو خوض اختبار جديد — إجاباتك
            تُحفظ لحظياً حتى لو انقطع الإنترنت.
          </p>
        )}
      </section>

      {/* 3 KPI Stat Cards (Exact Color & Visual Hierarchy from Mockup) */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {/* Card 1: Royal Blue Average Score */}
        <Link
          to="/results"
          className="app-card-hover flex items-center justify-between rounded-2xl bg-gradient-to-l from-[#1255B0] to-[#1E75E5] p-6 text-white shadow-lg shadow-blue-600/20"
        >
          <div>
            <div className="font-heading text-3xl font-extrabold">{avgPercent}%</div>
            <div className="mt-1 text-sm text-blue-100">متوسط درجاتك</div>
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15">
            <Trophy className="h-6 w-6 text-white" />
          </div>
        </Link>

        {/* Card 2: Soft Ice-Blue Completed Exams */}
        <Link
          to="/results"
          className="app-card-hover flex items-center justify-between rounded-2xl border border-sky-200/80 bg-[#DCF0FC] p-6 text-slate-900 dark:border-sky-800/50 dark:bg-sky-950/50 dark:text-white"
        >
          <div>
            <div className="font-heading text-3xl font-extrabold">{completedAttempts.length}</div>
            <div className="mt-1 text-sm text-slate-600 dark:text-slate-300">اختبار مكتمل</div>
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-700 dark:text-sky-300">
            <CheckCircle2 className="h-6 w-6" />
          </div>
        </Link>

        {/* Card 3: Soft Mint-Green Replied Tickets */}
        <Link
          to="/tickets"
          className="app-card-hover flex items-center justify-between rounded-2xl border border-emerald-200/80 bg-[#D7F5D8] p-6 text-slate-900 dark:border-emerald-800/50 dark:bg-emerald-950/50 dark:text-white"
        >
          <div>
            <div className="font-heading text-3xl font-extrabold">{repliedTicketsCount}</div>
            <div className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              شكوى تم الرد عليها
            </div>
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600/15 text-emerald-700 dark:text-emerald-300">
            <MessageSquare className="h-6 w-6" />
          </div>
        </Link>
      </section>

      {/* Subjects Section Header + Filter Pills */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-2xl font-extrabold text-slate-900 dark:text-white">
            موادك الدراسية
          </h2>

          <div className="flex items-center gap-2">
            {[
              { id: 'all', label: 'الكل' },
              { id: 'new', label: 'فيها اختبارات جديدة' },
              { id: 'favorites', label: 'المفضلة' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id as typeof filter)}
                className={`touch-target rounded-full px-4 py-1.5 text-xs font-semibold transition sm:text-sm ${
                  filter === tab.id
                    ? 'bg-[#1565C0] text-white shadow-sm'
                    : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Subjects Grid (3 Columns Desktop) */}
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

              return (
                <div
                  key={folder.id}
                  className="app-card app-card-hover flex flex-col justify-between rounded-3xl p-6"
                >
                  <div>
                    <div className="flex items-start justify-between">
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEF4FD] text-[#1565C0] dark:bg-blue-950/60 dark:text-blue-400">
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
                        <span className="rounded-full bg-[#EEF4FD] px-3 py-1 text-xs font-semibold text-[#1565C0] dark:bg-blue-950/60 dark:text-blue-300">
                          {yearShort}
                        </span>
                      </div>
                    </div>

                    <h3 className="mt-4 font-heading text-lg font-bold text-slate-900 dark:text-white">
                      {folder.title}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {folderExams.length} اختبارات • {folderPdfs.length} ملفات PDF
                    </p>

                    <div className="mt-4">
                      <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
                        <span>تم إنجاز {progressPct}%</span>
                        <span className="text-slate-400">{folder.code}</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-[#1565C0] transition-all duration-300"
                          style={{ width: `${Math.max(progressPct, 6)}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <Link
                    to={`/subjects/${folder.id}`}
                    className="touch-target mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#EEF4FD] py-2.5 text-sm font-bold text-[#1565C0] transition hover:bg-[#1565C0] hover:text-white dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-600 dark:hover:text-white"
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
    </div>
  );
};
