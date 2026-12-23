import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  BarChart3,
  Crown,
  Edit3,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  Folder as FolderIcon,
  FolderPlus,
  Image as ImageIcon,
  Mail,
  MessageSquare,
  Plus,
  Search,
  Send,
  Shield,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { AdminOverviewTab } from '../components/admin/AdminOverviewTab';
import { AdminSocTab } from '../components/admin/AdminSocTab';
import { AdminTestsTab } from '../components/admin/AdminTestsTab';
import { useApp } from '../context/AppContext';
import { ACADEMIC_YEARS } from '../data/seedData';
import { isAllowedImageUpload } from '../lib/grading';
import type { Folder, ResourceType, TicketStatus, UserRole } from '../types/domain';

type AdminTab = 'overview' | 'folders' | 'tests' | 'grading' | 'tickets' | 'users' | 'soc';

export const AdminPage: React.FC = () => {
  const {
    currentUser,
    folders,
    resources,
    exams,
    attempts,
    users,
    tickets,
    getQuestionsForExam,
    createFolder,
    updateFolder,
    updateFolderCover,
    addFolderResource,
    gradeEssayAnswer,
    replyToTicket,
    updateAcademicYear,
    updateUserRole,
    addUser,
  } = useApp();

  const [searchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as AdminTab) || 'overview';
  const [tab, setTab] = useState<AdminTab>(initialTab);

  useEffect(() => {
    const paramTab = searchParams.get('tab') as AdminTab | null;
    if (paramTab) setTab(paramTab);
  }, [searchParams]);

  // Folders Tab State (Image 4)
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<Folder | null>(null);
  const [fldTitle, setFldTitle] = useState('');
  const [fldCode, setFldCode] = useState('');
  const [fldYear, setFldYear] = useState(2);
  const [fldDesc, setFldDesc] = useState('');
  const [resourceModalOpen, setResourceModalOpen] = useState(false);
  const [resFolderId, setResFolderId] = useState(folders[0]?.id ?? '');
  const [resType, setResType] = useState<ResourceType>('pdf');
  const [resTitle, setResTitle] = useState('');
  const [resUrl, setResUrl] = useState('');
  const [coverNotice, setCoverNotice] = useState<string | null>(null);

  // Grading Tab State (Image 6)
  const [gradingExamFilter, setGradingExamFilter] = useState('ALL');
  const [gradingStatusFilter, setGradingStatusFilter] = useState<'pending' | 'graded' | 'all'>('pending');
  const [gradingSort, setGradingSort] = useState<'default' | 'newest'>('default');
  const [gradeInputs, setGradeInputs] = useState<
    Record<string, { score: string; feedback: string; reason: string }>
  >({});

  // Tickets Tab State (Image 7)
  const [ticketStatusFilter, setTicketStatusFilter] = useState<'all' | TicketStatus>('all');
  const [replyingTicketId, setReplyingTicketId] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [replyStatus, setReplyStatus] = useState<TicketStatus>('replied');

  // Users Tab State (Image 8)
  const [userSearch, setUserSearch] = useState('');
  const [userYearFilter, setUserYearFilter] = useState<number>(0);
  const [addUserModalOpen, setAddUserModalOpen] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserYear, setNewUserYear] = useState<number>(1);
  const [newUserRole, setNewUserRole] = useState<UserRole>('student');
  const [addUserError, setAddUserError] = useState<string | null>(null);

  // Essay Queue Memo
  const essayQueue = useMemo(() => {
    const items: Array<{
      attemptId: string;
      examId: string;
      examTitle: string;
      studentName: string;
      questionId: string;
      prompt: string;
      rawPoints: number;
      answerText: string;
      attachmentDataUrl?: string;
      manualRawScore: number | null;
      submittedAt: string | null;
    }> = [];

    for (const att of attempts) {
      if (att.status === 'in_progress') continue;
      if (gradingExamFilter !== 'ALL' && att.examId !== gradingExamFilter) continue;
      const exam = exams.find((e) => e.id === att.examId);
      const student = users.find((u) => u.userId === att.userId);
      if (!exam) continue;
      const qs = getQuestionsForExam(exam.id).filter((q) => q.questionType === 'essay');
      for (const q of qs) {
        const ans = att.answers[q.id];
        if (!ans || ans.payload.type !== 'essay') continue;
        const isPending = ans.manualRawScore === null || ans.manualRawScore === undefined;
        if (gradingStatusFilter === 'pending' && !isPending) continue;
        if (gradingStatusFilter === 'graded' && isPending) continue;
        items.push({
          attemptId: att.id,
          examId: exam.id,
          examTitle: exam.title,
          studentName: student?.fullName ?? 'طالب',
          questionId: q.id,
          prompt: q.prompt,
          rawPoints: q.rawPoints,
          answerText: ans.payload.text,
          attachmentDataUrl: ans.payload.attachmentDataUrl,
          manualRawScore: ans.manualRawScore ?? null,
          submittedAt: att.submittedAt,
        });
      }
    }

    if (gradingSort === 'newest') {
      items.sort((a, b) => (b.submittedAt ?? '').localeCompare(a.submittedAt ?? ''));
    }
    return items;
  }, [attempts, exams, users, getQuestionsForExam, gradingExamFilter, gradingStatusFilter, gradingSort]);

  const pendingEssayCount = useMemo(
    () =>
      attempts.filter((a) => a.status !== 'in_progress' && a.needsManualGrading).length,
    [attempts]
  );

  const openTicketsCount = useMemo(
    () => tickets.filter((t) => t.status === 'open').length,
    [tickets]
  );

  const filteredTickets = useMemo(
    () =>
      tickets.filter(
        (t) => ticketStatusFilter === 'all' || t.status === ticketStatusFilter
      ),
    [tickets, ticketStatusFilter]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users
      .filter((u) => userYearFilter === 0 || u.academicYearId === userYearFilter)
      .filter(
        (u) =>
          !q ||
          u.fullName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q)
      );
  }, [users, userSearch, userYearFilter]);

  if (currentUser?.role !== 'admin') {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <div className="app-card rounded-3xl p-8">
          <ShieldAlert className="mx-auto h-12 w-12 text-rose-500" />
          <h1 className="mt-3 font-heading text-xl font-black text-slate-900 dark:text-white">
            غير مصرّح لك بالدخول
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            هذه الصفحة مخصصة لأدمن المنصة فقط (محمية بصلاحيات `user_roles`).
          </p>
        </div>
      </div>
    );
  }

  const openFolderCreate = () => {
    setEditingFolder(null);
    setFldTitle('');
    setFldCode('');
    setFldYear(2);
    setFldDesc('');
    setFolderModalOpen(true);
  };

  const openFolderEdit = (f: Folder) => {
    setEditingFolder(f);
    setFldTitle(f.title);
    setFldCode(f.code);
    setFldYear(f.academicYearId);
    setFldDesc(f.description);
    setFolderModalOpen(true);
  };

  const handleSaveFolder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fldTitle.trim()) return;
    if (editingFolder) {
      updateFolder(editingFolder.id, {
        title: fldTitle.trim(),
        code: fldCode.trim() || editingFolder.code,
        academicYearId: fldYear,
        description: fldDesc.trim(),
      });
    } else {
      createFolder({
        title: fldTitle.trim(),
        code: fldCode.trim() || 'NEW',
        academicYearId: fldYear,
        description: fldDesc.trim(),
        icon: 'book',
      });
    }
    setFolderModalOpen(false);
  };

  const handleFolderCoverUpload = (folderId: string, file: File) => {
    const check = isAllowedImageUpload(file);
    if (!check.ok) {
      setCoverNotice(check.reason ?? 'نوع الصورة غير مسموح (يُمنع SVG).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      updateFolderCover(folderId, String(reader.result));
      setCoverNotice('تم تحديث صورة غلاف المجلد بنجاح.');
      setTimeout(() => setCoverNotice(null), 3000);
    };
    reader.readAsDataURL(file);
  };

  const handleAddResource = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resTitle.trim() || !resUrl.trim()) return;
    addFolderResource({
      folderId: resFolderId || folders[0]?.id || '',
      resourceType: resType,
      title: resTitle.trim(),
      url: resUrl.trim(),
    });
    setResTitle('');
    setResUrl('');
    setResourceModalOpen(false);
  };

  const handleCreateUser = (e: React.FormEvent) => {
    e.preventDefault();
    const res = addUser({
      fullName: newUserName,
      email: newUserEmail,
      role: newUserRole,
      academicYearId: newUserYear,
    });
    if (!res.ok) {
      setAddUserError(res.error ?? 'تعذر إضافة المستخدم.');
      return;
    }
    setNewUserName('');
    setNewUserEmail('');
    setAddUserError(null);
    setAddUserModalOpen(false);
  };

  const navTabs: Array<{
    id: AdminTab;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
    accent?: boolean;
  }> = [
    { id: 'overview', label: 'لوحة التحكم', icon: BarChart3 },
    { id: 'folders', label: 'المجلدات', icon: FolderIcon },
    { id: 'tests', label: 'الاختبارات', icon: FileText },
    { id: 'grading', label: 'التصحيح', icon: FileCheck2, badge: pendingEssayCount },
    { id: 'tickets', label: 'الطلبات', icon: MessageSquare, badge: openTicketsCount },
    { id: 'users', label: 'المستخدمون', icon: Users },
    { id: 'soc', label: 'SOC', icon: Shield, accent: true },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 pt-6 sm:px-6">
      {/* Admin Top Header Bar */}
      <div className="app-card flex flex-wrap items-center justify-between gap-4 rounded-3xl p-4 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0080FF] to-[#0E335D] text-white shadow-md">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-heading text-lg font-black text-slate-900 dark:text-white">
              لوحة تحكم الأدمن
            </h1>
            <p className="text-xs font-semibold text-slate-500">
              إدارة شاملة للمواد، الاختبارات، التصحيح، المستخدمين، والأمان
            </p>
          </div>
        </div>

        {/* 7 Section Navigation Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {navTabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`touch-target inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                  active
                    ? t.accent
                      ? 'bg-[#080F1E] text-cyan-400 shadow-sm ring-1 ring-cyan-500/40'
                      : 'bg-[#0080FF] text-white shadow-sm'
                    : t.accent
                      ? 'border border-cyan-500/40 bg-cyan-50/70 text-cyan-800 hover:bg-cyan-100 dark:bg-cyan-950/30 dark:text-cyan-300'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
                {t.badge !== undefined && t.badge > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-black ${
                      active ? 'bg-white/25 text-white' : 'bg-rose-500 text-white'
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: Overview (Analytics + Live Attempts + Completed Results Export) */}
      {tab === 'overview' && <AdminOverviewTab />}

      {/* TAB 2: Folders Management (Image 4) */}
      {tab === 'folders' && (
        <div className="space-y-5">
          <div className="app-card flex flex-wrap items-center justify-between gap-3 rounded-3xl p-5">
            <div>
              <h2 className="font-heading text-lg font-black text-slate-900 dark:text-white">
                إدارة المجلدات ({folders.length})
              </h2>
              <p className="text-xs font-semibold text-slate-500">
                نظّم الاختبارات والملفات والفيديوهات داخل مجلدات المواد
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setResourceModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-extrabold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Upload className="h-4 w-4 text-[#0080FF]" />
                رفع ملف / مورد
              </button>
              <button
                type="button"
                onClick={openFolderCreate}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0080FF] px-5 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#0861C5]"
              >
                <FolderPlus className="h-4 w-4" />
                إضافة مجلد
              </button>
            </div>
          </div>

          {coverNotice && (
            <div className="rounded-2xl bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
              {coverNotice}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {folders.map((folder) => {
              const yr =
                ACADEMIC_YEARS.find((y) => y.id === folder.academicYearId)?.nameAr ?? 'الفرقة 2';
              const exCount = exams.filter((e) => e.folderId === folder.id).length;
              const resCount = resources.filter((r) => r.folderId === folder.id).length;

              return (
                <div
                  key={folder.id}
                  className={`app-card rounded-3xl p-5 transition ${
                    folder.isArchived ? 'opacity-60' : ''
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    <div className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-[#0080FF] to-[#0861C5] text-white shadow-sm">
                      {folder.coverImageUrl ? (
                        <img
                          src={folder.coverImageUrl}
                          alt={folder.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <FolderIcon className="h-6 w-6" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-heading text-base font-black text-slate-900 dark:text-white">
                        {folder.title}
                      </h3>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                        <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                          {yr}
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {exCount} امتحان
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {resCount} ملف
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => openFolderEdit(folder)}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2 text-xs font-extrabold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      تعديل
                    </button>

                    <label
                      title="تغيير صورة الغلاف"
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-[#0080FF] hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900"
                    >
                      <ImageIcon className="h-4 w-4" />
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleFolderCoverUpload(folder.id, file);
                        }}
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => updateFolder(folder.id, { isArchived: !folder.isArchived })}
                      title={folder.isArchived ? 'إظهار المجلد' : 'إخفاء المجلد'}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
                    >
                      {folder.isArchived ? (
                        <Eye className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <EyeOff className="h-4 w-4" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => updateFolder(folder.id, { isArchived: true })}
                      title="أرشفة المجلد"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white dark:border-rose-900 dark:bg-rose-950/40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: Tests & Questions Management */}
      {tab === 'tests' && <AdminTestsTab />}

      {/* TAB 4: Essay Grading Queue (Image 6) */}
      {tab === 'grading' && (
        <div className="space-y-5">
          <div className="app-card flex flex-wrap items-center justify-between gap-3 rounded-3xl p-5">
            <div>
              <h2 className="font-heading text-lg font-black text-slate-900 dark:text-white">
                تصحيح الأسئلة المقالية
              </h2>
              <p className="text-xs font-semibold text-slate-500">
                {pendingEssayCount} محاولة بانتظار التصحيح
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-extrabold text-[#0080FF] dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300">
                <Sparkles className="h-3.5 w-3.5" />
                موديل التصحيح بالـ AI (جاهز للربط)
              </span>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="app-card flex flex-wrap items-center gap-3 rounded-2xl p-4">
            <select
              value={gradingExamFilter}
              onChange={(e) => setGradingExamFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="ALL">كل الاختبارات</option>
              {exams.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title}
                </option>
              ))}
            </select>

            <select
              value={gradingStatusFilter}
              onChange={(e) => setGradingStatusFilter(e.target.value as typeof gradingStatusFilter)}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="pending">بانتظار التصحيح (افتراضي)</option>
              <option value="graded">تم التصحيح</option>
              <option value="all">الكل</option>
            </select>

            <select
              value={gradingSort}
              onChange={(e) => setGradingSort(e.target.value as typeof gradingSort)}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="default">الترتيب الافتراضي</option>
              <option value="newest">الأحدث أولاً</option>
            </select>
          </div>

          {essayQueue.length === 0 ? (
            <div className="app-card rounded-3xl border-2 border-dashed border-slate-200 p-14 text-center dark:border-slate-700">
              <FileText className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
              <div className="mt-3 font-heading text-base font-black text-slate-800 dark:text-white">
                لا توجد محاولات للتصحيح
              </div>
              <p className="mt-1 text-xs text-slate-500">جميع الاختبارات تم تصحيحها</p>
            </div>
          ) : (
            <div className="space-y-4">
              {essayQueue.map((item) => {
                const key = `${item.attemptId}_${item.questionId}`;
                const form = gradeInputs[key] ?? {
                  score: item.manualRawScore !== null ? String(item.manualRawScore) : '',
                  feedback: '',
                  reason: 'تصحيح مقالي',
                };
                return (
                  <div key={key} className="app-card space-y-4 rounded-3xl p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-heading text-sm font-black text-slate-900 dark:text-white">
                          {item.studentName}
                        </span>
                        <span className="mx-2 text-slate-400">•</span>
                        <span className="text-xs font-bold text-[#0080FF]">{item.examTitle}</span>
                      </div>
                      <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-800">
                        الدرجة الخام: {item.rawPoints}
                      </span>
                    </div>

                    <div className="rounded-2xl bg-slate-50 p-4 text-sm dark:bg-slate-800/60">
                      <div className="text-xs font-bold text-slate-500">السؤال:</div>
                      <div className="mt-1 font-bold text-slate-900 dark:text-white">{item.prompt}</div>
                      <div className="mt-3 text-xs font-bold text-slate-500">إجابة الطالب:</div>
                      <div className="mt-1 whitespace-pre-wrap text-slate-800 dark:text-slate-200">
                        {item.answerText || '—'}
                      </div>
                      {item.attachmentDataUrl && (
                        <img
                          src={item.attachmentDataUrl}
                          alt="مرفق الطالب"
                          className="mt-3 max-h-56 rounded-xl object-contain"
                        />
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                      <input
                        type="number"
                        min={0}
                        max={item.rawPoints}
                        step="0.5"
                        placeholder={`الدرجة (0 - ${item.rawPoints})`}
                        value={form.score}
                        onChange={(e) =>
                          setGradeInputs((p) => ({
                            ...p,
                            [key]: { ...form, score: e.target.value },
                          }))
                        }
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                      />
                      <input
                        type="text"
                        placeholder="ملاحظة للطالب..."
                        value={form.feedback}
                        onChange={(e) =>
                          setGradeInputs((p) => ({
                            ...p,
                            [key]: { ...form, feedback: e.target.value },
                          }))
                        }
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold sm:col-span-2 dark:border-slate-700 dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const num = Number(form.score);
                          if (Number.isNaN(num)) return;
                          gradeEssayAnswer(
                            item.attemptId,
                            item.questionId,
                            Math.min(item.rawPoints, Math.max(0, num)),
                            form.feedback,
                            form.reason || 'تصحيح مقالي'
                          );
                        }}
                        className="rounded-xl bg-[#10B981] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#059669]"
                      >
                        اعتماد الدرجة
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: Student Contact Requests / Tickets (Image 7) */}
      {tab === 'tickets' && (
        <div className="space-y-5">
          <div className="app-card flex flex-wrap items-center justify-between gap-3 rounded-3xl p-5">
            <div>
              <h2 className="font-heading text-lg font-black text-slate-900 dark:text-white">
                طلبات تواصل الطلبة
              </h2>
              <p className="text-xs font-semibold text-slate-500">{filteredTickets.length} طلب</p>
            </div>

            <select
              value={ticketStatusFilter}
              onChange={(e) => setTicketStatusFilter(e.target.value as typeof ticketStatusFilter)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-extrabold dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="all">كل الطلبات</option>
              <option value="open">مفتوحة</option>
              <option value="replied">تم الرد</option>
              <option value="closed">مغلقة</option>
            </select>
          </div>

          <div className="app-card overflow-hidden rounded-3xl">
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                  <tr>
                    <th className="p-3.5 font-extrabold">الطالب</th>
                    <th className="p-3.5 font-extrabold">الاختبار</th>
                    <th className="p-3.5 font-extrabold">الرسالة</th>
                    <th className="p-3.5 font-extrabold">الصورة</th>
                    <th className="p-3.5 font-extrabold">التاريخ</th>
                    <th className="p-3.5 font-extrabold">الحالة</th>
                    <th className="p-3.5 font-extrabold">الإجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredTickets.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-10 text-center text-sm text-slate-400">
                        لا توجد طلبات
                      </td>
                    </tr>
                  ) : (
                    filteredTickets.map((t) => {
                      const exam = exams.find((e) => e.id === t.relatedExamId);
                      const firstMsg = t.messages[0];
                      return (
                        <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="p-3.5 font-bold text-slate-900 dark:text-white">
                            {t.studentName}
                          </td>
                          <td className="p-3.5 text-slate-500">{exam?.title ?? 'عام'}</td>
                          <td className="max-w-xs p-3.5">
                            <div className="font-bold text-slate-900 dark:text-white">{t.subject}</div>
                            <div className="line-clamp-1 text-slate-500">{firstMsg?.body}</div>
                          </td>
                          <td className="p-3.5">
                            {firstMsg?.attachmentDataUrl ? (
                              <a
                                href={firstMsg.attachmentDataUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="font-bold text-[#0080FF] hover:underline"
                              >
                                عرض المرفق
                              </a>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="p-3.5 text-slate-500">
                            {new Date(t.createdAt).toLocaleDateString('ar-EG')}
                          </td>
                          <td className="p-3.5">
                            <span
                              className={`rounded-full px-2.5 py-0.5 font-extrabold ${
                                t.status === 'open'
                                  ? 'bg-amber-100 text-amber-800'
                                  : t.status === 'replied'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-slate-100 text-slate-500'
                              }`}
                            >
                              {t.status === 'open'
                                ? 'مفتوحة'
                                : t.status === 'replied'
                                  ? 'تم الرد'
                                  : 'مغلقة'}
                            </span>
                          </td>
                          <td className="p-3.5">
                            <button
                              type="button"
                              onClick={() => {
                                setReplyingTicketId(t.id);
                                setReplyBody('');
                                setReplyStatus('replied');
                              }}
                              className="inline-flex items-center gap-1 rounded-xl bg-[#0080FF] px-3 py-1.5 font-extrabold text-white hover:bg-[#0861C5]"
                            >
                              <Send className="h-3.5 w-3.5" />
                              رد
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: User & Role Management (Image 8) */}
      {tab === 'users' && (
        <div className="space-y-5">
          <div className="app-card flex flex-wrap items-center justify-between gap-3 rounded-3xl p-5">
            <div>
              <h2 className="font-heading text-lg font-black text-slate-900 dark:text-white">
                إدارة صلاحيات المستخدمين
              </h2>
              <p className="text-xs font-semibold text-slate-500">
                اختر المستخدمين وعدّل السنوات الدراسية وامنحهم صلاحيات الأدمن
              </p>
            </div>

            <button
              type="button"
              onClick={() => setAddUserModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0080FF] px-5 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#0861C5]"
            >
              <UserPlus className="h-4 w-4" />
              إضافة مستخدم
            </button>
          </div>

          <div className="app-card overflow-hidden rounded-3xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="ابحث بالإيميل أو الاسم..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-9 pl-3 text-xs font-bold focus:border-[#0080FF] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              <select
                value={userYearFilter}
                onChange={(e) => setUserYearFilter(Number(e.target.value))}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-extrabold dark:border-slate-700 dark:bg-slate-900"
              >
                <option value={0}>كل السنوات</option>
                {ACADEMIC_YEARS.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.nameAr}
                  </option>
                ))}
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-50 text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                  <tr>
                    <th className="p-3.5 font-extrabold">الاسم</th>
                    <th className="p-3.5 font-extrabold">البريد الإلكتروني</th>
                    <th className="p-3.5 font-extrabold">السنة الدراسية</th>
                    <th className="p-3.5 font-extrabold">الدور</th>
                    <th className="p-3.5 font-extrabold">الإجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredUsers.map((u) => (
                    <tr key={u.userId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="p-3.5 font-bold text-slate-900 dark:text-white">
                        {u.fullName}
                      </td>
                      <td className="p-3.5 text-slate-500">
                        <span className="inline-flex items-center gap-1.5">
                          <Mail className="h-3.5 w-3.5 text-slate-400" />
                          {u.email}
                        </span>
                      </td>
                      <td className="p-3.5">
                        <select
                          value={u.academicYearId ?? 0}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (val > 0) updateAcademicYear(u.userId, val);
                          }}
                          className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                        >
                          <option value={0}>غير محدد</option>
                          {ACADEMIC_YEARS.map((y) => (
                            <option key={y.id} value={y.id}>
                              {y.nameAr}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-3.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-extrabold ${
                            u.role === 'admin'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {u.role === 'admin' ? 'أدمن' : 'مستخدم عادي'}
                        </span>
                      </td>
                      <td className="p-3.5">
                        {u.userId === currentUser.userId ? (
                          <span className="text-[11px] font-bold text-slate-400">حسابك الحالي</span>
                        ) : u.role === 'admin' ? (
                          <button
                            type="button"
                            onClick={() => updateUserRole(u.userId, 'student')}
                            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-1.5 font-extrabold text-rose-600 hover:bg-rose-600 hover:text-white"
                          >
                            إلغاء صلاحية الأدمن
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => updateUserRole(u.userId, 'admin')}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E335D] px-3.5 py-1.5 font-extrabold text-white transition hover:bg-[#0080FF]"
                          >
                            <Crown className="h-3.5 w-3.5 text-[#FFE866]" />
                            منح صلاحية أدمن
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: SOC Security Operations Center (Image 9) */}
      {tab === 'soc' && <AdminSocTab />}

      {/* MODAL: Create / Edit Folder */}
      {folderModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
          <form onSubmit={handleSaveFolder} className="app-card w-full max-w-md space-y-4 rounded-3xl p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-base font-black">
                {editingFolder ? 'تعديل المجلد' : 'إضافة مجلد جديد'}
              </h3>
              <button type="button" onClick={() => setFolderModalOpen(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <input
              required
              type="text"
              placeholder="اسم المادة / المجلد"
              value={fldTitle}
              onChange={(e) => setFldTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="الكود (مثال: CS201)"
                value={fldCode}
                onChange={(e) => setFldCode(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
              />
              <select
                value={fldYear}
                onChange={(e) => setFldYear(Number(e.target.value))}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
              >
                {ACADEMIC_YEARS.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.nameAr}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={2}
              placeholder="وصف مختصر..."
              value={fldDesc}
              onChange={(e) => setFldDesc(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFolderModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#0080FF] px-5 py-2 text-xs font-extrabold text-white"
              >
                حفظ
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Upload / Add Resource */}
      {resourceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
          <form onSubmit={handleAddResource} className="app-card w-full max-w-md space-y-4 rounded-3xl p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-base font-black">إضافة ملف / فيديو / رابط لمجلد</h3>
              <button type="button" onClick={() => setResourceModalOpen(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <select
              value={resFolderId}
              onChange={(e) => setResFolderId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
            >
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.title}
                </option>
              ))}
            </select>
            <select
              value={resType}
              onChange={(e) => setResType(e.target.value as ResourceType)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="pdf">ملف PDF</option>
              <option value="video">فيديو YouTube</option>
              <option value="image">صورة</option>
              <option value="link">رابط خارجي</option>
            </select>
            <input
              required
              type="text"
              placeholder="عنوان الملف أو المحاضرة"
              value={resTitle}
              onChange={(e) => setResTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
            />
            <input
              required
              type="url"
              placeholder="الرابط (https://...)"
              value={resUrl}
              onChange={(e) => setResUrl(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResourceModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#0080FF] px-5 py-2 text-xs font-extrabold text-white"
              >
                إضافة
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: Reply to Ticket */}
      {replyingTicketId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="app-card w-full max-w-md space-y-4 rounded-3xl p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-base font-black">الرد على طلب الطالب</h3>
              <button type="button" onClick={() => setReplyingTicketId(null)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <textarea
              rows={3}
              value={replyBody}
              onChange={(e) => setReplyBody(e.target.value)}
              placeholder="اكتب ردك هنا (سيصل إشعار وإيميل للطالب)..."
              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
            />
            <select
              value={replyStatus}
              onChange={(e) => setReplyStatus(e.target.value as TicketStatus)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="replied">تم الرد</option>
              <option value="closed">إغلاق الطلب</option>
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReplyingTicketId(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!replyBody.trim()) return;
                  replyToTicket(replyingTicketId, replyBody.trim(), replyStatus);
                  setReplyingTicketId(null);
                }}
                className="rounded-xl bg-[#0080FF] px-5 py-2 text-xs font-extrabold text-white"
              >
                إرسال الرد
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Add User */}
      {addUserModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
          <form onSubmit={handleCreateUser} className="app-card w-full max-w-md space-y-4 rounded-3xl p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-base font-black">إضافة مستخدم جديد</h3>
              <button type="button" onClick={() => setAddUserModalOpen(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            {addUserError && (
              <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-600">
                {addUserError}
              </div>
            )}
            <input
              required
              type="text"
              placeholder="الاسم الكامل"
              value={newUserName}
              onChange={(e) => setNewUserName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
            />
            <input
              required
              type="email"
              placeholder="البريد الإلكتروني"
              value={newUserEmail}
              onChange={(e) => setNewUserEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={newUserYear}
                onChange={(e) => setNewUserYear(Number(e.target.value))}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
              >
                {ACADEMIC_YEARS.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.nameAr}
                  </option>
                ))}
              </select>
              <select
                value={newUserRole}
                onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="student">طالب</option>
                <option value="admin">أدمن</option>
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddUserModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-[#0080FF] px-5 py-2 text-xs font-extrabold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                إضافة
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
