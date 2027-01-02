import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ModalLayer } from '../components/ModalLayer';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ClipboardList,
  Clock,
  ExternalLink,
  FileDown,
  FileText,
  Flame,
  Folder as FolderIcon,
  FolderOpen,
  Globe,
  Home,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Link2,
  List,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  StickyNote,
  Trophy,
  Video,
  X,
} from 'lucide-react';
import { FolderCoverImage } from '../components/FolderCoverImage';
import { ProtectedImage } from '../components/ProtectedImage';
import {
  VideoStudyStudioModal,
  type ActiveStudioVideo,
} from '../components/VideoStudyStudioModal';
import { useApp } from '../context/AppContext';
import { getAttachmentObjectUrl } from '../lib/attachmentStore';
import {
  computeStudyStreak,
  formatStudyClock,
  formatStudyMinutesAr,
  getLocalDateKey,
  loadStudyTracker,
  saveStudyTracker,
  type StudyTrackerState,
} from '../lib/studyTracker';
import {
  fetchPublicCatalogTeaser,
  type FolderLockedCounts,
} from '../lib/publicCatalogTeaser';
import {
  inlineImageUrl,
  safeGoogleDriveThumbnailUrl,
  safeHttpsUrl,
  safeMediaPreviewUrl,
  safeVideoEmbedUrl,
  safeVideoThumbnailUrl,
} from '../lib/safeUrl';
import { extractServerFileId, fileService } from '../services/fileService';
import type { FolderResource } from '../types/domain';

type ResourceFilterTab = 'all' | 'exam' | 'pdf' | 'video' | 'image' | 'link';

function extractHostname(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return null;
  }
}

