import React, { useEffect, useMemo, useState } from 'react';
import { ModalLayer } from '../components/ModalLayer';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  ClipboardList,
  Clock,
  Crown,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  Folder as FolderIcon,
  FolderOpen,
  FolderPlus,
  Globe,
  GripVertical,
  Image as ImageIcon,
  Link2,
  Lock,
  Mail,
  Plus,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
  Star,
  Trash2,
  Upload,
  User,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { FolderCoverImage } from '../components/FolderCoverImage';
import { ProtectedImage } from '../components/ProtectedImage';
import { AdminOverviewTab } from '../components/admin/AdminOverviewTab';
import { AdminSocTab } from '../components/admin/AdminSocTab';
import { AdminTestsTab } from '../components/admin/AdminTestsTab';
import { useAdminSave } from '../components/admin/useAdminSave';
import { AdminUserProfileModal } from '../components/admin/AdminUserProfileModal';
import { useApp } from '../context/AppContext';
import { ACADEMIC_YEARS } from '../data/academicYears';
import { getAttachmentObjectUrl, saveResourceFile } from '../lib/attachmentStore';
import { isAllowedImageUpload } from '../lib/grading';
import {
  extractGoogleDriveFileId,
  safeHttpsUrl,
  safeMediaPreviewUrl,
  safeVideoEmbedUrl,
  safeVideoThumbnailUrl,
} from '../lib/safeUrl';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { fileService } from '../services/fileService';
import type { Folder, FolderResource, ResourceType, UserRole } from '../types/domain';

type AdminTab = 'overview' | 'folders' | 'tests' | 'grading' | 'users' | 'soc';

