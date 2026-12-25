import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Code2,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  History,
  Layers,
  Megaphone,
  Network,
  RefreshCw,
  Search,
  Sigma,
  Trash2,
  Users,
  Zap,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ACADEMIC_YEARS } from '../../data/academicYears';
import type { AnnouncementType, Folder } from '../../types/domain';

const FOLDER_ICONS: Record<
  Folder['icon'],
  { icon: React.FC<{ className?: string }>; cls: string }
> = {
  code: {
    icon: Code2,
    cls: 'border-blue-200 bg-blue-50 text-[#0080FF] dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-sky-400',
  },
  database: {
    icon: Database,
    cls: 'border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400',
  },
  sigma: {
    icon: Sigma,
    cls: 'border-purple-200 bg-purple-50 text-purple-600 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-400',
  },
  book: {
    icon: BookOpen,
    cls: 'border-cyan-200 bg-cyan-50 text-cyan-600 dark:border-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-400',
  },
  network: {
    icon: Network,
    cls: 'border-indigo-200 bg-indigo-50 text-indigo-600 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-400',
  },
  layers: {
    icon: Layers,
    cls: 'border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-400',
  },
};

function isToday(iso: string): boolean {
  const d = new Date(iso);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('ar-EG', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function minutesSince(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
}

function getArabicInitials(name: string | undefined): string {
  if (!name) return 'ط';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2);
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`;
}

export const AdminOverviewTab: React.FC = () => {
  const {
    exams,
    folders,
    attempts,
    users,
    announcement,
    auditLogs,
    setAnnouncement,
    refreshAuditLogs,
    terminateAttempt,
  } = useApp();

  const [examSearch, setExamSearch] = useState('');
  const [liveStudentFilter, setLiveStudentFilter] = useState<string>('ALL');
  const [selectedLiveIds, setSelectedLiveIds] = useState<string[]>([]);
  const [resultsSearch, setResultsSearch] = useState('');
  const [resultsExamFilter, setResultsExamFilter] = useState<string>('ALL');
  const [resultsLimit, setResultsLimit] = useState<number>(25);

  // Platform Announcement Publisher State
  const [annType, setAnnType] = useState<AnnouncementType>(announcement?.type ?? 'info');
  const [annTitle, setAnnTitle] = useState(announcement?.title ?? '');
  const [annMessage, setAnnMessage] = useState(announcement?.message ?? '');
  const [annSaving, setAnnSaving] = useState(false);
  const [annStatus, setAnnStatus] = useState<{ ok: boolean; text: string } | null>(null);

  // Audit Log Filter State
  const [auditSearch, setAuditSearch] = useState('');
  const [auditRefreshing, setAuditRefreshing] = useState(false);

  useEffect(() => {
    if (announcement) {
      setAnnType(announcement.type);
      setAnnTitle(announcement.title);
      setAnnMessage(announcement.message);
    }
  }, [announcement?.updatedAt]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs
      .filter((entry) => {
        if (!q) return true;
        return (
          entry.actorName.toLowerCase().includes(q) ||
          entry.action.toLowerCase().includes(q) ||
          entry.summary.toLowerCase().includes(q) ||
          entry.targetType.toLowerCase().includes(q)
        );
      })
      .slice(0, 40);
  }, [auditLogs, auditSearch]);

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim()) return;
    setAnnSaving(true);
    setAnnStatus(null);
    const res = await setAnnouncement({
      title: annTitle.trim(),
      message: annMessage.trim(),
      type: annType,
      updatedAt: new Date().toISOString(),
    });
    setAnnSaving(false);
    setAnnStatus(
      res.ok
        ? { ok: true, text: 'تم نشر الإعلان لجميع المستخدمين وحفظه في قاعدة البيانات.' }
        : { ok: false, text: res.error ?? 'تعذر نشر الإعلان.' }
    );
  };

  const handleClearAnnouncement = async () => {
    setAnnSaving(true);
    setAnnStatus(null);
    const res = await setAnnouncement(null);
    setAnnSaving(false);
    if (res.ok) {
      setAnnTitle('');
      setAnnMessage('');
      setAnnStatus({ ok: true, text: 'تم إخفاء إعلان المنصة العلوي.' });
    } else {
      setAnnStatus({ ok: false, text: res.error ?? 'تعذر إخفاء الإعلان.' });
    }
  };

  const handleRefreshAudit = async () => {
    setAuditRefreshing(true);
    try {
      await refreshAuditLogs();
    } finally {
      setAuditRefreshing(false);
    }
  };

  const todayAttemptsCount = useMemo(
    () => attempts.filter((a) => isToday(a.startedAt)).length,
    [attempts]
  );

  const filteredExamAnalytics = useMemo(() => {
    const q = examSearch.trim().toLowerCase();
    return exams
      .filter((e) => !q || e.title.toLowerCase().includes(q))
      .map((exam) => {
        const folder = folders.find((f) => f.id === exam.folderId);
        const examAttempts = attempts.filter((a) => a.examId === exam.id);
        const completed = examAttempts.filter(
          (a) => a.status === 'graded' || a.status === 'submitted'
        );
        const inProgress = examAttempts.filter((a) => a.status === 'in_progress');
        const enteredToday = examAttempts.filter((a) => isToday(a.startedAt));
        const completionPct =
          examAttempts.length > 0
            ? Math.round((completed.length / examAttempts.length) * 100)
            : 0;
        const graded = completed.filter((a) => a.score !== null && a.maxScore > 0);
        const avgPct =
          graded.length > 0
            ? Math.round(
                graded.reduce((acc, a) => acc + ((a.score ?? 0) / a.maxScore) * 100, 0) /
                  graded.length
              )
            : null;
        const statusLabel =
          examAttempts.length === 0
            ? 'لم يبدأ بعد'
            : completionPct === 100
              ? 'مكتمل'
              : 'قيد الحل';

        return {
          exam,
          folder,
          entered: examAttempts.length,
          completed: completed.length,
          inProgress: inProgress.length,
          enteredToday: enteredToday.length,
          completionPct,
          avgPct,
          statusLabel,
        };
      });
  }, [exams, folders, attempts, examSearch]);

  const liveAttempts = useMemo(() => {
    return attempts
      .filter((a) => a.status === 'in_progress')
      .map((a) => {
        const student = users.find((u) => u.userId === a.userId);
        const exam = exams.find((e) => e.id === a.examId);
        const answered = Object.keys(a.answers).length;
        const total = Math.max(1, a.questionOrder.length);
        const idleMins = minutesSince(a.lastSyncedAt);
        const category =
          answered === 0
            ? 'no_answers'
            : answered / total >= 0.85
              ? 'almost_done'
              : idleMins >= 15
                ? 'stuck'
                : 'active';
        return { attempt: a, student, exam, answered, total, idleMins, category };
      });
  }, [attempts, users, exams]);

  const filteredLive = useMemo(() => {
    if (liveStudentFilter === 'ALL') return liveAttempts;
    return liveAttempts.filter((item) => item.attempt.userId === liveStudentFilter);
  }, [liveAttempts, liveStudentFilter]);

  const liveCounts = useMemo(
    () => ({
      active: liveAttempts.filter((x) => x.category === 'active').length,
      stuck: liveAttempts.filter((x) => x.category === 'stuck').length,
      noAnswers: liveAttempts.filter((x) => x.category === 'no_answers').length,
      almostDone: liveAttempts.filter((x) => x.category === 'almost_done').length,
    }),
    [liveAttempts]
  );

  const completedAttempts = useMemo(() => {
    const q = resultsSearch.trim().toLowerCase();
    return attempts
      .filter((a) => a.status === 'graded' || a.status === 'submitted' || a.status === 'terminated')
      .filter((a) => resultsExamFilter === 'ALL' || a.examId === resultsExamFilter)
      .map((a) => {
        const student = users.find((u) => u.userId === a.userId);
        const exam = exams.find((e) => e.id === a.examId);
        const pct =
          a.score !== null && a.maxScore > 0 ? Math.round((a.score / a.maxScore) * 100) : null;
        return { attempt: a, student, exam, pct };
      })
      .filter(({ student, exam }) => {
        if (!q) return true;
        return (
          (student?.fullName ?? '').toLowerCase().includes(q) ||
          (student?.email ?? '').toLowerCase().includes(q) ||
          (exam?.title ?? '').toLowerCase().includes(q)
        );
      })
      .slice(0, resultsLimit);
  }, [attempts, users, exams, resultsSearch, resultsExamFilter, resultsLimit]);

  const toggleSelectAllLive = () => {
    if (selectedLiveIds.length === filteredLive.length) {
      setSelectedLiveIds([]);
    } else {
      setSelectedLiveIds(filteredLive.map((x) => x.attempt.id));
    }
  };

  const handleBulkTerminate = () => {
    selectedLiveIds.forEach((id) => terminateAttempt(id));
    setSelectedLiveIds([]);
  };

  const exportCsv = (filename: string) => {
    const headers = [
      'اسم الطالب',
      'البريد الإلكتروني',
      'السنة الدراسية',
      'الاختبار',
      'الحالة',
      'الدرجة',
      'الدرجة الكلية',
      'النسبة %',
      'التاريخ',
    ];
    const rows = completedAttempts.map(({ attempt, student, exam, pct }) => {
      const yr = ACADEMIC_YEARS.find((y) => y.id === student?.academicYearId)?.nameAr ?? '—';
      return [
        student?.fullName ?? 'طالب',
        student?.email ?? '',
        yr,
        exam?.title ?? 'اختبار',
        attempt.status === 'graded'
          ? 'مكتمل'
          : attempt.status === 'submitted'
            ? 'بانتظار المقالي'
            : 'مُنهى',
        attempt.score ?? '',
        attempt.maxScore,
        pct !== null ? `${pct}%` : '',
        attempt.submittedAt ?? attempt.startedAt,
      ]
        .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
        .join(',');
    });
    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const ringRadius = 21;
  const ringCirc = 2 * Math.PI * ringRadius;

  return (
    <div className="space-y-7">
      {/* 1. Top Row: 4 Equal KPI Cards Only (No Overall Average Card, No "محتاج متابعة") */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex items-center justify-between rounded-2xl border border-blue-200/80 bg-blue-50/70 p-5 shadow-xs dark:border-blue-500/25 dark:bg-[#0D1E3B]">
          <div>
            <div className="font-heading text-3xl font-black text-slate-900 dark:text-white">
              {exams.length}
            </div>
            <div className="mt-1 text-xs font-bold text-[#0080FF] dark:text-sky-400">
              الاختبارات
            </div>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0080FF] text-white shadow-sm shadow-blue-500/25">
            <FileText className="h-5 w-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-5 shadow-xs dark:border-emerald-500/25 dark:bg-[#0B2223]">
          <div>
            <div className="font-heading text-3xl font-black text-slate-900 dark:text-white">
              {attempts.length}
            </div>
            <div className="mt-1 text-xs font-bold text-emerald-700 dark:text-emerald-400">
              المحاولات
            </div>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm shadow-emerald-600/25">
            <ClipboardCheck className="h-5 w-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-purple-200/80 bg-purple-50/70 p-5 shadow-xs dark:border-purple-500/25 dark:bg-[#191536]">
          <div>
            <div className="font-heading text-3xl font-black text-slate-900 dark:text-white">
              {todayAttemptsCount}
            </div>
            <div className="mt-1 text-xs font-bold text-purple-700 dark:text-purple-300">
              محاولات اليوم
            </div>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-purple-600 text-white shadow-sm shadow-purple-600/25">
            <Calendar className="h-5 w-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-cyan-200/80 bg-cyan-50/70 p-5 shadow-xs dark:border-cyan-500/25 dark:bg-[#0B2030]">
          <div>
            <div className="font-heading text-3xl font-black text-slate-900 dark:text-white">
              {users.length}
            </div>
            <div className="mt-1 text-xs font-bold text-cyan-700 dark:text-cyan-400">
              المستخدمون
            </div>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-cyan-600 text-white shadow-sm shadow-cyan-600/25">
            <Users className="h-5 w-5" />
          </div>
        </div>
      </div>

      {/* 2. Exam Analytics ("تحليل الامتحانات" — 2 cards per row on desktop, 1 on mobile) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-[#0080FF] dark:text-sky-400" />
            <h2 className="font-heading text-base font-black text-slate-900 dark:text-white">
              تحليل الامتحانات
            </h2>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={examSearch}
              onChange={(e) => setExamSearch(e.target.value)}
              placeholder="بحث عن امتحان..."
              className="touch-target w-full rounded-xl border border-slate-200 bg-white py-2 pr-9 pl-3 text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:border-[#0080FF] focus:outline-none dark:border-slate-800 dark:bg-[#0E1627] dark:text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredExamAnalytics.map(
            ({
              exam,
              folder,
              entered,
              completed,
              inProgress,
              enteredToday,
              completionPct,
              avgPct,
              statusLabel,
            }) => {
              const iconCfg = folder ? FOLDER_ICONS[folder.icon] : FOLDER_ICONS.code;
              const SubjectIcon = iconCfg.icon;
              const ringOffset = ringCirc * (1 - completionPct / 100);
              const ringStroke = completionPct === 100 ? '#10B981' : '#0080FF';

              return (
                <div
                  key={exam.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition hover:border-slate-300 dark:border-slate-800 dark:bg-[#0D1526] dark:hover:border-slate-700"
                >
                  {/* Card Top Header */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${iconCfg.cls}`}
                      >
                        <SubjectIcon className="h-4 w-4" />
                      </div>
                      <h3 className="truncate font-heading text-sm font-black text-slate-900 sm:text-[15px] dark:text-white">
                        {exam.title}
                      </h3>
                    </div>

                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${
                        exam.isPublished
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400'
                          : 'border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {exam.isPublished ? 'نشط' : 'مغلق'}
                    </span>
                  </div>

                  {/* Middle Metrics: Circular Completion Gauge + Exam Average */}
                  <div className="my-5 flex items-center justify-between gap-4 px-1">
                    <div className="flex items-center gap-3.5">
                      <div className="relative flex h-13 w-13 shrink-0 items-center justify-center">
                        <svg viewBox="0 0 52 52" className="h-full w-full -rotate-90">
                          <circle
                            cx="26"
                            cy="26"
                            r={ringRadius}
                            fill="none"
                            stroke="currentColor"
                            className="text-slate-200 dark:text-slate-800"
                            strokeWidth="4.5"
                          />
                          {completionPct > 0 && (
                            <circle
                              cx="26"
                              cy="26"
                              r={ringRadius}
                              fill="none"
                              stroke={ringStroke}
                              strokeWidth="4.5"
                              strokeLinecap="round"
                              strokeDasharray={ringCirc}
                              strokeDashoffset={ringOffset}
                            />
                          )}
                        </svg>
                        <span className="absolute font-mono text-[11px] font-black text-slate-800 dark:text-slate-100">
                          {completionPct}%
                        </span>
                      </div>

                      <div>
                        <div className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                          نسبة الإنهاء
                        </div>
                        <div
                          className={`mt-0.5 text-xs font-extrabold ${
                            completionPct === 100
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {statusLabel}
                        </div>
                      </div>
                    </div>

                    <div className="text-left">
                      <div className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                        متوسط الدرجات
                      </div>
                      <div
                        className={`mt-0.5 font-mono text-base font-black ${
                          avgPct === null
                            ? 'text-slate-400 dark:text-slate-500'
                            : avgPct >= 60
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-500 dark:text-rose-400'
                        }`}
                      >
                        {avgPct !== null ? `${avgPct}%` : '—'}
                      </div>
                    </div>
                  </div>

                  {/* Bottom 4-Column Stat Strip */}
                  <div className="grid grid-cols-4 gap-2 border-t border-slate-100 pt-3.5 text-center dark:border-slate-800/90">
                    <div>
                      <div className="font-mono text-sm font-black text-slate-900 dark:text-white">
                        {entered}
                      </div>
                      <div className="mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        دخل
                      </div>
                    </div>
                    <div>
                      <div className="font-mono text-sm font-black text-emerald-600 dark:text-emerald-400">
                        {completed}
                      </div>
                      <div className="mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        خلص
                      </div>
                    </div>
                    <div>
                      <div className="font-mono text-sm font-black text-amber-600 dark:text-amber-400">
                        {inProgress}
                      </div>
                      <div className="mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        لسه مكمل
                      </div>
                    </div>
                    <div>
                      <div className="font-mono text-sm font-black text-slate-900 dark:text-white">
                        {enteredToday}
                      </div>
                      <div className="mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        دخلوا اليوم
                      </div>
                    </div>
                  </div>
                </div>
              );
            }
          )}
        </div>
      </section>

      {/* 3. Live In-Progress Attempts ("اختبارات قيد التنفيذ") */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-[#0D1526]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <Clock className="h-4 w-4 text-[#0080FF] dark:text-sky-400" />
            <h2 className="font-heading text-sm font-black text-slate-900 sm:text-base dark:text-white">
              اختبارات قيد التنفيذ ({filteredLive.length})
            </h2>

            {/* Inline Compact Status Count Pills */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold">
              <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400">
                نشط {liveCounts.active}
              </span>
              <span className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-0.5 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                عالقين {liveCounts.stuck}
              </span>
              <span className="rounded-lg border border-slate-200 bg-slate-100 px-2 py-0.5 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                لا إجابات {liveCounts.noAnswers}
              </span>
              <span className="rounded-lg border border-slate-200 bg-slate-100 px-2 py-0.5 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                شبه منتهي {liveCounts.almostDone}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedLiveIds.length > 0 && (
              <button
                type="button"
                onClick={handleBulkTerminate}
                className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-extrabold text-white transition hover:bg-rose-700"
              >
                <Zap className="h-3.5 w-3.5" />
                إنهاء المحدد ({selectedLiveIds.length})
              </button>
            )}
            <button
              type="button"
              onClick={toggleSelectAllLive}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-[#131E33] dark:text-slate-200 dark:hover:bg-[#1A2844]"
            >
              {selectedLiveIds.length === filteredLive.length && filteredLive.length > 0
                ? 'إلغاء التحديد'
                : 'تحديد الكل'}
            </button>
            <select
              value={liveStudentFilter}
              onChange={(e) => setLiveStudentFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-[#131E33] dark:text-slate-200"
            >
              <option value="ALL">كل الطلاب</option>
              {users
                .filter((u) => u.role === 'student')
                .map((u) => (
                  <option key={u.userId} value={u.userId}>
                    {u.fullName}
                  </option>
                ))}
            </select>
          </div>
        </div>

        {filteredLive.length === 0 ? (
          <div className="p-8 text-center text-sm font-medium text-slate-500 dark:text-slate-400">
            لا توجد محاولات جارية حالياً.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-slate-500 dark:border-slate-800 dark:bg-[#111B2E] dark:text-slate-400">
                <tr>
                  <th className="w-10 p-3.5">
                    <input
                      type="checkbox"
                      checked={
                        selectedLiveIds.length === filteredLive.length && filteredLive.length > 0
                      }
                      onChange={toggleSelectAllLive}
                    />
                  </th>
                  <th className="p-3.5 font-bold">الطالب</th>
                  <th className="p-3.5 font-bold">الاختبار</th>
                  <th className="p-3.5 font-bold">التقدم</th>
                  <th className="p-3.5 font-bold">الحالة</th>
                  <th className="p-3.5 font-bold">آخر نشاط</th>
                  <th className="p-3.5 font-bold">إنهاء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredLive.map(({ attempt, student, exam, answered, total, idleMins }) => {
                  const yr =
                    ACADEMIC_YEARS.find((y) => y.id === student?.academicYearId)?.shortLabel ?? '—';
                  const pct = Math.round((answered / total) * 100);
                  return (
                    <tr
                      key={attempt.id}
                      className="transition hover:bg-slate-50/70 dark:hover:bg-[#121D32]"
                    >
                      <td className="p-3.5">
                        <input
                          type="checkbox"
                          checked={selectedLiveIds.includes(attempt.id)}
                          onChange={(e) =>
                            setSelectedLiveIds((prev) =>
                              e.target.checked
                                ? [...prev, attempt.id]
                                : prev.filter((id) => id !== attempt.id)
                            )
                          }
                        />
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-blue-200 bg-blue-50 text-[11px] font-black text-[#0080FF] dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-sky-300">
                            {getArabicInitials(student?.fullName)}
                          </span>
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-slate-900 dark:text-white">
                                {student?.fullName ?? 'طالب'}
                              </span>
                              <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                                {yr}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400">{student?.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="p-3.5 font-semibold text-slate-700 dark:text-slate-200">
                        {exam?.title ?? 'اختبار'}
                      </td>
                      <td className="p-3.5">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                            <div
                              className="h-full rounded-full bg-[#0080FF]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="font-mono text-[11px] font-bold text-slate-500 dark:text-slate-400">
                            {answered}/{total}
                          </span>
                        </div>
                      </td>
                      <td className="p-3.5">
                        {idleMins < 15 ? (
                          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-extrabold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400">
                            نشط الآن
                          </span>
                        ) : idleMins < 120 ? (
                          <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-extrabold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                            غير نشط {idleMins} دقيقة
                          </span>
                        ) : (
                          <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 font-extrabold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
                            متروك {idleMins} دقيقة
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 text-slate-500 dark:text-slate-400">
                        {formatDateTime(attempt.lastSyncedAt)}
                      </td>
                      <td className="p-3.5">
                        <button
                          type="button"
                          onClick={() => terminateAttempt(attempt.id)}
                          className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 font-extrabold text-rose-600 transition hover:bg-rose-600 hover:text-white dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white"
                        >
                          <Zap className="h-3.5 w-3.5" />
                          إنهاء
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 4. Completed Student Results ("نتائج الطلاب" + CSV / Excel Export) */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-[#0D1526]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-heading text-sm font-black text-slate-900 sm:text-base dark:text-white">
              نتائج الطلاب
            </h2>

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 right-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={resultsSearch}
                onChange={(e) => setResultsSearch(e.target.value)}
                placeholder="بحث بالطالب أو الاختبار..."
                className="w-48 rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-8 pl-3 text-xs font-semibold text-slate-900 focus:border-[#0080FF] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#131E33] dark:text-white"
              />
            </div>

            <select
              value={resultsExamFilter}
              onChange={(e) => setResultsExamFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-[#131E33] dark:text-slate-200"
            >
              <option value="ALL">كل الاختبارات</option>
              {exams.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title}
                </option>
              ))}
            </select>

            <select
              value={resultsLimit}
              onChange={(e) => setResultsLimit(Number(e.target.value))}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-[#131E33] dark:text-slate-200"
            >
              <option value={25}>25 صف</option>
              <option value={50}>50 صف</option>
              <option value={200}>الكل</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => exportCsv('etqan-results.csv')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-extrabold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-[#131E33] dark:text-slate-200 dark:hover:bg-[#1A2844]"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => exportCsv('etqan-grades-excel.csv')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-extrabold text-emerald-700 transition hover:bg-emerald-600 hover:text-white dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400 dark:hover:bg-emerald-600 dark:hover:text-white"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              تحميل درجات الطلاب Excel
            </button>
          </div>
        </div>

        {completedAttempts.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            لا توجد محاولات مكتملة بعد.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-slate-500 dark:border-slate-800 dark:bg-[#111B2E] dark:text-slate-400">
                <tr>
                  <th className="p-3.5 font-bold">اسم الطالب</th>
                  <th className="p-3.5 font-bold">الاختبار</th>
                  <th className="p-3.5 font-bold">الحالة</th>
                  <th className="p-3.5 font-bold">الدرجة</th>
                  <th className="p-3.5 font-bold">النسبة</th>
                  <th className="p-3.5 font-bold">التاريخ والوقت</th>
                  <th className="p-3.5 font-bold">عرض الإجابات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {completedAttempts.map(({ attempt, student, exam, pct }) => {
                  const yr =
                    ACADEMIC_YEARS.find((y) => y.id === student?.academicYearId)?.shortLabel ?? '—';
                  return (
                    <tr
                      key={attempt.id}
                      className="transition hover:bg-slate-50/70 dark:hover:bg-[#121D32]"
                    >
                      <td className="p-3.5">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-blue-200 bg-blue-50 text-[11px] font-black text-[#0080FF] dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-sky-300">
                            {getArabicInitials(student?.fullName)}
                          </span>
                          <span className="font-bold text-slate-900 dark:text-white">
                            {student?.fullName ?? 'طالب'}
                          </span>
                          <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                            {yr}
                          </span>
                        </div>
                      </td>
                      <td className="p-3.5 font-semibold text-slate-700 dark:text-slate-200">
                        {exam?.title ?? 'اختبار'}
                      </td>
                      <td className="p-3.5">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 font-extrabold ${
                            attempt.status === 'graded'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400'
                              : attempt.status === 'submitted'
                                ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300'
                                : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300'
                          }`}
                        >
                          {attempt.status === 'graded'
                            ? 'مكتمل'
                            : attempt.status === 'submitted'
                              ? 'بانتظار المقالي'
                              : 'مُنهى'}
                        </span>
                      </td>
                      <td className="p-3.5 font-mono font-extrabold text-slate-800 dark:text-slate-100">
                        {attempt.score !== null ? `${attempt.score} / ${attempt.maxScore}` : '—'}
                      </td>
                      <td className="p-3.5">
                        {pct !== null ? (
                          <span
                            className={`rounded-lg px-2 py-0.5 font-mono font-extrabold ${
                              pct >= 60
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                                : 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400'
                            }`}
                          >
                            {pct}%
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="p-3.5 text-slate-500 dark:text-slate-400">
                        {formatDateTime(attempt.submittedAt ?? attempt.startedAt)}
                      </td>
                      <td className="p-3.5">
                        <Link
                          to={`/results/${attempt.id}`}
                          className="inline-flex items-center gap-1 font-extrabold text-[#0080FF] hover:underline dark:text-sky-400"
                        >
                          <span>عرض الإجابات</span>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 5. Platform Top Announcement Manager (Saved in Postgres `platform_announcements` via aal2 Admin RPC) */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-[#0D1526]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-[#0080FF] dark:text-sky-400" />
            <h2 className="font-heading text-sm font-black text-slate-900 sm:text-base dark:text-white">
              إعلان المنصة العلوي
            </h2>
            {announcement && (
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-400">
                نشط حالياً
              </span>
            )}
          </div>
          {announcement && (
            <button
              type="button"
              disabled={annSaving}
              onClick={() => void handleClearAnnouncement()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-extrabold text-rose-700 transition hover:bg-rose-600 hover:text-white disabled:opacity-50 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white"
            >
              <Trash2 className="h-3.5 w-3.5" />
              إخفاء الإعلان الحالي
            </button>
          )}
        </div>

        <form onSubmit={(e) => void handlePublishAnnouncement(e)} className="space-y-4 p-5">
          {annStatus && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
                annStatus.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                  : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300'
              }`}
            >
              {annStatus.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{annStatus.text}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(
              [
                { id: 'info', label: 'تنويه هام', cls: 'border-blue-300 bg-blue-50 text-blue-800 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-sky-300' },
                { id: 'event', label: 'حدث بالمنصة', cls: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300' },
                { id: 'warning', label: 'تحذير', cls: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300' },
                { id: 'critical', label: 'تنبيه عاجل', cls: 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAnnType(opt.id)}
                className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                  annType === opt.id
                    ? `${opt.cls} ring-2 ring-[#0080FF]/40`
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-[#131E33] dark:text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                عنوان الإعلان *
              </label>
              <input
                type="text"
                required
                maxLength={200}
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="مثال: موعد اختبار منتصف الفصل غداً الساعة 8 مساءً"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-900 focus:border-[#0080FF] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#131E33] dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                تفاصيل إضافية (اختياري)
              </label>
              <input
                type="text"
                maxLength={1000}
                value={annMessage}
                onChange={(e) => setAnnMessage(e.target.value)}
                placeholder="تفاصيل قصيرة تظهر بجوار العنوان (تُخفى تلقائياً إن تُركت فارغة)"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-900 focus:border-[#0080FF] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#131E33] dark:text-white"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={annSaving || !annTitle.trim()}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#0080FF] px-5 py-2.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#0861C5] disabled:opacity-50"
            >
              <Megaphone className="h-3.5 w-3.5" />
              <span>{annSaving ? 'جاري النشر...' : 'نشر الإعلان الآن'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* 6. Server-Enforced Audit Logs (`public.audit_logs` — Verified Admin aal2 Read Only) */}
      <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-[#0D1526]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#0080FF] dark:text-sky-400" />
            <h2 className="font-heading text-sm font-black text-slate-900 sm:text-base dark:text-white">
              سجل التدقيق الإداري ({filteredAuditLogs.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 right-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="بحث في سجل التدقيق..."
                className="w-48 rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-8 pl-3 text-xs font-semibold text-slate-900 focus:border-[#0080FF] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#131E33] dark:text-white"
              />
            </div>

            <button
              type="button"
              disabled={auditRefreshing}
              onClick={() => void handleRefreshAudit()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-[#131E33] dark:text-slate-200"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${auditRefreshing ? 'animate-spin' : ''}`} />
              تحديث
            </button>
          </div>
        </div>

        {filteredAuditLogs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            لا توجد سجلات تدقيق مطابقة حالياً.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-slate-500 dark:border-slate-800 dark:bg-[#111B2E] dark:text-slate-400">
                <tr>
                  <th className="p-3.5 font-bold">الوقت</th>
                  <th className="p-3.5 font-bold">المنفّذ</th>
                  <th className="p-3.5 font-bold">الإجراء</th>
                  <th className="p-3.5 font-bold">التفاصيل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredAuditLogs.map((entry) => (
                  <tr
                    key={entry.id}
                    className="transition hover:bg-slate-50/70 dark:hover:bg-[#121D32]"
                  >
                    <td className="p-3.5 whitespace-nowrap text-slate-500 dark:text-slate-400">
                      {formatDateTime(entry.createdAt)}
                    </td>
                    <td className="p-3.5 font-bold text-slate-900 dark:text-white">
                      {entry.actorName}
                    </td>
                    <td className="p-3.5">
                      <span
                        dir="ltr"
                        className="inline-block rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-600 dark:border-slate-700 dark:bg-[#19263F] dark:text-slate-300"
                      >
                        {entry.action}
                      </span>
                    </td>
                    <td className="p-3.5 text-slate-700 dark:text-slate-200">
                      {entry.summary}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