export const SubjectDetailPage: React.FC = () => {
  const { folderId } = useParams<{ folderId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const {
    currentUser,
    isGuest,
    authLoading,
    catalogLoading,
    folders,
    resources,
    studyGuides,
    exams,
    versions,
    attempts,
    getQuestionsForExam,
  } = useApp();

  const initialTab = (searchParams.get('type') as ResourceFilterTab) || 'all';
  const [tab, setTab] = useState<ResourceFilterTab>(initialTab);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [activeVideo, setActiveVideo] = useState<ActiveStudioVideo | null>(null);
  const [previewImage, setPreviewImage] = useState<{ title: string; url: string } | null>(null);
  const [openingResId, setOpeningResId] = useState<string | null>(null);
  const [failedThumbIds, setFailedThumbIds] = useState<Set<string>>(() => new Set());

  // Persistent per-student Study Tracker (completed lectures, focus minutes, notes, daily streak)
  const trackerUserKey = currentUser?.userId ?? 'guest';
  const [studyTracker, setStudyTracker] = useState<StudyTrackerState>(() =>
    loadStudyTracker(trackerUserKey)
  );
  const trackerRef = useRef(studyTracker);
  trackerRef.current = studyTracker;

  // Floating standalone study timer (for studying PDFs/summaries outside videos)
  const [floatingTimerOpen, setFloatingTimerOpen] = useState(false);
  const [floatingRunning, setFloatingRunning] = useState(false);
  const [floatingSeconds, setFloatingSeconds] = useState(0);
  const [lockedInThisFolder, setLockedInThisFolder] = useState<FolderLockedCounts | null>(null);

  useEffect(() => {
    if (!isGuest || !folderId) {
      setLockedInThisFolder(null);
      return;
    }
    let active = true;
    void fetchPublicCatalogTeaser().then((data) => {
      if (!active) return;
      setLockedInThisFolder(data?.lockedByFolder[folderId] ?? null);
    });
    return () => {
      active = false;
    };
  }, [isGuest, folderId]);

  useEffect(() => {
    setStudyTracker(loadStudyTracker(trackerUserKey));
  }, [trackerUserKey]);

  // Persist tracker cleanly whenever completed/notes/goal change or every 5s during active study
  const saveThrottleRef = useRef<number>(0);
  const persistTracker = useCallback(
    (next: StudyTrackerState, immediate = true) => {
      const now = Date.now();
      if (immediate || now - saveThrottleRef.current >= 5000) {
        saveThrottleRef.current = now;
        saveStudyTracker(trackerUserKey, next);
      }
    },
    [trackerUserKey]
  );

  useEffect(() => {
    return () => {
      saveStudyTracker(trackerUserKey, trackerRef.current);
    };
  }, [trackerUserKey]);

  const handleTickStudySecond = useCallback(
    (resourceId?: string) => {
      const todayKey = getLocalDateKey();
      setStudyTracker((prev) => {
        const next: StudyTrackerState = {
          ...prev,
          dailySeconds: {
            ...prev.dailySeconds,
            [todayKey]: (prev.dailySeconds[todayKey] ?? 0) + 1,
          },
          resourceSeconds: resourceId
            ? {
                ...prev.resourceSeconds,
                [resourceId]: (prev.resourceSeconds[resourceId] ?? 0) + 1,
              }
            : prev.resourceSeconds,
        };
        persistTracker(next, false);
        return next;
      });
    },
    [persistTracker]
  );

  const handleToggleCompleteResource = useCallback(
    (resourceId: string) => {
      setStudyTracker((prev) => {
        const exists = prev.completedResourceIds.includes(resourceId);
        const next: StudyTrackerState = {
          ...prev,
          completedResourceIds: exists
            ? prev.completedResourceIds.filter((id) => id !== resourceId)
            : [...prev.completedResourceIds, resourceId],
        };
        persistTracker(next, true);
        return next;
      });
    },
    [persistTracker]
  );

  const handleUpdateResourceNote = useCallback(
    (resourceId: string, text: string) => {
      setStudyTracker((prev) => {
        const next: StudyTrackerState = {
          ...prev,
          resourceNotes: {
            ...prev.resourceNotes,
            [resourceId]: text.slice(0, 12000),
          },
        };
        persistTracker(next, false);
        return next;
      });
    },
    [persistTracker]
  );

  const handleChangeDailyGoal = useCallback(
    (minutes: number) => {
      setStudyTracker((prev) => {
        const next: StudyTrackerState = { ...prev, dailyGoalMinutes: minutes };
        persistTracker(next, true);
        return next;
      });
    },
    [persistTracker]
  );

  // Floating standalone study timer tick (paused automatically while Video Studio is open)
  useEffect(() => {
    if (!floatingRunning || activeVideo) return;
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setFloatingSeconds((s) => s + 1);
      handleTickStudySecond();
    }, 1000);
    return () => window.clearInterval(id);
  }, [floatingRunning, activeVideo, handleTickStudySecond]);

  const markThumbFailed = (id: string) => {
    setFailedThumbIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const handleOpenResource = async (res: FolderResource) => {
    setOpeningResId(res.id);
    try {
      let targetUrl = res.url;
      const serverFileId = extractServerFileId(res.url);

      if (serverFileId) {
        const fetched = await fileService.getFileDisplayUrl(serverFileId);
        if (fetched) targetUrl = fetched;
      } else if (res.fileId) {
        const objUrl = await getAttachmentObjectUrl(res.fileId);
        if (objUrl) targetUrl = objUrl;
      }

      if (!targetUrl) return;
      if (res.resourceType === 'video') {
        const safeEmbed = safeVideoEmbedUrl(targetUrl);
        if (safeEmbed) {
          setActiveVideo({
            resourceId: res.id,
            title: res.title,
            embedUrl: safeEmbed,
            externalUrl: safeHttpsUrl(targetUrl) ?? undefined,
          });
          return;
        }
        const safeFallback = safeHttpsUrl(targetUrl);
        if (safeFallback) {
          window.open(safeFallback, '_blank', 'noopener,noreferrer');
        }
        return;
      }
      if (res.resourceType === 'image') {
        const safeImg =
          serverFileId || res.fileId
            ? safeMediaPreviewUrl(targetUrl)
            : safeGoogleDriveThumbnailUrl(targetUrl, 1600) ?? inlineImageUrl(targetUrl);
        if (safeImg) setPreviewImage({ title: res.title, url: safeImg });
        return;
      }
      const safeExternal = serverFileId || res.fileId ? safeMediaPreviewUrl(targetUrl) : safeHttpsUrl(targetUrl);
      if (safeExternal) {
        window.open(safeExternal, '_blank', 'noopener,noreferrer');
      }
    } finally {
      setOpeningResId(null);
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
      folders
        .filter(
          (f) => f.parentId === folderId && (!f.isArchived || currentUser?.role === 'admin')
        )
        .sort((a, b) => Number(Boolean(b.isExamFolder)) - Number(Boolean(a.isExamFolder))),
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
    () =>
      resources
        .filter((r) => r.folderId === folderId && !r.isArchived)
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    [resources, folderId]
  );

  if (!folder && (authLoading || catalogLoading)) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="mx-auto max-w-6xl space-y-6 px-4 pt-6 pb-12 sm:px-6"
      >
        <div className="app-card overflow-hidden rounded-3xl p-6 sm:p-8">
          <div className="h-4 w-44 animate-pulse rounded-full bg-slate-200/80 dark:bg-slate-800" />
          <div className="mt-4 h-8 w-64 animate-pulse rounded-2xl bg-slate-200/80 dark:bg-slate-800" />
          <div className="mt-3 h-4 w-80 max-w-full animate-pulse rounded-full bg-slate-200/70 dark:bg-slate-800/80" />
          <div className="mt-6 flex flex-wrap gap-2">
            <div className="h-9 w-24 animate-pulse rounded-xl bg-slate-200/80 dark:bg-slate-800" />
            <div className="h-9 w-24 animate-pulse rounded-xl bg-slate-200/80 dark:bg-slate-800" />
            <div className="h-9 w-24 animate-pulse rounded-xl bg-slate-200/80 dark:bg-slate-800" />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="app-card overflow-hidden rounded-3xl">
              <div className="h-44 w-full animate-pulse bg-slate-200/80 dark:bg-slate-800" />
              <div className="space-y-3 p-5">
                <div className="h-5 w-3/4 animate-pulse rounded-xl bg-slate-200/80 dark:bg-slate-800" />
                <div className="h-4 w-1/2 animate-pulse rounded-full bg-slate-200/70 dark:bg-slate-800/80" />
              </div>
            </div>
          ))}
        </div>
        <span className="sr-only">جارٍ تحميل المادة…</span>
      </div>
    );
  }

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
          {folder.code.trim() && (
            <span
              dir="ltr"
              className="mt-4 inline-block rounded-lg bg-slate-100 px-3 py-1 font-mono text-xs font-extrabold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
            >
              {folder.code}
            </span>
          )}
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

  const countByType = {
    pdf: folderResources.filter((r) => r.resourceType === 'pdf').length,
    video: folderResources.filter((r) => r.resourceType === 'video').length,
    image: folderResources.filter((r) => r.resourceType === 'image').length,
    link: folderResources.filter((r) => r.resourceType === 'link').length,
  };

  const filterTabs: Array<{
    id: ResourceFilterTab;
    label: string;
    count?: number;
    icon?: React.FC<{ className?: string }>;
  }> = [
    {
      id: 'all',
      label: 'الكل',
      count: childFolders.length + folderExams.length + folderResources.length,
    },
    { id: 'exam', label: 'امتحانات', count: folderExams.length, icon: ClipboardList },
    { id: 'pdf', label: 'PDF', count: countByType.pdf, icon: FileText },
    { id: 'video', label: 'فيديوهات', count: countByType.video, icon: Video },
    { id: 'image', label: 'صور', count: countByType.image, icon: ImageIcon },
    { id: 'link', label: 'روابط', count: countByType.link, icon: Link2 },
  ];

  const isEmptyForFilter =
    (tab === 'all' &&
      childFolders.length === 0 &&
      folderExams.length === 0 &&
      folderResources.length === 0) ||
    (tab !== 'all' && tab !== 'exam' && filteredResources.length === 0);

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 pt-6 pb-12 sm:px-6">
      {isGuest && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/85 px-5 py-3 text-xs font-bold text-emerald-900 sm:text-sm dark:border-emerald-800/60 dark:bg-emerald-950/35 dark:text-emerald-200">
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

      {/* Premium Folder Explorer Header Card */}
      <div className="app-card overflow-hidden rounded-3xl">
        {/* Top Accent Strip */}
        <div className="h-1.5 w-full bg-gradient-to-l from-[#062554] via-[#0080FF] to-[#38BDF8]" />

        <div className="space-y-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-2.5">
              {/* Breadcrumb Trail */}
              <div className="flex flex-wrap items-center gap-1.5">
                <Link
                  to="/"
                  className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-600 transition hover:bg-slate-100 hover:text-[#0080FF] sm:text-sm dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <Home className="h-3.5 w-3.5" />
                  <span>الرئيسية</span>
                </Link>
                {breadcrumbFolders.map((crumb, idx) => {
                  const isCurrent = idx === breadcrumbFolders.length - 1;
                  return (
                    <React.Fragment key={crumb.id}>
                      <ChevronLeft className="h-4 w-4 shrink-0 text-slate-400" />
                      {isCurrent ? (
                        <span className="inline-flex items-center gap-2 rounded-xl bg-[#EAF4FF] px-3.5 py-1.5 font-heading text-sm font-black text-[#0066CC] dark:bg-sky-500/15 dark:text-sky-300">
                          <span>{crumb.title}</span>
                          {crumb.code.trim() && (
                            <span
                              dir="ltr"
                              className="rounded-md bg-white/90 px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#0D549B] dark:bg-slate-900 dark:text-sky-300"
                            >
                              {crumb.code}
                            </span>
                          )}
                        </span>
                      ) : (
                        <Link
                          to={`/subjects/${crumb.id}`}
                          className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-600 transition hover:bg-slate-100 hover:text-[#0080FF] sm:text-sm dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          <span>{crumb.title}</span>
                        </Link>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>

              {folder.description && (
                <p className="max-w-3xl text-xs leading-relaxed font-semibold text-slate-500 sm:text-sm dark:text-slate-400">
                  {folder.description}
                </p>
              )}

              {/* Quick Content Summary Chips */}
              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] font-extrabold">
                {childFolders.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                    <Layers className="h-3.5 w-3.5" />
                    {childFolders.length} مجلد فرعي
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-2.5 py-1 text-[#0066CC] dark:bg-sky-500/15 dark:text-sky-300">
                  <ClipboardList className="h-3.5 w-3.5" />
                  {folderExams.length} اختبار
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  <BookOpen className="h-3.5 w-3.5" />
                  {folderResources.length} مورد تعليمي
                </span>
              </div>
            </div>

            {/* Grid / List View Switcher */}
            <div className="inline-flex shrink-0 items-center gap-1 rounded-2xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="عرض شبكي"
                className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl transition ${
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
                className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl transition ${
                  viewMode === 'list'
                    ? 'bg-[#0E335D] text-white shadow-xs dark:bg-[#0080FF]'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Refined Filter Pills with Counts */}
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-4 dark:border-slate-800">
            {filterTabs.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`touch-target inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition sm:text-sm ${
                    active
                      ? 'border-[#0E335D] bg-[#0E335D] text-white shadow-sm dark:border-[#0080FF] dark:bg-[#0080FF]'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-sky-500/40'
                  }`}
                >
                  {Icon && <Icon className="h-4 w-4" />}
                  <span>{item.label}</span>
                  {item.count !== undefined && item.count > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-black ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 1. Exams & Quizzes Section (Always First Priority Inside Folder) */}
      {showExams && (tab === 'exam' || folderExams.length > 0) && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#0080FF] to-[#0861C5] text-white shadow-sm">
                <ClipboardList className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2 className="font-heading text-lg font-black text-slate-900 sm:text-xl dark:text-white">
                  الامتحانات والكويزات
                </h2>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  اختبر فهمك مع التصحيح الفوري وتتبع درجاتك
                </p>
              </div>
            </div>
            {folderExams.length > 0 && (
              <span className="rounded-full border border-blue-200/80 bg-white/80 px-3 py-1 font-mono text-xs font-black text-[#0066CC] dark:border-sky-500/30 dark:bg-slate-900/80 dark:text-sky-300">
                {folderExams.length} اختبار
              </span>
            )}
          </div>

          {folderExams.length === 0 ? (
            <div className="app-card rounded-3xl p-8 text-center text-sm font-semibold text-slate-500 dark:text-slate-400">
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
                const questionCount =
                  versions.find((v) => v.id === exam.currentVersionId && v.examId === exam.id)
                    ?.questionIds.length ?? getQuestionsForExam(exam.id).length;
                const userAttempts = isGuest
                  ? []
                  : attempts.filter(
                      (a) => a.examId === exam.id && a.userId === currentUser?.userId
                    );
                const active = userAttempts.find((a) => a.status === 'in_progress');
                const completedList = userAttempts.filter(
                  (a) => a.status === 'graded' || a.status === 'submitted' || a.status === 'terminated'
                );
                const lastCompleted = completedList[0];
                const examGuide =
                  studyGuides.find(
                    (g) =>
                      g.examId === exam.id &&
                      (g.isPublished || currentUser?.role === 'admin') &&
                      (!isGuest || g.allowGuest)
                  ) ?? null;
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

                const attemptsBadgeText =
                  exam.maxAttempts === 0
                    ? userAttempts.length > 0
                      ? `${userAttempts.length} محاولة · مفتوح`
                      : 'محاولات مفتوحة'
                    : `${userAttempts.length} / ${exam.maxAttempts} محاولة`;

                return (
                  <div
                    key={exam.id}
                    className="app-card app-card-hover flex flex-col justify-between overflow-hidden rounded-3xl"
                  >
                    {/* Optional Cover Image Header */}
                    {exam.coverImageUrl ? (
                      <div className="relative h-44 w-full overflow-hidden">
                        <FolderCoverImage src={exam.coverImageUrl} alt={exam.title} fit="auto" />
                        <div className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-slate-950/25" />
                        <div className="absolute top-3 right-3 z-20 flex flex-wrap gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-lg bg-white/95 px-2.5 py-1 text-xs font-extrabold text-slate-800 shadow-xs">
                            <FileText className="h-3.5 w-3.5 text-[#0080FF]" />
                            {questionCount} سؤال
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-lg bg-white/95 px-2.5 py-1 text-xs font-extrabold text-slate-800 shadow-xs">
                            <Award className="h-3.5 w-3.5 text-indigo-600" />
                            {exam.totalPoints} درجة
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-lg bg-white/95 px-2.5 py-1 text-xs font-extrabold text-slate-800 shadow-xs">
                            <Clock className="h-3.5 w-3.5 text-amber-600" />
                            {exam.durationMinutes ? `${exam.durationMinutes} دقيقة` : 'وقت مفتوح'}
                          </span>
                        </div>
                        {isGuest && (
                          <span
                            className={`absolute top-3 left-3 z-20 inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-extrabold shadow-xs ${
                              isExamLockedForGuest
                                ? 'bg-slate-950/80 text-amber-200'
                                : 'bg-emerald-600/95 text-white'
                            }`}
                          >
                            {isExamLockedForGuest ? (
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
                        <h3 className="absolute right-4 bottom-3 left-4 z-20 font-heading text-lg font-black text-white drop-shadow-sm">
                          {exam.title}
                        </h3>
                      </div>
                    ) : (
                      <div className="h-1.5 w-full bg-gradient-to-l from-[#0080FF] via-sky-500 to-indigo-500" />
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
                              <span className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 px-3 py-1 text-xs font-extrabold text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300">
                                <Award className="h-3.5 w-3.5" />
                                {exam.totalPoints} درجة
                              </span>
                              <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1 text-xs font-extrabold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                <RotateCcw className="h-3.5 w-3.5 text-emerald-600" />
                                {attemptsBadgeText}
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

                        {exam.description && (
                          <p className="mt-2 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                            {exam.description}
                          </p>
                        )}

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
                        {examGuide && !isExamLockedForGuest && (
                          <Link
                            to={`/exam/${exam.id}/summary`}
                            className="touch-target flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-indigo-200 bg-indigo-50/90 px-5 py-3 font-heading text-sm font-extrabold text-indigo-800 transition hover:border-indigo-500 hover:bg-indigo-600 hover:text-white dark:border-indigo-500/40 dark:bg-indigo-950/40 dark:text-indigo-200 dark:hover:border-indigo-400 dark:hover:bg-indigo-600 dark:hover:text-white"
                          >
                            <BookMarked className="h-4 w-4" />
                            <span>
                              ذاكر الملخص والتعريفات قبل الحل
                              {examGuide.definitions.length > 0
                                ? ` (${examGuide.definitions.length} تعريف)`
                                : ''}
                            </span>
                            <Sparkles className="h-3.5 w-3.5 opacity-80" />
                          </Link>
                        )}

                        {!isExamLockedForGuest &&
                          (exam.allowPdfDownload || currentUser?.role === 'admin') && (
                            <Link
                              to={`/exam/${exam.id}/pdf`}
                              className="touch-target flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-sky-200 bg-sky-50/85 px-5 py-2.5 font-heading text-sm font-extrabold text-[#0B3C7D] transition hover:border-[#0080FF] hover:bg-[#0080FF] hover:text-white dark:border-sky-500/35 dark:bg-sky-950/35 dark:text-sky-200 dark:hover:border-sky-400 dark:hover:bg-sky-600 dark:hover:text-white"
                            >
                              <FileDown className="h-4 w-4" />
                              <span>
                                تحميل الامتحان PDF (بالحل أو بدونه)
                                {!exam.allowPdfDownload && currentUser?.role === 'admin'
                                  ? ' · معاينة أدمن'
                                  : ''}
                              </span>
                            </Link>
                          )}

                        {lastCompleted && (
                          <Link
                            to={`/results/${lastCompleted.id}`}
                            className="touch-target flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-slate-200 bg-white px-5 py-3 font-heading text-sm font-extrabold text-slate-800 transition hover:border-[#0080FF] hover:bg-blue-50/60 hover:text-[#0080FF] dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:border-[#48CFFF]"
                          >
                            <Trophy className="h-4 w-4 text-amber-500" />
                            <span>
                              عرض آخر نتيجة ({lastPct !== null ? `${lastPct}%` : 'بانتظار التصحيح'}
                              {lastCompleted.status === 'terminated' ? ' · مُنهى إدارياً' : ''})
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
                            className="touch-target flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#1F8A4C] px-5 py-3.5 font-heading text-base font-extrabold text-white shadow-md shadow-emerald-700/20 transition hover:bg-[#19743F]"
                          >
                            <span>استكمال الاختبار</span>
                            <ArrowLeft className="h-4 w-4" />
                          </button>
                        ) : canStartNew ? (
                          <button
                            type="button"
                            onClick={() => navigate(`/exam/${exam.id}`)}
                            className="touch-target flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#0080FF] px-5 py-3.5 font-heading text-base font-extrabold text-white shadow-md shadow-blue-600/20 transition hover:bg-[#0861C5]"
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

      {/* 2. Nested Subfolders — Second Priority After Exams */}
      {tab === 'all' && childFolders.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#0B3C7D] to-[#0080FF] text-white shadow-sm">
                <FolderOpen className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2 className="font-heading text-lg font-black text-slate-900 sm:text-xl dark:text-white">
                  المجلدات الفرعية
                </h2>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  أقسام ووحدات منظّمة داخل {folder.title}
                </p>
              </div>
            </div>
            <span className="rounded-full border border-blue-200/80 bg-white/80 px-3 py-1 font-mono text-xs font-black text-[#0066CC] dark:border-sky-500/30 dark:bg-slate-900/80 dark:text-sky-300">
              {childFolders.length} مجلد
            </span>
          </div>

          <div
            className={
              viewMode === 'grid'
                ? 'grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3'
                : 'flex flex-col gap-3.5'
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
              const isSubLockedForGuest = isGuest && !sub.allowGuest;

              if (viewMode === 'list') {
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => navigate(isSubLockedForGuest ? '/login' : `/subjects/${sub.id}`)}
                    className={`app-card app-card-hover group flex w-full cursor-pointer items-center justify-between gap-4 rounded-2xl p-4 text-right ${
                      isSubLockedForGuest ? 'opacity-85' : ''
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-4">
                      <div className="relative flex h-14 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-bl from-[#062554] via-[#0B4B9E] to-[#0080FF] text-white shadow-sm">
                        {sub.coverImageUrl ? (
                          <FolderCoverImage
                            src={sub.coverImageUrl}
                            alt={sub.title}
                            fit={sub.coverFit ?? 'auto'}
                            compact
                            zoomOnHover={false}
                          />
                        ) : isSubLockedForGuest ? (
                          <Lock className="h-5 w-5" />
                        ) : (
                          <FolderIcon className="h-6 w-6" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate font-heading text-base font-black text-slate-900 transition group-hover:text-[#0080FF] dark:text-white dark:group-hover:text-sky-400">
                            {sub.title}
                          </h3>
                          {sub.code.trim() && (
                            <span
                              dir="ltr"
                              className="rounded-md bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#0066CC] dark:bg-sky-500/15 dark:text-sky-300"
                            >
                              {sub.code}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-bold text-slate-500 dark:text-slate-400">
                          {subNestedCount > 0 && <span>{subNestedCount} مجلد فرعي</span>}
                          <span>{subExamsCount} اختبار</span>
                          <span>•</span>
                          <span>{subResCount} مورد تعليمي</span>
                        </div>
                      </div>
                    </div>
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF4FF] text-[#0080FF] transition group-hover:-translate-x-1 group-hover:bg-[#0080FF] group-hover:text-white dark:bg-sky-500/15 dark:text-sky-400">
                      {isSubLockedForGuest ? <Lock className="h-4 w-4" /> : <ArrowLeft className="h-4 w-4" />}
                    </span>
                  </button>
                );
              }

              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => navigate(isSubLockedForGuest ? '/login' : `/subjects/${sub.id}`)}
                  className={`group relative flex cursor-pointer flex-col text-right ${
                    isSubLockedForGuest ? 'opacity-85' : ''
                  }`}
                >
                  {/* Signature Layered Folder Tab */}
                  <div className="mr-5 h-2.5 w-24 rounded-t-xl bg-gradient-to-l from-[#0B3C7D] to-[#0080FF] opacity-90 transition-all group-hover:w-28" />

                  <div className="app-card etqan-folder-card flex w-full flex-1 flex-col overflow-hidden rounded-3xl rounded-tr-xl">
                    <div className="relative flex h-36 w-full items-center justify-center overflow-hidden bg-gradient-to-bl from-[#062554] via-[#0B4B9E] to-[#0080FF] text-white">
                      {sub.coverImageUrl ? (
                        <FolderCoverImage
                          src={sub.coverImageUrl}
                          alt={sub.title}
                          fit={sub.coverFit ?? 'auto'}
                        />
                      ) : (
                        <>
                          <div
                            className="pointer-events-none absolute inset-0 opacity-[0.12]"
                            style={{
                              backgroundImage:
                                'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.85) 1px, transparent 0)',
                              backgroundSize: '18px 18px',
                            }}
                          />
                          <div className="relative z-10 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/25 bg-white/15 shadow-lg transition-transform duration-300 group-hover:-translate-y-1 group-hover:scale-105">
                            {isSubLockedForGuest ? (
                              <Lock className="h-7 w-7 text-white" />
                            ) : (
                              <FolderOpen className="h-7 w-7 text-white" />
                            )}
                          </div>
                        </>
                      )}

                      {sub.code.trim() && (
                        <span
                          dir="ltr"
                          className="absolute top-3 right-3 z-20 rounded-lg border border-white/20 bg-slate-950/65 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-white"
                        >
                          {sub.code}
                        </span>
                      )}

                      {isGuest && (
                        <span
                          className={`absolute top-3 left-3 z-20 inline-flex items-center gap-1 rounded-lg px-2.5 py-0.5 text-[10px] font-extrabold ${
                            isSubLockedForGuest
                              ? 'bg-slate-950/75 text-amber-200'
                              : 'bg-emerald-600/95 text-white'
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

                    <div className="flex flex-1 flex-col justify-between gap-3 p-4.5">
                      <div>
                        <h3 className="line-clamp-1 font-heading text-base font-black text-slate-900 transition group-hover:text-[#0080FF] dark:text-white dark:group-hover:text-sky-400">
                          {sub.title}
                        </h3>
                        {sub.description && (
                          <p className="mt-1 line-clamp-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                            {sub.description}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-slate-200/70 pt-3 dark:border-slate-800">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                          {subNestedCount > 0 && (
                            <span className="rounded-lg bg-amber-50 px-2 py-0.5 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                              {subNestedCount} فرعي
                            </span>
                          )}
                          <span className="rounded-lg bg-blue-50 px-2 py-0.5 text-[#0066CC] dark:bg-sky-500/15 dark:text-sky-300">
                            {subExamsCount} اختبار
                          </span>
                          <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {subResCount} مورد
                          </span>
                        </div>

                        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EAF4FF] text-[#0080FF] transition group-hover:-translate-x-0.5 group-hover:bg-[#0080FF] group-hover:text-white dark:bg-sky-500/15 dark:text-sky-400">
                          {isSubLockedForGuest ? (
                            <Lock className="h-3.5 w-3.5" />
                          ) : (
                            <ArrowLeft className="h-3.5 w-3.5" />
                          )}
                        </span>
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Educational Resources Section — Third Priority After Subfolders */}
      {filteredResources.length > 0 && (() => {
        const folderCompletedCount = folderResources.filter((r) =>
          studyTracker.completedResourceIds.includes(r.id)
        ).length;
        const folderProgressPct =
          folderResources.length > 0
            ? Math.round((folderCompletedCount / folderResources.length) * 100)
            : 0;
        const todayStudySecs = studyTracker.dailySeconds[getLocalDateKey()] ?? 0;
        const studyStreak = computeStudyStreak(studyTracker.dailySeconds);

        return (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white shadow-sm">
                <BookOpen className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2 className="font-heading text-lg font-black text-slate-900 sm:text-xl dark:text-white">
                  الموارد التعليمية والمحاضرات
                </h2>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  شاهد المحاضرات مع مؤقت تركيز وملاحظات محفوظة وتابع إنجازك أول بأول
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setFloatingTimerOpen(true);
                  setFloatingRunning(true);
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50/90 px-3 py-1.5 text-xs font-extrabold text-[#0B3C7D] transition hover:bg-[#0080FF] hover:text-white dark:border-sky-500/35 dark:bg-sky-950/50 dark:text-sky-200 dark:hover:bg-sky-600 dark:hover:text-white"
              >
                <Clock className="h-3.5 w-3.5" />
                <span>{floatingRunning ? `المؤقت شغّال (${formatStudyClock(floatingSeconds)})` : 'ابدأ مؤقت المذاكرة'}</span>
              </button>
              <span className="rounded-full border border-indigo-200/80 bg-white/80 px-3 py-1 font-mono text-xs font-black text-indigo-700 dark:border-indigo-500/30 dark:bg-slate-900/80 dark:text-indigo-300">
                {filteredResources.length} مورد
              </span>
            </div>
          </div>

          {/* Student Study Progress & Focus Motivation Strip */}
          <div className="app-card flex flex-col gap-3 rounded-2xl border border-blue-200/70 bg-gradient-to-l from-blue-50/80 via-white to-emerald-50/50 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5 dark:border-sky-500/25 dark:from-sky-950/30 dark:via-[#111B2E] dark:to-emerald-950/20">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold">
                <span className="inline-flex items-center gap-1.5 text-slate-800 dark:text-slate-100">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    أنجزت {folderCompletedCount} من {folderResources.length} محاضرة وملف
                  </span>
                </span>
                <span className="font-mono font-black text-emerald-700 dark:text-emerald-300">
                  {folderProgressPct}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/85 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-l from-emerald-500 to-[#0080FF] transition-all duration-300"
                  style={{ width: `${folderProgressPct}%` }}
                />
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2 text-[11px] font-extrabold">
              <span className="inline-flex items-center gap-1 rounded-xl border border-sky-200/80 bg-white px-2.5 py-1.5 text-[#0B3C7D] dark:border-sky-500/30 dark:bg-slate-900 dark:text-sky-300">
                <Clock className="h-3.5 w-3.5 text-[#0080FF]" />
                <span>اليوم: {formatStudyMinutesAr(todayStudySecs)}</span>
              </span>
              {studyStreak > 0 && (
                <span className="inline-flex items-center gap-1 rounded-xl border border-amber-200/80 bg-amber-50 px-2.5 py-1.5 text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
                  <Flame className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                  <span>سلسلة {studyStreak} يوم</span>
                </span>
              )}
            </div>
          </div>

          <div
            className={
              viewMode === 'grid'
                ? 'grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3'
                : 'flex flex-col gap-3.5'
            }
          >
            {filteredResources.map((res) => {
              const isOpening = openingResId === res.id;
              const isDone = studyTracker.completedResourceIds.includes(res.id);
              const watchedSecs = studyTracker.resourceSeconds[res.id] ?? 0;
              const hasPersonalNote = Boolean(studyTracker.resourceNotes[res.id]?.trim());
              const serverFileId = extractServerFileId(res.url);
              const host = res.resourceType === 'link' ? extractHostname(res.url) : null;

              const styleMeta =
                res.resourceType === 'pdf'
                  ? {
                      icon: FileText,
                      label: 'ملف PDF',
                      cta: isOpening ? 'جارٍ الفتح...' : 'فتح الملف',
                      stage: 'from-[#0B2A55] via-[#0F4994] to-[#0073E6]',
                      pill: 'bg-blue-50 text-[#0066CC] dark:bg-sky-500/15 dark:text-sky-300',
                      ctaBtn: 'bg-[#0080FF] text-white hover:bg-[#0861C5]',
                    }
                  : res.resourceType === 'video'
                    ? {
                        icon: Video,
                        label: 'فيديو تعليمي',
                        cta: 'مشاهدة مع المؤقت',
                        stage: 'from-[#090F1F] via-[#1B1F3B] to-[#3B0F2B]',
                        pill: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
                        ctaBtn: 'bg-rose-600 text-white hover:bg-rose-700',
                      }
                    : res.resourceType === 'image'
                      ? {
                          icon: ImageIcon,
                          label: 'صورة تعليمية',
                          cta: isOpening ? 'جارٍ التحميل...' : 'معاينة الصورة',
                          stage: 'from-[#2A144D] via-[#4C1D95] to-[#6D28D9]',
                          pill: 'bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300',
                          ctaBtn: 'bg-purple-600 text-white hover:bg-purple-700',
                        }
                      : {
                          icon: Link2,
                          label: 'رابط مرجعي',
                          cta: 'فتح الرابط',
                          stage: 'from-[#06382E] via-[#0F614E] to-[#10B981]',
                          pill: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
                          ctaBtn: 'bg-emerald-600 text-white hover:bg-emerald-700',
                        };

              const Icon = styleMeta.icon;
              const autoThumbSrc =
                res.resourceType === 'video'
                  ? safeVideoThumbnailUrl(res.url)
                  : res.resourceType === 'pdf'
                    ? safeGoogleDriveThumbnailUrl(res.url, 480)
                    : res.resourceType === 'image'
                      ? safeGoogleDriveThumbnailUrl(res.url, 480) ??
                        (serverFileId || inlineImageUrl(res.url) ? res.url : null)
                      : null;
              const rawThumbSrc = res.thumbnailUrl || autoThumbSrc;
              const previewThumbSrc = rawThumbSrc && !failedThumbIds.has(res.id) ? rawThumbSrc : null;
              const usesInteractiveButton =
                res.resourceType === 'video' ||
                Boolean(serverFileId) ||
                Boolean(res.fileId) ||
                (res.resourceType === 'image' &&
                  Boolean(safeGoogleDriveThumbnailUrl(res.url, 1600) || inlineImageUrl(res.url)));
              const safeExternalHref = usesInteractiveButton ? null : safeHttpsUrl(res.url);

              const openAction = () => {
                if (usesInteractiveButton) {
                  void handleOpenResource(res);
                } else if (safeExternalHref) {
                  window.open(safeExternalHref, '_blank', 'noopener,noreferrer');
                }
              };

              const doneButton = (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleCompleteResource(res.id);
                  }}
                  title={isDone ? 'تمت المذاكرة (اضغط لإلغاء العلامة)' : 'علّم كـ تمت المذاكرة'}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl px-2.5 py-2 text-[11px] font-extrabold transition ${
                    isDone
                      ? 'bg-emerald-600 text-white shadow-xs hover:bg-emerald-700'
                      : 'border border-slate-200 bg-slate-50 text-slate-600 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:border-emerald-500/40 dark:hover:text-emerald-300'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{isDone ? 'تمت' : 'خلصتها'}</span>
                </button>
              );

              if (viewMode === 'list') {
                return (
                  <div
                    key={res.id}
                    className={`app-card app-card-hover group flex w-full flex-wrap items-center justify-between gap-3 overflow-hidden rounded-3xl p-4 text-right sm:flex-nowrap ${
                      isDone ? 'ring-1 ring-emerald-400/70 dark:ring-emerald-500/40' : ''
                    }`}
                  >
                    <button
                      type="button"
                      disabled={isOpening || (!usesInteractiveButton && !safeExternalHref)}
                      onClick={openAction}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-4 text-right disabled:cursor-default disabled:opacity-60"
                    >
                      <div
                        className={`relative flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br ${styleMeta.stage} text-white shadow-sm`}
                      >
                        {previewThumbSrc ? (
                          <>
                            <ProtectedImage
                              src={previewThumbSrc}
                              alt={res.title}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={() => markThumbFailed(res.id)}
                              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                            />
                            {res.resourceType === 'video' && (
                              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/35">
                                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-600/95 ring-1 ring-white/50">
                                  <Play className="mr-[-1px] h-3.5 w-3.5 fill-white text-white" />
                                </div>
                              </div>
                            )}
                          </>
                        ) : res.resourceType === 'video' ? (
                          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20 ring-1 ring-white/40">
                            <Play className="h-4 w-4 fill-white text-white" />
                          </div>
                        ) : (
                          <Icon className="h-6 w-6" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`rounded-lg px-2 py-0.5 text-[10px] font-extrabold ${styleMeta.pill}`}>
                            {styleMeta.label}
                          </span>
                          {res.durationOrSize && (
                            <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {res.durationOrSize}
                            </span>
                          )}
                          {watchedSecs >= 60 && (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2 py-0.5 text-[10px] font-extrabold text-[#0B3C7D] dark:bg-sky-950/60 dark:text-sky-300">
                              <Clock className="h-3 w-3" />
                              {formatStudyMinutesAr(watchedSecs)}
                            </span>
                          )}
                          {hasPersonalNote && (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-0.5 text-[10px] font-extrabold text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                              <StickyNote className="h-3 w-3" />
                              نوتة
                            </span>
                          )}
                          {host && (
                            <span dir="ltr" className="font-mono text-[10px] font-semibold text-slate-400">
                              {host}
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1 truncate font-heading text-base font-black text-slate-900 transition group-hover:text-[#0080FF] dark:text-white dark:group-hover:text-sky-400">
                          {res.title}
                        </h3>
                        {res.description && (
                          <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                            {res.description}
                          </p>
                        )}
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-2">
                      {doneButton}
                      <button
                        type="button"
                        disabled={isOpening || (!usesInteractiveButton && !safeExternalHref)}
                        onClick={openAction}
                        className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold shadow-xs transition disabled:opacity-60 ${styleMeta.ctaBtn}`}
                      >
                        <span>{styleMeta.cta}</span>
                        {res.resourceType === 'video' ? (
                          <Play className="h-3.5 w-3.5 fill-current" />
                        ) : (
                          <ExternalLink className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={res.id}
                  className={`app-card app-card-hover group flex h-full w-full flex-col overflow-hidden rounded-3xl text-right ${
                    isDone ? 'ring-2 ring-emerald-400/75 dark:ring-emerald-500/45' : ''
                  }`}
                >
                  {/* Visual Prestige Stage Header (Clickable) */}
                  <button
                    type="button"
                    disabled={isOpening || (!usesInteractiveButton && !safeExternalHref)}
                    onClick={openAction}
                    className={`relative flex h-44 w-full cursor-pointer items-center justify-center overflow-hidden bg-gradient-to-br ${styleMeta.stage} text-white disabled:cursor-default`}
                  >
                    {previewThumbSrc ? (
                      <>
                        <ProtectedImage
                          src={previewThumbSrc}
                          alt={res.title}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/60 via-slate-950/15 to-slate-950/30" />
                        {res.resourceType === 'video' && (
                          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
                            <div className="flex h-15 w-15 items-center justify-center rounded-full border-2 border-white/60 bg-rose-600/95 text-white shadow-[0_12px_30px_-4px_rgba(225,29,72,0.85)] transition duration-300 group-hover:scale-110">
                              <Play className="mr-[-2px] h-6.5 w-6.5 fill-white" />
                            </div>
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <div
                          className="pointer-events-none absolute inset-0 opacity-[0.14]"
                          style={{
                            backgroundImage:
                              'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.85) 1px, transparent 0)',
                            backgroundSize: '20px 20px',
                          }}
                        />
                        {res.resourceType === 'video' ? (
                          <div className="relative z-10 flex h-16 w-16 items-center justify-center rounded-full border-2 border-white/40 bg-rose-600/90 text-white shadow-[0_12px_30px_-6px_rgba(225,29,72,0.7)] transition duration-300 group-hover:scale-110">
                            <Play className="mr-[-2px] h-7 w-7 fill-white" />
                          </div>
                        ) : (
                          <div className="relative z-10 flex h-16 w-16 items-center justify-center rounded-2xl border border-white/25 bg-white/15 shadow-lg transition duration-300 group-hover:-translate-y-1 group-hover:scale-105">
                            <Icon className="h-8 w-8 text-white" />
                          </div>
                        )}
                      </>
                    )}

                    <span className="absolute top-3 right-3 z-20 inline-flex items-center gap-1 rounded-lg border border-white/20 bg-slate-950/65 px-2.5 py-1 text-[11px] font-extrabold text-white">
                      <Icon className="h-3.5 w-3.5" />
                      {styleMeta.label}
                    </span>

                    {(res.durationOrSize || host) && (
                      <span
                        dir="ltr"
                        className="absolute top-3 left-3 z-20 rounded-lg border border-white/20 bg-slate-950/65 px-2.5 py-1 font-mono text-[10px] font-bold text-white/95"
                      >
                        {res.durationOrSize ?? host}
                      </span>
                    )}

                    {(isDone || watchedSecs >= 60 || hasPersonalNote) && (
                      <div className="absolute right-3 bottom-3 z-20 flex flex-wrap items-center gap-1.5">
                        {isDone && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-600/95 px-2 py-0.5 text-[10px] font-black text-white shadow-xs">
                            <CheckCircle2 className="h-3 w-3" />
                            تمت المذاكرة
                          </span>
                        )}
                        {watchedSecs >= 60 && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-slate-950/75 px-2 py-0.5 text-[10px] font-extrabold text-sky-200">
                            <Clock className="h-3 w-3" />
                            {formatStudyMinutesAr(watchedSecs)}
                          </span>
                        )}
                        {hasPersonalNote && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/90 px-2 py-0.5 text-[10px] font-black text-slate-950">
                            <StickyNote className="h-3 w-3" />
                            نوتة
                          </span>
                        )}
                      </div>
                    )}
                  </button>

                  {/* Card Details & Action CTA + Completion Toggle */}
                  <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                    <div>
                      <h3 className="line-clamp-2 font-heading text-base leading-snug font-black text-slate-900 transition group-hover:text-[#0080FF] dark:text-white dark:group-hover:text-sky-400">
                        {res.title}
                      </h3>
                      {res.description && (
                        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed font-medium text-slate-500 dark:text-slate-400">
                          {res.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isOpening || (!usesInteractiveButton && !safeExternalHref)}
                        onClick={openAction}
                        className={`flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl px-4 py-2.5 font-heading text-xs font-extrabold shadow-xs transition disabled:opacity-60 sm:text-sm ${styleMeta.ctaBtn}`}
                      >
                        <span>{styleMeta.cta}</span>
                        {res.resourceType === 'video' ? (
                          <Play className="h-3.5 w-3.5 fill-current" />
                        ) : (
                          <ExternalLink className="h-3.5 w-3.5" />
                        )}
                      </button>
                      {doneButton}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
        );
      })()}

      {/* Guest Notice when Extra Hidden Content Exists Inside This Folder */}
      {isGuest &&
        lockedInThisFolder &&
        lockedInThisFolder.subfolders + lockedInThisFolder.exams + lockedInThisFolder.resources > 0 && (
          <div className="flex flex-col items-start justify-between gap-3 rounded-3xl border border-amber-300/80 bg-gradient-to-l from-amber-50/90 via-white to-blue-50/70 p-4 shadow-xs sm:flex-row sm:items-center sm:px-5 dark:border-amber-500/35 dark:from-amber-950/35 dark:via-[#0F182B] dark:to-sky-950/25">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                <Lock className="h-5 w-5" />
              </span>
              <div>
                <p className="font-heading text-sm font-black text-slate-900 dark:text-white">
                  يوجد محتوى إضافي داخل هذا المجلد للمسجلين فقط:{' '}
                  {[
                    lockedInThisFolder.exams > 0 ? `${lockedInThisFolder.exams} اختبار` : null,
                    lockedInThisFolder.resources > 0
                      ? `${lockedInThisFolder.resources} محاضرة وملف`
                      : null,
                    lockedInThisFolder.subfolders > 0
                      ? `${lockedInThisFolder.subfolders} مجلد فرعي`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <p className="mt-0.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  سجّل دخولك أو أنشئ حساباً مجانياً لفتح كل المحتوى المخفي عن الزوار.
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
        )}

      {isEmptyForFilter &&
        !(
          isGuest &&
          lockedInThisFolder &&
          lockedInThisFolder.subfolders + lockedInThisFolder.exams + lockedInThisFolder.resources > 0
        ) && (
        <div className="app-card rounded-3xl p-10 text-center">
          <BookOpen className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
          <p className="mt-3 text-sm font-bold text-slate-500 dark:text-slate-400">
            لا يوجد محتوى في هذا القسم حالياً.
          </p>
        </div>
      )}

      {/* Uploaded Image Resource Lightbox */}
      {previewImage && (
        <ModalLayer
          onDismiss={() => setPreviewImage(null)}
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

      {/* Floating Compact Study Focus Timer (For Studying PDFs & Summaries Outside Videos) */}
      {floatingTimerOpen && !activeVideo && (
        <div
          dir="rtl"
          className="fixed right-4 bottom-20 z-30 flex items-center gap-2 rounded-2xl border border-blue-300/80 bg-[#0B172A]/95 px-3.5 py-2.5 text-white shadow-2xl backdrop-blur-md lg:bottom-6 dark:border-sky-500/40"
        >
          <span
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${
              floatingRunning ? 'animate-pulse bg-emerald-400' : 'bg-amber-400'
            }`}
          />
          <div className="min-w-0">
            <div className="font-mono text-sm font-black leading-none text-white tabular-nums">
              {formatStudyClock(floatingSeconds)}
            </div>
            <div className="mt-0.5 text-[10px] font-bold text-sky-300">
              اليوم: {formatStudyMinutesAr(studyTracker.dailySeconds[getLocalDateKey()] ?? 0)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setFloatingRunning((r) => !r)}
            title={floatingRunning ? 'إيقاف مؤقت' : 'تشغيل'}
            className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl transition ${
              floatingRunning
                ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
            }`}
          >
            {floatingRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setFloatingRunning(false);
              setFloatingSeconds(0);
            }}
            title="تصفير الجلسة"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl bg-slate-800 text-slate-300 transition hover:bg-slate-700 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setFloatingRunning(false);
              setFloatingTimerOpen(false);
            }}
            aria-label="إغلاق مؤقت المذاكرة"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl bg-slate-800 text-slate-400 transition hover:bg-rose-600 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* ETQAN Study Studio Video Player (Timer + Pomodoro + Notes + Playlist + Next Lecture) */}
      {activeVideo && (
        <VideoStudyStudioModal
          activeVideo={activeVideo}
          playlistVideos={folderResources.filter((r) => r.resourceType === 'video')}
          folderExam={folderExams.find((e) => e.isPublished) ?? null}
          tracker={studyTracker}
          onTickSecond={(resId) => handleTickStudySecond(resId)}
          onToggleComplete={handleToggleCompleteResource}
          onUpdateNote={handleUpdateResourceNote}
          onChangeDailyGoal={handleChangeDailyGoal}
          onSelectVideo={(res) => void handleOpenResource(res)}
          onOpenExam={(examId) => navigate(`/exam/${examId}`)}
          onClose={() => {
            saveStudyTracker(trackerUserKey, trackerRef.current);
            setActiveVideo(null);
          }}
        />
      )}
    </div>
  );
};
