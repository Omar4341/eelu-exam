import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Search,
  Trophy,
  UserPlus,
  Users,
  XCircle,
  Zap,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ACADEMIC_YEARS } from '../../data/seedData';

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
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function minutesSince(iso: string): number {
  return Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
}

export const AdminOverviewTab: React.FC = () => {
  const { exams, attempts, users, terminateAttempt } = useApp();

  const [examSearch, setExamSearch] = useState('');
  const [liveStudentFilter, setLiveStudentFilter] = useState<string>('ALL');
  const [selectedLiveIds, setSelectedLiveIds] = useState<string[]>([]);
  const [resultsSearch, setResultsSearch] = useState('');
  const [resultsExamFilter, setResultsExamFilter] = useState<string>('ALL');
  const [resultsLimit, setResultsLimit] = useState<number>(25);

  const todayAttemptsCount = useMemo(
    () => attempts.filter((a) => isToday(a.startedAt)).length,
    [attempts]
  );

  const overallAvgPct = useMemo(() => {
    const graded = attempts.filter((a) => a.score !== null && a.maxScore > 0);
    if (graded.length === 0) return 0;
    const sum = graded.reduce((acc, a) => acc + ((a.score ?? 0) / a.maxScore) * 100, 0);
    return Math.round(sum / graded.length);
  }, [attempts]);

  const filteredExamAnalytics = useMemo(() => {
    const q = examSearch.trim().toLowerCase();
    return exams
      .filter((e) => !q || e.title.toLowerCase().includes(q))
      .map((exam) => {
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
            : 0;
        return {
          exam,
          entered: examAttempts.length,
          completed: completed.length,
          inProgress: inProgress.length,
          enteredToday: enteredToday.length,
          completionPct,
          avgPct,
        };
      });
  }, [exams, attempts, examSearch]);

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
    const headers = ['اسم الطالب', 'البريد الإلكتروني', 'السنة الدراسية', 'الاختبار', 'الحالة', 'الدرجة', 'الدرجة الكلية', 'النسبة %', 'التاريخ'];
    const rows = completedAttempts.map(({ attempt, student, exam, pct }) => {
      const yr = ACADEMIC_YEARS.find((y) => y.id === student?.academicYearId)?.nameAr ?? '—';
      return [
        student?.fullName ?? 'طالب',
        student?.email ?? '',
        yr,
        exam?.title ?? 'اختبار',
        attempt.status === 'graded' ? 'مكتمل' : attempt.status === 'submitted' ? 'بانتظار المقالي' : 'مُنهى',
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

  return (
    <div className="space-y-8">
      {/* 1. Five Vibrant Overview KPI Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <div className="kpi-stat-card flex items-center justify-between rounded-2xl bg-gradient-to-br from-[#0080FF] to-[#0861C5] p-5 text-white shadow-md shadow-blue-500/20">
          <div>
            <div className="text-xs font-bold text-blue-100">الاختبارات</div>
            <div className="mt-1 font-heading text-3xl font-black">{exams.length}</div>
          </div>
          <div className="kpi-stat-icon flex h-11 w-11 items-center justify-center rounded-xl bg-white/20">
            <FileText className="h-5 w-5" />
          </div>
        </div>

        <div className="kpi-stat-card flex items-center justify-between rounded-2xl bg-gradient-to-br from-[#10B981] to-[#059669] p-5 text-white shadow-md shadow-emerald-500/20">
          <div>
            <div className="text-xs font-bold text-emerald-100">المحاولات</div>
            <div className="mt-1 font-heading text-3xl font-black">{attempts.length}</div>
          </div>
          <div className="kpi-stat-icon flex h-11 w-11 items-center justify-center rounded-xl bg-white/20">
            <Users className="h-5 w-5" />
          </div>
        </div>

        <div className="kpi-stat-card flex items-center justify-between rounded-2xl bg-gradient-to-br from-[#F59E0B] to-[#EA580C] p-5 text-white shadow-md shadow-amber-500/20">
          <div>
            <div className="text-xs font-bold text-amber-100">متوسط الدرجات</div>
            <div className="mt-1 font-heading text-3xl font-black">{overallAvgPct}%</div>
          </div>
          <div className="kpi-stat-icon flex h-11 w-11 items-center justify-center rounded-xl bg-white/20">
            <Trophy className="h-5 w-5" />
          </div>
        </div>

        <div className="kpi-stat-card flex items-center justify-between rounded-2xl bg-gradient-to-br from-[#8B5CF6] to-[#6D28D9] p-5 text-white shadow-md shadow-purple-500/20">
          <div>
            <div className="text-xs font-bold text-purple-100">محاولات اليوم</div>
            <div className="mt-1 font-heading text-3xl font-black">{todayAttemptsCount}</div>
          </div>
          <div className="kpi-stat-icon flex h-11 w-11 items-center justify-center rounded-xl bg-white/20">
            <Calendar className="h-5 w-5" />
          </div>
        </div>

        <div className="kpi-stat-card col-span-2 flex items-center justify-between rounded-2xl bg-gradient-to-br from-[#0E335D] to-[#1D4ED8] p-5 text-white shadow-md shadow-blue-900/20 sm:col-span-1">
          <div>
            <div className="text-xs font-bold text-blue-100">المستخدمون</div>
            <div className="mt-1 font-heading text-3xl font-black">{users.length}</div>
          </div>
          <div className="kpi-stat-icon flex h-11 w-11 items-center justify-center rounded-xl bg-white/20">
            <Users className="h-5 w-5" />
          </div>
        </div>
      </div>

      {/* 2. Exam Analytics Grid ("تحليل الامتحانات") */}
      <section className="app-card space-y-5 rounded-3xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-[#0080FF]" />
            <h2 className="font-heading text-lg font-black text-slate-900 dark:text-white">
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
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-9 pl-3 text-xs font-bold focus:border-[#0080FF] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredExamAnalytics.map(
            ({ exam, entered, completed, inProgress, enteredToday, completionPct, avgPct }) => (
              <div
                key={exam.id}
                className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs transition hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900/70"
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="truncate font-heading text-sm font-black text-slate-900 dark:text-white">
                    {exam.title}
                  </h3>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                      exam.isPublished
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {exam.isPublished ? 'نشط' : 'مغلق'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="flex items-center justify-between rounded-xl bg-blue-50/80 px-3 py-2 dark:bg-blue-950/40">
                    <div>
                      <div className="text-[11px] font-bold text-[#0080FF]">دخل</div>
                      <div className="font-heading text-base font-black text-slate-900 dark:text-white">
                        {entered}
                      </div>
                    </div>
                    <Users className="h-4 w-4 text-[#0080FF]" />
                  </div>

                  <div className="flex items-center justify-between rounded-xl bg-emerald-50/80 px-3 py-2 dark:bg-emerald-950/40">
                    <div>
                      <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                        خلص
                      </div>
                      <div className="font-heading text-base font-black text-slate-900 dark:text-white">
                        {completed}
                      </div>
                    </div>
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  </div>

                  <div className="flex items-center justify-between rounded-xl bg-amber-50/80 px-3 py-2 dark:bg-amber-950/40">
                    <div>
                      <div className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
                        لسه مكمّل
                      </div>
                      <div className="font-heading text-base font-black text-slate-900 dark:text-white">
                        {inProgress}
                      </div>
                    </div>
                    <Clock className="h-4 w-4 text-amber-600" />
                  </div>

                  <div className="flex items-center justify-between rounded-xl bg-purple-50/80 px-3 py-2 dark:bg-purple-950/40">
                    <div>
                      <div className="text-[11px] font-bold text-purple-700 dark:text-purple-400">
                        دخلوا اليوم
                      </div>
                      <div className="font-heading text-base font-black text-slate-900 dark:text-white">
                        {enteredToday}
                      </div>
                    </div>
                    <UserPlus className="h-4 w-4 text-purple-600" />
                  </div>
                </div>

                <div className="mt-3.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                    <span>نسبة الإنهاء</span>
                    <span className="font-mono text-slate-800 dark:text-slate-200">
                      {completionPct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-[#0E335D] dark:bg-[#0080FF]"
                      style={{ width: `${completionPct}%` }}
                    />
                  </div>
                  <div className="text-[11px] font-extrabold text-[#0080FF] dark:text-[#48CFFF]">
                    متوسط الدرجات: {avgPct}%
                  </div>
                </div>
              </div>
            )
          )}
        </div>
      </section>

      {/* 3. Live In-Progress Attempts Monitor ("اختبارات قيد التنفيذ") */}
      <section className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="app-card flex items-center justify-between rounded-2xl border-r-4 border-r-emerald-500 p-4">
            <div>
              <div className="text-xs font-bold text-slate-500">نشط</div>
              <div className="font-heading text-2xl font-black text-slate-900 dark:text-white">
                {liveCounts.active}
              </div>
            </div>
            <Activity className="h-6 w-6 text-emerald-500" />
          </div>
          <div className="app-card flex items-center justify-between rounded-2xl border-r-4 border-r-amber-500 p-4">
            <div>
              <div className="text-xs font-bold text-slate-500">عالقين</div>
              <div className="font-heading text-2xl font-black text-slate-900 dark:text-white">
                {liveCounts.stuck}
              </div>
            </div>
            <AlertCircle className="h-6 w-6 text-amber-500" />
          </div>
          <div className="app-card flex items-center justify-between rounded-2xl border-r-4 border-r-rose-500 p-4">
            <div>
              <div className="text-xs font-bold text-slate-500">لا إجابات</div>
              <div className="font-heading text-2xl font-black text-slate-900 dark:text-white">
                {liveCounts.noAnswers}
              </div>
            </div>
            <XCircle className="h-6 w-6 text-rose-500" />
          </div>
          <div className="app-card flex items-center justify-between rounded-2xl border-r-4 border-r-[#0080FF] p-4">
            <div>
              <div className="text-xs font-bold text-slate-500">شبه منتهي</div>
              <div className="font-heading text-2xl font-black text-slate-900 dark:text-white">
                {liveCounts.almostDone}
              </div>
            </div>
            <CheckCircle2 className="h-6 w-6 text-[#0080FF]" />
          </div>
        </div>

        <div className="app-card overflow-hidden rounded-3xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-[#0080FF]" />
              <h2 className="font-heading text-base font-black text-slate-900 dark:text-white">
                اختبارات قيد التنفيذ ({filteredLive.length})
              </h2>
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
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                {selectedLiveIds.length === filteredLive.length && filteredLive.length > 0
                  ? 'إلغاء التحديد'
                  : 'تحديد الكل'}
              </button>
              <select
                value={liveStudentFilter}
                onChange={(e) => setLiveStudentFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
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
            <div className="p-8 text-center text-sm font-medium text-slate-500">
              لا توجد محاولات جارية حالياً.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                  <tr>
                    <th className="p-3.5">
                      <input
                        type="checkbox"
                        checked={
                          selectedLiveIds.length === filteredLive.length && filteredLive.length > 0
                        }
                        onChange={toggleSelectAllLive}
                      />
                    </th>
                    <th className="p-3.5 font-extrabold">الطالب</th>
                    <th className="p-3.5 font-extrabold">الاختبار</th>
                    <th className="p-3.5 font-extrabold">التقدم</th>
                    <th className="p-3.5 font-extrabold">الحالة</th>
                    <th className="p-3.5 font-extrabold">آخر نشاط</th>
                    <th className="p-3.5 font-extrabold">الإجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredLive.map(({ attempt, student, exam, answered, total, idleMins }) => {
                    const yr =
                      ACADEMIC_YEARS.find((y) => y.id === student?.academicYearId)?.shortLabel ??
                      '—';
                    const pct = Math.round((answered / total) * 100);
                    return (
                      <tr key={attempt.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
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
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900 dark:text-white">
                              {student?.fullName ?? 'طالب'}
                            </span>
                            <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                              {yr}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">{student?.email}</div>
                        </td>
                        <td className="p-3.5">
                          <span className="rounded-lg bg-blue-50 px-2.5 py-1 font-bold text-[#0080FF] dark:bg-blue-950/60 dark:text-blue-300">
                            {exam?.title ?? 'اختبار'}
                          </span>
                        </td>
                        <td className="p-3.5">
                          <div className="w-24 space-y-1">
                            <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                              <div
                                className="h-full rounded-full bg-[#0080FF]"
                                style={{ width: `${Math.max(pct, 5)}%` }}
                              />
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {answered}/{total}
                            </div>
                          </div>
                        </td>
                        <td className="p-3.5">
                          {idleMins < 15 ? (
                            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-extrabold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                              نشط الآن
                            </span>
                          ) : idleMins < 120 ? (
                            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-extrabold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                              غير نشط ({idleMins} دقيقة)
                            </span>
                          ) : (
                            <span className="rounded-full bg-rose-100 px-2.5 py-0.5 font-extrabold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                              متروك ({idleMins} دقيقة)
                            </span>
                          )}
                        </td>
                        <td className="p-3.5 text-slate-500">
                          {formatDateTime(attempt.lastSyncedAt)}
                        </td>
                        <td className="p-3.5">
                          <button
                            type="button"
                            onClick={() => terminateAttempt(attempt.id)}
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 font-extrabold text-rose-600 transition hover:bg-rose-600 hover:text-white dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300"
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
        </div>
      </section>

      {/* 4. Completed Student Results Table + CSV / Excel Export */}
      <section className="app-card overflow-hidden rounded-3xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={resultsSearch}
                onChange={(e) => setResultsSearch(e.target.value)}
                placeholder="بحث بالطالب أو الاختبار..."
                className="w-52 rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-9 pl-3 text-xs font-bold focus:border-[#0080FF] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <select
              value={resultsExamFilter}
              onChange={(e) => setResultsExamFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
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
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value={25}>25 صف</option>
              <option value={50}>50 صف</option>
              <option value={200}>الكل</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => exportCsv('eelu-results.csv')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => exportCsv('eelu-grades-excel.csv')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-extrabold text-emerald-700 transition hover:bg-emerald-600 hover:text-white dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              تحميل درجات الطلاب Excel
            </button>
          </div>
        </div>

        {completedAttempts.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">لا توجد محاولات مكتملة بعد.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="p-3.5 font-extrabold">اسم الطالب</th>
                  <th className="p-3.5 font-extrabold">الاختبار</th>
                  <th className="p-3.5 font-extrabold">الحالة</th>
                  <th className="p-3.5 font-extrabold">الدرجة</th>
                  <th className="p-3.5 font-extrabold">النسبة</th>
                  <th className="p-3.5 font-extrabold">التاريخ والوقت</th>
                  <th className="p-3.5 font-extrabold">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {completedAttempts.map(({ attempt, student, exam, pct }) => {
                  const yr =
                    ACADEMIC_YEARS.find((y) => y.id === student?.academicYearId)?.shortLabel ?? '—';
                  return (
                    <tr key={attempt.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="p-3.5">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {student?.fullName ?? 'طالب'}
                          </span>
                          <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                            {yr}
                          </span>
                        </div>
                      </td>
                      <td className="p-3.5">
                        <span className="rounded-lg bg-blue-50 px-2.5 py-1 font-bold text-[#0080FF] dark:bg-blue-950/60 dark:text-blue-300">
                          {exam?.title ?? 'اختبار'}
                        </span>
                      </td>
                      <td className="p-3.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-extrabold ${
                            attempt.status === 'graded'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : attempt.status === 'submitted'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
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
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            }`}
                          >
                            {pct}%
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="p-3.5 text-slate-500">
                        {formatDateTime(attempt.submittedAt ?? attempt.startedAt)}
                      </td>
                      <td className="p-3.5">
                        <Link
                          to={`/results/${attempt.id}`}
                          className="inline-flex items-center gap-1 font-extrabold text-[#0080FF] hover:underline dark:text-[#48CFFF]"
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
    </div>
  );
};
