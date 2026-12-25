import React, { useMemo, useState } from 'react';
import { ModalLayer } from '../components/ModalLayer';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronLeft,
  ClipboardList,
  Clock,
  ExternalLink,
  FileText,
  Folder as FolderIcon,
  Globe,
  Home,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  List,
  Lock,
  PlayCircle,
  RotateCcw,
  Sparkles,
  Trophy,
  Video,
} from 'lucide-react';
import { FolderCoverImage } from '../components/FolderCoverImage';
import { useApp } from '../context/AppContext';
import { getAttachmentObjectUrl } from '../lib/attachmentStore';
import { inlineImageUrl, safeHttpsUrl, safeMediaPreviewUrl, safeYouTubeEmbedUrl } from '../lib/safeUrl';
import type { FolderResource } from '../types/domain';

type ResourceFilterTab = 'all' | 'exam' | 'pdf' | 'video' | 'image' | 'link';

export const SubjectDetailPage: React.FC = () => {
  const { folderId } = useParams<{ folderId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { currentUser, isGuest, folders, resources, exams, versions, attempts, getQuestionsForExam } = useApp();

  const initialTab = (searchParams.get('type') as ResourceFilterTab) || 'all';
  const [tab, setTab] = useState<ResourceFilterTab>(initialTab);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [activeVideoUrl, setActiveVideoUrl] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<{ title: string; url: string } | null>(null);

  const handleOpenResource = async (res: FolderResource) => {
    let targetUrl = res.url;
    if (res.fileId) {
      const objUrl = await getAttachmentObjectUrl(res.fileId);
      if (objUrl) targetUrl = objUrl;
    }
    if (!targetUrl) return;
    if (res.resourceType === 'video') {
      const safeEmbed = safeYouTubeEmbedUrl(targetUrl);
      if (safeEmbed) setActiveVideoUrl(safeEmbed);
      return;
    }
    if (res.resourceType === 'image') {
      const safeImg = inlineImageUrl(targetUrl);
      if (safeImg) setPreviewImage({ title: res.title, url: safeImg });
      return;
    }
    const safeExternal = res.fileId ? safeMediaPreviewUrl(targetUrl) : safeHttpsUrl(targetUrl);
    if (safeExternal) {
      window.open(safeExternal, '_blank', 'noopener,noreferrer');
    }
  };

  const folder = folders.find((f) => f.id === folderId);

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

  const childFolders = useMemo(
    () =>
      folders.filter(
        (f) => f.parentId === folderId && (!f.isArchived || currentUser?.role === 'admin')
      ),
    [folders, folderId, currentUser?.role]
  );

  const folderExams = useMemo(() => {
    const list = exams.filter(
      (e) => e.folderId === folderId && (e.isPublished || currentUser?.role === 'admin')
    );
    if (isGuest) {
      return [...list].sort((a, b) => Number(Boolean(b.allowGuest)) - Number(Boolean(a.allowGuest)));
    }
    return list;
  }, [exams, folderId, currentUser, isGuest]);

  const folderResources = useMemo(
    () => resources.filter((r) => r.folderId === folderId && !r.isArchived),
    [resources, folderId]
  );

  if (!folder) {
    return (
      <div className="mx-auto max-w-4xl px-4 pt-8">
        <div className="app-card rounded-3xl p-10 text-center">
          <p className="text-slate-600 dark:text-slate-300">المادة غير موجودة.</p>
          <Link
            to="/"
            className="mt-4 inline-block text-sm font-extrabold text-[#0080FF] hover:underline"
          >
            العودة للرئيسية
          </Link>
        </div>
      </div>
    );
  }

  // Strict Guest Lock Gate: block direct URL access if Admin hasn't enabled guest access on this folder
  if (isGuest && !folder.allowGuest) {
    return (
      <div className="mx-auto max-w-xl px-4 pt-12 sm:px-6">
        <div className="app-card rounded-3xl p-8 text-center sm:p-10">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
            <Lock className="h-8 w-8" />
          </div>
          <span
            dir="ltr"
            className="mt-4 inline-block rounded-lg bg-slate-100 px-3 py-1 font-mono text-xs font-extrabold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
          >
            {folder.code}
          </span>
          <h1 className="mt-3 font-heading text-xl font-black text-slate-900 sm:text-2xl dark:text-white">
            مادة «{folder.title}» متاحة للطلاب المسجلين فقط
          </h1>
          <p className="mt-2 text-sm leading-relaxed font-semibold text-slate-500 dark:text-slate-400">
            سجّل دخولك أو أنشئ حسابك مجاناً لفتح محتوى المادة والامتحانات وحفظ درجاتك تلقائياً.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <Link
              to="/login"
              className="touch-target inline-flex items-center justify-center rounded-xl bg-[#0080FF] px-6 py-3 font-heading text-sm font-extrabold text-white shadow-sm transition hover:bg-[#0861C5]"
            >
              تسجيل الدخول
            </Link>
            <Link
              to="/register"
              className="touch-target inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-3 font-heading text-sm font-extrabold text-slate-800 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              إنشاء حساب جديد
            </Link>
          </div>
          <Link
            to="/subjects"
            className="mt-5 inline-block text-xs font-extrabold text-[#0080FF] hover:underline dark:text-sky-400"
          >
            العودة لاختيار الفرقة والمواد المتاحة للزوار ←
          </Link>
        </div>
      </div>
    );
  }

  const showExams = tab === 'all' || tab === 'exam';
  const filteredResources =
    tab === 'exam'
      ? []
      : tab === 'all'
        ? folderResources
        : folderResources.filter((r) => r.resourceType === tab);

  const filterTabs: Array<{
    id: ResourceFilterTab;
    label: string;
    icon?: React.FC<{ className?: string }>;
  }> = [
    { id: 'all', label: 'الكل' },
    { id: 'exam', label: `امتحانات (${folderExams.length})`, icon: ClipboardList },
    { id: 'pdf', label: 'PDF', icon: FileText },
    { id: 'video', label: 'فيديوهات', icon: Video },
    { id: 'image', label: 'صور', icon: ImageIcon },
    { id: 'link', label: 'روابط', icon: Link2 },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 pt-6 sm:px-6">
      {isGuest && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-5 py-3 text-xs font-bold text-emerald-900 sm:text-sm dark:border-emerald-800/60 dark:bg-emerald-950/35 dark:text-emerald-200">
          <span className="inline-flex items-center gap-2">
            <Globe className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              تتصفح هذه المادة في <strong>وضع الزائر</strong> — الامتحانات المتاحة للزوار مفتوحة
              للتجربة، والباقي يتطلب تسجيل الدخول.
            </span>
          </span>
          <Link
            to="/login"
            className="rounded-xl bg-[#0080FF] px-4 py-1.5 text-xs font-extrabold text-white transition hover:bg-[#0861C5]"
          >
            تسجيل الدخول
          </Link>
        </div>
      )}

      {/* Top Folder Explorer Toolbar Card (Breadcrumb + Grid/List Toggle + Icon Filters) */}
      <div className="app-card space-y-5 rounded-3xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Nested Breadcrumb Trail */}
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/"
              className="touch-target inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-sm font-bold text-slate-600 transition hover:bg-slate-100 hover:text-[#0080FF] dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Home className="h-4 w-4" />
              <span>الرئيسية</span>
            </Link>
            {breadcrumbFolders.map((crumb, idx) => {
              const isCurrent = idx === breadcrumbFolders.length - 1;
              return (
                <React.Fragment key={crumb.id}>
                  <ChevronLeft className="h-4 w-4 text-slate-400" />
                  {isCurrent ? (
                    <span className="inline-flex items-center gap-2 rounded-2xl bg-[#EAF4FF] px-4 py-2 font-heading text-sm font-black text-[#0080FF] dark:bg-blue-950/60 dark:text-[#83E2FF]">
                      <span>{crumb.title}</span>
                      <span className="rounded-md bg-white/80 px-2 py-0.5 font-mono text-[11px] text-[#0D549B] dark:bg-slate-900 dark:text-blue-300">
                        {crumb.code}
                      </span>
                    </span>
                  ) : (
                    <Link
                      to={`/subjects/${crumb.id}`}
                      className="touch-target inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-bold text-slate-600 transition hover:bg-slate-100 hover:text-[#0080FF] dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <span>{crumb.title}</span>
                    </Link>
                  )}
                </React.Fragment>
              );
            })}
          </div>

          {/* Grid / List View Switcher */}
          <div className="inline-flex items-center gap-1 rounded-2xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="عرض شبكي"
              className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
                viewMode === 'grid'
                  ? 'bg-[#0E335D] text-white shadow-xs dark:bg-[#0080FF]'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="عرض قائمة"
              className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
                viewMode === 'list'
                  ? 'bg-[#0E335D] text-white shadow-xs dark:bg-[#0080FF]'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-2">
          {filterTabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`touch-target inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-extrabold transition sm:text-sm ${
                  active
                    ? 'border-[#0E335D] bg-[#0E335D] text-white shadow-sm dark:border-[#0080FF] dark:bg-[#0080FF]'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                {Icon && <Icon className="h-4 w-4" />}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 0. Nested Subfolders (when admin organized sub-folders inside this folder) */}
      {tab === 'all' && childFolders.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <FolderIcon className="h-5 w-5 text-[#0080FF]" />
            <h2 className="font-heading text-xl font-black text-slate-900 dark:text-white">
              المجلدات الفرعية ({childFolders.length})
            </h2>
          </div>

          <div
            className={
              viewMode === 'grid'
                ? 'grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3'
                : 'flex flex-col gap-4'
            }
          >
            {childFolders.map((sub) => {
              const subExamsCount = exams.filter(
                (e) => e.folderId === sub.id && (e.isPublished || currentUser?.role === 'admin')
              ).length;
              const subResCount = resources.filter(
                (r) => r.folderId === sub.id && !r.isArchived
              ).length;
              const subNestedCount = folders.filter(
                (f) => f.parentId === sub.id && !f.isArchived
              ).length;
              const totalSubItems = subExamsCount + subResCount + subNestedCount;
              const isSubLockedForGuest = isGuest && !sub.allowGuest;

              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => navigate(isSubLockedForGuest ? '/login' : `/subjects/${sub.id}`)}
                  className={`app-card app-card-hover group overflow-hidden rounded-3xl text-right ${
                    isSubLockedForGuest ? 'opacity-85' : ''
                  }`}
                >
                  <div className="relative flex h-32 w-full items-center justify-center overflow-hidden bg-gradient-to-bl from-[#062554] via-[#0B4B9E] to-[#0080FF] text-white">
                    {sub.coverImageUrl ? (
                      <FolderCoverImage
                        src={sub.coverImageUrl}
                        alt={sub.title}
                        fit={sub.coverFit ?? 'auto'}
                      />
                    ) : isSubLockedForGuest ? (
                      <Lock className="h-8 w-8 text-white/90" />
                    ) : (
                      <FolderIcon className="h-9 w-9 text-white/85 transition duration-300 group-hover:scale-110" />
                    )}
                    <span
                      dir="ltr"
                      className="absolute top-2.5 right-2.5 rounded-lg bg-slate-950/50 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-white backdrop-blur-xs"
                    >
                      {sub.code}
                    </span>
                    {isGuest && (
                      <span
                        className={`absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-extrabold backdrop-blur-xs ${
                          isSubLockedForGuest
                            ? 'bg-slate-950/70 text-amber-200'
                            : 'bg-emerald-600/90 text-white'
                        }`}
                      >
                        {isSubLockedForGuest ? (
                          <>
                            <Lock className="h-3 w-3" />
                            للمسجلين فقط
                          </>
                        ) : (
                          <>
                            <Globe className="h-3 w-3" />
                            متاح للزوار
                          </>
                        )}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <h3 className="truncate font-heading text-base font-black text-slate-900 transition group-hover:text-[#0080FF] dark:text-white dark:group-hover:text-sky-400">
                        {sub.title}
                      </h3>
                      <p className="mt-0.5 text-xs font-bold text-slate-500 dark:text-slate-400">
                        {isSubLockedForGuest
                          ? 'سجّل دخولك لفتح المجلد'
                          : totalSubItems === 0
                            ? 'فارغ حالياً'
                            : `${totalSubItems} عنصر`}
                      </p>
                    </div>
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EAF4FF] text-[#0080FF] transition group-hover:-translate-x-1 group-hover:bg-[#0080FF] group-hover:text-white dark:bg-blue-950/60 dark:text-sky-400">
                      {isSubLockedForGuest ? (
                        <Lock className="h-4 w-4" />
                      ) : (
                        <ArrowLeft className="h-4 w-4" />
                      )}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 1. Exams Section */}
      {showExams && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-[#0080FF]" />
            <h2 className="font-heading text-xl font-black text-slate-900 dark:text-white">
              الامتحانات والكويزات
            </h2>
          </div>

          {folderExams.length === 0 ? (
            <div className="app-card rounded-3xl p-8 text-center text-sm text-slate-500">
              لا توجد امتحانات منشورة في هذا المجلد حالياً.
            </div>
          ) : (
            <div
              className={
                viewMode === 'grid'
                  ? 'grid grid-cols-1 gap-5 md:grid-cols-2'
                  : 'flex flex-col gap-5'
              }
            >
              {folderExams.map((exam) => {
                const questionCount = versions.find(v => v.id === exam.currentVersionId && v.examId === exam.id)
                  ?.questionIds.length ?? getQuestionsForExam(exam.id).length;
                const userAttempts = isGuest
                  ? []
                  : attempts.filter(
                      (a) => a.examId === exam.id && a.userId === currentUser?.userId
                    );
                const active = userAttempts.find((a) => a.status === 'in_progress');
                const completedList = userAttempts.filter(
                  (a) => a.status === 'graded' || a.status === 'submitted'
                );
                const lastCompleted = completedList[0];
                const isExamLockedForGuest = isGuest && !exam.allowGuest;
                const canStartNew =
                  (isGuest && Boolean(exam.allowGuest)) ||
                  (!isGuest &&
                    (exam.maxAttempts === 0 ||
                      userAttempts.length < exam.maxAttempts ||
                      currentUser?.role === 'admin'));

                const activeAnswered = active ? Object.keys(active.answers).length : 0;
                const activeTotal = active ? active.questionOrder.length : questionCount;
                const activePct =
                  activeTotal > 0 ? Math.round((activeAnswered / activeTotal) * 100) : 0;

                const lastPct =
                  lastCompleted && lastCompleted.score !== null && lastCompleted.maxScore > 0
                    ? Math.round((lastCompleted.score / lastCompleted.maxScore) * 100)
                    : null;

                return (
                  <div
                    key={exam.id}
                    className="app-card app-card-hover flex flex-col justify-between overflow-hidden rounded-3xl"
                  >
                    {/* Optional Cover Image Header (Uncropped smart cover) */}
                    {exam.coverImageUrl && (
                      <div className="relative h-44 w-full overflow-hidden">
                        <FolderCoverImage src={exam.coverImageUrl} alt={exam.title} fit="auto" />
                        <div className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-t from-slate-950/75 via-transparent to-slate-950/20" />
                        <div className="absolute top-3 right-3 z-20 flex flex-wrap gap-2">
                          <span className="inline-flex items-center gap-1 rounded-lg bg-white/95 px-2.5 py-1 text-xs font-extrabold text-slate-800 shadow-xs">
                            <FileText className="h-3.5 w-3.5 text-[#0080FF]" />
                            {questionCount} سؤال
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-lg bg-white/95 px-2.5 py-1 text-xs font-extrabold text-slate-800 shadow-xs">
                            <RotateCcw className="h-3.5 w-3.5 text-emerald-600" />
                            {userAttempts.length} / {exam.maxAttempts} محاولة
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-lg bg-white/95 px-2.5 py-1 text-xs font-extrabold text-slate-800 shadow-xs">
                            <Clock className="h-3.5 w-3.5 text-amber-600" />
                            {exam.durationMinutes ? `${exam.durationMinutes} دقيقة` : 'وقت مفتوح'}
                          </span>
                          {isGuest && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-extrabold shadow-xs ${
                                isExamLockedForGuest
                                  ? 'bg-slate-950/75 text-amber-200 backdrop-blur-xs'
                                  : 'bg-emerald-600/95 text-white backdrop-blur-xs'
                              }`}
                            >
                              {isExamLockedForGuest ? (
                                <>
                                  <Lock className="h-3.5 w-3.5" />
                                  للمسجلين فقط
                                </>
                              ) : (
                                <>
                                  <Globe className="h-3.5 w-3.5" />
                                  متاح للزوار
                                </>
                              )}
                            </span>
                          )}
                        </div>
                        <h3 className="absolute right-4 bottom-3 left-4 font-heading text-lg font-black text-white drop-shadow-sm">
                          {exam.title}
                        </h3>
                      </div>
                    )}

                    {/* Card Body */}
                    <div className="flex flex-1 flex-col justify-between p-5 sm:p-6">
                      <div>
                        {!exam.coverImageUrl && (
                          <>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1 text-xs font-extrabold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                <FileText className="h-3.5 w-3.5 text-[#0080FF]" />
                                {questionCount} سؤال
                              </span>
                              <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1 text-xs font-extrabold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                <RotateCcw className="h-3.5 w-3.5 text-emerald-600" />
                                {userAttempts.length} / {exam.maxAttempts} محاولة
                              </span>
                              <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#EAF4FF] px-3 py-1 text-xs font-extrabold text-[#0080FF] dark:bg-blue-950/60 dark:text-blue-300">
                                <Clock className="h-3.5 w-3.5" />
                                {exam.durationMinutes ? `${exam.durationMinutes} دقيقة` : 'وقت مفتوح'}
                              </span>
                              {isGuest && (
                                <span
                                  className={`inline-flex items-center gap-1 rounded-xl px-3 py-1 text-xs font-extrabold ${
                                    isExamLockedForGuest
                                      ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                                      : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                  }`}
                                >
                                  {isExamLockedForGuest ? (
                                    <>
                                      <Lock className="h-3.5 w-3.5" />
                                      للمسجلين فقط
                                    </>
                                  ) : (
                                    <>
                                      <Globe className="h-3.5 w-3.5" />
                                      متاح للزوار
                                    </>
                                  )}
                                </span>
                              )}
                            </div>

                            <h3 className="mt-4 font-heading text-xl font-black text-slate-900 dark:text-white">
                              {exam.title}
                            </h3>
                          </>
                        )}

                        <p className="mt-2 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                          {exam.description}
                        </p>

                        {/* In-Progress Completion Bar */}
                        {active && (
                          <div className="mt-4 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-3.5 dark:border-emerald-900/50 dark:bg-emerald-950/30">
                            <div className="mb-2 flex items-center justify-between text-xs font-extrabold">
                              <span className="text-emerald-800 dark:text-emerald-300">
                                نسبة الاستكمال
                              </span>
                              <span className="font-mono text-emerald-700 dark:text-emerald-400">
                                {activePct}% • {activeAnswered}/{activeTotal}
                              </span>
                            </div>
                            <div className="h-2.5 w-full overflow-hidden rounded-full bg-emerald-100 dark:bg-emerald-950">
                              <div
                                className="h-full rounded-full bg-[#1F8A4C] transition-all duration-300"
                                style={{ width: `${Math.max(activePct, 6)}%` }}
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Full-Width Spacious Action Buttons */}
                      <div className="mt-5 flex flex-col gap-2.5">
                        {lastCompleted && (
                          <Link
                            to={`/results/${lastCompleted.id}`}
                            className="touch-target flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-slate-200 bg-white px-5 py-3 font-heading text-sm font-extrabold text-slate-800 transition hover:border-[#0080FF] hover:bg-blue-50/60 hover:text-[#0080FF] dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:border-[#48CFFF]"
                          >
                            <Trophy className="h-4 w-4 text-amber-500" />
                            <span>
                              عرض آخر نتيجة ({lastPct !== null ? `${lastPct}%` : 'بانتظار التصحيح'})
                            </span>
                          </Link>
                        )}

                        {isExamLockedForGuest ? (
                          <Link
                            to="/login"
                            className="touch-target flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-amber-300/80 bg-amber-50/80 px-5 py-3.5 font-heading text-sm font-extrabold text-amber-900 transition hover:border-[#0080FF] hover:bg-[#0080FF] hover:text-white dark:border-amber-700/70 dark:bg-amber-950/35 dark:text-amber-200 dark:hover:border-[#0080FF] dark:hover:bg-[#0080FF] dark:hover:text-white"
                          >
                            <Lock className="h-4 w-4" />
                            <span>سجّل دخولك لفتح الاختبار</span>
                          </Link>
                        ) : active ? (
                          <button
                            type="button"
                            onClick={() => navigate(`/exam/${exam.id}`)}
                            className="touch-target flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1F8A4C] px-5 py-3.5 font-heading text-base font-extrabold text-white shadow-md shadow-emerald-700/20 transition hover:bg-[#19743F]"
                          >
                            <span>استكمال الاختبار</span>
                            <ArrowLeft className="h-4 w-4" />
                          </button>
                        ) : canStartNew ? (
                          <button
                            type="button"
                            onClick={() => navigate(`/exam/${exam.id}`)}
                            className="touch-target flex w-full items-center justify-center gap-2 rounded-2xl bg-[#0080FF] px-5 py-3.5 font-heading text-base font-extrabold text-white shadow-md shadow-blue-600/20 transition hover:bg-[#0861C5]"
                          >
                            {lastCompleted ? (
                              <>
                                <span>إعادة الاختبار</span>
                                <RotateCcw className="h-4 w-4" />
                              </>
                            ) : (
                              <>
                                <span>{isGuest ? 'تجربة الاختبار كزائر (بدون حفظ)' : 'بدء الاختبار الآن'}</span>
                                <ArrowLeft className="h-4 w-4" />
                              </>
                            )}
                          </button>
                        ) : (
                          <div className="flex w-full items-center justify-center rounded-2xl bg-slate-100 py-3 text-sm font-bold text-slate-500 dark:bg-slate-800">
                            تم استنفاد المحاولات المتاحة
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 2. Educational Resources Section */}
      {filteredResources.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-[#0080FF]" />
            <h2 className="font-heading text-xl font-black text-slate-900 dark:text-white">
              الموارد التعليمية
            </h2>
          </div>

          <div
            className={
              viewMode === 'grid'
                ? 'grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3'
                : 'flex flex-col gap-3'
            }
          >
            {filteredResources.map((res) => {
              const meta =
                res.resourceType === 'pdf'
                  ? { icon: FileText, label: 'ملف PDF', tile: 'bg-blue-50 text-[#0080FF] dark:bg-blue-950/60 dark:text-blue-300' }
                  : res.resourceType === 'video'
                    ? { icon: Video, label: 'فيديو تعليمي', tile: 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-300' }
                    : res.resourceType === 'image'
                      ? { icon: ImageIcon, label: 'صورة', tile: 'bg-purple-50 text-purple-600 dark:bg-purple-950/50 dark:text-purple-300' }
                      : { icon: Link2, label: 'رابط خارجي', tile: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-300' };
              const Icon = meta.icon;

              const content = (
                <div className="flex w-full items-center justify-between gap-4">
                  <div className="flex min-w-0 flex-1 items-start gap-3.5">
                    <div
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${meta.tile}`}
                    >
                      <Icon className="h-6 w-6" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-heading text-sm leading-snug font-extrabold break-words text-slate-900 dark:text-white">
                        {res.title}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>{meta.label}</span>
                        {res.durationOrSize && (
                          <>
                            <span>•</span>
                            <span className="font-semibold text-[#0080FF] dark:text-blue-400">
                              {res.durationOrSize}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  {res.resourceType === 'video' ? (
                    <PlayCircle className="h-5 w-5 shrink-0 text-rose-500" />
                  ) : (
                    <ExternalLink className="h-4 w-4 shrink-0 text-slate-400" />
                  )}
                </div>
              );

              if (res.resourceType === 'video' || res.fileId || (res.resourceType === 'image' && inlineImageUrl(res.url))) {
                return (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => void handleOpenResource(res)}
                    className="app-card app-card-hover touch-target flex w-full items-center rounded-2xl p-4 text-right"
                  >
                    {content}
                  </button>
                );
              }

              const safeExternalHref = safeHttpsUrl(res.url);
              if (!safeExternalHref) {
                return (
                  <div
                    key={res.id}
                    className="app-card touch-target flex w-full items-center rounded-2xl p-4 text-right opacity-60"
                  >
                    {content}
                  </div>
                );
              }

              return (
                <a
                  key={res.id}
                  href={safeExternalHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="app-card app-card-hover touch-target flex w-full items-center rounded-2xl p-4 text-right"
                >
                  {content}
                </a>
              );
            })}
          </div>
        </section>
      )}

      {/* Uploaded Image Resource Lightbox */}
      {previewImage && (
        <ModalLayer onDismiss={() => setPreviewImage(null)}
          onClick={() => setPreviewImage(null)}
          className="z-50 flex items-center justify-center bg-slate-950/85 p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl overflow-hidden rounded-3xl bg-slate-900 shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between px-5 py-3 text-white">
              <span className="truncate text-sm font-bold">{previewImage.title}</span>
              <div className="flex items-center gap-2">
                <a
                  href={previewImage.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="touch-target rounded-lg bg-white/10 px-3 py-1 text-xs font-semibold hover:bg-white/20"
                >
                  فتح في نافذة جديدة
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewImage(null)}
                  className="touch-target rounded-lg bg-white/10 px-3 py-1 text-xs font-semibold hover:bg-white/20"
                >
                  إغلاق
                </button>
              </div>
            </div>
            <div data-scroll-lock-allow className="modal-scroll flex items-start justify-center bg-black p-4">
              <img
                src={previewImage.url}
                alt={previewImage.title}
                className="max-h-[72vh] w-auto rounded-xl object-contain"
              />
            </div>
          </div>
        </ModalLayer>
      )}

      {/* Unlisted YouTube Video Modal */}
      {activeVideoUrl && (
        <ModalLayer onDismiss={() => setActiveVideoUrl(null)} className="z-50 flex items-center justify-center bg-slate-950/75 p-3 sm:p-4">
          <div className="w-full max-w-3xl overflow-hidden rounded-3xl bg-slate-900 shadow-2xl">
            <div className="flex shrink-0 items-center justify-between px-5 py-3 text-white">
              <span className="flex items-center gap-2 text-sm font-bold">
                <Sparkles className="h-4 w-4 text-[#FFE866]" />
                مشاهدة المحاضرة (YouTube غير مدرج)
              </span>
              <button
                type="button"
                onClick={() => setActiveVideoUrl(null)}
                className="touch-target rounded-lg bg-white/10 px-3 py-1 text-xs font-semibold hover:bg-white/20"
              >
                إغلاق
              </button>
            </div>
            <div data-scroll-lock-allow className="modal-scroll aspect-video w-full bg-black">
              <iframe
                src={activeVideoUrl}
                title="فيديو تعليمي"
                className="h-full w-full"
                sandbox="allow-scripts allow-same-origin allow-presentation"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
              />
            </div>
          </div>
        </ModalLayer>
      )}
    </div>
  );
};