export const AdminPage: React.FC = () => {
  const {
    currentUser,
    folders,
    resources,
    exams,
    attempts,
    users,
    getQuestionsForExam,
    createFolder,
    updateFolder,
    deleteFolder,
    updateFolderCover,
    addFolderResource,
    updateFolderResourceThumbnail,
    updateFolderResourceDuration,
    reorderFolderResources,
    archiveFolderResource,
    createExam,
    updateExam,
    gradeEssayAnswer,
    updateAcademicYear,
    updateUserRole,
    addUser,
  } = useApp();

  const save = useAdminSave();
  const [searchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as AdminTab) || 'overview';
  const [tab, setTab] = useState<AdminTab>(initialTab);
  const [pendingExamId, setPendingExamId] = useState<string | null>(null);
  const [pendingExamSummaryId, setPendingExamSummaryId] = useState<string | null>(null);

  useEffect(() => {
    const paramTab = searchParams.get('tab') as AdminTab | null;
    if (paramTab) setTab(paramTab);
    const paramFolderId = searchParams.get('folderId');
    if (paramFolderId) {
      setSelectedFolderId(paramFolderId);
    }
    const paramExamId = searchParams.get('examId');
    if (paramExamId) {
      setPendingExamId(paramExamId);
      if (searchParams.get('editSummary') === '1') {
        setPendingExamSummaryId(paramExamId);
      }
    }
  }, [searchParams]);

  // Folders Tab State (Supports Nested Subfolders via parentId)
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [folderYearFilter, setFolderYearFilter] = useState<number>(0);
  const [folderResFilter, setFolderResFilter] = useState<'all' | ResourceType>('all');
  const [draggedResId, setDraggedResId] = useState<string | null>(null);
  const [dragOverResId, setDragOverResId] = useState<string | null>(null);
  const [reorderingResources, setReorderingResources] = useState(false);
  const [backfillingDriveSizes, setBackfillingDriveSizes] = useState(false);
  const [reorderNotice, setReorderNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [editingOrderResId, setEditingOrderResId] = useState<string | null>(null);
  const [editingOrderValue, setEditingOrderValue] = useState('');
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<Folder | null>(null);
  const [fldParentId, setFldParentId] = useState<string | null>(null);
  const [fldTitle, setFldTitle] = useState('');
  const [fldCode, setFldCode] = useState('');
  const [fldYear, setFldYear] = useState(2);
  const [fldDesc, setFldDesc] = useState('');
  const [fldCoverFit, setFldCoverFit] = useState<'auto' | 'contain' | 'cover'>('auto');
  const [fldAllowGuest, setFldAllowGuest] = useState(false);
  const [fldIsExamFolder, setFldIsExamFolder] = useState(false);
  const [resourceModalOpen, setResourceModalOpen] = useState(false);
  const [resFolderId, setResFolderId] = useState(folders[0]?.id ?? '');
  const [resType, setResType] = useState<ResourceType>('pdf');
  const [folderExamModalOpen, setFolderExamModalOpen] = useState(false);
  const [feTitle, setFeTitle] = useState('');
  const [feDesc, setFeDesc] = useState('');
  const [feTimeLimit, setFeTimeLimit] = useState('30');
  const [fePublished, setFePublished] = useState(true);
  const [feAllowGuest, setFeAllowGuest] = useState(false);
  const [resTitle, setResTitle] = useState('');
  const [resUrl, setResUrl] = useState('');
  const [resDurationOrSize, setResDurationOrSize] = useState('');
  const [resMetaLoading, setResMetaLoading] = useState(false);
  const [resInputMode, setResInputMode] = useState<'file' | 'url'>('file');
  const [resFile, setResFile] = useState<File | null>(null);
  const [resFilePreview, setResFilePreview] = useState<string | null>(null);
  const [resThumbUrl, setResThumbUrl] = useState('');
  const [resThumbUploading, setResThumbUploading] = useState(false);
  const [resThumbError, setResThumbError] = useState<string | null>(null);
  const [resError, setResError] = useState<string | null>(null);
  const [resUploading, setResUploading] = useState(false);
  const [coverNotice, setCoverNotice] = useState<string | null>(null);

  // Grading Tab State (Image 6)
  const [gradingExamFilter, setGradingExamFilter] = useState('ALL');
  const [gradingStatusFilter, setGradingStatusFilter] = useState<'pending' | 'graded' | 'all'>('pending');
  const [gradingSort, setGradingSort] = useState<'default' | 'newest'>('default');
  const [gradeInputs, setGradeInputs] = useState<
    Record<string, { score: string; feedback: string; reason: string }>
  >({});

  // Users Tab State (Image 8) + Full Profile Modal
  const [userSearch, setUserSearch] = useState('');
  const [userYearFilter, setUserYearFilter] = useState<number>(0);
  const [inspectingUserId, setInspectingUserId] = useState<string | null>(null);
  const [addUserModalOpen, setAddUserModalOpen] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserYear, setNewUserYear] = useState<number>(1);
  const [newUserRole, setNewUserRole] = useState<UserRole>('student');
  const [addUserError, setAddUserError] = useState<string | null>(null);

  // Unified Essay Grading Queue — single source of truth for BOTH badge count and rendered list
  const allEssayItems = useMemo(() => {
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
      isEmptyAnswer: boolean;
      isTerminated: boolean;
    }> = [];

    for (const att of attempts) {
      if (att.status !== 'submitted' && att.status !== 'graded' && att.status !== 'terminated') continue;
      const exam = exams.find((e) => e.id === att.examId);
      if (!exam) continue;
      const student = users.find((u) => u.userId === att.userId);
      const qs = getQuestionsForExam(exam.id).filter((q) => q.questionType === 'essay');
      for (const q of qs) {
        const ans = att.answers[q.id];
        const essayPayload = ans?.payload.type === 'essay' ? ans.payload : null;
        const answerText = essayPayload?.text ?? '';
        const attachmentDataUrl = essayPayload?.attachmentDataUrl;
        const manualRawScore = ans?.manualRawScore ?? null;
        // Skip only if attempt is already fully graded and this question has no record
        if (att.status === 'graded' && !ans) continue;
        // For terminated attempts, skip blank untouched essays that weren't flagged for manual grading
        if (att.status === 'terminated' && !att.needsManualGrading && manualRawScore === null && !answerText.trim() && !attachmentDataUrl) continue;
        items.push({
          attemptId: att.id,
          examId: exam.id,
          examTitle: exam.title,
          studentName: student?.fullName ?? 'طالب',
          questionId: q.id,
          prompt: q.prompt,
          rawPoints: q.rawPoints,
          answerText,
          attachmentDataUrl,
          manualRawScore,
          submittedAt: att.submittedAt,
          isEmptyAnswer: !answerText.trim() && !attachmentDataUrl,
          isTerminated: att.status === 'terminated',
        });
      }
    }

    return items;
  }, [attempts, exams, users, getQuestionsForExam]);

  const essayQueue = useMemo(() => {
    const filtered = allEssayItems.filter((item) => {
      if (gradingExamFilter !== 'ALL' && item.examId !== gradingExamFilter) return false;
      const isPending = item.manualRawScore === null;
      if (gradingStatusFilter === 'pending' && !isPending) return false;
      if (gradingStatusFilter === 'graded' && isPending) return false;
      return true;
    });

    if (gradingSort === 'newest') {
      return [...filtered].sort((a, b) =>
        (b.submittedAt ?? '').localeCompare(a.submittedAt ?? '')
      );
    }
    return filtered;
  }, [allEssayItems, gradingExamFilter, gradingStatusFilter, gradingSort]);

  const pendingEssayCount = useMemo(
    () => allEssayItems.filter((item) => item.manualRawScore === null).length,
    [allEssayItems]
  );

  const inspectingUser = useMemo(
    () => users.find((u) => u.userId === inspectingUserId) ?? null,
    [users, inspectingUserId]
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
            هذه الصفحة مخصصة لإدارة المنصة فقط.
          </p>
        </div>
      </div>
    );
  }

  const getFolderBreadcrumb = (folderId: string): Folder[] => {
    const chain: Folder[] = [];
    const seen = new Set<string>();
    let curr = folders.find((f) => f.id === folderId);
    while (curr && !seen.has(curr.id)) {
      chain.unshift(curr);
      seen.add(curr.id);
      curr = curr.parentId ? folders.find((f) => f.id === curr?.parentId) : undefined;
    }
    return chain;
  };

  const getFolderPathLabel = (folderId: string): string =>
    getFolderBreadcrumb(folderId)
      .map((f) => f.title)
      .join(' / ');

  const openFolderCreate = (parentId: string | null = null) => {
    const parent = parentId ? folders.find((f) => f.id === parentId) : null;
    setEditingFolder(null);
    setFldParentId(parentId);
    setFldTitle('');
    setFldCode('');
    setFldYear(parent?.academicYearId ?? (folderYearFilter > 0 ? folderYearFilter : 2));
    setFldDesc('');
    setFldCoverFit('auto');
    setFldAllowGuest(Boolean(parent?.allowGuest));
    setFldIsExamFolder(false);
    save.clearError();
    setFolderModalOpen(true);
  };

  const openFolderEdit = (f: Folder) => {
    setEditingFolder(f);
    setFldParentId(f.parentId ?? null);
    setFldTitle(f.title);
    setFldCode(f.code);
    setFldYear(f.academicYearId);
    setFldDesc(f.description);
    setFldCoverFit(f.coverFit ?? 'auto');
    setFldAllowGuest(Boolean(f.allowGuest));
    setFldIsExamFolder(Boolean(f.isExamFolder));
    save.clearError();
    setFolderModalOpen(true);
  };

  const openFolderExam = () => {
    const curr = selectedFolderId ? folders.find((f) => f.id === selectedFolderId) : null;
    setFeAllowGuest(Boolean(curr?.allowGuest));
    save.clearError();
    setFolderExamModalOpen(true);
  };

  const handleToggleFolderGuest = (folder: Folder) => {
    const next = !folder.allowGuest;
    updateFolder(folder.id, { allowGuest: next });
    setCoverNotice(
      next
        ? `تم إتاحة «${folder.title}» وكل المجلدات الفرعية والاختبارات بداخله للزوار — يمكنك قفل أي عنصر محدد بشكل منفصل.`
        : `تم قفل «${folder.title}» وكل ما بداخله عن الزوار (للمسجلين فقط).`
    );
    setTimeout(() => setCoverNotice(null), 5000);
  };

  const handleSaveFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fldTitle.trim()) return;
    if (editingFolder) {
      const guestChanged = Boolean(editingFolder.allowGuest) !== fldAllowGuest;
      updateFolder(editingFolder.id, {
        title: fldTitle.trim(),
        code: fldCode.trim(),
        academicYearId: fldYear,
        description: fldDesc.trim(),
        coverFit: fldCoverFit,
        isExamFolder: fldIsExamFolder,
        ...(guestChanged ? { allowGuest: fldAllowGuest } : {}),
      });
    } else {
      const saved = await save.run(() => createFolder({
        parentId: fldParentId,
        title: fldTitle.trim(),
        code: fldCode.trim(),
        academicYearId: fldYear,
        description: fldDesc.trim(),
        coverFit: fldCoverFit,
        allowGuest: fldAllowGuest,
        isExamFolder: fldIsExamFolder,
        icon: fldParentId ? 'layers' : 'book',
      }));
      if (!saved) return;
    }
    setFolderModalOpen(false);
  };

  const handleFolderCoverUpload = async (folderId: string, file: File) => {
    const check = isAllowedImageUpload(file);
    if (!check.ok) {
      setCoverNotice(check.reason ?? 'نوع الصورة غير مسموح (يُمنع SVG).');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setCoverNotice('الحد الأقصى لحجم الصورة قبل الضغط هو 12 ميجابايت.');
      return;
    }
    if (isSupabaseConfigured) {
      const targetFolder = folders.find((f) => f.id === folderId);
      const uploaded = await fileService.uploadFile(file, {
        purpose: 'folder_cover',
        folderId,
        allowGuest: Boolean(targetFolder?.allowGuest),
      });
      if (!uploaded.ok || !uploaded.url) {
        setCoverNotice(uploaded.error ?? 'تعذر رفع صورة غلاف المجلد.');
        return;
      }
      updateFolderCover(folderId, uploaded.url);
      const sizeSummary = uploaded.sizeBytes ? ` (${formatBytesLabel(uploaded.sizeBytes)})` : '';
      const webpTag = uploaded.mimeType === 'image/webp' ? ' بصيغة WebP الخفيفة' : '';
      setCoverNotice(`تم ضغط ورفع غلاف المجلد${webpTag}${sizeSummary} بنجاح ✓`);
      setTimeout(() => setCoverNotice(null), 3500);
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

  const formatBytesLabel = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const clearResourceFile = () => {
    if (resFilePreview) URL.revokeObjectURL(resFilePreview);
    setResFile(null);
    setResFilePreview(null);
  };

  const openResourceModalForFolder = (folderId?: string) => {
    clearResourceFile();
    setResFolderId(folderId || selectedFolderId || folders[0]?.id || '');
    setResType('pdf');
    setResInputMode('file');
    setResTitle('');
    setResUrl('');
    setResDurationOrSize('');
    setResMetaLoading(false);
    setResThumbUrl('');
    setResThumbError(null);
    setResError(null);
    setResourceModalOpen(true);
  };

  // Auto-detect file size (MB) and suggested clean title whenever admin pastes a Google Drive link
  useEffect(() => {
    if (!resourceModalOpen || !isSupabaseConfigured || !supabase) return;
    const driveId = extractGoogleDriveFileId(resUrl);
    if (!driveId) {
      setResMetaLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        setResMetaLoading(true);
        const { data } = await supabase!.auth.getSession();
        const token = data.session?.access_token;
        if (!token || controller.signal.aborted) return;
        const resp = await fetch('/api/admin/drive-meta', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ fileId: driveId }),
          signal: controller.signal,
        });
        if (!resp.ok || controller.signal.aborted) return;
        const payload = (await resp.json()) as {
          ok?: boolean;
          sizeLabel?: string | null;
          suggestedTitle?: string | null;
        };
        if (controller.signal.aborted || !payload.ok) return;
        if (payload.sizeLabel) {
          setResDurationOrSize((prev) => prev.trim() || payload.sizeLabel || '');
        }
        if (payload.suggestedTitle) {
          setResTitle((prev) => prev.trim() || payload.suggestedTitle || '');
        }
      } catch {
        // Non-fatal: admin can fill manually
      } finally {
        if (!controller.signal.aborted) setResMetaLoading(false);
      }
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [resUrl, resourceModalOpen]);

  const handleResourceThumbUpload = async (file: File | undefined) => {
    if (!file) return;
    setResThumbError(null);
    const check = isAllowedImageUpload(file);
    if (!check.ok) {
      setResThumbError(check.reason ?? 'نوع الصورة غير مسموح (PNG / JPG / WebP فقط، يُمنع SVG).');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setResThumbError('الحد الأقصى لحجم صورة الغلاف قبل الضغط 12 ميجابايت.');
      return;
    }
    const targetFolderId = resFolderId || selectedFolderId || folders[0]?.id || '';
    if (isSupabaseConfigured) {
      setResThumbUploading(true);
      const targetFolder = folders.find((f) => f.id === targetFolderId);
      const uploaded = await fileService.uploadFile(file, {
        purpose: 'folder_cover',
        folderId: targetFolderId || undefined,
        allowGuest: Boolean(targetFolder?.allowGuest),
      });
      setResThumbUploading(false);
      if (!uploaded.ok || !uploaded.url) {
        setResThumbError(uploaded.error ?? 'تعذر رفع صورة الغلاف إلى الخادم.');
        return;
      }
      setResThumbUrl(uploaded.url);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setResThumbUrl(String(reader.result));
    reader.readAsDataURL(file);
  };

  const handleExistingResourceThumbUpload = async (
    resourceId: string,
    folderId: string,
    file: File | undefined
  ) => {
    if (!file) return;
    const check = isAllowedImageUpload(file);
    if (!check.ok) {
      setCoverNotice(check.reason ?? 'نوع الصورة غير مسموح (PNG / JPG / WebP فقط، يُمنع SVG).');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setCoverNotice('الحد الأقصى لحجم صورة غلاف المورد قبل الضغط 12 ميجابايت.');
      return;
    }
    if (isSupabaseConfigured) {
      const targetFolder = folders.find((f) => f.id === folderId);
      const uploaded = await fileService.uploadFile(file, {
        purpose: 'folder_cover',
        folderId,
        allowGuest: Boolean(targetFolder?.allowGuest),
      });
      if (!uploaded.ok || !uploaded.url) {
        setCoverNotice(uploaded.error ?? 'تعذر رفع صورة غلاف المورد.');
        return;
      }
      updateFolderResourceThumbnail(resourceId, uploaded.url);
      const sizeSummary = uploaded.sizeBytes ? ` (${formatBytesLabel(uploaded.sizeBytes)})` : '';
      const webpTag = uploaded.mimeType === 'image/webp' ? ' بصيغة WebP' : '';
      setCoverNotice(`تم ضغط وتحديث غلاف المورد${webpTag}${sizeSummary} بنجاح ✓`);
      setTimeout(() => setCoverNotice(null), 3500);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      updateFolderResourceThumbnail(resourceId, String(reader.result));
      setCoverNotice('تم تحديث صورة غلاف المورد بنجاح.');
      setTimeout(() => setCoverNotice(null), 3000);
    };
    reader.readAsDataURL(file);
  };

  const handleResourceFilePick = (file: File | undefined) => {
    if (!file) return;
    setResError(null);
    if (resType === 'image') {
      const check = isAllowedImageUpload(file);
      if (!check.ok) {
        setResError(check.reason ?? 'نوع الصورة غير مسموح (PNG / JPG / WebP فقط، يُمنع SVG).');
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setResError('الحد الأقصى لحجم الصورة 5 ميجابايت.');
        return;
      }
    } else if (resType === 'pdf') {
      const isPdf =
        file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
      if (!isPdf) {
        setResError('يرجى اختيار ملف بصيغة PDF فقط.');
        return;
      }
      if (file.size > 15 * 1024 * 1024) {
        setResError('الحد الأقصى لحجم ملف الـ PDF هو 15 ميجابايت.');
        return;
      }
    }

    if (resFilePreview) URL.revokeObjectURL(resFilePreview);
    setResFile(file);
    setResFilePreview(resType === 'image' ? URL.createObjectURL(file) : null);
    if (!resTitle.trim()) {
      setResTitle(file.name.replace(/\.[^.]+$/, ''));
    }
  };

  const handleAddResource = async (e: React.FormEvent) => {
    e.preventDefault();
    setResError(null);
    const targetFolderId = resFolderId || selectedFolderId || folders[0]?.id || '';
    const supportsDirectUpload = resType === 'pdf' || resType === 'image';
    const useFileUpload = supportsDirectUpload && resInputMode === 'file';

    if (useFileUpload) {
      if (!resFile) {
        setResError(resType === 'image' ? 'يرجى اختيار صورة للرفع.' : 'يرجى اختيار ملف PDF للرفع.');
        return;
      }
      setResUploading(true);
      let fileId: string | undefined;
      let fileUrl = '';
      if (isSupabaseConfigured) {
        const targetFolder = folders.find((f) => f.id === targetFolderId);
        const uploaded = await fileService.uploadFile(resFile, {
          purpose: 'folder_resource',
          folderId: targetFolderId || undefined,
          allowGuest: Boolean(targetFolder?.allowGuest),
        });
        setResUploading(false);
        if (!uploaded.ok || !uploaded.id || !uploaded.url) {
          setResError(uploaded.error ?? 'تعذر رفع الملف إلى الخادم.');
          return;
        }
        fileId = uploaded.id;
        fileUrl = uploaded.url;
      } else {
        const saved = await saveResourceFile(resFile);
        setResUploading(false);
        if (!saved.ok || !saved.id) {
          setResError(saved.error ?? 'تعذر حفظ الملف.');
          return;
        }
        fileId = saved.id;
      }
      const targetFolder = folders.find((f) => f.id === targetFolderId);
      const added = await addFolderResource({
        folderId: targetFolderId,
        resourceType: resType,
        title: resTitle.trim() || resFile.name.replace(/\.[^.]+$/, ''),
        url: fileUrl,
        thumbnailUrl: resThumbUrl.trim() || undefined,
        fileId,
        fileName: resFile.name,
        durationOrSize: formatBytesLabel(resFile.size),
        allowGuest: Boolean(targetFolder?.allowGuest),
      });
      if (!added.ok) {
        setResError(added.error);
        return;
      }
      clearResourceFile();
      setResTitle('');
      setResUrl('');
      setResThumbUrl('');
      setResThumbError(null);
      setResourceModalOpen(false);
      return;
    }

    if (!resTitle.trim() || !resUrl.trim()) {
      setResError('يرجى إدخال العنوان والرابط.');
      return;
    }

    const normalizedUrl =
      resType === 'video' ? safeVideoEmbedUrl(resUrl) : safeHttpsUrl(resUrl);
    if (!normalizedUrl) {
      setResError(
        resType === 'video'
          ? 'رابط الفيديو غير صالح. يرجى لصق رابط فيديو من YouTube أو Google Drive (مثل https://drive.google.com/file/d/...).'
          : 'الرابط غير صالح. يجب أن يبدأ بـ https://.'
      );
      return;
    }

    setResUploading(true);
    const targetFolder = folders.find((f) => f.id === targetFolderId);
    const added = await addFolderResource({
      folderId: targetFolderId,
      resourceType: resType,
      title: resTitle.trim(),
      url: normalizedUrl,
      thumbnailUrl: resThumbUrl.trim() || undefined,
      durationOrSize: resDurationOrSize.trim() || undefined,
      allowGuest: Boolean(targetFolder?.allowGuest),
    });
    setResUploading(false);
    if (!added.ok) {
      setResError(added.error);
      return;
    }
    setResTitle('');
    setResUrl('');
    setResDurationOrSize('');
    setResThumbUrl('');
    setResThumbError(null);
    setResourceModalOpen(false);
  };

  const handleDeleteFolder = (folder: Folder) => {
    const subCount = folders.filter((f) => f.parentId === folder.id).length;
    const msg =
      subCount > 0
        ? `هل أنت متأكد من حذف المجلد «${folder.title}» وجميع المجلدات الفرعية (${subCount}) والملفات بداخله؟`
        : `هل أنت متأكد من حذف المجلد «${folder.title}»؟`;
    if (!window.confirm(msg)) return;
    if (selectedFolderId === folder.id) {
      setSelectedFolderId(folder.parentId ?? null);
    }
    deleteFolder(folder.id);
  };

  const handleOpenAdminResource = async (res: FolderResource) => {
    if (res.fileId) {
      const objUrl = await getAttachmentObjectUrl(res.fileId);
      const safeObj = safeMediaPreviewUrl(objUrl);
      if (safeObj) {
        window.open(safeObj, '_blank', 'noopener,noreferrer');
      }
      return;
    }
    const safeUrl = safeHttpsUrl(res.url);
    if (safeUrl) {
      window.open(safeUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const commitFolderResourceOrder = async (
    folderId: string,
    orderedIds: string[],
    successText: string
  ) => {
    setReorderingResources(true);
    setReorderNotice(null);
    const res = await reorderFolderResources(folderId, orderedIds);
    setReorderingResources(false);
    if (!res.ok) {
      setReorderNotice({ ok: false, text: res.error });
      return;
    }
    setReorderNotice({ ok: true, text: successText });
    window.setTimeout(() => {
      setReorderNotice((curr) => (curr?.text === successText ? null : curr));
    }, 2600);
  };

  const handleMoveResourceStep = (
    folderId: string,
    fullList: FolderResource[],
    visibleList: FolderResource[],
    resId: string,
    delta: -1 | 1
  ) => {
    const visibleIdx = visibleList.findIndex((r) => r.id === resId);
    const targetVisibleIdx = visibleIdx + delta;
    if (visibleIdx === -1 || targetVisibleIdx < 0 || targetVisibleIdx >= visibleList.length) return;
    const neighborId = visibleList[targetVisibleIdx].id;

    const ids = fullList.map((r) => r.id);
    const fromFull = ids.indexOf(resId);
    const toFull = ids.indexOf(neighborId);
    if (fromFull === -1 || toFull === -1) return;
    [ids[fromFull], ids[toFull]] = [ids[toFull], ids[fromFull]];
    void commitFolderResourceOrder(folderId, ids, 'تم حفظ الترتيب الجديد ✓');
  };

  const handleMoveResourceToPosition = (
    folderId: string,
    fullList: FolderResource[],
    resId: string,
    targetOneBased: number
  ) => {
    const ids = fullList.map((r) => r.id);
    const fromIdx = ids.indexOf(resId);
    if (fromIdx === -1) return;
    const clampedTarget = Math.max(0, Math.min(ids.length - 1, Math.round(targetOneBased) - 1));
    setEditingOrderResId(null);
    if (clampedTarget === fromIdx) return;
    const [moved] = ids.splice(fromIdx, 1);
    ids.splice(clampedTarget, 0, moved);
    void commitFolderResourceOrder(
      folderId,
      ids,
      `تم نقل العنصر للمركز #${clampedTarget + 1} ✓`
    );
  };

  const handleDropResource = (
    folderId: string,
    fullList: FolderResource[],
    sourceId: string,
    targetId: string
  ) => {
    setDraggedResId(null);
    setDragOverResId(null);
    if (!sourceId || !targetId || sourceId === targetId) return;
    const ids = fullList.map((r) => r.id);
    const fromIdx = ids.indexOf(sourceId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, moved);
    void commitFolderResourceOrder(folderId, ids, 'تم حفظ الترتيب الجديد بالسحب ✓');
  };

  const handleAutoSortResources = (folderId: string, fullList: FolderResource[]) => {
    const normalizeTitleForSort = (title: string) =>
      title.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
    const sorted = [...fullList].sort((a, b) =>
      normalizeTitleForSort(a.title).localeCompare(normalizeTitleForSort(b.title), undefined, {
        numeric: true,
        sensitivity: 'base',
      })
    );
    const orderedIds = sorted.map((r) => r.id);
    void commitFolderResourceOrder(
      folderId,
      orderedIds,
      `تم ترتيب العناصر تلقائياً بالترتيب الرقمي (1 ← ${orderedIds.length}) وحفظه للطلاب ✓`
    );
  };

  const handleBackfillDriveSizes = async (targets: FolderResource[]) => {
    if (!isSupabaseConfigured || !supabase || targets.length === 0) return;
    setBackfillingDriveSizes(true);
    setReorderNotice(null);
    let updatedCount = 0;
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        setReorderNotice({ ok: false, text: 'يرجى تسجيل الدخول بحساب الأدمن أولاً.' });
        return;
      }
      for (const item of targets) {
        const driveId = extractGoogleDriveFileId(item.url);
        if (!driveId) continue;
        const resp = await fetch('/api/admin/drive-meta', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ fileId: driveId }),
        });
        if (!resp.ok) continue;
        const payload = (await resp.json().catch(() => ({}))) as {
          ok?: boolean;
          sizeLabel?: string | null;
        };
        if (payload.ok && payload.sizeLabel) {
          updateFolderResourceDuration(item.id, payload.sizeLabel);
          updatedCount += 1;
        }
      }
      setReorderNotice(
        updatedCount > 0
          ? { ok: true, text: `تم جلب وحفظ الحجم لـ ${updatedCount} ملف من Google Drive ✓` }
          : {
              ok: false,
              text: 'تعذر قراءة الحجم تلقائياً — تأكد أن مشاركة الملفات على Drive مفتوحة (Anyone with the link).',
            }
      );
    } finally {
      setBackfillingDriveSizes(false);
    }
  };

  const handleCreateExamInFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFolderId || !feTitle.trim()) return;
    const mins = feTimeLimit.trim() === '' ? null : Math.max(1, Number(feTimeLimit) || 30);
    const saved = await save.run(() => createExam({
      folderId: selectedFolderId,
      title: feTitle.trim(),
      description: feDesc.trim() || 'اختبار جديد داخل المادة',
      durationMinutes: mins,
      totalPoints: 1,
      equalWeight: false,
      maxAttempts: 0,
      reviewPolicy: 'after_submit',
      isPublished: fePublished,
      allowGuest: feAllowGuest,
      shuffleQuestions: false,
      allowInstantCheck: true,
    }));
    if (!saved) return;
    setFeTitle('');
    setFeDesc('');
    setFeTimeLimit('30');
    setFePublished(true);
    setFeAllowGuest(false);
    setFolderExamModalOpen(false);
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
    { id: 'users', label: 'المستخدمون', icon: Users },
    { id: 'soc', label: 'SOC', icon: Shield, accent: true },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 pt-6 sm:px-6">
      {/* Admin Top Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs sm:px-5 dark:border-slate-800 dark:bg-[#0D1526]">
        <div className="flex items-center gap-3.5">
          <img
            src="/admin-mascot.webp"
            alt="المدير"
            width={56}
            height={56}
            className="h-14 w-14 shrink-0 rounded-2xl border border-slate-200/80 object-cover shadow-sm dark:border-slate-700/80"
          />
          <div>
            <h1 className="font-heading text-lg font-black text-slate-900 dark:text-white">
              لوحة تحكم الأدمن
            </h1>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              إدارة شاملة للمواد، الاختبارات، التصحيح، المستخدمين، والأمان
            </p>
          </div>
        </div>

        {/* 6 Section Navigation Pills */}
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
                      : 'bg-[#0080FF] text-white shadow-sm shadow-blue-600/25'
                    : t.accent
                      ? 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-cyan-400/60 hover:text-cyan-700 dark:border-slate-800 dark:bg-[#131E33] dark:text-slate-300 dark:hover:text-cyan-300'
                      : 'border border-slate-200 bg-slate-50/80 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-[#131E33] dark:text-slate-300 dark:hover:bg-[#1A2844]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
                {t.badge !== undefined && t.badge > 0 && (
                  <span
                    className={`flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-black ${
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

      {/* TAB 2: Folders Management + Inside-Folder Content Explorer */}
      {tab === 'folders' && (() => {
        const selectedFolder = selectedFolderId
          ? folders.find((f) => f.id === selectedFolderId) ?? null
          : null;

        if (selectedFolder) {
          const breadcrumb = getFolderBreadcrumb(selectedFolder.id);
          const childFolders = folders.filter((f) => f.parentId === selectedFolder.id);
          const folderYear =
            ACADEMIC_YEARS.find((y) => y.id === selectedFolder.academicYearId)?.nameAr ??
            'الفرقة 2';
          const folderExams = exams.filter((e) => e.folderId === selectedFolder.id);
          const activeResources = resources
            .filter((r) => r.folderId === selectedFolder.id && !r.isArchived)
            .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
          const visibleResources =
            folderResFilter === 'all'
              ? activeResources
              : activeResources.filter((r) => r.resourceType === folderResFilter);

          const resMeta: Record<
            ResourceType,
            { label: string; icon: React.FC<{ className?: string }>; badgeCls: string }
          > = {
            pdf: {
              label: 'ملف PDF',
              icon: FileText,
              badgeCls: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
            },
            video: {
              label: 'فيديو',
              icon: Video,
              badgeCls: 'bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300',
            },
            image: {
              label: 'صورة',
              icon: ImageIcon,
              badgeCls: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
            },
            link: {
              label: 'رابط',
              icon: Link2,
              badgeCls: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300',
            },
          };

          return (
            <div className="space-y-5">
              {/* Interactive Breadcrumb Bar */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFolderId(null);
                    setFolderResFilter('all');
                  }}
                  className="rounded-lg px-2.5 py-1 transition hover:bg-slate-100 hover:text-[#0080FF] dark:hover:bg-slate-800 dark:hover:text-sky-400"
                >
                  كل المجلدات
                </button>
                {breadcrumb.map((crumb, idx) => {
                  const isCurrent = idx === breadcrumb.length - 1;
                  return (
                    <React.Fragment key={crumb.id}>
                      <span className="text-slate-400">/</span>
                      {isCurrent ? (
                        <span className="rounded-lg bg-blue-50 px-2.5 py-1 font-extrabold text-[#0080FF] dark:bg-blue-950/60 dark:text-sky-300">
                          {crumb.title}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedFolderId(crumb.id);
                            setFolderResFilter('all');
                          }}
                          className="rounded-lg px-2.5 py-1 transition hover:bg-slate-100 hover:text-[#0080FF] dark:hover:bg-slate-800 dark:hover:text-sky-400"
                        >
                          {crumb.title}
                        </button>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>

              {/* Inside-Folder Top Header & Quick Actions */}
              <div className="app-card overflow-hidden rounded-3xl">
                <div className="flex flex-wrap items-center justify-between gap-4 p-5">
                  <div className="flex min-w-0 items-center gap-3.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFolderId(selectedFolder.parentId ?? null);
                        setFolderResFilter('all');
                      }}
                      title="رجوع للمستوى السابق"
                      className="touch-target flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      <ArrowRight className="h-4 w-4" />
                    </button>

                    <div className="flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-bl from-[#062554] via-[#0B4B9E] to-[#0080FF] text-white shadow-xs">
                      {selectedFolder.coverImageUrl ? (
                        <FolderCoverImage
                          src={selectedFolder.coverImageUrl}
                          alt={selectedFolder.title}
                          fit={selectedFolder.coverFit ?? 'auto'}
                          compact
                          zoomOnHover={false}
                        />
                      ) : (
                        <FolderOpen className="h-5 w-5" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate font-heading text-lg font-black text-slate-900 dark:text-white">
                          {selectedFolder.title}
                        </h2>
                        {selectedFolder.code.trim() && (
                          <span
                            dir="ltr"
                            className="rounded-md bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#0080FF] dark:bg-blue-950/60 dark:text-sky-300"
                          >
                            {selectedFolder.code}
                          </span>
                        )}
                        <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                          {folderYear}
                        </span>
                      </div>
                      {selectedFolder.description && (
                        <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                          {selectedFolder.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        updateFolder(selectedFolder.id, {
                          isExamFolder: !selectedFolder.isExamFolder,
                        })
                      }
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
                        selectedFolder.isExamFolder
                          ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-600/60 dark:bg-amber-950/50 dark:text-amber-300'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-amber-300 hover:bg-amber-50/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Star
                        className={`h-3.5 w-3.5 ${
                          selectedFolder.isExamFolder
                            ? 'fill-amber-400 text-amber-500'
                            : 'text-slate-400'
                        }`}
                      />
                      <span>
                        {selectedFolder.isExamFolder ? 'مجلد امتحانات مميز ★' : 'تمييز كمجلد امتحانات'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openFolderEdit(selectedFolder)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      تعديل المجلد
                    </button>

                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-extrabold text-[#0080FF] transition hover:border-blue-300 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-400 dark:hover:border-sky-500/50 dark:hover:bg-slate-800 dark:hover:text-sky-300">
                      <ImageIcon className="h-3.5 w-3.5" />
                      <span>تغيير الغلاف</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleFolderCoverUpload(selectedFolder.id, file);
                          e.target.value = '';
                        }}
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => openFolderCreate(selectedFolder.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      <FolderPlus className="h-3.5 w-3.5 text-amber-500" />
                      مجلد فرعي
                    </button>

                    <button
                      type="button"
                      onClick={() => openResourceModalForFolder(selectedFolder.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-extrabold text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      <Upload className="h-3.5 w-3.5 text-[#0080FF] dark:text-sky-400" />
                      إضافة ملف / مورد
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleFolderGuest(selectedFolder)}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
                        selectedFolder.allowGuest
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-700/80 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      {selectedFolder.allowGuest ? (
                        <>
                          <Globe className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          متاح للزوار ✓
                        </>
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5 text-slate-400" />
                          مقفول عن الزوار
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={openFolderExam}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#0080FF] px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#0861C5]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      إنشاء اختبار هنا
                    </button>
                  </div>
                </div>
              </div>

              {coverNotice && (
                <div className="rounded-2xl bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                  {coverNotice}
                </div>
              )}

              {/* Section 1: Exams inside this folder (First Priority) */}
              <div className="app-card space-y-4 rounded-3xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ClipboardList className="h-4 w-4 text-[#0080FF] dark:text-sky-400" />
                    <h3 className="font-heading text-base font-black text-slate-900 dark:text-white">
                      الاختبارات داخل المجلد ({folderExams.length})
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={openFolderExam}
                    className="inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-extrabold text-[#0080FF] transition hover:bg-[#0080FF] hover:text-white dark:border-blue-800/70 dark:bg-blue-950/50 dark:text-sky-300 dark:hover:bg-[#0080FF] dark:hover:text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    اختبار جديد
                  </button>
                </div>

                {folderExams.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center dark:border-slate-800">
                    <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      لا توجد اختبارات داخل هذا المجلد حتى الآن.
                    </p>
                    <button
                      type="button"
                      onClick={openFolderExam}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#0080FF] px-4 py-2 text-xs font-extrabold text-white transition hover:bg-[#0861C5]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      إنشاء أول اختبار هنا
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                    {folderExams.map((ex) => {
                      const qCount = getQuestionsForExam(ex.id).length;
                      return (
                        <div
                          key={ex.id}
                          className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/85 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-[#111B2E]"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <h4 className="font-heading text-sm font-black text-slate-900 dark:text-white">
                                {ex.title}
                              </h4>
                              <div className="flex shrink-0 items-center gap-1.5">
                                {ex.allowGuest && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-extrabold text-[#0080FF] dark:bg-sky-500/15 dark:text-sky-300">
                                    <Globe className="h-3 w-3" />
                                    للزوار
                                  </span>
                                )}
                                <span
                                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                                    ex.isPublished
                                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                      : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                  }`}
                                >
                                  {ex.isPublished ? 'منشور' : 'مسودة'}
                                </span>
                              </div>
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                              <span>{qCount} سؤال</span>
                              <span>•</span>
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                {ex.durationMinutes ? `${ex.durationMinutes} دقيقة` : 'مفتوح الوقت'}
                              </span>
                              <span>•</span>
                              <span>من {ex.totalPoints} درجات</span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3 dark:border-slate-800">
                            <button
                              type="button"
                              onClick={() => updateExam(ex.id, { allowGuest: !ex.allowGuest })}
                              className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-extrabold transition ${
                                ex.allowGuest
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                              }`}
                            >
                              {ex.allowGuest ? (
                                <>
                                  <Globe className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                  متاح للزوار
                                </>
                              ) : (
                                <>
                                  <Lock className="h-3.5 w-3.5 text-slate-400" />
                                  إتاحة للزوار
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => updateExam(ex.id, { isPublished: !ex.isPublished })}
                              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-extrabold text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
                            >
                              {ex.isPublished ? (
                                <>
                                  <EyeOff className="h-3.5 w-3.5" />
                                  إخفاء
                                </>
                              ) : (
                                <>
                                  <Eye className="h-3.5 w-3.5 text-emerald-500" />
                                  نشر
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPendingExamId(ex.id);
                                setTab('tests');
                              }}
                              className="inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-extrabold text-[#0080FF] transition hover:bg-[#0080FF] hover:text-white dark:border-blue-800/70 dark:bg-blue-950/50 dark:text-sky-300 dark:hover:bg-[#0080FF] dark:hover:text-white"
                            >
                              <span>إدارة الأسئلة والإعدادات</span>
                              <ArrowLeft className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Section 2: Nested Subfolders inside this folder */}
              <div className="app-card space-y-4 rounded-3xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FolderIcon className="h-4 w-4 text-amber-500" />
                    <h3 className="font-heading text-base font-black text-slate-900 dark:text-white">
                      المجلدات الفرعية ({childFolders.length})
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => openFolderCreate(selectedFolder.id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-extrabold text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
                  >
                    <FolderPlus className="h-3.5 w-3.5 text-amber-500" />
                    إضافة مجلد فرعي
                  </button>
                </div>

                {childFolders.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-6 text-center dark:border-slate-800">
                    <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      لا توجد مجلدات فرعية هنا بعد — يمكنك تنظيم المحاضرات أو الوحدات في مجلدات فرعية.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                    {childFolders.map((sub) => {
                      const subChildren = folders.filter((f) => f.parentId === sub.id).length;
                      const subExams = exams.filter((e) => e.folderId === sub.id).length;
                      const subRes = resources.filter(
                        (r) => r.folderId === sub.id && !r.isArchived
                      ).length;

                      return (
                        <div
                          key={sub.id}
                          onClick={() => {
                            setSelectedFolderId(sub.id);
                            setFolderResFilter('all');
                          }}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedFolderId(sub.id);
                              setFolderResFilter('all');
                            }
                          }}
                          className={`group flex cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/85 bg-slate-50/70 transition hover:border-[#0080FF]/50 dark:border-slate-800 dark:bg-[#111B2E] ${
                            sub.isArchived ? 'opacity-60' : ''
                          }`}
                        >
                          <div className="relative flex h-28 w-full items-center justify-center overflow-hidden bg-gradient-to-bl from-[#0B2D5C] via-[#124B96] to-[#0080FF] text-white">
                            {sub.coverImageUrl ? (
                              <FolderCoverImage
                                src={sub.coverImageUrl}
                                alt={sub.title}
                                fit={sub.coverFit ?? 'auto'}
                              />
                            ) : (
                              <FolderIcon className="h-7 w-7 text-white/85 transition duration-300 group-hover:scale-110" />
                            )}
                            {sub.code.trim() && (
                              <span
                                dir="ltr"
                                className="absolute top-2 right-2 rounded-md bg-slate-950/65 px-2 py-0.5 font-mono text-[10px] font-extrabold text-white"
                              >
                                {sub.code}
                              </span>
                            )}
                            <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-md bg-slate-950/65 px-2 py-0.5 text-[10px] font-bold text-white group-hover:bg-[#0080FF]">
                              <span>فتح</span>
                              <ArrowLeft className="h-3 w-3" />
                            </span>
                          </div>

                          <div className="p-3.5">
                            <h4 className="truncate font-heading text-sm font-black text-slate-900 group-hover:text-[#0080FF] dark:text-white dark:group-hover:text-sky-400">
                              {sub.title}
                            </h4>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                              {subChildren > 0 && (
                                <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                                  {subChildren} فرعي
                                </span>
                              )}
                              <span className="rounded bg-slate-200/70 px-1.5 py-0.5 dark:bg-slate-800">
                                {subExams} امتحان
                              </span>
                              <span className="rounded bg-slate-200/70 px-1.5 py-0.5 dark:bg-slate-800">
                                {subRes} ملف
                              </span>
                              {sub.isExamFolder && (
                                <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                                  <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-500" />
                                  مجلد امتحانات
                                </span>
                              )}
                            </div>

                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-200/70 pt-2.5 dark:border-slate-800"
                            >
                              <button
                                type="button"
                                onClick={() => openFolderEdit(sub)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-extrabold text-slate-700 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                              >
                                <Edit3 className="h-3 w-3" />
                                تعديل
                              </button>
                              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#0080FF] transition hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-400 dark:hover:bg-slate-800">
                                <ImageIcon className="h-3 w-3" />
                                غلاف
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp"
                                  className="hidden"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    if (file) handleFolderCoverUpload(sub.id, file);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() => updateFolder(sub.id, { isExamFolder: !sub.isExamFolder })}
                                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
                                  sub.isExamFolder
                                    ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-600/60 dark:bg-amber-950/50 dark:text-amber-300'
                                    : 'border-slate-200 bg-white text-slate-600 hover:border-amber-300 hover:bg-amber-50/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                                }`}
                              >
                                <Star
                                  className={`h-3 w-3 ${
                                    sub.isExamFolder ? 'fill-amber-400 text-amber-500' : 'text-slate-400'
                                  }`}
                                />
                                امتحانات
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleFolderGuest(sub)}
                                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
                                  sub.allowGuest
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                                }`}
                              >
                                {sub.allowGuest ? (
                                  <>
                                    <Globe className="h-3 w-3" />
                                    للزوار
                                  </>
                                ) : (
                                  <>
                                    <Lock className="h-3 w-3" />
                                    مقفول
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => updateFolder(sub.id, { isArchived: !sub.isArchived })}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-extrabold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                              >
                                {sub.isArchived ? (
                                  <>
                                    <Eye className="h-3 w-3 text-emerald-500" />
                                    إظهار
                                  </>
                                ) : (
                                  <>
                                    <EyeOff className="h-3 w-3" />
                                    إخفاء
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteFolder(sub)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-extrabold text-rose-600 transition hover:bg-rose-600 hover:text-white dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-600 dark:hover:text-white"
                              >
                                <Trash2 className="h-3 w-3" />
                                حذف
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Section B: Files & Resources inside this folder */}
              <div className="app-card space-y-4 rounded-3xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-[#0080FF] dark:text-sky-400" />
                      <h3 className="font-heading text-base font-black text-slate-900 dark:text-white">
                        الملفات والموارد ({activeResources.length})
                      </h3>
                      {reorderingResources && (
                        <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-extrabold text-[#0080FF] dark:bg-sky-950/60 dark:text-sky-300">
                          جاري حفظ الترتيب...
                        </span>
                      )}
                    </div>
                    {activeResources.length > 1 && (
                      <p className="mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        اسحب أي عنصر لتغيير مكانه، أو استخدم أسهم ↑↓، أو اضغط على رقم الترتيب # لنقله فوراً.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(() => {
                      const missingDriveSizes = activeResources.filter(
                        (r) => !r.durationOrSize && Boolean(extractGoogleDriveFileId(r.url))
                      );
                      if (missingDriveSizes.length === 0 || !isSupabaseConfigured) return null;
                      return (
                        <button
                          type="button"
                          disabled={backfillingDriveSizes}
                          onClick={() => void handleBackfillDriveSizes(missingDriveSizes)}
                          title="قراءة الحجم تلقائياً (MB) من Google Drive للملفات التي لا يظهر حجمها"
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-extrabold text-emerald-700 transition hover:bg-emerald-600 hover:text-white disabled:opacity-50 dark:border-emerald-500/35 dark:bg-emerald-950/40 dark:text-emerald-200 dark:hover:bg-emerald-600 dark:hover:text-white"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>
                            {backfillingDriveSizes
                              ? 'جاري جلب الأحجام...'
                              : `جلب حجم Drive (${missingDriveSizes.length})`}
                          </span>
                        </button>
                      );
                    })()}
                    {activeResources.length > 1 && (
                      <button
                        type="button"
                        disabled={reorderingResources}
                        onClick={() => handleAutoSortResources(selectedFolder.id, activeResources)}
                        title="ترتيب تلقائي حسب الاسم والأرقام (مثلاً Lec01 ثم Lec02 حتى Lec21)"
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-extrabold text-indigo-700 transition hover:bg-indigo-600 hover:text-white disabled:opacity-50 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-600 dark:hover:text-white"
                      >
                        <ArrowUpDown className="h-3.5 w-3.5" />
                        <span>ترتيب تلقائي (1 ← {activeResources.length})</span>
                      </button>
                    )}
                    {(
                      [
                        { id: 'all', label: 'الكل' },
                        { id: 'pdf', label: 'PDF' },
                        { id: 'video', label: 'فيديو' },
                        { id: 'image', label: 'صور' },
                        { id: 'link', label: 'روابط' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFolderResFilter(f.id)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                          folderResFilter === f.id
                            ? 'bg-[#0080FF] text-white shadow-xs'
                            : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {reorderNotice && (
                  <div
                    className={`rounded-2xl border px-3.5 py-2.5 text-xs font-extrabold ${
                      reorderNotice.ok
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200'
                        : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
                    }`}
                  >
                    {reorderNotice.text}
                  </div>
                )}

                {visibleResources.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center dark:border-slate-800">
                    <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      لا توجد ملفات أو موارد مضافة في هذا القسم بعد.
                    </p>
                    <button
                      type="button"
                      onClick={() => openResourceModalForFolder(selectedFolder.id)}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-extrabold text-slate-700 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      <Upload className="h-3.5 w-3.5 text-[#0080FF] dark:text-sky-400" />
                      إضافة ملف / فيديو / رابط الآن
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {visibleResources.map((res, visibleIdx) => {
                      const fullIdx = activeResources.findIndex((r) => r.id === res.id);
                      const displayPos = fullIdx >= 0 ? fullIdx + 1 : visibleIdx + 1;
                      const meta = resMeta[res.resourceType];
                      const ResIcon = meta.icon;
                      const previewSrc =
                        res.thumbnailUrl ||
                        (res.resourceType === 'video'
                          ? safeVideoThumbnailUrl(res.url)
                          : res.resourceType === 'image'
                            ? res.url
                            : null);
                      const isDragging = draggedResId === res.id;
                      const isDragTarget = dragOverResId === res.id && draggedResId !== res.id;

                      return (
                        <div
                          key={res.id}
                          draggable={activeResources.length > 1 && !reorderingResources}
                          onDragStart={(e) => {
                            setDraggedResId(res.id);
                            e.dataTransfer.effectAllowed = 'move';
                            try {
                              e.dataTransfer.setData('text/plain', res.id);
                            } catch {
                              // ignore restricted dataTransfer
                            }
                          }}
                          onDragOver={(e) => {
                            if (!draggedResId || draggedResId === res.id) return;
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            if (dragOverResId !== res.id) setDragOverResId(res.id);
                          }}
                          onDragLeave={() => {
                            if (dragOverResId === res.id) setDragOverResId(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            const sourceId =
                              draggedResId || e.dataTransfer.getData('text/plain') || '';
                            handleDropResource(selectedFolder.id, activeResources, sourceId, res.id);
                          }}
                          onDragEnd={() => {
                            setDraggedResId(null);
                            setDragOverResId(null);
                          }}
                          className={`flex items-center justify-between gap-2.5 rounded-2xl border p-3 transition ${
                            isDragTarget
                              ? 'border-2 border-[#0080FF] bg-blue-50/90 shadow-md dark:border-sky-400 dark:bg-sky-950/45'
                              : isDragging
                                ? 'border-dashed border-blue-400 bg-blue-50/40 opacity-55 dark:border-sky-500 dark:bg-sky-950/25'
                                : 'border-slate-200/85 bg-slate-50/60 hover:border-blue-300/80 dark:border-slate-800 dark:bg-[#111B2E] dark:hover:border-sky-500/40'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            {activeResources.length > 1 && (
                              <div className="flex shrink-0 flex-col items-center gap-1">
                                <span
                                  title="اسحب لتغيير الترتيب"
                                  className="cursor-grab text-slate-400 hover:text-[#0080FF] active:cursor-grabbing dark:text-slate-500 dark:hover:text-sky-400"
                                >
                                  <GripVertical className="h-4 w-4" />
                                </span>
                                {editingOrderResId === res.id ? (
                                  <input
                                    type="number"
                                    min={1}
                                    max={activeResources.length}
                                    autoFocus
                                    value={editingOrderValue}
                                    onChange={(e) => setEditingOrderValue(e.target.value)}
                                    onBlur={() => {
                                      const n = Number(editingOrderValue);
                                      if (Number.isFinite(n) && n >= 1) {
                                        handleMoveResourceToPosition(
                                          selectedFolder.id,
                                          activeResources,
                                          res.id,
                                          n
                                        );
                                      } else {
                                        setEditingOrderResId(null);
                                      }
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        const n = Number(editingOrderValue);
                                        if (Number.isFinite(n) && n >= 1) {
                                          handleMoveResourceToPosition(
                                            selectedFolder.id,
                                            activeResources,
                                            res.id,
                                            n
                                          );
                                        }
                                      } else if (e.key === 'Escape') {
                                        setEditingOrderResId(null);
                                      }
                                    }}
                                    className="w-11 rounded-md border border-[#0080FF] bg-white px-1 py-0.5 text-center font-mono text-[11px] font-black text-slate-900 outline-none dark:bg-slate-900 dark:text-white"
                                  />
                                ) : (
                                  <button
                                    type="button"
                                    title="اضغط لكتابة رقم الترتيب الجديد مباشرة"
                                    onClick={() => {
                                      setEditingOrderResId(res.id);
                                      setEditingOrderValue(String(displayPos));
                                    }}
                                    className="cursor-pointer rounded-md bg-white px-1.5 py-0.5 font-mono text-[10px] font-black text-[#0B3C7D] ring-1 ring-slate-200 transition hover:bg-[#0080FF] hover:text-white hover:ring-[#0080FF] dark:bg-slate-900 dark:text-sky-300 dark:ring-slate-700"
                                  >
                                    #{displayPos}
                                  </button>
                                )}
                              </div>
                            )}

                            <div className={`relative flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl ${meta.badgeCls}`}>
                              {previewSrc ? (
                                <ProtectedImage
                                  src={previewSrc}
                                  alt={res.title}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <ResIcon className="h-4.5 w-4.5" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="break-words font-heading text-sm font-bold text-slate-900 dark:text-white">
                                {res.title}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                <span className={`rounded-md px-1.5 py-0.5 text-[10px] ${meta.badgeCls}`}>
                                  {meta.label}
                                </span>
                                {res.durationOrSize && <span>{res.durationOrSize}</span>}
                                {res.thumbnailUrl && (
                                  <button
                                    type="button"
                                    onClick={() => updateFolderResourceThumbnail(res.id, undefined)}
                                    className="cursor-pointer rounded-md bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 hover:bg-rose-100 hover:text-rose-700 dark:bg-slate-800 dark:text-slate-300"
                                  >
                                    إزالة الغلاف
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            {visibleResources.length > 1 && (
                              <div className="flex flex-col gap-0.5">
                                <button
                                  type="button"
                                  disabled={visibleIdx <= 0 || reorderingResources}
                                  onClick={() =>
                                    handleMoveResourceStep(
                                      selectedFolder.id,
                                      activeResources,
                                      visibleResources,
                                      res.id,
                                      -1
                                    )
                                  }
                                  title="تقديم خطوة لأعلى"
                                  className="flex h-[18px] w-7 cursor-pointer items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition hover:border-[#0080FF] hover:text-[#0080FF] disabled:cursor-not-allowed disabled:opacity-35 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                                >
                                  <ArrowUp className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={
                                    visibleIdx >= visibleResources.length - 1 || reorderingResources
                                  }
                                  onClick={() =>
                                    handleMoveResourceStep(
                                      selectedFolder.id,
                                      activeResources,
                                      visibleResources,
                                      res.id,
                                      1
                                    )
                                  }
                                  title="تأخير خطوة لأسفل"
                                  className="flex h-[18px] w-7 cursor-pointer items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition hover:border-[#0080FF] hover:text-[#0080FF] disabled:cursor-not-allowed disabled:opacity-35 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                                >
                                  <ArrowDown className="h-3 w-3" />
                                </button>
                              </div>
                            )}
                            <label
                              title={res.thumbnailUrl ? 'تغيير صورة الغلاف' : 'إضافة صورة غلاف للمورد'}
                              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-blue-300 hover:bg-blue-50 hover:text-[#0080FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-sky-500/50 dark:hover:bg-slate-800 dark:hover:text-sky-300"
                            >
                              <ImageIcon className="h-4 w-4" />
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                className="hidden"
                                onChange={(e) => {
                                  void handleExistingResourceThumbUpload(
                                    res.id,
                                    res.folderId,
                                    e.target.files?.[0]
                                  );
                                  e.target.value = '';
                                }}
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => void handleOpenAdminResource(res)}
                              title={res.fileId ? 'فتح الملف المرفوع' : 'فتح الرابط'}
                              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-[#0080FF] transition hover:border-blue-300 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-400 dark:hover:border-sky-500/50 dark:hover:bg-slate-800 dark:hover:text-sky-300"
                            >
                              <ExternalLink className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => archiveFolderResource(res.id)}
                              title="أرشفة المورد"
                              className="flex h-9 w-9 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-600 hover:text-white dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-600 dark:hover:text-white"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        }

        const rootFolders = folders.filter((f) => !f.parentId);
        const yearGroups = ACADEMIC_YEARS.map((y) => ({
          year: y,
          items: rootFolders.filter((f) => f.academicYearId === y.id),
        })).filter((g) => g.items.length > 0 && (folderYearFilter === 0 || g.year.id === folderYearFilter));

        const renderRootFolderCard = (folder: Folder) => {
          const yr =
            ACADEMIC_YEARS.find((y) => y.id === folder.academicYearId)?.nameAr ?? 'الفرقة 2';
          const subCount = folders.filter((f) => f.parentId === folder.id).length;
          const exCount = exams.filter((e) => e.folderId === folder.id).length;
          const resCount = resources.filter(
            (r) => r.folderId === folder.id && !r.isArchived
          ).length;

          return (
            <div
              key={folder.id}
              onClick={() => {
                setSelectedFolderId(folder.id);
                setFolderResFilter('all');
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedFolderId(folder.id);
                  setFolderResFilter('all');
                }
              }}
              className={`app-card group cursor-pointer overflow-hidden rounded-3xl text-right transition hover:border-[#0080FF]/50 focus:outline-none focus:ring-2 focus:ring-[#0080FF] ${
                folder.isArchived ? 'opacity-60' : ''
              }`}
            >
              {/* Balanced Cover Preview Banner */}
              <div className="relative flex h-40 w-full items-center justify-center overflow-hidden bg-gradient-to-bl from-[#062554] via-[#0B4B9E] to-[#0080FF] text-white">
                {folder.coverImageUrl ? (
                  <FolderCoverImage
                    src={folder.coverImageUrl}
                    alt={folder.title}
                    fit={folder.coverFit ?? 'auto'}
                  />
                ) : (
                  <FolderIcon className="h-9 w-9 text-white/85 transition duration-300 group-hover:scale-110" />
                )}
                {folder.code.trim() && (
                  <span
                    dir="ltr"
                    className="absolute top-2.5 right-2.5 z-20 rounded-lg bg-slate-950/70 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-white"
                  >
                    {folder.code}
                  </span>
                )}
                {folder.isExamFolder && (
                  <span className="absolute top-2.5 left-2.5 z-20 inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-0.5 text-[10px] font-black text-slate-950 shadow-xs">
                    <Star className="h-3 w-3 fill-slate-950" />
                    مجلد امتحانات
                  </span>
                )}
                <span className="absolute bottom-2.5 left-2.5 z-20 inline-flex items-center gap-1 rounded-lg bg-slate-950/70 px-2.5 py-1 text-[11px] font-bold text-white opacity-95 transition group-hover:bg-[#0080FF]">
                  <span>عرض المحتوى</span>
                  <ArrowLeft className="h-3 w-3" />
                </span>
              </div>

              <div className="p-5">
                <div className="min-w-0">
                  <h3 className="truncate font-heading text-base font-black text-slate-900 transition-colors group-hover:text-[#0080FF] dark:text-white dark:group-hover:text-sky-400">
                    {folder.title}
                  </h3>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      {yr}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 ${
                        folder.allowGuest
                          ? 'bg-sky-50 text-[#0080FF] dark:bg-sky-500/15 dark:text-sky-300'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {folder.allowGuest ? (
                        <>
                          <Globe className="h-3 w-3" />
                          متاح للزوار
                        </>
                      ) : (
                        <>
                          <Lock className="h-3 w-3" />
                          للمسجلين فقط
                        </>
                      )}
                    </span>
                    {subCount > 0 && (
                      <span className="rounded-md bg-amber-50 px-2 py-0.5 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                        {subCount} مجلد فرعي
                      </span>
                    )}
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {exCount} امتحان
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {resCount} ملف
                    </span>
                  </div>
                </div>

                {/* Clear Labeled Action Buttons (No Mystery Icons) */}
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3.5 dark:border-slate-800"
                >
                  <button
                    type="button"
                    onClick={() => openFolderEdit(folder)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-extrabold text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    تعديل
                  </button>

                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-extrabold text-[#0080FF] transition hover:border-blue-300 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-400 dark:hover:bg-slate-800">
                    <ImageIcon className="h-3.5 w-3.5" />
                    غلاف
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleFolderCoverUpload(folder.id, file);
                        e.target.value = '';
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => handleToggleFolderGuest(folder)}
                    title="عند إتاحة المجلد الرئيسي للزوار، كل ما بداخله يُتاح تلقائياً ويمكنك قفل أي عنصر محدد"
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-extrabold transition ${
                      folder.allowGuest
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-[#0080FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {folder.allowGuest ? (
                      <>
                        <Globe className="h-3.5 w-3.5" />
                        متاح للزوار
                      </>
                    ) : (
                      <>
                        <Lock className="h-3.5 w-3.5" />
                        إتاحة للزوار
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => updateFolder(folder.id, { isArchived: !folder.isArchived })}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-extrabold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    {folder.isArchived ? (
                      <>
                        <Eye className="h-3.5 w-3.5 text-emerald-500" />
                        إظهار
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-3.5 w-3.5" />
                        إخفاء
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDeleteFolder(folder)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-extrabold text-rose-600 transition hover:bg-rose-600 hover:text-white dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-400 dark:hover:bg-rose-600 dark:hover:text-white"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    حذف
                  </button>
                </div>
              </div>
            </div>
          );
        };

        return (
        <div className="space-y-5">
          <div className="app-card space-y-4 rounded-3xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-heading text-lg font-black text-slate-900 dark:text-white">
                  إدارة المجلدات ({rootFolders.length})
                </h2>
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  اضغط على أي مجلد لعرض المجلدات الفرعية والاختبارات والملفات بداخله — وعند إتاحة المجلد الرئيسي للزوار يُتاح كل ما بداخله تلقائياً
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openResourceModalForFolder()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-extrabold text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <Upload className="h-4 w-4 text-[#0080FF] dark:text-sky-400" />
                  رفع ملف / مورد
                </button>
                <button
                  type="button"
                  onClick={() => openFolderCreate(null)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0080FF] px-5 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#0861C5]"
                >
                  <FolderPlus className="h-4 w-4" />
                  إضافة مجلد
                </button>
              </div>
            </div>

            {/* Academic Year Filter Tabs */}
            <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3.5 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setFolderYearFilter(0)}
                className={`cursor-pointer rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
                  folderYearFilter === 0
                    ? 'bg-[#0E335D] text-white shadow-xs dark:bg-[#0080FF]'
                    : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                كل الفرق ({rootFolders.length})
              </button>
              {ACADEMIC_YEARS.map((y) => {
                const count = rootFolders.filter((f) => f.academicYearId === y.id).length;
                return (
                  <button
                    key={y.id}
                    type="button"
                    onClick={() => setFolderYearFilter(y.id)}
                    className={`cursor-pointer rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
                      folderYearFilter === y.id
                        ? 'bg-[#0080FF] text-white shadow-xs'
                        : 'border border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    {y.nameAr} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {coverNotice && (
            <div className="rounded-2xl bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
              {coverNotice}
            </div>
          )}

          {yearGroups.length === 0 ? (
            <div className="app-card rounded-3xl p-10 text-center">
              <p className="text-sm font-bold text-slate-500 dark:text-slate-400">
                لا توجد مجلدات مضافة لهذه الفرقة بعد.
              </p>
            </div>
          ) : (
            <div className="space-y-7">
              {yearGroups.map(({ year, items }) => (
                <section key={year.id} className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#0080FF]" />
                      <h3 className="font-heading text-base font-black text-slate-900 dark:text-white">
                        {year.nameAr}
                      </h3>
                      <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-mono text-[11px] font-black text-[#0080FF] dark:bg-sky-500/15 dark:text-sky-300">
                        {items.length} مادة
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {items.map(renderRootFolderCard)}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
        );
      })()}

      {/* TAB 3: Tests & Questions Management */}
      {tab === 'tests' && (
        <AdminTestsTab
          initialExamId={pendingExamId}
          initialEditSummaryExamId={pendingExamSummaryId}
          onClearInitialExam={() => {
            setPendingExamId(null);
            setPendingExamSummaryId(null);
          }}
        />
      )}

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
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-heading text-sm font-black text-slate-900 dark:text-white">
                          {item.studentName}
                        </span>
                        <span className="text-slate-400">•</span>
                        <span className="text-xs font-bold text-[#0080FF]">{item.examTitle}</span>
                        {item.isTerminated && (
                          <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[10px] font-extrabold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
                            تم إنهاؤه إدارياً
                          </span>
                        )}
                      </div>
                      <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-800">
                        الدرجة الخام: {item.rawPoints}
                      </span>
                    </div>

                    <div className="rounded-2xl bg-slate-50 p-4 text-sm dark:bg-slate-800/60">
                      <div className="text-xs font-bold text-slate-500">السؤال:</div>
                      <div className="mt-1 font-bold text-slate-900 dark:text-white">{item.prompt}</div>
                      <div className="mt-3 text-xs font-bold text-slate-500">إجابة الطالب:</div>
                      {item.isEmptyAnswer ? (
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-xs font-bold text-amber-800 dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-300">
                          <span>لم يكتب الطالب إجابة على هذا السؤال المقالي.</span>
                          {item.manualRawScore === null && (
                            <button
                              type="button"
                              onClick={() =>
                                gradeEssayAnswer(
                                  item.attemptId,
                                  item.questionId,
                                  0,
                                  'لم يتم تقديم إجابة',
                                  'إجابة مقالية فارغة'
                                )
                              }
                              className="rounded-lg bg-amber-600 px-3 py-1 text-[11px] font-extrabold text-white transition hover:bg-amber-700"
                            >
                              منح 0 وإغلاق
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="mt-1 whitespace-pre-wrap text-slate-800 dark:text-slate-200">
                          {item.answerText || '—'}
                        </div>
                      )}
                      {item.attachmentDataUrl && (
                        <ProtectedImage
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

      {/* TAB 5: User & Role Management (Image 8 + Full Student Profile Modal) */}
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
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setInspectingUserId(u.userId)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 font-extrabold text-[#0080FF] transition hover:bg-[#0080FF] hover:text-white dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
                          >
                            <User className="h-3.5 w-3.5" />
                            البروفايل والتعديل
                          </button>

                          {u.userId === currentUser.userId ? (
                            <span className="text-[11px] font-bold text-slate-400">حسابك الحالي</span>
                          ) : u.role === 'admin' ? (
                            <button
                              type="button"
                              onClick={() => updateUserRole(u.userId, 'student')}
                              className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 font-extrabold text-rose-600 hover:bg-rose-600 hover:text-white dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                            >
                              إلغاء الأدمن
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => updateUserRole(u.userId, 'admin')}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E335D] px-3 py-1.5 font-extrabold text-white transition hover:bg-[#0080FF]"
                            >
                              <Crown className="h-3.5 w-3.5 text-[#FFE866]" />
                              منح أدمن
                            </button>
                          )}
                        </div>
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

      {/* MODAL: Create / Edit Folder (Root or Nested Subfolder) */}
      {folderModalOpen && (
        <ModalLayer onDismiss={() => !save.pending && setFolderModalOpen(false)} className="z-50 flex items-center justify-center bg-slate-950/65 p-3 sm:p-4">
          <form onSubmit={handleSaveFolder} className="app-card flex w-full max-w-md flex-col overflow-hidden rounded-3xl p-6">
            <div className="flex shrink-0 items-center justify-between">
              <div>
                <h3 className="font-heading text-base font-black text-slate-900 dark:text-white">
                  {editingFolder
                    ? 'تعديل المجلد'
                    : fldParentId
                      ? 'إضافة مجلد فرعي'
                      : 'إضافة مجلد جديد'}
                </h3>
                {fldParentId && !editingFolder && (
                  <p className="mt-0.5 text-[11px] font-bold text-[#0080FF] dark:text-sky-400">
                    داخل: {getFolderPathLabel(fldParentId)}
                  </p>
                )}
              </div>
              <button
                aria-label="إغلاق"
                type="button"
                disabled={save.pending}
                onClick={() => setFolderModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div data-scroll-lock-allow className="modal-scroll py-4">
              <fieldset disabled={save.pending} className="m-0 min-w-0 space-y-4 border-0 p-0">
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
                    placeholder="الكود (اختياري — مثال: CS201)"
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
                {editingFolder && (() => {
                  const liveFolder = folders.find((f) => f.id === editingFolder.id) ?? editingFolder;
                  return (
                    <div className="space-y-2.5 rounded-2xl border border-slate-200/85 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#111B2E]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200">
                          صورة غلاف المجلد
                        </span>
                        <div className="flex items-center gap-1.5">
                          <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0080FF] transition hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-400 dark:hover:bg-slate-800">
                            <ImageIcon className="h-3.5 w-3.5" />
                            <span>{liveFolder.coverImageUrl ? 'تغيير' : 'رفع صورة'}</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) handleFolderCoverUpload(liveFolder.id, file);
                                e.target.value = '';
                              }}
                            />
                          </label>
                          {liveFolder.coverImageUrl && (
                            <button
                              type="button"
                              onClick={() => updateFolderCover(liveFolder.id, undefined)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-600 transition hover:bg-rose-600 hover:text-white dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white"
                            >
                              <Trash2 className="h-3 w-3" />
                              حذف
                            </button>
                          )}
                        </div>
                      </div>

                      {liveFolder.coverImageUrl && (
                        <>
                          <div className="h-32 w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                            <FolderCoverImage
                              src={liveFolder.coverImageUrl}
                              alt={liveFolder.title}
                              fit={fldCoverFit}
                              zoomOnHover={false}
                            />
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            <button
                              type="button"
                              onClick={() => setFldCoverFit('auto')}
                              className={`rounded-xl py-1.5 text-[11px] font-extrabold transition ${
                                fldCoverFit === 'auto'
                                  ? 'bg-[#0080FF] text-white'
                                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                              }`}
                            >
                              تلقائي ذكي
                            </button>
                            <button
                              type="button"
                              onClick={() => setFldCoverFit('contain')}
                              className={`rounded-xl py-1.5 text-[11px] font-extrabold transition ${
                                fldCoverFit === 'contain'
                                  ? 'bg-[#0080FF] text-white'
                                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                              }`}
                            >
                              عرض كامل
                            </button>
                            <button
                              type="button"
                              onClick={() => setFldCoverFit('cover')}
                              className={`rounded-xl py-1.5 text-[11px] font-extrabold transition ${
                                fldCoverFit === 'cover'
                                  ? 'bg-[#0080FF] text-white'
                                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                              }`}
                            >
                              ملء الإطار
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })()}
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-amber-200/80 bg-amber-50/60 px-3.5 py-2.5 dark:border-amber-700/40 dark:bg-amber-950/20">
                  <div className="flex items-center gap-2">
                    <Star
                      className={`h-4 w-4 shrink-0 ${
                        fldIsExamFolder
                          ? 'fill-amber-400 text-amber-500'
                          : 'text-amber-500/70'
                      }`}
                    />
                    <div>
                      <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                        مجلد مميز للامتحانات ★
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        يظهر مباشرة في قائمة اختيار المجلد عند إضافة اختبار جديد
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={fldIsExamFolder}
                    onChange={(e) => setFldIsExamFolder(e.target.checked)}
                    className="h-4 w-4 accent-amber-500"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-800/50">
                  <div className="flex items-center gap-2">
                    {fldAllowGuest ? (
                      <Globe className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Lock className="h-4 w-4 shrink-0 text-slate-400" />
                    )}
                    <div>
                      <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                        إتاحة المجلد وكل ما بداخله للزوار (بدون تسجيل)
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        كل المجلدات الفرعية والامتحانات بداخله تتفتح تلقائياً، وتقدر تقفل أي عنصر محدد لاحقاً
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={fldAllowGuest}
                    onChange={(e) => setFldAllowGuest(e.target.checked)}
                    className="h-4 w-4 accent-[#0080FF]"
                  />
                </label>
              </fieldset>
            </div>
            {save.feedback}
            <div className="modal-actions flex justify-end gap-2">
              <button
                type="button"
                disabled={save.pending}
                onClick={() => setFolderModalOpen(false)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={save.pending}
                className="rounded-xl bg-[#0080FF] px-5 py-2 text-xs font-extrabold text-white transition hover:bg-[#0861C5]"
              >
                حفظ
              </button>
            </div>
          </form>
        </ModalLayer>
      )}

      {/* MODAL: Quick Create Exam Inside Selected Folder */}
      {folderExamModalOpen && selectedFolderId && (
        <ModalLayer onDismiss={() => !save.pending && setFolderExamModalOpen(false)} className="z-50 flex items-center justify-center bg-slate-950/65 p-3 sm:p-4">
          <form onSubmit={handleCreateExamInFolder} className="app-card flex w-full max-w-md flex-col overflow-hidden rounded-3xl p-6">
            <div className="flex shrink-0 items-center justify-between">
              <h3 className="font-heading text-base font-black text-slate-900 dark:text-white">
                إنشاء اختبار جديد داخل المجلد
              </h3>
              <button
                aria-label="إغلاق"
                type="button"
                disabled={save.pending}
                onClick={() => setFolderExamModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div data-scroll-lock-allow className="modal-scroll py-4">
              <fieldset disabled={save.pending} className="m-0 min-w-0 space-y-4 border-0 p-0">
                <input
                  required
                  type="text"
                  placeholder="عنوان الاختبار (مثال: كويز الفصل الثاني)"
                  value={feTitle}
                  onChange={(e) => setFeTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                />
                <textarea
                  rows={2}
                  placeholder="وصف مختصر للاختبار (اختياري)..."
                  value={feDesc}
                  onChange={(e) => setFeDesc(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      المدة بالدقائق (فارغ = مفتوح)
                    </label>
                    <input
                      type="number"
                      min={1}
                      placeholder="مفتوح"
                      value={feTimeLimit}
                      onChange={(e) => setFeTimeLimit(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                  <div className="flex flex-col justify-center rounded-xl border border-blue-200/80 bg-blue-50/70 px-3 py-2 text-[11px] font-bold text-blue-900 dark:border-sky-800/70 dark:bg-sky-950/35 dark:text-sky-200">
                    <span>الدرجة النهائية: تلقائية</span>
                    <span className="mt-0.5 text-[10px] font-semibold opacity-80">
                      تُحسب من مجموع درجات الأسئلة (الافتراضي 1 درجة/سؤال)
                    </span>
                  </div>
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={fePublished}
                    onChange={(e) => setFePublished(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#0080FF]"
                  />
                  <span>نشر الاختبار للطلاب فور الإنشاء</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={feAllowGuest}
                    onChange={(e) => setFeAllowGuest(e.target.checked)}
                    className="h-4 w-4 rounded accent-emerald-600"
                  />
                  <span>إتاحة الاختبار للزوار (تجربة بدون تسجيل دخول)</span>
                </label>
              </fieldset>
            </div>
            {save.feedback}
            <div className="modal-actions flex justify-end gap-2">
              <button
                type="button"
                disabled={save.pending}
                onClick={() => setFolderExamModalOpen(false)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={save.pending}
                className="rounded-xl bg-[#0080FF] px-5 py-2 text-xs font-extrabold text-white transition hover:bg-[#0861C5]"
              >
                إنشاء الاختبار
              </button>
            </div>
          </form>
        </ModalLayer>
      )}

      {/* MODAL: Upload / Add Resource (Direct File Upload for PDF & Image + URL for Video/Link) */}
      {resourceModalOpen && (() => {
        const supportsDirectUpload = resType === 'pdf' || resType === 'image';
        const showFileUpload = supportsDirectUpload && resInputMode === 'file';
        return (
          <ModalLayer onDismiss={() => { clearResourceFile(); setResourceModalOpen(false); }} className="z-50 flex items-center justify-center bg-slate-950/65 p-3 sm:p-4">
            <form
              onSubmit={(e) => void handleAddResource(e)}
              className="app-card w-full max-w-md rounded-3xl p-6"
            >
              <div className="flex shrink-0 items-center justify-between">
                <h3 className="font-heading text-base font-black text-slate-900 dark:text-white">
                  إضافة ملف / فيديو / رابط لمجلد
                </h3>
                <button
                  aria-label="إغلاق"
                  type="button"
                  onClick={() => {
                    clearResourceFile();
                    setResourceModalOpen(false);
                  }}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
<div data-scroll-lock-allow className="modal-scroll space-y-4 py-4">

                {resError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                    {resError}
                  </div>
                )}

                <select
                  value={resFolderId}
                  onChange={(e) => setResFolderId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                >
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {getFolderPathLabel(f.id)}
                    </option>
                  ))}
                </select>

                <select
                  value={resType}
                  onChange={(e) => {
                    const next = e.target.value as ResourceType;
                    setResType(next);
                    setResError(null);
                    clearResourceFile();
                    setResInputMode(next === 'pdf' || next === 'image' ? 'file' : 'url');
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="pdf">ملف PDF</option>
                  <option value="image">صورة</option>
                  <option value="video">فيديو (YouTube أو Google Drive)</option>
                  <option value="link">رابط خارجي</option>
                </select>

                <input
                  required
                  type="text"
                  placeholder="عنوان الملف أو المحاضرة"
                  value={resTitle}
                  onChange={(e) => setResTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                />

                {supportsDirectUpload && (
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80">
                    <button
                      type="button"
                      onClick={() => {
                        setResInputMode('file');
                        setResError(null);
                      }}
                      className={`rounded-lg py-1.5 text-xs font-extrabold transition ${
                        resInputMode === 'file'
                          ? 'bg-white text-[#0080FF] shadow-xs dark:bg-slate-900 dark:text-sky-400'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      رفع من الجهاز
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setResInputMode('url');
                        setResError(null);
                      }}
                      className={`rounded-lg py-1.5 text-xs font-extrabold transition ${
                        resInputMode === 'url'
                          ? 'bg-white text-[#0080FF] shadow-xs dark:bg-slate-900 dark:text-sky-400'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      رابط خارجي
                    </button>
                  </div>
                )}

                {showFileUpload ? (
                  resFile ? (
                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-[#111B2E]">
                      {resFilePreview && (
                        <div className="mb-2.5 flex h-36 w-full items-center justify-center overflow-hidden rounded-xl bg-slate-900/5 dark:bg-black/30">
                          <img
                            src={resFilePreview}
                            alt={resFile.name}
                            className="max-h-full max-w-full rounded-lg object-contain"
                          />
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="truncate font-bold text-slate-800 dark:text-white">
                            {resFile.name}
                          </div>
                          <div className="text-[11px] font-semibold text-slate-500">
                            {formatBytesLabel(resFile.size)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={clearResourceFile}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 font-bold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          تغيير
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-7 text-center transition hover:border-[#0080FF] hover:bg-blue-50/40 dark:border-slate-700 dark:bg-[#111B2E] dark:hover:border-sky-400 dark:hover:bg-slate-800/70">
                      <Upload className="h-6 w-6 text-[#0080FF] dark:text-sky-400" />
                      <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                        {resType === 'image'
                          ? 'اضغط لاختيار صورة من جهازك (PNG / JPG / WebP)'
                          : 'اضغط لاختيار ملف PDF من جهازك'}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-400">
                        {resType === 'image' ? 'الحد الأقصى 5 ميجابايت — يُمنع SVG' : 'الحد الأقصى 20 ميجابايت'}
                      </span>
                      <input
                        type="file"
                        accept={resType === 'image' ? 'image/png,image/jpeg,image/webp' : 'application/pdf,.pdf'}
                        className="hidden"
                        onChange={(e) => {
                          handleResourceFilePick(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )
                ) : (
                  <div className="space-y-2.5">
                    <input
                      required
                      type="url"
                      placeholder={
                        resType === 'video'
                          ? 'رابط فيديو YouTube أو Google Drive (https://drive.google.com/file/d/...)'
                          : 'الرابط (https://...)'
                      }
                      value={resUrl}
                      onChange={(e) => {
                        setResUrl(e.target.value);
                        if (extractGoogleDriveFileId(e.target.value)) {
                          setResDurationOrSize('');
                        }
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                    />
                    <div className="relative">
                      <input
                        type="text"
                        placeholder={
                          resMetaLoading
                            ? 'جاري قراءة الحجم تلقائياً من Google Drive...'
                            : 'الحجم أو المدة (اختياري — يُجلب تلقائياً لروابط Drive، مثل: 105 MB أو 45 دقيقة)'
                        }
                        value={resDurationOrSize}
                        onChange={(e) => setResDurationOrSize(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                      />
                      {resMetaLoading && (
                        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-extrabold text-[#0080FF] dark:bg-sky-950/60 dark:text-sky-300">
                          جاري القراءة...
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Optional Custom Cover / Thumbnail (All resource types + auto YouTube & Google Drive thumbnail preview) */}
                {(() => {
                  const autoVideoThumb =
                    resType === 'video' && !resThumbUrl ? safeVideoThumbnailUrl(resUrl) : null;
                  const isDriveVideo = Boolean(extractGoogleDriveFileId(resUrl));
                  return (
                    <div className="space-y-2 rounded-2xl border border-slate-200/85 bg-slate-50/75 p-3 dark:border-slate-800 dark:bg-[#111B2E]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                          صورة غلاف / مصغّرة للبطاقة (اختياري)
                        </span>
                        <div className="flex items-center gap-1.5">
                          <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0080FF] transition hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-400 dark:hover:bg-slate-800">
                            <ImageIcon className="h-3.5 w-3.5" />
                            <span>
                              {resThumbUploading
                                ? 'جارٍ الرفع...'
                                : resThumbUrl
                                  ? 'تغيير الصورة'
                                  : 'اختيار صورة'}
                            </span>
                            <input
                              type="file"
                              disabled={resThumbUploading}
                              accept="image/png,image/jpeg,image/webp"
                              className="hidden"
                              onChange={(e) => {
                                void handleResourceThumbUpload(e.target.files?.[0]);
                                e.target.value = '';
                              }}
                            />
                          </label>
                          {resThumbUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                setResThumbUrl('');
                                setResThumbError(null);
                              }}
                              className="cursor-pointer rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-600 hover:text-white dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300"
                            >
                              حذف
                            </button>
                          )}
                        </div>
                      </div>

                      {resThumbError && (
                        <div className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                          {resThumbError}
                        </div>
                      )}

                      {resThumbUrl ? (
                        <div className="h-28 w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                          <ProtectedImage
                            src={resThumbUrl}
                            alt="صورة غلاف المورد"
                            className="h-full w-full object-cover"
                          />
                        </div>
                      ) : autoVideoThumb ? (
                        <div className="space-y-1.5">
                          <div className="relative h-28 w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                            <img
                              src={autoVideoThumb}
                              alt={isDriveVideo ? 'صورة الفيديو من Google Drive' : 'صورة الفيديو من YouTube'}
                              className="h-full w-full object-cover"
                            />
                            <span className="absolute right-2 bottom-2 rounded-md bg-slate-950/75 px-2 py-0.5 text-[10px] font-extrabold text-white">
                              {isDriveVideo ? 'صورة Google Drive تلقائية (WebP)' : 'صورة YouTube تلقائية'}
                            </span>
                          </div>
                          <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                            {isDriveVideo
                              ? 'تُجلب صورة خفيفة من Google Drive تلقائياً (تأكد أن مشاركة الملف على Drive مفتوحة لـ Anyone with the link)، أو ارفع صورة مخصصة.'
                              : 'تُعرض صورة الفيديو من YouTube تلقائياً، ويمكنك اختيار صورة مخصصة بدلاً منها.'}
                          </p>
                        </div>
                      ) : (
                        <p className="text-[11px] font-semibold text-slate-400">
                          {resType === 'video'
                            ? 'عند لصق رابط YouTube أو Google Drive تُجلب صورة مصغّرة تلقائياً، أو ارفع صورة غلاف مخصصة (PNG / JPG / WebP).'
                            : 'اختياري: ارفع صورة غلاف جذابة لبطاقة الملف أو الرابط (PNG / JPG / WebP حتى 3 ميجابايت).'}
                        </p>
                      )}
                    </div>
                  );
                })()}

</div>
              <div className="modal-actions flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    clearResourceFile();
                    setResThumbUrl('');
                    setResourceModalOpen(false);
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={resUploading || resThumbUploading}
                  className="rounded-xl bg-[#0080FF] px-5 py-2 text-xs font-extrabold text-white transition hover:bg-[#0861C5] disabled:opacity-60"
                >
                  {resUploading ? 'جاري الرفع...' : showFileUpload ? 'رفع وإضافة' : 'إضافة'}
                </button>
              </div>
            </form>
          </ModalLayer>
        );
      })()}

      {/* MODAL: Full Student Profile Inspector & Editor */}
      {inspectingUser && (
        <AdminUserProfileModal
          user={inspectingUser}
          onClose={() => setInspectingUserId(null)}
        />
      )}

      {/* MODAL: Add User */}
      {addUserModalOpen && (
        <ModalLayer onDismiss={() => setAddUserModalOpen(false)} className="z-50 flex items-center justify-center bg-slate-950/65 p-3 sm:p-4">
          <form onSubmit={handleCreateUser} className="app-card w-full max-w-md rounded-3xl p-6">
            <div className="flex shrink-0 items-center justify-between">
              <h3 className="font-heading text-base font-black">إضافة مستخدم جديد</h3>
              <button aria-label="إغلاق" type="button" onClick={() => setAddUserModalOpen(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <div data-scroll-lock-allow className="modal-scroll space-y-4 py-4">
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
            </div>
            <div className="modal-actions flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddUserModalOpen(false)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-[#0080FF] px-5 py-2 text-xs font-extrabold text-white transition hover:bg-[#0861C5]"
              >
                <Plus className="h-3.5 w-3.5" />
                إضافة
              </button>
            </div>
          </form>
        </ModalLayer>
      )}
    </div>
  );
};
