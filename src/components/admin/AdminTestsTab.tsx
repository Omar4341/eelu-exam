import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ModalLayer } from '../ModalLayer';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookMarked,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Copy,
  Download,
  Edit3,
  FileDown,
  FileText,
  Filter,
  Folder as FolderIcon,
  FolderInput,
  Globe,
  GraduationCap,
  Image as ImageIcon,
  Infinity as InfinityIcon,
  Info,
  Layers,
  Link2,
  ListChecks,
  Lock,
  Megaphone,
  MoreVertical,
  Plus,
  Search,
  ShieldAlert,
  Shuffle,
  Sigma,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useAdminSave } from './useAdminSave';
import { AdminStudyGuideModal } from './AdminStudyGuideModal';
import { FolderCoverImage } from '../FolderCoverImage';
import { MathBlock } from '../MathBlock';
import { ProtectedImage } from '../ProtectedImage';
import { useApp } from '../../context/AppContext';
import { ACADEMIC_YEARS } from '../../data/academicYears';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { fileService } from '../../services/fileService';
import { isAllowedImageUpload } from '../../lib/grading';
import {
  parseQuestionImport,
  QUESTIONS_EXTERNAL_LLM_PROMPT,
  type ImportedQuestionCandidate,
  type ImportParseResult,
} from '../../lib/questionImporter';
import type {
  AnnouncementType,
  Exam,
  QuestionKey,
  QuestionType,
  StudentQuestion,
} from '../../types/domain';

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  single_choice: 'اختيار من متعدد',
  multiple_choice: 'اختيارات متعددة',
  true_false: 'صح / خطأ',
  fill_blank: 'إكمال فراغ',
  matching: 'توصيل',
  essay: 'سؤال مقالي',
  coding: 'كودينج / برمجة (بدون درجات)',
};

type QuestionTypeFilter = 'all' | 'choice' | 'true_false' | 'fill_blank' | 'matching' | 'essay' | 'coding';

const QUESTION_TYPE_FILTERS: Array<{ id: QuestionTypeFilter; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: 'choice', label: 'اختياري' },
  { id: 'true_false', label: 'صح / خطأ' },
  { id: 'fill_blank', label: 'أكمل الفراغ' },
  { id: 'matching', label: 'توصيل' },
  { id: 'essay', label: 'مقالي' },
  { id: 'coding', label: 'كودينج' },
];

const QUESTION_TYPE_BADGE_STYLES: Record<QuestionType, string> = {
  single_choice: 'bg-[#0E335D] text-white dark:bg-[#0080FF]',
  multiple_choice: 'bg-sky-700 text-white dark:bg-sky-600',
  true_false: 'bg-teal-600 text-white dark:bg-teal-500',
  fill_blank: 'bg-violet-600 text-white dark:bg-violet-500',
  matching: 'bg-indigo-600 text-white dark:bg-indigo-500',
  essay: 'bg-amber-600 text-white dark:bg-amber-500',
  coding: 'bg-slate-800 text-sky-300 border border-sky-500/40 dark:bg-sky-950 dark:text-sky-300',
};

function matchesQuestionTypeFilter(
  qType: QuestionType,
  filter: QuestionTypeFilter
): boolean {
  if (filter === 'all') return true;
  if (filter === 'choice') return qType === 'single_choice' || qType === 'multiple_choice';
  return qType === filter;
}

interface AdminTestsTabProps {
  initialExamId?: string | null;
  initialEditSummaryExamId?: string | null;
  onClearInitialExam?: () => void;
}

export const AdminTestsTab: React.FC<AdminTestsTabProps> = ({
  initialExamId = null,
  initialEditSummaryExamId = null,
  onClearInitialExam,
}) => {
  const {
    exams,
    folders,
    studyGuides,
    announcement,
    setAnnouncement,
    getQuestionsForExam,
    getAdminQuestionKey,
    createExam,
    updateExam,
    updateFolder,
    deleteExam,
    saveStudyGuide,
    deleteStudyGuide,
    addQuestionWithKey,
    updateQuestionWithKey,
    archiveQuestion,
    importQuestionsBulk,
    reorderExamUnitTag,
    reorderQuestionInExam,
    assignQuestionsUnitTag,
    renameExamUnitTag,
  } = useApp();

  const save = useAdminSave();

  // Sub-view: null = Test Cards Grid, examId = Manage Questions View
  const [managingExamId, setManagingExamId] = useState<string | null>(initialExamId);
  const [studyGuideExamId, setStudyGuideExamId] = useState<string | null>(
    initialEditSummaryExamId
  );
  const studyGuidesByExamId = useMemo(
    () => new Map(studyGuides.map((g) => [g.examId, g])),
    [studyGuides]
  );
  const [openMenuExamId, setOpenMenuExamId] = useState<string | null>(null);
  const [yearFilter, setYearFilter] = useState<number>(0); // 0 = all years
  const [folderFilter, setFolderFilter] = useState<string>('ALL');
  const [examSearch, setExamSearch] = useState('');

  // Open a specific exam or its study guide directly when navigated via deep link
  useEffect(() => {
    if (initialExamId) {
      setManagingExamId(initialExamId);
    }
    if (initialEditSummaryExamId) {
      setStudyGuideExamId(initialEditSummaryExamId);
    }
    if (initialExamId || initialEditSummaryExamId) {
      onClearInitialExam?.();
    }
  }, [initialExamId, initialEditSummaryExamId, onClearInitialExam]);

  const getFolderPathLabel = (folderId: string): string => {
    const chain: string[] = [];
    const seen = new Set<string>();
    let curr = folders.find((f) => f.id === folderId);
    while (curr && !seen.has(curr.id)) {
      chain.unshift(curr.title);
      seen.add(curr.id);
      curr = curr.parentId ? folders.find((f) => f.id === curr?.parentId) : undefined;
    }
    return chain.join(' / ') || 'بدون مجلد';
  };

  // Platform Announcement / Alert Modal
  const [announcementOpen, setAnnouncementOpen] = useState(false);
  const [annType, setAnnType] = useState<AnnouncementType>(announcement?.type ?? 'event');
  const [annTitle, setAnnTitle] = useState(announcement?.title ?? '');
  const [annMessage, setAnnMessage] = useState(announcement?.message ?? '');

  // Create / Edit Test Modal (Images 10 & 11)
  const [examModalOpen, setExamModalOpen] = useState(false);
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [exTitle, setExTitle] = useState('');
  const [exDesc, setExDesc] = useState('');
  const [exCover, setExCover] = useState('');
  const [exCoverError, setExCoverError] = useState<string | null>(null);
  const [exFolderId, setExFolderId] = useState(folders[0]?.id ?? '');
  const [exShowAllSubfolders, setExShowAllSubfolders] = useState(false);

  const handleExamCoverUpload = async (file: File | undefined) => {
    if (!file) return;
    setExCoverError(null);
    const check = isAllowedImageUpload(file);
    if (!check.ok) {
      setExCoverError(check.reason ?? 'نوع الصورة غير مسموح (PNG / JPG / WebP فقط، يُمنع SVG).');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setExCoverError('الحد الأقصى لحجم صورة الغلاف 3 ميجابايت.');
      return;
    }
    if (isSupabaseConfigured) {
      const uploaded = await fileService.uploadFile(file, {
        purpose: 'folder_cover',
        folderId: exFolderId || undefined,
        allowGuest: exAllowGuest,
      });
      if (!uploaded.ok || !uploaded.url) {
        setExCoverError(uploaded.error ?? 'تعذر رفع صورة الغلاف إلى الخادم.');
        return;
      }
      setExCover(uploaded.url);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setExCover(String(reader.result));
    };
    reader.readAsDataURL(file);
  };
  const [exDuration, setExDuration] = useState<number>(0);
  const [exMaxAttempts, setExMaxAttempts] = useState<number>(0);
  const [exPublished, setExPublished] = useState<boolean>(true);
  const [exAllowGuest, setExAllowGuest] = useState<boolean>(false);
  const [exAllowPdfDownload, setExAllowPdfDownload] = useState<boolean>(false);
  const [exExternalUrl, setExExternalUrl] = useState('');
  const [exExternalBtnText, setExExternalBtnText] = useState('');
  const [exShuffle, setExShuffle] = useState(false);
  const [exInstantCheck, setExInstantCheck] = useState(true);

  // Manage Questions state (Filters, Selection, Bulk Classification & Rename)
  const [selectedQIds, setSelectedQIds] = useState<string[]>([]);
  const [qTypeFilter, setQTypeFilter] = useState<QuestionTypeFilter>('all');
  const [qUnitFilter, setQUnitFilter] = useState<string>('ALL');
  const [qSearch, setQSearch] = useState('');
  const [bulkMode, setBulkMode] = useState<'existing' | 'new'>('existing');
  const [bulkSelectedExisting, setBulkSelectedExisting] = useState<string>('');
  const [bulkNewTagName, setBulkNewTagName] = useState('');
  const [bulkPickerOpen, setBulkPickerOpen] = useState(false);
  const bulkPickerRef = useRef<HTMLDivElement | null>(null);
  const [bulkFeedback, setBulkFeedback] = useState<string | null>(null);
  const [renamingUnit, setRenamingUnit] = useState<string | null>(null);
  const [renameUnitDraft, setRenameUnitDraft] = useState('');

  const [addQModalOpen, setAddQModalOpen] = useState(false);
  const [extractModalOpen, setExtractModalOpen] = useState(false);
  const [extractText, setExtractText] = useState('');
  const [extractUnitTag, setExtractUnitTag] = useState('');
  const [extractFileName, setExtractFileName] = useState<string | null>(null);
  const [extractResult, setExtractResult] = useState<ImportParseResult | null>(null);
  const [extractExcludedIdxs, setExtractExcludedIdxs] = useState<number[]>([]);
  const [extractForceIncludeIdxs, setExtractForceIncludeIdxs] = useState<number[]>([]);
  const [extractFilter, setExtractFilter] = useState<
    'all' | 'ready' | 'needs_review' | 'dup_input' | 'dup_exam' | 'invalid'
  >('all');
  const [extractExpandedIdxs, setExtractExpandedIdxs] = useState<number[]>([]);
  const [editingPreviewIdx, setEditingPreviewIdx] = useState<number | null>(null);
  const [epPrompt, setEpPrompt] = useState('');
  const [epType, setEpType] = useState<QuestionType>('single_choice');
  const [epUnitTag, setEpUnitTag] = useState('');
  const [epPoints, setEpPoints] = useState(1);
  const [epOptions, setEpOptions] = useState<Array<{ id: string; text: string }>>([]);
  const [epCorrectSingle, setEpCorrectSingle] = useState('a');
  const [epCorrectMulti, setEpCorrectMulti] = useState<string[]>(['a']);
  const [epCorrectTF, setEpCorrectTF] = useState(true);
  const [epFillAccepted, setEpFillAccepted] = useState('');
  const [epMatchPairs, setEpMatchPairs] = useState<Array<{ left: string; right: string }>>([]);
  const [epExplanation, setEpExplanation] = useState('');
  const [epAiGrading, setEpAiGrading] = useState(true);
  const [epGradingInstructions, setEpGradingInstructions] = useState('');
  const [extractSkipDuplicates, setExtractSkipDuplicates] = useState(true);
  const [extractIncludeReview, setExtractIncludeReview] = useState(true);
  const [extractParsing, setExtractParsing] = useState(false);
  const [extractMsg, setExtractMsg] = useState<string | null>(null);
  const [questionsPromptCopied, setQuestionsPromptCopied] = useState(false);

  // Add / Edit Single Question Form
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [qType, setQType] = useState<QuestionType>('single_choice');
  const [qPrompt, setQPrompt] = useState('');
  const [qHasCode, setQHasCode] = useState(false);
  const [qCodeSnippet, setQCodeSnippet] = useState('');
  const [qCodeLanguage, setQCodeLanguage] = useState('python');
  const [qHasMath, setQHasMath] = useState(false);
  const [qMathLatex, setQMathLatex] = useState('');
  const [qUnitTag, setQUnitTag] = useState('الوحدة الأولى');
  const [qPoints, setQPoints] = useState(1);
  const [qImageUrl, setQImageUrl] = useState('');
  const [qImageError, setQImageError] = useState<string | null>(null);
  const [qImageUploading, setQImageUploading] = useState(false);
  const [qOptA, setQOptA] = useState('');
  const [qOptB, setQOptB] = useState('');
  const [qOptC, setQOptC] = useState('');
  const [qOptD, setQOptD] = useState('');
  const [qMatchPairs, setQMatchPairs] = useState<Array<{ left: string; right: string }>>([
    { left: '', right: '' },
    { left: '', right: '' },
    { left: '', right: '' },
  ]);
  const [qCorrectSingle, setQCorrectSingle] = useState('a');
  const [qCorrectMulti, setQCorrectMulti] = useState<string[]>(['a']);
  const [qCorrectTF, setQCorrectTF] = useState(true);
  const [qFillAccepted, setQFillAccepted] = useState('');
  const [qExplanation, setQExplanation] = useState('');
  const [qAiGrading, setQAiGrading] = useState(false);
  const [qGradingInstructions, setQGradingInstructions] = useState('');
  const [qAnswerImage, setQAnswerImage] = useState('');
  const [qAnswerImageError, setQAnswerImageError] = useState<string | null>(null);
  const [qAnswerImageUploading, setQAnswerImageUploading] = useState(false);
  const [qFormError, setQFormError] = useState<string | null>(null);

  // Reset per-exam filter state when switching exams
  useEffect(() => {
    setSelectedQIds([]);
    setQTypeFilter('all');
    setQUnitFilter('ALL');
    setQSearch('');
    setBulkMode('existing');
    setBulkSelectedExisting('');
    setBulkNewTagName('');
    setBulkPickerOpen(false);
    setBulkFeedback(null);
    setRenamingUnit(null);
  }, [managingExamId]);

  useEffect(() => {
    if (!bulkPickerOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (bulkPickerRef.current && !bulkPickerRef.current.contains(e.target as Node)) {
        setBulkPickerOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBulkPickerOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [bulkPickerOpen]);

  const [exFolderError, setExFolderError] = useState<string | null>(null);

  const openCreateModal = () => {
    const primaryFolders = folders.filter((f) => !f.parentId || f.isExamFolder);
    const defaultFolder = primaryFolders[0] ?? folders[0];
    setEditingExamId(null);
    setExTitle('');
    setExDesc('');
    setExCover('');
    setExFolderId(defaultFolder?.id ?? '');
    setExShowAllSubfolders(false);
    setExFolderError(null);
    setExDuration(0);
    setExMaxAttempts(0);
    setExPublished(true);
    setExAllowGuest(Boolean(defaultFolder?.allowGuest));
    setExAllowPdfDownload(false);
    setExExternalUrl('');
    setExExternalBtnText('');
    setExShuffle(false);
    setExInstantCheck(true);
    setAdvancedOpen(false);
    save.clearError();
    setExamModalOpen(true);
  };

  const openEditModal = (exam: Exam) => {
    const currFolder = folders.find((f) => f.id === exam.folderId);
    setEditingExamId(exam.id);
    setExTitle(exam.title);
    setExDesc(exam.description);
    setExCover(exam.coverImageUrl ?? '');
    setExFolderId(exam.folderId);
    setExShowAllSubfolders(Boolean(currFolder && currFolder.parentId && !currFolder.isExamFolder));
    setExFolderError(null);
    setExDuration(exam.durationMinutes ?? 0);
    setExMaxAttempts(exam.maxAttempts);
    setExPublished(exam.isPublished);
    setExAllowGuest(Boolean(exam.allowGuest));
    setExAllowPdfDownload(Boolean(exam.allowPdfDownload));
    setExExternalUrl(exam.externalUrl ?? '');
    setExExternalBtnText(exam.externalButtonText ?? '');
    setExShuffle(Boolean(exam.shuffleQuestions));
    setExInstantCheck(exam.allowInstantCheck !== false);
    setAdvancedOpen(false);
    setOpenMenuExamId(null);
    save.clearError();
    setExamModalOpen(true);
  };

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exTitle.trim()) return;
    const resolvedFolderId = (exFolderId || folders[0]?.id || '').trim();
    if (!resolvedFolderId) {
      setExFolderError('لا توجد مجلدات (مواد) بعد — أنشئ مجلداً من تبويب «المجلدات والمواد» أولاً قبل إنشاء الامتحان.');
      return;
    }
    setExFolderError(null);
    const activeQs = editingExamId ? getQuestionsForExam(editingExamId) : [];
    const autoTotalPoints =
      activeQs.length > 0
        ? Math.max(
            1,
            Math.round(
              activeQs.reduce((sum, q) => sum + (Number.isFinite(q.rawPoints) ? q.rawPoints : 1), 0) * 100
            ) / 100
          )
        : 1;
    const payload = {
      title: exTitle.trim(),
      description: exDesc.trim(),
      coverImageUrl: exCover.trim() || undefined,
      folderId: resolvedFolderId,
      durationMinutes: exDuration > 0 ? exDuration : null,
      totalPoints: autoTotalPoints,
      equalWeight: false,
      maxAttempts: Math.max(0, exMaxAttempts),
      reviewPolicy: 'after_submit' as const,
      isPublished: exPublished,
      allowGuest: exAllowGuest,
      allowPdfDownload: exAllowPdfDownload,
      shuffleQuestions: exShuffle,
      allowInstantCheck: exInstantCheck,
      externalUrl: exExternalUrl.trim() || undefined,
      externalButtonText: exExternalBtnText.trim() || undefined,
    };

    if (editingExamId) {
      updateExam(editingExamId, payload);
    } else {
      const saved = await save.run(() => createExam(payload));
      if (!saved) return;
    }
    setExamModalOpen(false);
  };

  const handleExportExamJson = (exam: Exam) => {
    const qs = getQuestionsForExam(exam.id).map((q) => ({
      ...q,
      key: getAdminQuestionKey(q.id),
    }));
    const blob = new Blob([JSON.stringify({ exam, questions: qs }, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${exam.title.replace(/\s+/g, '_')}_questions.json`;
    a.click();
    URL.revokeObjectURL(url);
    setOpenMenuExamId(null);
  };

  // =========================================================================
  // SUB-VIEW: Manage Questions (Image 13)
  // =========================================================================
  const managingExam = managingExamId ? exams.find((e) => e.id === managingExamId) : null;
  const examQuestions = useMemo(
    () => (managingExamId ? getQuestionsForExam(managingExamId) : []),
    [managingExamId, getQuestionsForExam]
  );

  const allUnitTags = useMemo(() => {
    const tags: string[] = [];
    for (const q of examQuestions) {
      const tag = q.unitTag?.trim() || 'عام';
      if (!tags.includes(tag)) tags.push(tag);
    }
    return tags;
  }, [examQuestions]);

  // Global 1-based student display order number for each question
  const globalOrderMap = useMemo(
    () => new Map(examQuestions.map((q, idx) => [q.id, idx + 1])),
    [examQuestions]
  );

  const filteredQuestions = useMemo(() => {
    const query = qSearch.trim().toLowerCase();
    return examQuestions.filter((q) => {
      const unit = q.unitTag?.trim() || 'عام';
      if (qUnitFilter !== 'ALL' && unit !== qUnitFilter) return false;
      if (!matchesQuestionTypeFilter(q.questionType, qTypeFilter)) return false;
      if (query) {
        const hay = `${q.prompt} ${unit} ${(q.options ?? []).map((o) => o.text).join(' ')}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [examQuestions, qUnitFilter, qTypeFilter, qSearch]);

  const groupedByUnit = useMemo(() => {
    const map = new Map<string, StudentQuestion[]>();
    for (const q of filteredQuestions) {
      const tag = q.unitTag?.trim() || 'عام';
      if (!map.has(tag)) map.set(tag, []);
      map.get(tag)!.push(q);
    }
    return Array.from(map.entries());
  }, [filteredQuestions]);

  const openAddQuestionModal = () => {
    setEditingQuestionId(null);
    setQType('single_choice');
    setQPrompt('');
    setQHasCode(false);
    setQCodeSnippet('');
    setQCodeLanguage('python');
    setQHasMath(false);
    setQMathLatex('');
    setQUnitTag(qUnitFilter !== 'ALL' ? qUnitFilter : (allUnitTags[0] ?? 'الوحدة الأولى'));
    setQPoints(1);
    setQImageUrl('');
    setQImageError(null);
    setQOptA('');
    setQOptB('');
    setQOptC('');
    setQOptD('');
    setQMatchPairs([
      { left: '', right: '' },
      { left: '', right: '' },
      { left: '', right: '' },
    ]);
    setQCorrectSingle('a');
    setQCorrectMulti(['a']);
    setQCorrectTF(true);
    setQFillAccepted('');
    setQExplanation('');
    setQAiGrading(false);
    setQGradingInstructions('');
    setQAnswerImage('');
    setQAnswerImageError(null);
    setQFormError(null);
    save.clearError();
    setAddQModalOpen(true);
  };

  const openEditQuestionModal = (q: StudentQuestion) => {
    const key = getAdminQuestionKey(q.id);
    setEditingQuestionId(q.id);
    setQType(q.questionType);
    setQPrompt(q.prompt);
    setQHasCode(Boolean(q.codeSnippet?.trim()));
    setQCodeSnippet(q.codeSnippet ?? '');
    setQCodeLanguage(q.codeLanguage || (q.questionType === 'coding' ? 'sql' : 'python'));
    setQHasMath(Boolean(q.mathLatex?.trim()));
    setQMathLatex(q.mathLatex ?? '');
    setQUnitTag(q.unitTag?.trim() || 'عام');
    setQPoints(q.questionType === 'coding' ? 0 : Number.isFinite(q.rawPoints) && q.rawPoints > 0 ? q.rawPoints : 1);
    setQImageUrl(q.imageUrl ?? '');
    setQImageError(null);

    const opts = q.options ?? [];
    setQOptA(opts[0]?.text ?? '');
    setQOptB(opts[1]?.text ?? '');
    setQOptC(opts[2]?.text ?? '');
    setQOptD(opts[3]?.text ?? '');

    if (q.questionType === 'single_choice') {
      const rawAns = typeof key?.correctAnswer === 'string' ? key.correctAnswer : 'a';
      setQCorrectSingle(['a', 'b', 'c', 'd'].includes(rawAns) ? rawAns : 'a');
    } else {
      setQCorrectSingle('a');
    }

    if (q.questionType === 'multiple_choice' && Array.isArray(key?.correctAnswer)) {
      const validIds = key.correctAnswer.filter((id) => ['a', 'b', 'c', 'd'].includes(id));
      setQCorrectMulti(validIds.length > 0 ? validIds : ['a']);
    } else {
      setQCorrectMulti(['a']);
    }

    setQCorrectTF(q.questionType === 'true_false' ? key?.correctAnswer !== false : true);

    if (q.questionType === 'fill_blank') {
      const acc = key?.acceptedAnswers?.length
        ? key.acceptedAnswers
        : key?.correctAnswer
          ? [String(key.correctAnswer)]
          : [];
      setQFillAccepted(acc.join(', '));
    } else {
      setQFillAccepted('');
    }

    if (q.questionType === 'matching' && q.matchingLeft && q.matchingRight) {
      const correctMap =
        key?.correctAnswer && typeof key.correctAnswer === 'object' && !Array.isArray(key.correctAnswer)
          ? (key.correctAnswer as Record<string, string>)
          : {};
      const pairs = q.matchingLeft.map((left) => {
        const rightObj = q.matchingRight?.find((r) => r.id === correctMap[left.id]);
        return { left: left.text, right: rightObj?.text ?? '' };
      });
      setQMatchPairs(
        pairs.length >= 2
          ? pairs
          : [
              { left: '', right: '' },
              { left: '', right: '' },
            ]
      );
    } else {
      setQMatchPairs([
        { left: '', right: '' },
        { left: '', right: '' },
        { left: '', right: '' },
      ]);
    }

    setQExplanation(key?.explanation ?? '');
    setQAiGrading(q.questionType === 'essay' && Boolean(q.aiGradingEnabled));
    setQGradingInstructions(
      q.questionType === 'coding'
        ? (typeof key?.correctAnswer === 'string' ? key.correctAnswer : '')
        : (key?.gradingInstructions ?? '')
    );
    setQAnswerImage(key?.answerImage ?? '');
    setQAnswerImageError(null);
    setQFormError(null);
    save.clearError();
    setAddQModalOpen(true);
  };

  const handleQuestionImageUpload = async (file: File | undefined) => {
    if (!file || !managingExamId) return;
    setQImageError(null);
    const check = isAllowedImageUpload(file);
    if (!check.ok) {
      setQImageError(check.reason ?? 'نوع الصورة غير مسموح (PNG / JPG / WebP فقط، يُمنع SVG).');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setQImageError('الحد الأقصى لحجم صورة السؤال 3 ميجابايت.');
      return;
    }
    if (isSupabaseConfigured) {
      setQImageUploading(true);
      const uploaded = await fileService.uploadFile(file, {
        purpose: 'question_image',
        examId: managingExamId,
        allowGuest: Boolean(managingExam?.allowGuest),
      });
      setQImageUploading(false);
      if (!uploaded.ok || !uploaded.url) {
        setQImageError(uploaded.error ?? 'تعذر رفع صورة السؤال إلى الخادم.');
        return;
      }
      setQImageUrl(uploaded.url);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setQImageUrl(String(reader.result));
    reader.readAsDataURL(file);
  };

  const handleAnswerImageUpload = async (file: File | undefined) => {
    if (!file || !managingExamId) return;
    setQAnswerImageError(null);
    const check = isAllowedImageUpload(file);
    if (!check.ok) {
      setQAnswerImageError(check.reason ?? 'نوع الصورة غير مسموح (PNG / JPG / WebP فقط، يُمنع SVG).');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setQAnswerImageError('الحد الأقصى لحجم صورة الحل النموذجي 3 ميجابايت.');
      return;
    }
    if (isSupabaseConfigured) {
      setQAnswerImageUploading(true);
      const uploaded = await fileService.uploadFile(file, {
        purpose: 'answer_image',
        examId: managingExamId,
      });
      setQAnswerImageUploading(false);
      if (!uploaded.ok || !uploaded.url) {
        setQAnswerImageError(uploaded.error ?? 'تعذر رفع صورة الحل النموذجي إلى الخادم.');
        return;
      }
      setQAnswerImage(uploaded.url);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setQAnswerImage(String(reader.result));
    reader.readAsDataURL(file);
  };

  const handleAddSingleQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managingExamId || !qPrompt.trim()) return;
    if (qImageUploading || qAnswerImageUploading) {
      setQFormError('انتظر اكتمال رفع الصورة قبل الحفظ.');
      return;
    }
    setQFormError(null);

    const safePoints =
      qType === 'coding'
        ? 0
        : Number.isFinite(qPoints) && qPoints > 0
          ? Math.round(qPoints * 100) / 100
          : 1;

    const questionPatch: Omit<StudentQuestion, 'id' | 'examId' | 'sortOrder'> = {
      questionType: qType,
      prompt: qPrompt.trim(),
      codeSnippet: qHasCode && qCodeSnippet.trim() ? qCodeSnippet.trim() : undefined,
      codeLanguage:
        qType === 'coding'
          ? qCodeLanguage || 'sql'
          : qHasCode && qCodeSnippet.trim()
            ? qCodeLanguage
            : undefined,
      mathLatex: qHasMath && qMathLatex.trim() ? qMathLatex.trim() : undefined,
      imageUrl: qImageUrl.trim() || undefined,
      rawPoints: safePoints,
      unitTag: qUnitTag.trim() || 'عام',
      aiGradingEnabled: qType === 'essay' ? qAiGrading : false,
    };

    const key: Omit<QuestionKey, 'questionId'> = {
      correctAnswer: null,
      explanation: qExplanation.trim() || undefined,
    };

    if (qType === 'single_choice' || qType === 'multiple_choice') {
      const options = [
        { id: 'a', text: qOptA.trim() || 'الخيار الأول' },
        { id: 'b', text: qOptB.trim() || 'الخيار الثاني' },
        ...(qOptC.trim() ? [{ id: 'c', text: qOptC.trim() }] : []),
        ...(qOptD.trim() ? [{ id: 'd', text: qOptD.trim() }] : []),
      ];
      const validIds = new Set(options.map((o) => o.id));
      questionPatch.options = options;
      if (qType === 'single_choice') {
        key.correctAnswer = validIds.has(qCorrectSingle) ? qCorrectSingle : options[0].id;
      } else {
        const filteredMulti = qCorrectMulti.filter((id) => validIds.has(id));
        key.correctAnswer = filteredMulti.length > 0 ? filteredMulti : [options[0].id];
      }
    } else if (qType === 'true_false') {
      key.correctAnswer = qCorrectTF;
    } else if (qType === 'fill_blank') {
      const accepted = qFillAccepted
        .split(/[,،]/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (accepted.length === 0) {
        setQFormError('يرجى كتابة إجابة مقبولة واحدة على الأقل لسؤال إكمال الفراغ.');
        return;
      }
      key.correctAnswer = accepted[0];
      key.acceptedAnswers = accepted;
    } else if (qType === 'coding') {
      key.correctAnswer = qGradingInstructions.trim() || null;
    } else if (qType === 'essay') {
      if (qAiGrading && !qGradingInstructions.trim() && !qAnswerImage.trim()) {
        setQFormError('للتصحيح بالذكاء الاصطناعي، يرجى إدخال الحل النموذجي (نص أو صورة أو كلاهما).');
        return;
      }
      key.gradingInstructions =
        qGradingInstructions.trim() ||
        qExplanation.trim() ||
        (qAiGrading ? undefined : 'تصحيح يدوي من الأدمن');
      key.answerImage = qAnswerImage.trim() || undefined;
    } else {
      const validPairs = qMatchPairs
        .map((p, idx) => ({
          left: p.left.trim() || `عنصر ${idx + 1}`,
          right: p.right.trim() || `مقابل ${idx + 1}`,
        }))
        .filter((p) => p.left || p.right);
      const finalPairs =
        validPairs.length >= 2
          ? validPairs
          : [
              { left: 'عنصر 1', right: 'مقابل 1' },
              { left: 'عنصر 2', right: 'مقابل 2' },
            ];
      const matchingLeft = finalPairs.map((p, idx) => ({ id: `l${idx + 1}`, text: p.left }));
      const matchingRight = finalPairs.map((p, idx) => ({ id: `r${idx + 1}`, text: p.right }));
      const correctPairs: Record<string, string> = {};
      finalPairs.forEach((_, idx) => {
        correctPairs[`l${idx + 1}`] = `r${idx + 1}`;
      });
      questionPatch.matchingLeft = matchingLeft;
      questionPatch.matchingRight = matchingRight;
      key.correctAnswer = correctPairs;
    }

    const saved = editingQuestionId
      ? await save.run(() =>
          updateQuestionWithKey(managingExamId, editingQuestionId, questionPatch, key)
        )
      : await save.run(() =>
          addQuestionWithKey({ examId: managingExamId, ...questionPatch }, key)
        );
    if (!saved) return;

    setEditingQuestionId(null);
    setQPrompt('');
    setQImageUrl('');
    setQImageError(null);
    setQOptA('');
    setQOptB('');
    setQOptC('');
    setQOptD('');
    setQMatchPairs([
      { left: '', right: '' },
      { left: '', right: '' },
      { left: '', right: '' },
    ]);
    setQExplanation('');
    setQAiGrading(false);
    setQGradingInstructions('');
    setQAnswerImage('');
    setQAnswerImageError(null);
    setQFormError(null);
    setAddQModalOpen(false);
  };

  const handleParseAiExtract = async (overrideText?: string) => {
    setExtractMsg(null);
    const trimmed = (overrideText ?? extractText).trim();
    if (!trimmed) {
      setExtractMsg('الصق نص الأسئلة أو ارفع ملف JSON / TXT / PDF / صورة أولاً.');
      return;
    }

    setExtractParsing(true);
    try {
      const existing = managingExamId ? getQuestionsForExam(managingExamId) : [];
      const result = await parseQuestionImport(trimmed, {
        defaultUnitTag: extractUnitTag.trim() || undefined,
        existingQuestions: existing,
        keepInFileDuplicates: true,
      });
      setExtractResult(result);
      setExtractExcludedIdxs([]);
      setExtractForceIncludeIdxs([]);
      setExtractFilter('all');
      setExtractExpandedIdxs([]);
      setEditingPreviewIdx(null);
      if (result.items.length === 0) {
        setExtractMsg(
          'لم يتم العثور على أسئلة منسّقة محلياً — اضغط «استخراج ذكي بالـ AI» لتحليل النص غير المنسّق تلقائياً.'
        );
      }
    } finally {
      setExtractParsing(false);
    }
  };

  const handleWorkerAiExtract = async (opts?: { file?: File; text?: string }) => {
    setExtractMsg(null);
    const targetFile = opts?.file;
    const rawText = (opts?.text ?? extractText).trim();
    if (!targetFile && !rawText) {
      setExtractMsg('الصق نصاً غير منسّق أو ارفع ملف PDF أو صورة لاستخراج الأسئلة بالذكاء الاصطناعي.');
      return;
    }
    if (!isSupabaseConfigured || !supabase) {
      setExtractMsg('استخراج الأسئلة بالذكاء الاصطناعي يتطلب الاتصال بالخادم.');
      return;
    }

    setExtractParsing(true);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) {
        setExtractMsg('يرجى تسجيل الدخول بحساب الأدمن المفعّل عليه التحقق بخطوتين (MFA) أولاً.');
        return;
      }

      let res: Response;
      if (targetFile) {
        const form = new FormData();
        form.set('file', targetFile);
        if (extractUnitTag.trim()) form.set('defaultUnitTag', extractUnitTag.trim());
        if (rawText) form.set('text', rawText);
        res = await fetch('/api/ai/extract-questions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        });
      } else {
        res = await fetch('/api/ai/extract-questions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            text: rawText,
            defaultUnitTag: extractUnitTag.trim() || undefined,
          }),
        });
      }

      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        rawJson?: string;
        error?: string;
      };
      if (!res.ok || !payload.ok || !payload.rawJson) {
        setExtractMsg(payload.error ?? 'تعذر استخراج الأسئلة بالذكاء الاصطناعي حالياً.');
        return;
      }

      const existing = managingExamId ? getQuestionsForExam(managingExamId) : [];
      const result = await parseQuestionImport(payload.rawJson, {
        defaultUnitTag: extractUnitTag.trim() || undefined,
        existingQuestions: existing,
        keepInFileDuplicates: true,
      });
      setExtractResult(result);
      setExtractExcludedIdxs([]);
      setExtractForceIncludeIdxs([]);
      setExtractFilter('all');
      setExtractExpandedIdxs([]);
      setEditingPreviewIdx(null);
      if (result.items.length === 0) {
        setExtractMsg('لم يتمكن الذكاء الاصطناعي من استخراج أسئلة صالحة من هذا المحتوى.');
      }
    } catch {
      setExtractMsg('تعذر الاتصال بخادم استخراج الأسئلة. تأكد من اتصالك بالإنترنت.');
    } finally {
      setExtractParsing(false);
    }
  };

  const handleImportFileUpload = (file: File | undefined) => {
    if (!file) return;
    setExtractMsg(null);
    const lower = file.name.toLowerCase();

    if (lower.endsWith('.svg') || lower.endsWith('.html') || lower.endsWith('.htm')) {
      setExtractMsg('ملفات SVG و HTML غير مسموح برفعها لأسباب أمنية.');
      return;
    }

    const isPdf = lower.endsWith('.pdf') || file.type === 'application/pdf';
    const isRasterImage =
      lower.endsWith('.png') ||
      lower.endsWith('.jpg') ||
      lower.endsWith('.jpeg') ||
      lower.endsWith('.webp') ||
      file.type === 'image/png' ||
      file.type === 'image/jpeg' ||
      file.type === 'image/webp';

    if (isPdf || isRasterImage) {
      const maxBytes = isPdf ? 10 * 1024 * 1024 : 5 * 1024 * 1024;
      if (file.size > maxBytes) {
        setExtractMsg(
          isPdf
            ? 'الحد الأقصى لحجم ملف PDF هو 10 ميجابايت.'
            : 'الحد الأقصى لحجم الصورة هو 5 ميجابايت.'
        );
        return;
      }
      setExtractFileName(file.name);
      void handleWorkerAiExtract({ file });
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setExtractMsg('حجم الملف كبير جداً (الحد الأقصى 5 ميجابايت لملفات النصوص وJSON).');
      return;
    }
    if (!lower.endsWith('.json') && !lower.endsWith('.txt') && !lower.endsWith('.md')) {
      setExtractMsg(
        'الصيغ المدعومة: PDF، صور PNG/JPG/WebP (بالذكاء الاصطناعي)، أو ملفات JSON / TXT / MD.'
      );
      return;
    }
    setExtractFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      setExtractText(content);
      void handleParseAiExtract(content);
    };
    reader.readAsText(file);
  };

  const openPreviewEditor = (item: ImportedQuestionCandidate) => {
    setEditingPreviewIdx(item.index);
    setEpPrompt(item.question.prompt);
    setEpType(item.question.questionType);
    setEpUnitTag(item.question.unitTag ?? '');
    setEpPoints(Number.isFinite(item.question.rawPoints) && item.question.rawPoints > 0 ? item.question.rawPoints : 1);
    const opts =
      item.question.options && item.question.options.length > 0
        ? item.question.options.map((o) => ({ id: o.id, text: o.text }))
        : [
            { id: 'a', text: '' },
            { id: 'b', text: '' },
            { id: 'c', text: '' },
            { id: 'd', text: '' },
          ];
    setEpOptions(opts);
    if (item.question.questionType === 'single_choice') {
      setEpCorrectSingle(typeof item.key.correctAnswer === 'string' ? item.key.correctAnswer : opts[0]?.id ?? 'a');
    } else {
      setEpCorrectSingle('a');
    }
    if (item.question.questionType === 'multiple_choice' && Array.isArray(item.key.correctAnswer)) {
      setEpCorrectMulti(item.key.correctAnswer.map(String));
    } else {
      setEpCorrectMulti(['a']);
    }
    setEpCorrectTF(item.question.questionType === 'true_false' ? item.key.correctAnswer !== false : true);
    if (item.question.questionType === 'fill_blank') {
      const list = item.key.acceptedAnswers?.length
        ? item.key.acceptedAnswers
        : item.key.correctAnswer
          ? [String(item.key.correctAnswer)]
          : [];
      setEpFillAccepted(list.join(', '));
    } else {
      setEpFillAccepted('');
    }
    if (item.question.questionType === 'matching' && item.question.matchingLeft && item.question.matchingRight) {
      const cmap =
        item.key.correctAnswer && typeof item.key.correctAnswer === 'object' && !Array.isArray(item.key.correctAnswer)
          ? (item.key.correctAnswer as Record<string, string>)
          : {};
      setEpMatchPairs(
        item.question.matchingLeft.map((l) => ({
          left: l.text,
          right: item.question.matchingRight?.find((r) => r.id === cmap[l.id])?.text ?? '',
        }))
      );
    } else {
      setEpMatchPairs([
        { left: '', right: '' },
        { left: '', right: '' },
      ]);
    }
    setEpExplanation(item.key.explanation ?? '');
    setEpAiGrading(item.question.questionType === 'essay' ? Boolean(item.question.aiGradingEnabled) : false);
    setEpGradingInstructions(
      item.question.questionType === 'coding'
        ? (typeof item.key.correctAnswer === 'string' ? item.key.correctAnswer : '')
        : (item.key.gradingInstructions ?? '')
    );
  };

  const savePreviewEditor = (targetIndex: number) => {
    setExtractResult((prev) => {
      if (!prev) return prev;
      const nextItems = prev.items.map((item) => {
        if (item.index !== targetIndex) return item;
        const cleanPrompt = epPrompt.trim();
        const safePoints =
          epType === 'coding'
            ? 0
            : Number.isFinite(epPoints) && epPoints > 0
              ? Math.round(epPoints * 100) / 100
              : 1;
        const nextQuestion: ImportedQuestionCandidate['question'] = {
          ...item.question,
          questionType: epType,
          prompt: cleanPrompt,
          unitTag: epUnitTag.trim() || 'عام',
          rawPoints: safePoints,
          codeLanguage: epType === 'coding' ? (item.question.codeLanguage || 'sql') : item.question.codeLanguage,
          aiGradingEnabled: epType === 'essay' ? epAiGrading : false,
        };
        const nextKey: ImportedQuestionCandidate['key'] = {
          ...item.key,
          explanation: epExplanation.trim() || undefined,
        };
        const issues: ImportedQuestionCandidate['issues'] = [];

        if (!cleanPrompt) {
          issues.push({ level: 'error', code: 'EMPTY_PROMPT', msg: 'نص السؤال مطلوب.' });
        }

        if (epType === 'single_choice' || epType === 'multiple_choice') {
          const validOpts = epOptions
            .map((o, idx) => ({ id: String.fromCharCode(97 + idx), text: o.text.trim(), origId: o.id }))
            .filter((o) => o.text.length > 0);
          nextQuestion.options = validOpts.map((o) => ({ id: o.id, text: o.text }));
          nextQuestion.matchingLeft = undefined;
          nextQuestion.matchingRight = undefined;
          if (validOpts.length < 2) {
            issues.push({ level: 'error', code: 'FEW_OPTIONS', msg: 'يجب توفير اختيارين على الأقل.' });
          }
          if (epType === 'single_choice') {
            const mapped = validOpts.find((o) => o.origId === epCorrectSingle || o.id === epCorrectSingle);
            nextKey.correctAnswer = mapped?.id ?? validOpts[0]?.id ?? 'a';
          } else {
            const mappedIds = validOpts
              .filter((o) => epCorrectMulti.includes(o.origId) || epCorrectMulti.includes(o.id))
              .map((o) => o.id);
            nextKey.correctAnswer = mappedIds.length > 0 ? mappedIds : [validOpts[0]?.id ?? 'a'];
          }
          nextKey.acceptedAnswers = undefined;
          nextKey.gradingInstructions = undefined;
        } else if (epType === 'true_false') {
          nextQuestion.options = undefined;
          nextQuestion.matchingLeft = undefined;
          nextQuestion.matchingRight = undefined;
          nextKey.correctAnswer = epCorrectTF;
          nextKey.acceptedAnswers = undefined;
          nextKey.gradingInstructions = undefined;
        } else if (epType === 'fill_blank') {
          const accepted = epFillAccepted
            .split(/[,،|]/)
            .map((s) => s.trim())
            .filter(Boolean);
          nextQuestion.options = undefined;
          nextQuestion.matchingLeft = undefined;
          nextQuestion.matchingRight = undefined;
          nextKey.acceptedAnswers = accepted;
          nextKey.correctAnswer = accepted[0] ?? '';
          nextKey.gradingInstructions = undefined;
          if (accepted.length === 0) {
            issues.push({ level: 'review', code: 'NO_FILL_ANSWER', msg: 'أضف إجابة مقبولة واحدة على الأقل.' });
          }
        } else if (epType === 'matching') {
          const cleanPairs = epMatchPairs
            .map((p) => ({ left: p.left.trim(), right: p.right.trim() }))
            .filter((p) => p.left && p.right);
          nextQuestion.options = undefined;
          nextQuestion.matchingLeft = cleanPairs.map((p, i) => ({ id: `l${i + 1}`, text: p.left }));
          nextQuestion.matchingRight = cleanPairs.map((p, i) => ({ id: `r${i + 1}`, text: p.right }));
          const cmap: Record<string, string> = {};
          cleanPairs.forEach((_, i) => {
            cmap[`l${i + 1}`] = `r${i + 1}`;
          });
          nextKey.correctAnswer = cmap;
          nextKey.acceptedAnswers = undefined;
          nextKey.gradingInstructions = undefined;
          if (cleanPairs.length < 2) {
            issues.push({ level: 'error', code: 'FEW_PAIRS', msg: 'يجب توفير زوجين للتوصيل على الأقل.' });
          }
        } else if (epType === 'coding') {
          nextQuestion.options = undefined;
          nextQuestion.matchingLeft = undefined;
          nextQuestion.matchingRight = undefined;
          nextKey.correctAnswer = epGradingInstructions.trim() || null;
          nextKey.acceptedAnswers = undefined;
          nextKey.gradingInstructions = undefined;
        } else {
          // essay
          nextQuestion.options = undefined;
          nextQuestion.matchingLeft = undefined;
          nextQuestion.matchingRight = undefined;
          nextKey.correctAnswer = null;
          nextKey.acceptedAnswers = undefined;
          nextKey.gradingInstructions = epGradingInstructions.trim() || undefined;
          if (epAiGrading && !epGradingInstructions.trim()) {
            issues.push({
              level: 'review',
              code: 'NO_RUBRIC',
              msg: 'فعّلت تصحيح الـ AI — يُنصح بكتابة الحل النموذجي أو معايير التصحيح.',
            });
          }
        }

        const nextStatus: ImportedQuestionCandidate['status'] = issues.some((x) => x.level === 'error')
          ? 'invalid'
          : issues.some((x) => x.level === 'review')
            ? 'needs_review'
            : 'ready';

        return {
          ...item,
          question: nextQuestion,
          key: nextKey,
          status: nextStatus,
          issues,
        };
      });

      return {
        ...prev,
        items: nextItems,
        summary: {
          ...prev.summary,
          total: nextItems.length,
          ready: nextItems.filter((i) => i.status === 'ready').length,
          needsReview: nextItems.filter((i) => i.status === 'needs_review').length,
          invalid: nextItems.filter((i) => i.status === 'invalid').length,
          duplicatesInExam: nextItems.filter((i) => i.isDuplicateInExam).length,
          duplicatesInInput: nextItems.filter((i) => i.isDuplicateInInput).length,
        },
      };
    });
    setEditingPreviewIdx(null);
  };

  const formatCandidateAnswerPreview = (item: ImportedQuestionCandidate): string => {
    const { question, key } = item;
    if (question.questionType === 'true_false') {
      return key.correctAnswer === true ? 'صح ✓' : 'خطأ ✗';
    }
    if (question.questionType === 'essay') {
      return key.gradingInstructions
        ? `مقالي (${key.gradingInstructions.slice(0, 70)})`
        : 'مقالي — يُصحح يدوياً أو بالـ AI';
    }
    if (question.questionType === 'fill_blank') {
      const list = key.acceptedAnswers?.length
        ? key.acceptedAnswers
        : key.correctAnswer
          ? [String(key.correctAnswer)]
          : [];
      return list.length > 0 ? list.join(' | ') : 'غير محددة';
    }
    if (question.questionType === 'matching') {
      const count = question.matchingLeft?.length ?? 0;
      return `${count} أزواج توصيل`;
    }
    if (Array.isArray(key.correctAnswer)) {
      return key.correctAnswer.map((id) => String(id).toUpperCase()).join(' + ') || 'غير محددة';
    }
    if (typeof key.correctAnswer === 'string' && question.options) {
      const matched = question.options.find((o) => o.id === key.correctAnswer);
      return matched
        ? `${matched.id.toUpperCase()}) ${matched.text.slice(0, 60)}`
        : key.correctAnswer.toUpperCase();
    }
    return String(key.correctAnswer ?? 'غير محددة');
  };

  const examModalNode =
    examModalOpen && typeof document !== 'undefined'
      ? (
          <ModalLayer onDismiss={() => !save.pending && setExamModalOpen(false)}
            dir="rtl"
            onClick={() => !save.pending && setExamModalOpen(false)}
            className="z-[60] flex items-center justify-center bg-slate-950/65 p-3 sm:p-4 backdrop-blur-xs"
          >
            <form
              onSubmit={handleSaveExam}
              onClick={(e) => e.stopPropagation()}
              className="app-card flex w-full max-w-lg flex-col overflow-hidden rounded-3xl"
            >
              {/* Pinned Header */}
              <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
                <div>
                  <h3 className="font-heading text-lg font-black text-slate-900 dark:text-white">
                    {editingExamId ? 'تعديل الامتحان' : 'إنشاء امتحان جديد'}
                  </h3>
                  <p className="text-xs text-slate-500">حدّث بيانات وإعدادات الامتحان بالأسفل</p>
                </div>
                <button
                  aria-label="إغلاق"
                  type="button"
                  disabled={save.pending}
                  onClick={() => setExamModalOpen(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Scrollable Form Body (div scrolls reliably across Chrome/Safari; fieldset inside disables controls) */}
              <div data-scroll-lock-allow className="modal-scroll tickets-scroll min-w-0 p-6">
                <fieldset disabled={save.pending} className="m-0 min-w-0 space-y-4 border-0 p-0">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                    عنوان الامتحان *
                  </label>
                  <input
                    required
                    type="text"
                    value={exTitle}
                    onChange={(e) => setExTitle(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-bold dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                    الوصف
                  </label>
                  <textarea
                    rows={2}
                    value={exDesc}
                    onChange={(e) => setExDesc(e.target.value)}
                    placeholder="وصف مختصر للامتحان..."
                    className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>

                {/* Direct Cover Image Upload (No URL Input) */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      صورة الغلاف (اختياري)
                    </label>
                    {exCover.trim() && (
                      <div className="flex items-center gap-1.5">
                        <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0080FF] transition hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-400 dark:hover:bg-slate-800">
                          <ImageIcon className="h-3.5 w-3.5" />
                          <span>تغيير</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              handleExamCoverUpload(e.target.files?.[0]);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setExCover('');
                            setExCoverError(null);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-600 transition hover:bg-rose-600 hover:text-white dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white"
                        >
                          <Trash2 className="h-3 w-3" />
                          حذف
                        </button>
                      </div>
                    )}
                  </div>

                  {exCoverError && (
                    <div className="mb-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                      {exCoverError}
                    </div>
                  )}

                  {exCover.trim() ? (
                    <div className="h-36 w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700">
                      <FolderCoverImage src={exCover} alt="غلاف الامتحان" fit="auto" zoomOnHover={false} />
                    </div>
                  ) : (
                    <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-5 text-center transition hover:border-[#0080FF] hover:bg-blue-50/40 dark:border-slate-700 dark:bg-[#111B2E] dark:hover:border-sky-400 dark:hover:bg-slate-800/70">
                      <Upload className="h-5 w-5 text-[#0080FF] dark:text-sky-400" />
                      <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                        اضغط لرفع صورة غلاف من جهازك
                      </span>
                      <span className="text-[11px] font-semibold text-slate-400">
                        PNG / JPG / WebP حتى 3 ميجابايت — يُمنع SVG
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          handleExamCoverUpload(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                      المجلد (المادة) *
                    </label>
                    {(() => {
                      const pickerFolders = exShowAllSubfolders
                        ? folders
                        : folders.filter(
                            (f) => !f.parentId || f.isExamFolder || f.id === exFolderId
                          );
                      const groupedPicker = ACADEMIC_YEARS.map((y) => ({
                        year: y,
                        items: pickerFolders
                          .filter((f) => f.academicYearId === y.id)
                          .sort((a, b) => {
                            const aRank = a.isExamFolder ? 0 : !a.parentId ? 1 : 2;
                            const bRank = b.isExamFolder ? 0 : !b.parentId ? 1 : 2;
                            if (aRank !== bRank) return aRank - bRank;
                            return getFolderPathLabel(a.id).localeCompare(getFolderPathLabel(b.id));
                          }),
                      })).filter((g) => g.items.length > 0);
                      const hiddenCount = Math.max(0, folders.length - pickerFolders.length);

                      return (
                        <div className="space-y-1.5">
                          <select
                            required
                            value={exFolderId}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              setExFolderId(nextId);
                              setExFolderError(null);
                              if (!editingExamId) {
                                const picked = folders.find((fl) => fl.id === nextId);
                                if (picked) setExAllowGuest(Boolean(picked.allowGuest));
                              }
                            }}
                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                          >
                            {folders.length === 0 ? (
                              <option value="">لا توجد مجلدات — أنشئ مجلداً أولاً</option>
                            ) : (
                              groupedPicker.map(({ year, items }) => (
                                <optgroup key={year.id} label={year.nameAr}>
                                  {items.map((f) => (
                                    <option key={f.id} value={f.id}>
                                      {f.isExamFolder ? '★ ' : ''}
                                      {getFolderPathLabel(f.id)}
                                      {f.code.trim() ? ` (${f.code})` : ''}
                                    </option>
                                  ))}
                                </optgroup>
                              ))
                            )}
                          </select>
                          {folders.length > 0 && (
                            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200">
                              <input
                                type="checkbox"
                                checked={exShowAllSubfolders}
                                onChange={(e) => setExShowAllSubfolders(e.target.checked)}
                                className="h-3.5 w-3.5 rounded accent-[#0080FF]"
                              />
                              <span>
                                إظهار كل المجلدات الفرعية (المحاضرات والسكاشن
                                {hiddenCount > 0 ? ` — ${hiddenCount} مخفي` : ''})
                              </span>
                            </label>
                          )}
                        </div>
                      );
                    })()}
                    {(folders.length === 0 || exFolderError) && (
                      <p className="mt-1.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                        {exFolderError ?? 'يجب إنشاء مجلد (مادة) واحد على الأقل من تبويب «المجلدات والمواد» قبل إنشاء الامتحان.'}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col justify-center rounded-xl border border-blue-200/80 bg-blue-50/70 px-3.5 py-2.5 dark:border-sky-800/70 dark:bg-sky-950/35">
                    <span className="text-xs font-extrabold text-blue-950 dark:text-sky-200">
                      الدرجة الكلية:{' '}
                      {editingExamId
                        ? (() => {
                            const qs = getQuestionsForExam(editingExamId);
                            const sum = qs.reduce(
                              (acc, q) => acc + (Number.isFinite(q.rawPoints) ? q.rawPoints : 1),
                              0
                            );
                            return qs.length > 0
                              ? `${Math.round(sum * 100) / 100} درجة (${qs.length} سؤال)`
                              : 'تُحسب تلقائياً عند إضافة الأسئلة';
                          })()
                        : 'تلقائية من مجموع درجات الأسئلة'}
                    </span>
                    <span className="mt-0.5 text-[10px] font-semibold text-blue-800/80 dark:text-sky-300/80">
                      كل سؤال بدرجته الخاصة (الافتراضي 1 درجة لكل سؤال)
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                      الوقت المحدد (دقائق)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={exDuration}
                      onChange={(e) => setExDuration(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                    />
                    <span className="text-[10px] text-slate-400">بدون وقت محدد = 0</span>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                      عدد المحاولات
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={exMaxAttempts}
                      onChange={(e) => setExMaxAttempts(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                    />
                    <span className="text-[10px] text-slate-400">غير محدود = 0</span>
                  </div>
                </div>

                <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/50">
                  <div>
                    <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                      حالة الامتحان (نشط للطلاب)
                    </div>
                    <div className="text-[11px] text-slate-500">متاح للطلاب أم مخفي حالياً</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={exPublished}
                    onChange={(e) => setExPublished(e.target.checked)}
                    className="h-5 w-5 accent-[#0080FF]"
                  />
                </label>

                <div className="space-y-2">
                  <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/50">
                    <div className="flex items-center gap-2.5">
                      {exAllowGuest ? (
                        <Globe className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Lock className="h-4 w-4 shrink-0 text-slate-400" />
                      )}
                      <div>
                        <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                          إتاحة الامتحان للزوار (بدون تسجيل دخول)
                        </div>
                        <div className="text-[11px] text-slate-500">
                          يمكن للزائر تجربته بدون حفظ الدرجة، ولو مقفول يُطلب منه التسجيل
                        </div>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={exAllowGuest}
                      onChange={(e) => setExAllowGuest(e.target.checked)}
                      className="h-5 w-5 accent-emerald-600"
                    />
                  </label>

                  {exAllowGuest &&
                    (() => {
                      const targetFld = folders.find((f) => f.id === exFolderId);
                      if (!targetFld || targetFld.allowGuest) return null;
                      return (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3 py-2 text-[11px] font-bold text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
                          <span>مجلد «{targetFld.title}» مقفول حالياً عن الزوار.</span>
                          <button
                            type="button"
                            onClick={() => updateFolder(targetFld.id, { allowGuest: true })}
                            className="cursor-pointer rounded-lg bg-amber-600 px-2.5 py-1 text-[10px] font-extrabold text-white hover:bg-amber-700"
                          >
                            إتاحة المجلد للزوار أيضاً
                          </button>
                        </div>
                      );
                    })()}
                </div>

                <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/50">
                  <div className="flex items-center gap-2.5">
                    <FileDown
                      className={`h-4 w-4 shrink-0 ${
                        exAllowPdfDownload
                          ? 'text-indigo-600 dark:text-indigo-400'
                          : 'text-slate-400'
                      }`}
                    />
                    <div>
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                        السماح بتحميل الامتحان بصيغة PDF
                      </div>
                      <div className="text-[11px] text-slate-500">
                        يتيح للطالب تحميل الامتحان PDF (بدون إجابات أو بالإجابات النموذجية والشرح)
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={exAllowPdfDownload}
                    onChange={(e) => setExAllowPdfDownload(e.target.checked)}
                    className="h-5 w-5 accent-indigo-600"
                  />
                </label>

                {/* Collapsible Advanced Settings */}
                <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setAdvancedOpen((v) => !v)}
                    className="flex w-full items-center justify-between bg-slate-50 px-4 py-3 text-xs font-extrabold text-slate-800 dark:bg-slate-800/60 dark:text-slate-200"
                  >
                    <span>إعدادات متقدمة</span>
                    {advancedOpen ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>

                  {advancedOpen && (
                    <div className="space-y-3 p-4">
                      <div>
                        <label className="mb-1 block text-xs font-bold text-slate-500">
                          رابط امتحان خارجي (اختياري)
                        </label>
                        <input
                          type="url"
                          value={exExternalUrl}
                          onChange={(e) => setExExternalUrl(e.target.value)}
                          placeholder="https://..."
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-bold text-slate-500">
                          نص زر الرابط الخارجي (اختياري)
                        </label>
                        <input
                          type="text"
                          value={exExternalBtnText}
                          onChange={(e) => setExExternalBtnText(e.target.value)}
                          placeholder="مثال: فتح الامتحان، ابدأ الاختبار"
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                      <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 dark:border-slate-700">
                        <div>
                          <div className="text-xs font-extrabold">خلط الأسئلة</div>
                          <div className="text-[11px] text-slate-500">ترتيب عشوائي للأسئلة في كل محاولة</div>
                        </div>
                        <input
                          type="checkbox"
                          checked={exShuffle}
                          onChange={(e) => setExShuffle(e.target.checked)}
                          className="h-4 w-4 accent-[#0080FF]"
                        />
                      </label>
                      <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 dark:border-slate-700">
                        <div>
                          <div className="text-xs font-extrabold">السماح بالتحقق الفوري</div>
                          <div className="text-[11px] text-slate-500">
                            تصحيح فوري وقفل الإجابة فور الاختيار
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={exInstantCheck}
                          onChange={(e) => setExInstantCheck(e.target.checked)}
                          className="h-4 w-4 accent-[#0080FF]"
                        />
                      </label>
                    </div>
                  )}
                </div>
                </fieldset>
              </div>

              {save.feedback}
              {/* Pinned Footer */}
              <div className="flex shrink-0 bg-[var(--surface-card)] justify-end gap-2 border-t border-slate-100 px-6 py-4 dark:border-slate-800">
                <button
                  type="button"
                  disabled={save.pending}
                  onClick={() => setExamModalOpen(false)}
                  className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={save.pending || (!editingExamId && folders.length === 0)}
                  className="rounded-xl bg-[#0080FF] px-6 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#0861C5] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {editingExamId ? 'تحديث الامتحان' : 'إنشاء الامتحان'}
                </button>
              </div>
            </form>
          </ModalLayer>
        )
      : null;

  const studyGuideModalNode = (() => {
    if (!studyGuideExamId) return null;
    const targetExam = exams.find((e) => e.id === studyGuideExamId);
    if (!targetExam) return null;
    return (
      <AdminStudyGuideModal
        exam={targetExam}
        existingGuide={studyGuidesByExamId.get(targetExam.id) ?? null}
        onClose={() => setStudyGuideExamId(null)}
        onSave={saveStudyGuide}
        onDelete={deleteStudyGuide}
      />
    );
  })();

  if (managingExam) {
    const selectedSet = new Set(selectedQIds);
    const selectedQuestions = examQuestions.filter((q) => selectedSet.has(q.id));

    // Type breakdown inside the CURRENT selection (for 1-click smart narrowing!)
    const selectedTypeBuckets = QUESTION_TYPE_FILTERS.filter((f) => f.id !== 'all')
      .map((f) => ({
        ...f,
        ids: selectedQuestions
          .filter((q) => matchesQuestionTypeFilter(q.questionType, f.id))
          .map((q) => q.id),
      }))
      .filter((b) => b.ids.length > 0);

    // Count per type within the currently selected classification filter
    const unitScopedQuestions =
      qUnitFilter === 'ALL'
        ? examQuestions
        : examQuestions.filter((q) => (q.unitTag?.trim() || 'عام') === qUnitFilter);

    const visibleIds = filteredQuestions.map((q) => q.id);
    const allVisibleSelected =
      visibleIds.length > 0 && visibleIds.every((id) => selectedSet.has(id));

    const handleToggleSelectVisible = () => {
      if (allVisibleSelected) {
        setSelectedQIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
      } else {
        setSelectedQIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
      }
    };

    const resolvedBulkTarget =
      bulkMode === 'new' ? bulkNewTagName.trim() : bulkSelectedExisting.trim();

    const handleApplyBulkClassify = (targetTagOverride?: string) => {
      const target = (targetTagOverride ?? resolvedBulkTarget).trim();
      if (!target || selectedQIds.length === 0) return;
      const count = selectedQIds.length;
      assignQuestionsUnitTag(managingExam.id, selectedQIds, target);
      setSelectedQIds([]);
      setBulkSelectedExisting('');
      setBulkNewTagName('');
      setBulkMode('existing');
      setBulkPickerOpen(false);
      if (qUnitFilter !== 'ALL' && qUnitFilter !== target) {
        setQUnitFilter('ALL');
      }
      setBulkFeedback(`تم نقل ${count} سؤال إلى تصنيف «${target}» وتحديث ترتيب العرض للطالب.`);
      window.setTimeout(() => setBulkFeedback(null), 4000);
    };

    return (
      <div className="space-y-5">
        {/* 1. Clean Exam Header Card */}
        <div className="app-card flex flex-wrap items-center justify-between gap-4 rounded-3xl p-5">
          <div className="flex min-w-0 items-center gap-3.5">
            <button
              type="button"
              onClick={() => {
                setManagingExamId(null);
                setSelectedQIds([]);
              }}
              title="العودة لقائمة الاختبارات"
              className="touch-target flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h2 className="truncate font-heading text-lg font-black text-slate-900 dark:text-white">
                {managingExam.title}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-bold text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <FolderIcon className="h-3.5 w-3.5 text-[#0080FF] dark:text-sky-400" />
                  {getFolderPathLabel(managingExam.folderId)}
                </span>
                <span>•</span>
                <span>{examQuestions.length} سؤال</span>
                <span>•</span>
                <span className="text-[#0080FF] dark:text-sky-400">
                  {examQuestions.length > 0
                    ? `${Math.round(examQuestions.reduce((acc, q) => acc + (Number.isFinite(q.rawPoints) ? q.rawPoints : 1), 0) * 100) / 100} درجة`
                    : `${managingExam.totalPoints} درجة`}
                </span>
                <span>•</span>
                <span>{allUnitTags.length} تصنيف</span>
                <span>•</span>
                <span
                  className={
                    managingExam.shuffleQuestions
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }
                >
                  {managingExam.shuffleQuestions ? 'عرض عشوائي' : 'مرتب حسب التصنيف'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStudyGuideExamId(managingExam.id)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
                studyGuidesByExamId.has(managingExam.id)
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/50 dark:bg-indigo-950/50 dark:text-indigo-200'
                  : 'border-indigo-200 bg-white text-indigo-700 hover:border-indigo-300 hover:bg-indigo-50 dark:border-indigo-500/40 dark:bg-slate-900 dark:text-indigo-300 dark:hover:bg-slate-800'
              }`}
            >
              <BookMarked className="h-3.5 w-3.5" />
              <span>
                {studyGuidesByExamId.has(managingExam.id)
                  ? `ملخص الامتحان (${studyGuidesByExamId.get(managingExam.id)?.definitions.length ?? 0} تعريف)`
                  : 'إضافة ملخص وتعريفات'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => openEditModal(managingExam)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <Edit3 className="h-3.5 w-3.5 text-[#0080FF] dark:text-sky-400" />
              تعديل الإعدادات
            </button>

            <button
              type="button"
              onClick={() => {
                setExtractResult(null);
                setExtractExcludedIdxs([]);
                setExtractForceIncludeIdxs([]);
                setExtractFilter('all');
                setExtractExpandedIdxs([]);
                setEditingPreviewIdx(null);
                setExtractFileName(null);
                setExtractMsg(null);
                setExtractUnitTag('');
                save.clearError();
                setExtractModalOpen(true);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-extrabold text-[#0080FF] transition hover:bg-[#0080FF] hover:text-white dark:border-sky-500/35 dark:bg-sky-500/12 dark:text-sky-300 dark:hover:bg-sky-500 dark:hover:text-white"
            >
              <Sparkles className="h-4 w-4" />
              استخراج بالـ AI
            </button>

            <button
              type="button"
              onClick={openAddQuestionModal}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0080FF] px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#0861C5]"
            >
              <Plus className="h-4 w-4" />
              إضافة سؤال
            </button>
          </div>
        </div>

        {/* Shuffle Warning Banner (if admin wants fixed student display order) */}
        {managingExam.shuffleQuestions && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300/80 bg-amber-50/90 px-4 py-2.5 text-xs font-bold text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-200">
            <span className="inline-flex items-center gap-2">
              <Shuffle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                «خلط الأسئلة العشوائي» مفعّل حالياً — إذا أردت أن يرى الطالب نفس ترتيب التصنيفات
                بالأسفل، ثبّت الترتيب.
              </span>
            </span>
            <button
              type="button"
              onClick={() => updateExam(managingExam.id, { shuffleQuestions: false })}
              className="cursor-pointer rounded-xl bg-amber-600 px-3 py-1.5 text-[11px] font-extrabold text-white transition hover:bg-amber-700"
            >
              تثبيت الترتيب للطلاب
            </button>
          </div>
        )}

        {/* Success Feedback Banner */}
        {bulkFeedback && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-extrabold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>{bulkFeedback}</span>
            </span>
            <button
              type="button"
              onClick={() => setBulkFeedback(null)}
              className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* 2. Organized Filter & Selection Control Panel */}
        <div className="app-card space-y-3.5 rounded-3xl p-4 sm:p-5">
          {/* Row A: Question Type Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-500 dark:text-slate-400">
              <Filter className="h-3.5 w-3.5 text-[#0080FF] dark:text-sky-400" />
              نوع السؤال:
            </span>
            {QUESTION_TYPE_FILTERS.map((f) => {
              const count = unitScopedQuestions.filter((q) =>
                matchesQuestionTypeFilter(q.questionType, f.id)
              ).length;
              const active = qTypeFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setQTypeFilter(f.id)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                    active
                      ? 'bg-[#0080FF] text-white shadow-xs'
                      : 'border border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-sky-500/50 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{f.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Row B: Classification / Unit Filter Chips */}
          {allUnitTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-500 dark:text-slate-400">
                <Layers className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                التصنيف:
              </span>
              <button
                type="button"
                onClick={() => setQUnitFilter('ALL')}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                  qUnitFilter === 'ALL'
                    ? 'bg-[#0E335D] text-white shadow-xs dark:bg-sky-500/20 dark:text-sky-200 dark:ring-1 dark:ring-sky-400/50'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <span>كل التصنيفات</span>
                <span className="rounded-full bg-white/15 px-1.5 py-0.5 font-mono text-[10px]">
                  {examQuestions.length}
                </span>
              </button>
              {allUnitTags.map((tag, tagIdx) => {
                const countInTag = examQuestions.filter(
                  (q) =>
                    (q.unitTag?.trim() || 'عام') === tag &&
                    matchesQuestionTypeFilter(q.questionType, qTypeFilter)
                ).length;
                const active = qUnitFilter === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setQUnitFilter(active ? 'ALL' : tag)}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                      active
                        ? 'bg-[#0E335D] text-white shadow-xs dark:bg-sky-500/20 dark:text-sky-200 dark:ring-1 dark:ring-sky-400/50'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="font-mono text-[10px] opacity-70">#{tagIdx + 1}</span>
                    <span>{tag}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {countInTag}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Row C: Search + Smart Filtered Selection Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={qSearch}
                onChange={(e) => setQSearch(e.target.value)}
                placeholder="ابحث في نص الأسئلة أو الاختيارات..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-9 pl-3 text-xs font-bold text-slate-900 focus:border-[#0080FF] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#131E33] dark:text-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={visibleIds.length === 0}
                onClick={handleToggleSelectVisible}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition disabled:opacity-40 ${
                  allVisibleSelected
                    ? 'border-[#0080FF] bg-blue-50 text-[#0066CC] dark:border-sky-400 dark:bg-sky-500/15 dark:text-sky-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <ListChecks className="h-3.5 w-3.5 text-[#0080FF] dark:text-sky-400" />
                <span>
                  {allVisibleSelected
                    ? `إلغاء تحديد المعروض (${visibleIds.length})`
                    : qTypeFilter !== 'all' || qUnitFilter !== 'ALL' || qSearch.trim()
                      ? `تحديد المعروض (${visibleIds.length})`
                      : `تحديد الكل (${visibleIds.length})`}
                </span>
              </button>

              {(qTypeFilter !== 'all' || qUnitFilter !== 'ALL' || qSearch.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    setQTypeFilter('all');
                    setQUnitFilter('ALL');
                    setQSearch('');
                  }}
                  className="cursor-pointer rounded-xl px-2.5 py-2 text-xs font-bold text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  مسح الفلاتر
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 3. Smart Sticky Bulk Classification & Narrowing Bar (Visible when >= 1 question selected) */}
        {selectedQIds.length > 0 && (
          <div className="sticky top-[84px] z-30 space-y-3 rounded-3xl border-2 border-[#0080FF]/40 bg-[#F0F7FF]/96 p-4 shadow-[0_18px_40px_-14px_rgba(0,100,210,0.32)] backdrop-blur-md dark:border-sky-400/45 dark:bg-[#0D1E38]/96 dark:shadow-[0_18px_44px_-12px_rgba(0,0,0,0.75)]">
            {/* Top Row: Selection Count + Smart Narrow-by-Type Pills + Clear/Archive */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#0080FF] px-3 py-1.5 text-xs font-black text-white shadow-xs">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>تم تحديد {selectedQIds.length} سؤال</span>
                </span>

                {/* Smart Narrowing inside selection when mixed types are selected! */}
                {selectedTypeBuckets.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
                      تصفية التحديد لنوع واحد:
                    </span>
                    {selectedTypeBuckets.map((bucket) => (
                      <button
                        key={bucket.id}
                        type="button"
                        onClick={() => setSelectedQIds(bucket.ids)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#0066CC] shadow-2xs transition hover:border-[#0080FF] hover:bg-[#0080FF] hover:text-white dark:border-sky-500/35 dark:bg-slate-900 dark:text-sky-300 dark:hover:bg-sky-500 dark:hover:text-white"
                      >
                        <span>{bucket.label} فقط</span>
                        <span className="font-mono">({bucket.ids.length})</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    selectedQIds.forEach((id) => archiveQuestion(id));
                    setSelectedQIds([]);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-extrabold text-rose-600 transition hover:bg-rose-600 hover:text-white dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  أرشفة المحدد
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedQIds([])}
                  title="إلغاء التحديد"
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Bottom Row: Sleek Classification Dropdown Selector OR New Classification Mode */}
            <div className="flex flex-col gap-2.5 border-t border-blue-200/70 pt-3 sm:flex-row sm:items-center dark:border-sky-500/25">
              {/* Mode Switch Pills: Existing Dropdown vs Create New */}
              <div className="inline-flex shrink-0 items-center rounded-xl border border-blue-200/80 bg-white/90 p-1 dark:border-sky-500/30 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => {
                    setBulkMode('existing');
                    setBulkPickerOpen(false);
                  }}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-extrabold transition ${
                    bulkMode === 'existing'
                      ? 'bg-[#0080FF] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  تصنيف موجود
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBulkMode('new');
                    setBulkPickerOpen(false);
                  }}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-extrabold transition ${
                    bulkMode === 'new'
                      ? 'bg-[#0080FF] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>تصنيف جديد</span>
                </button>
              </div>

              {bulkMode === 'existing' ? (
                /* Custom Styled RTL Dropdown of Existing Classifications */
                <div className="relative min-w-[220px] flex-1" ref={bulkPickerRef}>
                  <button
                    type="button"
                    onClick={() => setBulkPickerOpen((v) => !v)}
                    aria-expanded={bulkPickerOpen}
                    aria-haspopup="listbox"
                    className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border bg-white px-3.5 py-2 text-right text-xs font-bold transition dark:bg-slate-900 ${
                      bulkPickerOpen
                        ? 'border-[#0080FF] ring-2 ring-[#0080FF]/20 dark:border-sky-400 dark:ring-sky-400/20'
                        : 'border-blue-200 hover:border-[#0080FF] dark:border-sky-500/35 dark:hover:border-sky-400'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Layers className="h-4 w-4 shrink-0 text-[#0080FF] dark:text-sky-400" />
                      {bulkSelectedExisting ? (
                        <span className="truncate font-extrabold text-slate-900 dark:text-white">
                          {bulkSelectedExisting}
                        </span>
                      ) : (
                        <span className="truncate text-slate-400 dark:text-slate-500">
                          اختر التصنيف المراد النقل إليه...
                        </span>
                      )}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
                        bulkPickerOpen ? 'rotate-180 text-[#0080FF] dark:text-sky-400' : ''
                      }`}
                    />
                  </button>

                  {bulkPickerOpen && (
                    <div
                      role="listbox"
                      className="nav-dropdown-enter absolute top-full right-0 left-0 z-40 mt-2 min-h-0 max-h-[min(16rem,40dvh)] overscroll-contain overflow-y-auto rounded-2xl border border-[#c8dff2] bg-white p-1.5 shadow-[0_22px_45px_-12px_rgba(14,51,93,0.28)] dark:border-slate-700 dark:bg-[#0D1526] dark:shadow-[0_24px_50px_-10px_rgba(0,0,0,0.8)]"
                    >
                      <div className="px-3 py-1.5 text-[11px] font-extrabold text-slate-400 dark:text-slate-500">
                        اختر تصنيفاً موجوداً ({allUnitTags.length})
                      </div>

                      {allUnitTags.length === 0 ? (
                        <div className="px-3 py-3 text-center text-xs font-semibold text-slate-400">
                          لا توجد تصنيفات بعد
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          {allUnitTags.map((tag, idx) => {
                            const tagCount = examQuestions.filter(
                              (q) => (q.unitTag?.trim() || 'عام') === tag
                            ).length;
                            const isPicked = bulkSelectedExisting === tag;
                            return (
                              <button
                                key={tag}
                                type="button"
                                role="option"
                                aria-selected={isPicked}
                                onClick={() => {
                                  setBulkSelectedExisting(tag);
                                  setBulkPickerOpen(false);
                                }}
                                className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 text-right text-xs font-bold transition ${
                                  isPicked
                                    ? 'bg-[#0080FF]/12 text-[#0066CC] dark:bg-sky-400/15 dark:text-sky-200'
                                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/[0.06]'
                                }`}
                              >
                                <span className="flex min-w-0 items-center gap-2">
                                  <span className="flex h-5 min-w-[22px] items-center justify-center rounded-md bg-slate-100 px-1 font-mono text-[10px] font-black text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                                    #{idx + 1}
                                  </span>
                                  <span className="truncate">{tag}</span>
                                </span>

                                <span className="flex shrink-0 items-center gap-1.5">
                                  <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-extrabold text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                                    {tagCount} سؤال
                                  </span>
                                  {isPicked && (
                                    <Check className="h-3.5 w-3.5 text-[#0080FF] dark:text-sky-400" />
                                  )}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="my-1.5 h-px bg-slate-200/80 dark:bg-slate-800" />
                      <button
                        type="button"
                        onClick={() => {
                          setBulkMode('new');
                          setBulkPickerOpen(false);
                        }}
                        className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-right text-xs font-extrabold text-[#0080FF] transition hover:bg-blue-50 dark:text-sky-400 dark:hover:bg-sky-500/12"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>إنشاء تصنيف جديد...</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                /* Create Brand-New Classification Name Input */
                <div className="relative min-w-[220px] flex-1">
                  <Tag className="pointer-events-none absolute top-1/2 right-3 h-3.5 w-3.5 -translate-y-1/2 text-[#0080FF] dark:text-sky-400" />
                  <input
                    type="text"
                    autoFocus
                    value={bulkNewTagName}
                    onChange={(e) => setBulkNewTagName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && bulkNewTagName.trim()) {
                        e.preventDefault();
                        handleApplyBulkClassify();
                      }
                    }}
                    placeholder="اكتب اسم التصنيف الجديد (مثال: أسئلة صح وغلط - الوحدة 1)..."
                    className="w-full rounded-xl border border-blue-200 bg-white py-2 pr-9 pl-3 text-xs font-bold text-slate-900 focus:border-[#0080FF] focus:outline-none dark:border-sky-500/35 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              )}

              <button
                type="button"
                disabled={!resolvedBulkTarget}
                onClick={() => handleApplyBulkClassify()}
                className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#0080FF] px-4 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#0861C5] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <FolderInput className="h-3.5 w-3.5" />
                <span>{bulkMode === 'new' ? 'إنشاء ونقل للتصنيف' : 'نقل للتصنيف'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Display Order Helper Hint */}
        {allUnitTags.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs font-bold text-slate-500 dark:text-slate-400">
            <span>
              ترتيب التصنيفات والأسئلة بالأسفل هو نفس <strong className="text-slate-700 dark:text-slate-200">ترتيب العرض الذي يظهر للطالب</strong> — استخدم الأسهم لتقديم أو تأخير أي تصنيف أو سؤال.
            </span>
          </div>
        )}

        {/* 4. Questions Grouped by Classification in Student Display Order */}
        {examQuestions.length === 0 ? (
          <div className="app-card rounded-3xl p-10 text-center text-sm font-bold text-slate-500 dark:text-slate-400">
            لا توجد أسئلة في هذا الاختبار بعد. اضغط «إضافة سؤال» أو «استخراج بالـ AI».
          </div>
        ) : groupedByUnit.length === 0 ? (
          <div className="app-card space-y-3 rounded-3xl p-10 text-center">
            <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
              لا توجد أسئلة مطابقة للفلاتر الحالية.
            </p>
            <button
              type="button"
              onClick={() => {
                setQTypeFilter('all');
                setQUnitFilter('ALL');
                setQSearch('');
              }}
              className="cursor-pointer rounded-xl bg-[#0080FF] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#0861C5]"
            >
              عرض كل الأسئلة ({examQuestions.length})
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {groupedByUnit.map(([unitTag, qs]) => {
              const unitDisplayIdx = allUnitTags.indexOf(unitTag);
              const groupIds = qs.map((q) => q.id);
              const allGroupSelected =
                groupIds.length > 0 && groupIds.every((id) => selectedSet.has(id));
              const someGroupSelected =
                !allGroupSelected && groupIds.some((id) => selectedSet.has(id));

              return (
                <section
                  key={unitTag}
                  className="space-y-3 rounded-3xl border border-slate-200/80 bg-white/55 p-4 sm:p-5 dark:border-slate-800/90 dark:bg-slate-900/35"
                >
                  {/* Section Classification Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/75 pb-3.5 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-2.5">
                      {/* Select/Deselect entire section */}
                      <input
                        type="checkbox"
                        checked={allGroupSelected}
                        ref={(el) => {
                          if (el) el.indeterminate = someGroupSelected;
                        }}
                        onChange={() => {
                          if (allGroupSelected) {
                            setSelectedQIds((prev) => prev.filter((id) => !groupIds.includes(id)));
                          } else {
                            setSelectedQIds((prev) => Array.from(new Set([...prev, ...groupIds])));
                          }
                        }}
                        title={`تحديد كل أسئلة "${unitTag}" المعروضة`}
                        className="h-4.5 w-4.5 cursor-pointer accent-[#0080FF]"
                      />

                      {/* Student Display Order Priority Badge */}
                      <span
                        className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 font-mono text-[11px] font-black ${
                          unitDisplayIdx === 0
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-blue-50 text-[#0080FF] dark:bg-sky-500/15 dark:text-sky-300'
                        }`}
                      >
                        #{unitDisplayIdx + 1}
                        {unitDisplayIdx === 0 && (
                          <span className="font-sans font-extrabold">· يظهر أولاً</span>
                        )}
                      </span>

                      {renamingUnit === unitTag ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (renameUnitDraft.trim()) {
                              renameExamUnitTag(managingExam.id, unitTag, renameUnitDraft.trim());
                              if (qUnitFilter === unitTag) setQUnitFilter(renameUnitDraft.trim());
                            }
                            setRenamingUnit(null);
                          }}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={renameUnitDraft}
                            onChange={(e) => setRenameUnitDraft(e.target.value)}
                            className="rounded-lg border border-[#0080FF] bg-white px-2.5 py-1 text-xs font-extrabold text-slate-900 focus:outline-none dark:bg-slate-900 dark:text-white"
                          />
                          <button
                            type="submit"
                            className="cursor-pointer rounded-lg bg-[#0080FF] px-2.5 py-1 text-[11px] font-extrabold text-white"
                          >
                            حفظ
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingUnit(null)}
                            className="cursor-pointer rounded-lg px-2 py-1 text-[11px] font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            إلغاء
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <h3 className="font-heading text-base font-black text-slate-900 dark:text-white">
                            {unitTag}
                          </h3>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingUnit(unitTag);
                              setRenameUnitDraft(unitTag);
                            }}
                            title="تعديل اسم التصنيف"
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-[#0080FF] dark:hover:bg-slate-800 dark:hover:text-sky-400"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}

                      <span className="rounded-lg bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {qs.length} سؤال
                      </span>
                    </div>

                    {/* Section Display Order Controls */}
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-slate-400 dark:text-slate-500">
                        ترتيب التصنيف للطالب
                      </span>
                      <button
                        type="button"
                        disabled={unitDisplayIdx <= 0}
                        onClick={() => reorderExamUnitTag(managingExam.id, unitTag, 'up')}
                        title="تقديم التصنيف لأعلى"
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-[#0080FF] hover:text-[#0080FF] disabled:cursor-not-allowed disabled:opacity-35 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-sky-400 dark:hover:text-sky-300"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={unitDisplayIdx >= allUnitTags.length - 1}
                        onClick={() => reorderExamUnitTag(managingExam.id, unitTag, 'down')}
                        title="تأخير التصنيف لأسفل"
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-[#0080FF] hover:text-[#0080FF] disabled:cursor-not-allowed disabled:opacity-35 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-sky-400 dark:hover:text-sky-300"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Individual Questions inside this Classification */}
                  <div className="space-y-3">
                    {qs.map((q, qIdxInGroup) => {
                      const key = getAdminQuestionKey(q.id);
                      const isSelected = selectedSet.has(q.id);
                      const studentNum = globalOrderMap.get(q.id) ?? qIdxInGroup + 1;

                      return (
                        <div
                          key={q.id}
                          className={`rounded-2xl border-2 bg-white p-4 transition sm:p-5 dark:bg-[#0D1526] ${
                            isSelected
                              ? 'border-[#0080FF] shadow-[0_8px_24px_-12px_rgba(0,128,255,0.28)] dark:border-sky-400'
                              : 'border-slate-200/85 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
                          }`}
                        >
                          {/* Question Card Header */}
                          <div className="flex flex-wrap items-center justify-between gap-2.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={(e) =>
                                  setSelectedQIds((prev) =>
                                    e.target.checked
                                      ? [...prev, q.id]
                                      : prev.filter((id) => id !== q.id)
                                  )
                                }
                                className="h-4.5 w-4.5 cursor-pointer accent-[#0080FF]"
                              />
                              <span
                                title="ترتيب السؤال للطالب"
                                className="flex h-7 min-w-[28px] items-center justify-center rounded-full bg-blue-50 px-2 font-mono text-xs font-black text-[#0080FF] dark:bg-sky-500/15 dark:text-sky-300"
                              >
                                {studentNum}
                              </span>
                              <span
                                className={`rounded-lg px-2.5 py-0.5 text-[11px] font-extrabold ${QUESTION_TYPE_BADGE_STYLES[q.questionType]}`}
                              >
                                {QUESTION_TYPE_LABELS[q.questionType]}
                              </span>
                              <span className="rounded-lg bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                {q.rawPoints} نقطة
                              </span>
                              {q.questionType === 'essay' && (
                                <span
                                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-extrabold ${
                                    q.aiGradingEnabled
                                      ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                  }`}
                                >
                                  {q.aiGradingEnabled ? (
                                    <>
                                      <Sparkles className="h-3 w-3" />
                                      تصحيح بالـ AI
                                    </>
                                  ) : (
                                    'تصحيح يدوي من الأدمن'
                                  )}
                                </span>
                              )}
                            </div>

                            {/* Per-Question Reorder + Edit + Archive */}
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={qIdxInGroup === 0}
                                onClick={() => reorderQuestionInExam(managingExam.id, q.id, 'up')}
                                title="تحريك السؤال لأعلى"
                                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500 transition hover:border-[#0080FF] hover:text-[#0080FF] disabled:cursor-not-allowed disabled:opacity-30 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={qIdxInGroup === qs.length - 1}
                                onClick={() => reorderQuestionInExam(managingExam.id, q.id, 'down')}
                                title="تحريك السؤال لأسفل"
                                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500 transition hover:border-[#0080FF] hover:text-[#0080FF] disabled:cursor-not-allowed disabled:opacity-30 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditQuestionModal(q)}
                                title="تعديل السؤال"
                                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-500 transition hover:bg-blue-50 hover:text-[#0080FF] dark:text-slate-300 dark:hover:bg-sky-500/15 dark:hover:text-sky-300"
                              >
                                <Edit3 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => archiveQuestion(q.id)}
                                title="أرشفة السؤال (بدون حذف)"
                                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>

                          {/* Question Prompt */}
                          <p className="mt-3 font-heading text-sm leading-relaxed font-extrabold text-slate-900 dark:text-white">
                            {q.prompt}
                          </p>

                          {q.imageUrl && (
                            <div className="mt-2.5">
                              <ProtectedImage
                                src={q.imageUrl}
                                alt="صورة السؤال"
                                className="max-h-48 rounded-xl border border-slate-200 object-contain dark:border-slate-700"
                              />
                            </div>
                          )}

                          {/* Preview: Single / Multiple Choice */}
                          {q.options && (
                            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {q.options.map((opt, idx) => {
                                const isRight =
                                  key &&
                                  (Array.isArray(key.correctAnswer)
                                    ? key.correctAnswer.includes(opt.id)
                                    : key.correctAnswer === opt.id);
                                return (
                                  <div
                                    key={opt.id}
                                    className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
                                      isRight
                                        ? 'border-emerald-300 bg-emerald-50/85 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200'
                                        : 'border-slate-200 bg-slate-50/75 text-slate-700 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2">
                                      <span
                                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-black ${
                                          isRight
                                            ? 'bg-emerald-500 text-white'
                                            : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                        }`}
                                      >
                                        {OPTION_LETTERS[idx] ?? idx + 1}
                                      </span>
                                      <span>{opt.text}</span>
                                    </div>
                                    {isRight && (
                                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* Preview: True / False */}
                          {q.questionType === 'true_false' && key && (
                            <div className="mt-3 flex items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-extrabold ${
                                  key.correctAnswer === true
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/45 dark:text-emerald-200'
                                    : 'border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-500'
                                }`}
                              >
                                <Check className="h-3.5 w-3.5" />
                                صح
                              </span>
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-extrabold ${
                                  key.correctAnswer === false
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/45 dark:text-emerald-200'
                                    : 'border-slate-200 bg-slate-50 text-slate-400 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-500'
                                }`}
                              >
                                <X className="h-3.5 w-3.5" />
                                خطأ
                              </span>
                            </div>
                          )}

                          {/* Preview: Fill in the Blank */}
                          {q.questionType === 'fill_blank' && key && (
                            <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
                              <span className="font-bold text-slate-500 dark:text-slate-400">
                                الإجابات المقبولة:
                              </span>
                              {(key.acceptedAnswers?.length
                                ? key.acceptedAnswers
                                : [String(key.correctAnswer ?? '')]
                              )
                                .filter(Boolean)
                                .map((ansText, i) => (
                                  <span
                                    key={i}
                                    className="rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 font-mono text-xs font-extrabold text-violet-800 dark:border-violet-800/70 dark:bg-violet-950/40 dark:text-violet-200"
                                  >
                                    {ansText}
                                  </span>
                                ))}
                            </div>
                          )}

                          {/* Preview: Redesigned Visual Matching Pairs */}
                          {q.questionType === 'matching' &&
                            q.matchingLeft &&
                            q.matchingRight && (
                              <div className="mt-3 space-y-2 rounded-2xl border border-indigo-200/75 bg-indigo-50/45 p-3 dark:border-indigo-900/60 dark:bg-indigo-950/25">
                                <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-indigo-700 dark:text-indigo-300">
                                  <Link2 className="h-3.5 w-3.5" />
                                  <span>أزواج التوصيل الصحيحة ({q.matchingLeft.length})</span>
                                </div>
                                <div className="grid grid-cols-1 gap-2">
                                  {q.matchingLeft.map((left, pIdx) => {
                                    const correctMap =
                                      key?.correctAnswer &&
                                      typeof key.correctAnswer === 'object' &&
                                      !Array.isArray(key.correctAnswer)
                                        ? (key.correctAnswer as Record<string, string>)
                                        : null;
                                    const matchedRight = q.matchingRight?.find(
                                      (r) => r.id === correctMap?.[left.id]
                                    );
                                    return (
                                      <div
                                        key={left.id}
                                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200/70 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700/80 dark:bg-slate-900"
                                      >
                                        <div className="flex items-center gap-2 text-slate-800 dark:text-slate-100">
                                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-indigo-600 font-mono text-[11px] font-black text-white">
                                            {pIdx + 1}
                                          </span>
                                          <span>{left.text}</span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                          <ArrowLeft className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                                          <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200">
                                            {matchedRight?.text ?? '—'}
                                          </span>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                          {/* Preview: Essay */}
                          {q.questionType === 'essay' && (
                            <div className="mt-3 space-y-2 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs font-semibold text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
                              <div>
                                <span className="font-extrabold">
                                  {q.aiGradingEnabled ? 'الحل النموذجي للـ AI: ' : 'معايير التصحيح: '}
                                </span>
                                {key?.gradingInstructions ||
                                  key?.explanation ||
                                  (q.aiGradingEnabled
                                    ? 'يُصحح بالذكاء الاصطناعي باستخدام صورة الحل النموذجي.'
                                    : 'يُصحح يدوياً من الأدمن بعد التسليم.')}
                              </div>
                              {key?.answerImage && (
                                <ProtectedImage
                                  src={key.answerImage}
                                  alt="صورة الحل النموذجي"
                                  className="max-h-36 rounded-lg border border-amber-300/70 object-contain dark:border-amber-700"
                                />
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )}

        {/* Modal: Add Single Question (Portaled with Dynamic Matching Pairs Builder) */}
        {addQModalOpen &&
          typeof document !== 'undefined' &&
          (
            <ModalLayer onDismiss={() => !save.pending && setAddQModalOpen(false)}
              dir="rtl"
              onClick={() => !save.pending && setAddQModalOpen(false)}
              className="z-[70] flex items-center justify-center bg-slate-950/65 p-3 sm:p-4 backdrop-blur-xs"
            >
              <form
                onSubmit={handleAddSingleQuestion}
                onClick={(e) => e.stopPropagation()}
                className="app-card flex w-full max-w-xl flex-col overflow-hidden rounded-3xl"
              >
                <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
                  <h3 className="font-heading text-lg font-black text-slate-900 dark:text-white">
                    {editingQuestionId ? 'تعديل السؤال' : 'إضافة سؤال جديد'}
                  </h3>
                  <button
                    aria-label="إغلاق"
                    type="button"
                    disabled={save.pending}
                    onClick={() => setAddQModalOpen(false)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div data-scroll-lock-allow className="modal-scroll tickets-scroll min-w-0 p-6">
                  <fieldset disabled={save.pending} className="m-0 min-w-0 space-y-4 border-0 p-0">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-500">نوع السؤال</label>
                      <select
                        value={qType}
                        onChange={(e) => setQType(e.target.value as QuestionType)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                      >
                        {Object.entries(QUESTION_TYPE_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-500">
                        التصنيف / الوحدة
                      </label>
                      <input
                        type="text"
                        value={qUnitTag}
                        onChange={(e) => setQUnitTag(e.target.value)}
                        placeholder="مثال: الوحدة الأولى"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-500">
                        درجة السؤال (الافتراضي 1)
                      </label>
                      <input
                        type="number"
                        min={0.5}
                        step="0.5"
                        value={qPoints}
                        onChange={(e) => setQPoints(Number(e.target.value))}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                      />
                    </div>
                  </div>

                  {/* Quick-pick Existing Classification Chips */}
                  {allUnitTags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-bold text-slate-400">تصنيفات موجودة:</span>
                      {allUnitTags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setQUnitTag(tag)}
                          className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                            qUnitTag === tag
                              ? 'bg-[#0080FF] text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-500">نص السؤال *</label>
                    <textarea
                      required
                      rows={2}
                      value={qPrompt}
                      onChange={(e) => setQPrompt(e.target.value)}
                      placeholder="اكتب نص السؤال (يمكنك وضع رموز رياضية وسط الكلام بين $...$ مثل $O(n \log n)$)"
                      className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>

                  {/* Content Type Toggles: Code Block & Math Equation */}
                  <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#0E172A]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
                        إضافات محتوى السؤال (كود برمجي / معادلة رياضية):
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setQHasCode((v) => !v)}
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-extrabold transition ${
                            qHasCode
                              ? 'border-sky-500 bg-[#0080FF] text-white shadow-2xs'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-sky-300 hover:text-[#0080FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                          }`}
                        >
                          <Code2 className="h-3.5 w-3.5" />
                          <span>{qHasCode ? 'يحتوي كود برمجي ✓' : '+ إضافة كود برمجي'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setQHasMath((v) => !v)}
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-extrabold transition ${
                            qHasMath
                              ? 'border-indigo-500 bg-indigo-600 text-white shadow-2xs'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                          }`}
                        >
                          <Sigma className="h-3.5 w-3.5" />
                          <span>{qHasMath ? 'يحتوي معادلة رياضية ✓' : '+ إضافة معادلة رياضية'}</span>
                        </button>
                      </div>
                    </div>

                    {qHasCode && (
                      <div className="space-y-2 border-t border-slate-200/70 pt-3 dark:border-slate-800">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
                            الكود البرمجي (LTR)
                          </label>
                          <select
                            value={qCodeLanguage}
                            onChange={(e) => setQCodeLanguage(e.target.value)}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px] font-bold dark:border-slate-700 dark:bg-slate-900"
                          >
                            <option value="python">Python</option>
                            <option value="cpp">C++</option>
                            <option value="java">Java</option>
                            <option value="javascript">JavaScript</option>
                            <option value="typescript">TypeScript</option>
                            <option value="csharp">C#</option>
                            <option value="sql">SQL</option>
                            <option value="html">HTML / CSS</option>
                            <option value="pseudocode">Pseudo-code</option>
                          </select>
                        </div>
                        <textarea
                          dir="ltr"
                          rows={4}
                          value={qCodeSnippet}
                          onChange={(e) => setQCodeSnippet(e.target.value)}
                          placeholder="for (int i = 0; i < n; i++) { ... }"
                          className="w-full rounded-xl border border-slate-700 bg-slate-900 p-3 font-mono text-xs text-slate-100 outline-none focus:border-sky-400"
                        />
                      </div>
                    )}

                    {qHasMath && (
                      <div className="space-y-2 border-t border-slate-200/70 pt-3 dark:border-slate-800">
                        <label className="block text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
                          المعادلة الرياضية بصيغة LaTeX (بدون علامات $)
                        </label>
                        <input
                          dir="ltr"
                          type="text"
                          value={qMathLatex}
                          onChange={(e) => setQMathLatex(e.target.value)}
                          placeholder="\frac{-b \pm \sqrt{b^2 - 4ac}}{2a}"
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-bold outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <div className="flex flex-wrap gap-1">
                          {[
                            { label: 'كسر', tex: '\\frac{a}{b}' },
                            { label: 'أس', tex: 'x^{2}' },
                            { label: 'جذر', tex: '\\sqrt{x}' },
                            { label: 'مجموع ∑', tex: '\\sum_{i=1}^{n}' },
                            { label: 'تكامل ∫', tex: '\\int_{a}^{b}' },
                            { label: '≤', tex: '\\le' },
                            { label: '≥', tex: '\\ge' },
                            { label: '≠', tex: '\\neq' },
                            { label: '∞', tex: '\\infty' },
                            { label: 'Big-O', tex: 'O(n \\log n)' },
                          ].map((sym) => (
                            <button
                              key={sym.label}
                              type="button"
                              onClick={() =>
                                setQMathLatex((prev) => (prev ? `${prev} ${sym.tex}` : sym.tex))
                              }
                              className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-extrabold text-slate-700 hover:border-indigo-400 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                            >
                              {sym.label}
                            </button>
                          ))}
                        </div>
                        {qMathLatex.trim() && (
                          <div className="rounded-xl border border-indigo-200/80 bg-white px-3 py-1 dark:border-indigo-500/30 dark:bg-slate-900">
                            <div className="pt-1 text-[10px] font-bold text-indigo-600 dark:text-indigo-300">
                              معاينة فورية:
                            </div>
                            <MathBlock latex={qMathLatex.trim()} />
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Optional Question Image Upload (Works for Essay & All Question Types) */}
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-slate-500">
                        صورة السؤال (اختياري)
                      </label>
                      {qImageUrl.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            setQImageUrl('');
                            setQImageError(null);
                          }}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-600 hover:bg-rose-600 hover:text-white dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300"
                        >
                          <Trash2 className="h-3 w-3" />
                          إزالة الصورة
                        </button>
                      )}
                    </div>
                    {qImageError && (
                      <div className="mb-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                        {qImageError}
                      </div>
                    )}
                    {qImageUrl.trim() ? (
                      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-900/60">
                        <ProtectedImage
                          src={qImageUrl}
                          alt="صورة السؤال"
                          className="mx-auto max-h-40 rounded-xl object-contain"
                        />
                      </div>
                    ) : (
                      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-3 text-xs font-bold text-slate-600 transition hover:border-[#0080FF] hover:bg-blue-50/40 dark:border-slate-700 dark:bg-[#111B2E] dark:text-slate-300 dark:hover:border-sky-400">
                        <Upload className="h-4 w-4 text-[#0080FF] dark:text-sky-400" />
                        <span>
                          {qImageUploading
                            ? 'جارٍ رفع صورة السؤال...'
                            : 'اضغط لرفع صورة للسؤال (PNG / JPG / WebP حتى 3 ميجابايت)'}
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          disabled={qImageUploading}
                          className="hidden"
                          onChange={(e) => {
                            void handleQuestionImageUpload(e.target.files?.[0]);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    )}
                  </div>

                  {(qType === 'single_choice' || qType === 'multiple_choice') && (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <input
                        type="text"
                        placeholder="خيار A"
                        value={qOptA}
                        onChange={(e) => setQOptA(e.target.value)}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                      />
                      <input
                        type="text"
                        placeholder="خيار B"
                        value={qOptB}
                        onChange={(e) => setQOptB(e.target.value)}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                      />
                      <input
                        type="text"
                        placeholder="خيار C (اختياري)"
                        value={qOptC}
                        onChange={(e) => setQOptC(e.target.value)}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                      />
                      <input
                        type="text"
                        placeholder="خيار D (اختياري)"
                        value={qOptD}
                        onChange={(e) => setQOptD(e.target.value)}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                      />
                    </div>
                  )}

                  {/* Dynamic Visual Matching Pairs Builder */}
                  {qType === 'matching' && (
                    <div className="space-y-2.5 rounded-2xl border border-indigo-200/80 bg-indigo-50/50 p-3.5 dark:border-indigo-900/60 dark:bg-indigo-950/25">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-indigo-800 dark:text-indigo-200">
                          <Link2 className="h-3.5 w-3.5" />
                          أزواج التوصيل (العمود أ ← المقابل الصحيح في العمود ب)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setQMatchPairs((prev) => [...prev, { left: '', right: '' }])
                          }
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-indigo-700"
                        >
                          <Plus className="h-3 w-3" />
                          إضافة زوج
                        </button>
                      </div>

                      <div className="space-y-2">
                        {qMatchPairs.map((pair, idx) => (
                          <div
                            key={idx}
                            className="flex flex-col gap-2 rounded-xl border border-indigo-200/70 bg-white p-2.5 sm:flex-row sm:items-center dark:border-slate-700 dark:bg-slate-900"
                          >
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-indigo-600 font-mono text-[11px] font-black text-white">
                              {idx + 1}
                            </span>
                            <input
                              type="text"
                              placeholder={`العنصر ${idx + 1} (العمود أ)`}
                              value={pair.left}
                              onChange={(e) =>
                                setQMatchPairs((prev) =>
                                  prev.map((p, i) =>
                                    i === idx ? { ...p, left: e.target.value } : p
                                  )
                                )
                              }
                              className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"
                            />
                            <ArrowLeft className="hidden h-4 w-4 shrink-0 text-indigo-400 sm:block" />
                            <input
                              type="text"
                              placeholder={`المقابل الصحيح ${idx + 1} (العمود ب)`}
                              value={pair.right}
                              onChange={(e) =>
                                setQMatchPairs((prev) =>
                                  prev.map((p, i) =>
                                    i === idx ? { ...p, right: e.target.value } : p
                                  )
                                )
                              }
                              className="flex-1 rounded-lg border border-emerald-200 bg-emerald-50/50 px-2.5 py-1.5 text-xs font-bold dark:border-emerald-800/70 dark:bg-emerald-950/30"
                            />
                            {qMatchPairs.length > 2 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setQMatchPairs((prev) => prev.filter((_, i) => i !== idx))
                                }
                                title="حذف الزوج"
                                className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {qType === 'single_choice' && (
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-500">
                        الإجابة الصحيحة
                      </label>
                      <select
                        value={qCorrectSingle}
                        onChange={(e) => setQCorrectSingle(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                      >
                        <option value="a">A</option>
                        <option value="b">B</option>
                        <option value="c">C</option>
                        <option value="d">D</option>
                      </select>
                    </div>
                  )}

                  {qType === 'multiple_choice' && (
                    <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
                      <span className="text-slate-500">الإجابات الصحيحة:</span>
                      {['a', 'b', 'c', 'd'].map((id) => (
                        <label key={id} className="inline-flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={qCorrectMulti.includes(id)}
                            onChange={(e) =>
                              setQCorrectMulti((prev) =>
                                e.target.checked ? [...prev, id] : prev.filter((x) => x !== id)
                              )
                            }
                          />
                          {id.toUpperCase()}
                        </label>
                      ))}
                    </div>
                  )}

                  {qType === 'true_false' && (
                    <div className="flex items-center gap-4 text-xs font-bold">
                      <label className="inline-flex items-center gap-1.5">
                        <input
                          type="radio"
                          checked={qCorrectTF}
                          onChange={() => setQCorrectTF(true)}
                        />
                        صح
                      </label>
                      <label className="inline-flex items-center gap-1.5">
                        <input
                          type="radio"
                          checked={!qCorrectTF}
                          onChange={() => setQCorrectTF(false)}
                        />
                        خطأ
                      </label>
                    </div>
                  )}

                  {qType === 'fill_blank' && (
                    <input
                      type="text"
                      placeholder="الإجابات المقبولة (مفصولة بفاصلة)"
                      value={qFillAccepted}
                      onChange={(e) => setQFillAccepted(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                    />
                  )}

                  {/* Coding Model Solution (Ungraded Practice) */}
                  {qType === 'coding' && (
                    <div className="space-y-3 rounded-2xl border border-sky-200/80 bg-sky-50/50 p-4 dark:border-sky-900/60 dark:bg-sky-950/25">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                          الحل النموذجي للكود (SQL / البرمجة) — بدون درجات
                        </label>
                        <select
                          value={qCodeLanguage}
                          onChange={(e) => setQCodeLanguage(e.target.value)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                        >
                          <option value="sql">SQL (SSMS)</option>
                          <option value="python">Python</option>
                          <option value="cpp">C++</option>
                          <option value="java">Java</option>
                          <option value="javascript">JavaScript</option>
                        </select>
                      </div>
                      <textarea
                        rows={5}
                        dir="ltr"
                        value={qGradingInstructions}
                        onChange={(e) => setQGradingInstructions(e.target.value)}
                        placeholder="SELECT ID, person_name&#10;FROM employee&#10;WHERE ...;"
                        className="w-full rounded-xl border border-slate-700 bg-[#0D1526] p-3 font-mono text-xs text-sky-100 focus:border-sky-400 focus:outline-none"
                      />
                    </div>
                  )}

                  {/* Essay Grading Mode: Manual Admin vs Lenient AI Model */}
                  {qType === 'essay' && (
                    <div className="space-y-3 rounded-2xl border border-indigo-200/80 bg-indigo-50/45 p-4 dark:border-indigo-900/60 dark:bg-indigo-950/25">
                      <label className="block text-xs font-extrabold text-slate-800 dark:text-slate-100">
                        طريقة تصحيح السؤال المقالي
                      </label>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <button
                          type="button"
                          onClick={() => setQAiGrading(false)}
                          className={`flex cursor-pointer items-center gap-2.5 rounded-xl border-2 px-3.5 py-2.5 text-right transition ${
                            !qAiGrading
                              ? 'border-[#0080FF] bg-white text-[#0066CC] shadow-xs dark:border-sky-400 dark:bg-slate-900 dark:text-sky-300'
                              : 'border-slate-200 bg-white/70 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-300'
                          }`}
                        >
                          <Users className="h-4 w-4 shrink-0" />
                          <div>
                            <div className="text-xs font-extrabold">تصحيح يدوي من الأدمن</div>
                            <div className="text-[10px] font-semibold opacity-75">
                              يظهر في تبويب التصحيح لتراجعه بنفسك
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setQAiGrading(true)}
                          className={`flex cursor-pointer items-center gap-2.5 rounded-xl border-2 px-3.5 py-2.5 text-right transition ${
                            qAiGrading
                              ? 'border-indigo-600 bg-white text-indigo-700 shadow-xs dark:border-indigo-400 dark:bg-slate-900 dark:text-indigo-300'
                              : 'border-slate-200 bg-white/70 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-300'
                          }`}
                        >
                          <Sparkles className="h-4 w-4 shrink-0" />
                          <div>
                            <div className="text-xs font-extrabold">تصحيح بالذكاء الاصطناعي (AI)</div>
                            <div className="text-[10px] font-semibold opacity-75">
                              تقييم تلقائي مرن فور التسليم مع ملاحظة للطالب
                            </div>
                          </div>
                        </button>
                      </div>

                      {qAiGrading && (
                        <div className="space-y-3 pt-1">
                          <div className="rounded-xl border border-indigo-200/80 bg-white/90 px-3 py-2 text-[11px] font-semibold text-indigo-900 dark:border-indigo-800/60 dark:bg-slate-900/80 dark:text-indigo-200">
                            التصحيح المرن مفعّل تلقائياً: لا يدقّق في الحروف الكبيرة أو الصغيرة (مثل{' '}
                            <span className="font-mono font-bold">LION / lion</span>)، ولو أخطأ الطالب
                            إملائياً بشكل بسيط (مثل <span className="font-mono font-bold">LIONE</span>)
                            يُنبهه بلطف على الكتابة/النطق ويحسبها صحيحة.
                          </div>

                          <div>
                            <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                              الحل النموذجي للذكاء الاصطناعي (نص)
                            </label>
                            <textarea
                              rows={3}
                              value={qGradingInstructions}
                              onChange={(e) => setQGradingInstructions(e.target.value)}
                              placeholder="اكتب الإجابة النموذجية أو النقاط الأساسية التي يصحّح بناءً عليها الموديل..."
                              className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                            />
                          </div>

                          <div>
                            <div className="mb-1.5 flex items-center justify-between gap-2">
                              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                                صورة الحل النموذجي للذكاء الاصطناعي (اختياري)
                              </label>
                              {qAnswerImage.trim() && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setQAnswerImage('');
                                    setQAnswerImageError(null);
                                  }}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-600 hover:bg-rose-600 hover:text-white dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  حذف
                                </button>
                              )}
                            </div>
                            {qAnswerImageError && (
                              <div className="mb-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                                {qAnswerImageError}
                              </div>
                            )}
                            {qAnswerImage.trim() ? (
                              <div className="rounded-xl border border-indigo-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900">
                                <ProtectedImage
                                  src={qAnswerImage}
                                  alt="صورة الحل النموذجي"
                                  className="mx-auto max-h-36 rounded-lg object-contain"
                                />
                              </div>
                            ) : (
                              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-indigo-300 bg-white/80 px-3 py-3 text-xs font-bold text-indigo-700 transition hover:border-indigo-500 hover:bg-indigo-50/40 dark:border-indigo-800 dark:bg-slate-900/60 dark:text-indigo-300">
                                <ImageIcon className="h-4 w-4 shrink-0" />
                                <span>
                                  {qAnswerImageUploading
                                    ? 'جارٍ رفع صورة الحل النموذجي...'
                                    : 'رفع صورة الحل النموذجي (PNG / JPG / WebP — اختياري)'}
                                </span>
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp"
                                  disabled={qAnswerImageUploading}
                                  className="hidden"
                                  onChange={(e) => {
                                    void handleAnswerImageUpload(e.target.files?.[0]);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {qFormError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                    >
                      {qFormError}
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-500">
                      شرح التصحيح (يظهر للطالب بعد الحل)
                    </label>
                    <textarea
                      rows={2}
                      value={qExplanation}
                      onChange={(e) => setQExplanation(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                    />
                  </div>
                  </fieldset>
                </div>

                {save.feedback}
                <div className="flex shrink-0 bg-[var(--surface-card)] justify-end gap-2 border-t border-slate-100 px-6 py-4 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={save.pending}
                    onClick={() => setAddQModalOpen(false)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={save.pending || qImageUploading || qAnswerImageUploading}
                    className="rounded-xl bg-[#0080FF] px-5 py-2 text-xs font-extrabold text-white hover:bg-[#0861C5] disabled:opacity-50"
                  >
                    {editingQuestionId ? 'حفظ التعديلات' : 'حفظ السؤال'}
                  </button>
                </div>
              </form>
            </ModalLayer>
          )}

        {/* Modal: Smart Importer & AI Question Extractor ("استخراج واستيراد الأسئلة") */}
        {extractModalOpen &&
          typeof document !== 'undefined' &&
          (() => {
            const excludedSet = new Set(extractExcludedIdxs);
            const forceIncludedSet = new Set(extractForceIncludeIdxs);
            const expandedSet = new Set(extractExpandedIdxs);
            const activeItems = (extractResult?.items ?? []).filter(
              (item) => !excludedSet.has(item.index)
            );
            const indexToDisplayPos = new Map<number, number>(
              activeItems.map((it, idx) => [it.index, idx + 1])
            );

            const readyCount = activeItems.filter((i) => i.status === 'ready').length;
            const reviewCount = activeItems.filter((i) => i.status === 'needs_review').length;
            const invalidCount = activeItems.filter((i) => i.status === 'invalid').length;
            const dupInputItems = activeItems.filter((i) => Boolean(i.isDuplicateInInput));
            const dupExamItems = activeItems.filter((i) => Boolean(i.isDuplicateInExam));

            const isItemSkipped = (item: ImportedQuestionCandidate) => {
              if (item.status === 'invalid') return true;
              if (item.status === 'needs_review' && !extractIncludeReview) return true;
              const isDup = Boolean(item.isDuplicateInExam || item.isDuplicateInInput);
              if (isDup && extractSkipDuplicates && !forceIncludedSet.has(item.index)) return true;
              return false;
            };

            const commitReadyItems = activeItems.filter((item) => !isItemSkipped(item));

            const visiblePreviewItems = activeItems.filter((item) => {
              if (extractFilter === 'ready') return item.status === 'ready';
              if (extractFilter === 'needs_review') return item.status === 'needs_review';
              if (extractFilter === 'dup_input') return Boolean(item.isDuplicateInInput);
              if (extractFilter === 'dup_exam') return Boolean(item.isDuplicateInExam);
              if (extractFilter === 'invalid') return item.status === 'invalid';
              return true;
            });

            const toggleForceInclude = (idx: number) => {
              setExtractForceIncludeIdxs((prev) =>
                prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]
              );
            };

            const toggleExpandPreview = (idx: number) => {
              setExtractExpandedIdxs((prev) =>
                prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]
              );
            };

            return (
              <ModalLayer onDismiss={() => !save.pending && setExtractModalOpen(false)}
                dir="rtl"
                onClick={() => !save.pending && setExtractModalOpen(false)}
                className="z-[70] flex items-center justify-center bg-slate-950/65 p-3 sm:p-4 backdrop-blur-xs"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="app-card flex w-full max-w-4xl flex-col overflow-hidden rounded-3xl"
                >
                  <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 px-6 py-4 dark:border-slate-800">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0080FF]/12 text-[#0080FF] dark:bg-sky-400/15 dark:text-sky-300">
                        <Sparkles className="h-4.5 w-4.5" />
                      </div>
                      <div>
                        <h3 className="font-heading text-base font-black text-slate-900 sm:text-lg dark:text-white">
                          استيراد واستخراج الأسئلة ومعاينتها وتعديلها
                        </h3>
                        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          يدعم كل الأنواع الستة + تعديل فوري قبل الاعتماد + كشف المكرر مع حرية القرار
                        </p>
                      </div>
                    </div>
                    <button
                      aria-label="إغلاق"
                      type="button"
                      disabled={save.pending}
                      onClick={() => setExtractModalOpen(false)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>

                  {save.feedback}
                  <div data-scroll-lock-allow className="modal-scroll tickets-scroll min-w-0 p-5 sm:p-6">
                    <fieldset disabled={save.pending} className="m-0 min-w-0 space-y-4 border-0 p-0">
                    {/* Live AI Extractor & Lenient Importer Info */}
                    <div className="flex flex-wrap items-start justify-between gap-2.5 rounded-2xl border border-blue-200/75 bg-blue-50/70 px-3.5 py-2.5 text-xs text-slate-700 dark:border-sky-500/25 dark:bg-sky-950/30 dark:text-slate-200">
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0080FF] dark:text-sky-400" />
                        <span>
                          <strong>استخراج ذكي بالـ AI + معاينة وتعديل كامل:</strong> ارفع ملف{' '}
                          <code className="font-mono">.pdf</code> أو صورة{' '}
                          <code className="font-mono">PNG / JPG</code> أو الصق نصاً أو{' '}
                          <code className="font-mono">JSON</code>؛ زر <strong>استخراج ذكي بالـ AI</strong>{' '}
                          بيضيف تلقائياً «شرح التصحيح» بالعربي مع المصطلحات الإنجليزي للأسئلة اللي مفيهاش
                          شرح (بدون تخمين)، وتقدر تعاين وتعدّل أي سؤال وتتحكم في المكرر قبل الاعتماد.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(QUESTIONS_EXTERNAL_LLM_PROMPT);
                            setQuestionsPromptCopied(true);
                            setTimeout(() => setQuestionsPromptCopied(false), 2500);
                          } catch {
                            setExtractMsg('تعذر النسخ التلقائي للحافظة.');
                          }
                        }}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-3 py-1.5 text-[11px] font-extrabold text-[#0080FF] shadow-2xs transition hover:bg-[#0080FF] hover:text-white dark:border-sky-500/40 dark:bg-slate-900 dark:text-sky-300 dark:hover:bg-sky-500 dark:hover:text-white"
                      >
                        {questionsPromptCopied ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                            <span>تم نسخ البرومبت ✓</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>نسخ برومبت JSON لأي AI</span>
                          </>
                        )}
                      </button>
                    </div>

                    {/* Unit Tag + Direct File Upload */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-extrabold text-slate-600 dark:text-slate-300">
                          التصنيف الافتراضي (اختياري)
                        </label>
                        <input
                          type="text"
                          value={extractUnitTag}
                          onChange={(e) => setExtractUnitTag(e.target.value)}
                          placeholder="اتركه فارغاً ليصنّف الـ AI كل قسم تلقائياً (مثل: Mid 2021, Quiz 1)"
                          className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-900 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        />
                        <p className="mt-1 text-[10px] font-semibold text-slate-400 dark:text-slate-400">
                          لو سبته فاضي: الـ AI هيكتشف أسماء الأقسام والكويزات داخل الملف ويصنفها لوحده.
                        </p>
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-extrabold text-slate-600 dark:text-slate-300">
                          رفع ملف مباشر (PDF / صورة / JSON / TXT)
                        </label>
                        <label className="touch-target flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-extrabold text-slate-700 transition hover:border-[#0080FF] hover:bg-blue-50/60 hover:text-[#0080FF] dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-200 dark:hover:border-sky-400 dark:hover:text-sky-300">
                          <Upload className="h-4 w-4 shrink-0" />
                          <span className="truncate">
                            {extractFileName
                              ? `الملف: ${extractFileName}`
                              : 'اختر PDF أو صورة أو JSON / TXT'}
                          </span>
                          <input
                            type="file"
                            accept=".pdf,.png,.jpg,.jpeg,.webp,.json,.txt,.md,application/pdf,image/png,image/jpeg,image/webp,application/json,text/plain"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = '';
                              handleImportFileUpload(f);
                            }}
                          />
                        </label>
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between text-xs font-extrabold text-slate-600 dark:text-slate-300">
                        <span>نص الأسئلة أو كود JSON</span>
                        <span className="text-[11px] font-semibold text-slate-400">
                          يدعم الاختياري، المتعدد، صح/خطأ، الإكمال، التوصيل (A -&gt; B)، والمقالي
                        </span>
                      </div>
                      <textarea
                        rows={5}
                        dir="auto"
                        value={extractText}
                        onChange={(e) => setExtractText(e.target.value)}
                        placeholder={
                          '1. What is polymorphism in OOP?\nA) Single inheritance\nB) Many forms of a method\nAnswer: B\nExplanation: Polymorphism allows objects to take many forms.\n\n2. صل كل مصطلح بتعريفه:\nEncapsulation -> إخفاء البيانات\nInheritance -> إعادة استخدام الكود'
                        }
                        className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs text-slate-900 focus:border-[#0080FF] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>

                    {extractMsg && (
                      <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                        {extractMsg}
                      </div>
                    )}

                    {/* Action Buttons Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={extractParsing}
                          onClick={() => void handleWorkerAiExtract()}
                          className="touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0080FF] px-4 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#0861C5] disabled:opacity-50"
                        >
                          <Sparkles className="h-4 w-4" />
                          <span>
                            {extractParsing ? 'جاري الاستخراج بالـ AI...' : 'استخراج ذكي بالـ AI'}
                          </span>
                        </button>

                        <button
                          type="button"
                          disabled={extractParsing}
                          onClick={() => void handleParseAiExtract()}
                          className="touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-extrabold text-slate-700 transition hover:border-[#0080FF] hover:text-[#0080FF] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-sky-400 dark:hover:text-sky-300"
                        >
                          <span>تحليل محلي سريع (JSON / نص منسّق)</span>
                        </button>
                      </div>

                      {commitReadyItems.length > 0 && (
                        <button
                          type="button"
                          disabled={save.pending || extractParsing}
                          onClick={async () => {
                            const saved = await save.run(() =>
                              importQuestionsBulk(managingExam.id, commitReadyItems)
                            );
                            if (!saved) return;
                            setExtractModalOpen(false);
                            setExtractText('');
                            setExtractFileName(null);
                            setExtractResult(null);
                            setExtractExcludedIdxs([]);
                            setExtractForceIncludeIdxs([]);
                            setExtractExpandedIdxs([]);
                            setEditingPreviewIdx(null);
                          }}
                          className="touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-extrabold text-white transition hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          <span>اعتماد واستيراد ({commitReadyItems.length} سؤال)</span>
                        </button>
                      )}
                    </div>

                    {/* Detailed Preview, Filter Tabs, Inline Edit & Deduplication Review Panel */}
                    {extractResult && activeItems.length > 0 && (
                      <div className="space-y-3 border-t border-slate-200/80 pt-4 dark:border-slate-800">
                        {/* Notes from lenient parser */}
                        {extractResult.notes.length > 0 && (
                          <div className="space-y-1 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs font-bold text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200">
                            {extractResult.notes.map((n, idx) => (
                              <div key={idx}>• {n}</div>
                            ))}
                          </div>
                        )}

                        {/* Clickable Filter Tabs + Checkboxes */}
                        <div className="space-y-2.5 rounded-2xl border border-slate-200/85 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-900/60">
                          <div className="flex flex-wrap items-center justify-between gap-2.5">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold">
                              <button
                                type="button"
                                onClick={() => setExtractFilter('all')}
                                className={`cursor-pointer rounded-lg px-2.5 py-1 transition ${
                                  extractFilter === 'all'
                                    ? 'bg-[#0E335D] text-white dark:bg-[#0080FF]'
                                    : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700'
                                }`}
                              >
                                الكل ({activeItems.length})
                              </button>
                              <button
                                type="button"
                                onClick={() => setExtractFilter('ready')}
                                className={`cursor-pointer rounded-lg px-2.5 py-1 transition ${
                                  extractFilter === 'ready'
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-800/70'
                                }`}
                              >
                                جاهز ({readyCount})
                              </button>
                              {reviewCount > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setExtractFilter('needs_review')}
                                  className={`cursor-pointer rounded-lg px-2.5 py-1 transition ${
                                    extractFilter === 'needs_review'
                                      ? 'bg-amber-600 text-white'
                                      : 'bg-amber-100 text-amber-900 ring-1 ring-amber-300 hover:bg-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:ring-amber-700'
                                  }`}
                                >
                                  يحتاج مراجعة ({reviewCount})
                                </button>
                              )}
                              {dupInputItems.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setExtractFilter('dup_input')}
                                  className={`cursor-pointer rounded-lg px-2.5 py-1 transition ${
                                    extractFilter === 'dup_input'
                                      ? 'bg-purple-600 text-white'
                                      : 'bg-purple-100 text-purple-800 ring-1 ring-purple-200 hover:bg-purple-200 dark:bg-purple-950/60 dark:text-purple-200 dark:ring-purple-800'
                                  }`}
                                >
                                  مكرر داخل الملف ({dupInputItems.length})
                                </button>
                              )}
                              {dupExamItems.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setExtractFilter('dup_exam')}
                                  className={`cursor-pointer rounded-lg px-2.5 py-1 transition ${
                                    extractFilter === 'dup_exam'
                                      ? 'bg-indigo-600 text-white'
                                      : 'bg-indigo-100 text-indigo-800 ring-1 ring-indigo-200 hover:bg-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:ring-indigo-800'
                                  }`}
                                >
                                  مكرر بالاختبار ({dupExamItems.length})
                                </button>
                              )}
                              {invalidCount > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setExtractFilter('invalid')}
                                  className={`cursor-pointer rounded-lg px-2.5 py-1 transition ${
                                    extractFilter === 'invalid'
                                      ? 'bg-rose-600 text-white'
                                      : 'bg-rose-100 text-rose-800 ring-1 ring-rose-200 hover:bg-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:ring-rose-800'
                                  }`}
                                >
                                  غير صالح ({invalidCount})
                                </button>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                              <label className="inline-flex cursor-pointer items-center gap-1.5">
                                <input
                                  type="checkbox"
                                  checked={extractSkipDuplicates}
                                  onChange={(e) => setExtractSkipDuplicates(e.target.checked)}
                                  className="accent-[#0080FF]"
                                />
                                <span>تخطي المكرر تلقائياً</span>
                              </label>
                              <label className="inline-flex cursor-pointer items-center gap-1.5">
                                <input
                                  type="checkbox"
                                  checked={extractIncludeReview}
                                  onChange={(e) => setExtractIncludeReview(e.target.checked)}
                                  className="accent-[#0080FF]"
                                />
                                <span>تضمين «يحتاج مراجعة»</span>
                              </label>
                            </div>
                          </div>

                          {/* Clear Arabic Explanations of the Two Options + Bulk Duplicate Action */}
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2 text-[11px] font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                            <span>
                              <strong>تخطي المكرر:</strong> يمنع تكرار نفس السؤال (ويمكنك فتح تبويب
                              «مكرر داخل الملف» لإضافة أي سؤال مكرر يدوياً) •{' '}
                              <strong>تضمين يحتاج مراجعة:</strong> يدخل الأسئلة اللي عليها تنبيه بسيط
                              بعد ما تراجعها من تبويبها.
                            </span>

                            {extractFilter === 'dup_input' && dupInputItems.length > 0 && extractSkipDuplicates && (
                              <button
                                type="button"
                                onClick={() => {
                                  const allDupIdxs = dupInputItems.map((d) => d.index);
                                  const allIncluded = allDupIdxs.every((idx) =>
                                    forceIncludedSet.has(idx)
                                  );
                                  setExtractForceIncludeIdxs((prev) =>
                                    allIncluded
                                      ? prev.filter((x) => !allDupIdxs.includes(x))
                                      : Array.from(new Set([...prev, ...allDupIdxs]))
                                  );
                                }}
                                className="cursor-pointer rounded-lg bg-purple-600 px-2.5 py-1 text-[11px] font-extrabold text-white transition hover:bg-purple-700"
                              >
                                {dupInputItems.every((d) => forceIncludedSet.has(d.index))
                                  ? 'تخطي كل المكرر داخل الملف'
                                  : `إضافة كل المكرر داخل الملف (${dupInputItems.length})`}
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Preview Cards */}
                        <div className="space-y-2.5">
                          {visiblePreviewItems.length === 0 ? (
                            <div className="rounded-2xl border border-dashed border-slate-300 py-8 text-center text-xs font-bold text-slate-500 dark:border-slate-700 dark:text-slate-400">
                              لا توجد أسئلة في هذا التصنيف حالياً.
                            </div>
                          ) : (
                            visiblePreviewItems.map((item) => {
                              const displayNum = indexToDisplayPos.get(item.index) ?? item.index + 1;
                              const isDup = Boolean(item.isDuplicateInExam || item.isDuplicateInInput);
                              const isForced = forceIncludedSet.has(item.index);
                              const willSkip = isItemSkipped(item);
                              const isExpanded = expandedSet.has(item.index);
                              const isEditing = editingPreviewIdx === item.index;
                              const origPos =
                                item.duplicateOfIndex !== undefined
                                  ? indexToDisplayPos.get(item.duplicateOfIndex) ?? item.duplicateOfIndex + 1
                                  : null;

                              return (
                                <div
                                  key={item.index}
                                  className={`rounded-2xl border p-3.5 text-xs transition ${
                                    isEditing
                                      ? 'border-[#0080FF] bg-white shadow-sm ring-2 ring-[#0080FF]/15 dark:border-sky-400 dark:bg-slate-900'
                                      : willSkip
                                        ? 'border-slate-200/70 bg-slate-50/50 opacity-70 dark:border-slate-800 dark:bg-slate-900/40'
                                        : 'border-slate-200 bg-white/95 dark:border-slate-700/80 dark:bg-slate-900/85'
                                  }`}
                                >
                                  {/* Top Row: Badges + Actions */}
                                  <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-mono text-[11px] font-black text-slate-500">
                                        #{displayNum}
                                      </span>
                                      <span
                                        className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                                          QUESTION_TYPE_BADGE_STYLES[item.question.questionType]
                                        }`}
                                      >
                                        {QUESTION_TYPE_LABELS[item.question.questionType]}
                                      </span>
                                      <span
                                        className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                                          item.status === 'ready'
                                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                            : item.status === 'needs_review'
                                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                              : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                        }`}
                                      >
                                        {item.status === 'ready'
                                          ? 'جاهز'
                                          : item.status === 'needs_review'
                                            ? 'يحتاج مراجعة'
                                            : 'غير صالح'}
                                      </span>
                                      {item.isDuplicateInInput && (
                                        <span className="rounded-md bg-purple-100 px-2 py-0.5 text-[10px] font-extrabold text-purple-800 dark:bg-purple-950/60 dark:text-purple-200">
                                          مكرر داخل الملف
                                          {origPos
                                            ? ` (مع #${origPos}${item.duplicateOfUnitTag ? ` — ${item.duplicateOfUnitTag}` : ''})`
                                            : ''}
                                        </span>
                                      )}
                                      {item.isDuplicateInExam && (
                                        <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-[10px] font-extrabold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                                          موجود مسبقاً بالاختبار
                                        </span>
                                      )}
                                      {item.question.unitTag && (
                                        <span className="rounded-md bg-slate-200/75 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                          {item.question.unitTag}
                                        </span>
                                      )}
                                      <span className="rounded-md bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-bold text-[#0080FF] dark:bg-sky-950/50 dark:text-sky-300">
                                        {item.question.rawPoints} درجة
                                      </span>
                                      {item.sourcePage && (
                                        <span className="rounded-md bg-slate-200/75 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                          ص {item.sourcePage}
                                        </span>
                                      )}
                                    </div>

                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {isDup && extractSkipDuplicates && (
                                        <button
                                          type="button"
                                          onClick={() => toggleForceInclude(item.index)}
                                          className={`cursor-pointer rounded-lg px-2 py-1 text-[10px] font-extrabold transition ${
                                            isForced
                                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                              : 'border border-purple-300 bg-purple-50 text-purple-800 hover:bg-purple-600 hover:text-white dark:border-purple-700 dark:bg-purple-950/40 dark:text-purple-200'
                                          }`}
                                        >
                                          {isForced ? 'سيُضاف ✓ (إلغاء)' : 'إضافة رغم التكرار'}
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => toggleExpandPreview(item.index)}
                                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-extrabold text-slate-700 transition hover:border-[#0080FF] hover:text-[#0080FF] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                      >
                                        {isExpanded ? (
                                          <>
                                            <ChevronUp className="h-3 w-3" />
                                            <span>إخفاء</span>
                                          </>
                                        ) : (
                                          <>
                                            <ChevronDown className="h-3 w-3" />
                                            <span>معاينة</span>
                                          </>
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          isEditing
                                            ? setEditingPreviewIdx(null)
                                            : openPreviewEditor(item)
                                        }
                                        className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-extrabold transition ${
                                          isEditing
                                            ? 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-white'
                                            : 'border border-blue-200 bg-blue-50 text-[#0080FF] hover:bg-[#0080FF] hover:text-white dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300'
                                        }`}
                                      >
                                        <Edit3 className="h-3 w-3" />
                                        <span>{isEditing ? 'إغلاق التعديل' : 'تعديل'}</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (editingPreviewIdx === item.index) {
                                            setEditingPreviewIdx(null);
                                          }
                                          setExtractExcludedIdxs((prev) => [...prev, item.index]);
                                        }}
                                        title="استبعاد السؤال من الاستيراد"
                                        className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                                      >
                                        <X className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  </div>

                                  {isEditing ? (
                                    /* Inline Editor right inside Preview Card */
                                    <div className="mt-3 space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                                        <div>
                                          <label className="mb-1 block text-[11px] font-extrabold text-slate-500">
                                            نوع السؤال
                                          </label>
                                          <select
                                            value={epType}
                                            onChange={(e) => setEpType(e.target.value as QuestionType)}
                                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"
                                          >
                                            {Object.entries(QUESTION_TYPE_LABELS).map(([k, lbl]) => (
                                              <option key={k} value={k}>
                                                {lbl}
                                              </option>
                                            ))}
                                          </select>
                                        </div>
                                        <div>
                                          <label className="mb-1 block text-[11px] font-extrabold text-slate-500">
                                            التصنيف / الوحدة
                                          </label>
                                          <input
                                            type="text"
                                            value={epUnitTag}
                                            onChange={(e) => setEpUnitTag(e.target.value)}
                                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"
                                          />
                                        </div>
                                        <div>
                                          <label className="mb-1 block text-[11px] font-extrabold text-slate-500">
                                            الدرجة
                                          </label>
                                          <input
                                            type="number"
                                            min={0.5}
                                            step={0.5}
                                            value={epPoints}
                                            onChange={(e) => setEpPoints(Number(e.target.value))}
                                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"
                                          />
                                        </div>
                                      </div>

                                      <div>
                                        <label className="mb-1 block text-[11px] font-extrabold text-slate-500">
                                          نص السؤال
                                        </label>
                                        <textarea
                                          rows={2}
                                          dir="auto"
                                          value={epPrompt}
                                          onChange={(e) => setEpPrompt(e.target.value)}
                                          className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"
                                        />
                                      </div>

                                      {(epType === 'single_choice' || epType === 'multiple_choice') && (
                                        <div className="space-y-1.5">
                                          <div className="flex items-center justify-between">
                                            <span className="text-[11px] font-extrabold text-slate-500">
                                              الاختيارات (حدّد الإجابة الصحيحة)
                                            </span>
                                            {epOptions.length < 6 && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setEpOptions((prev) => [
                                                    ...prev,
                                                    { id: String.fromCharCode(97 + prev.length), text: '' },
                                                  ])
                                                }
                                                className="cursor-pointer text-[11px] font-extrabold text-[#0080FF] hover:underline"
                                              >
                                                + إضافة خيار
                                              </button>
                                            )}
                                          </div>
                                          {epOptions.map((opt, optIdx) => {
                                            const letter = OPTION_LETTERS[optIdx] ?? String(optIdx + 1);
                                            const isChecked =
                                              epType === 'single_choice'
                                                ? epCorrectSingle === opt.id
                                                : epCorrectMulti.includes(opt.id);
                                            return (
                                              <div key={opt.id} className="flex items-center gap-2">
                                                <input
                                                  type={epType === 'single_choice' ? 'radio' : 'checkbox'}
                                                  name={`ep-correct-${item.index}`}
                                                  checked={isChecked}
                                                  onChange={() => {
                                                    if (epType === 'single_choice') {
                                                      setEpCorrectSingle(opt.id);
                                                    } else {
                                                      setEpCorrectMulti((prev) =>
                                                        prev.includes(opt.id)
                                                          ? prev.filter((x) => x !== opt.id)
                                                          : [...prev, opt.id]
                                                      );
                                                    }
                                                  }}
                                                  className="h-4 w-4 accent-emerald-600"
                                                />
                                                <span className="w-5 font-mono text-[11px] font-black text-slate-500">
                                                  {letter})
                                                </span>
                                                <input
                                                  type="text"
                                                  dir="auto"
                                                  value={opt.text}
                                                  onChange={(e) => {
                                                    const val = e.target.value;
                                                    setEpOptions((prev) =>
                                                      prev.map((o, k) =>
                                                        k === optIdx ? { ...o, text: val } : o
                                                      )
                                                    );
                                                  }}
                                                  className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
                                                />
                                              </div>
                                            );
                                          })}
                                        </div>
                                      )}

                                      {epType === 'true_false' && (
                                        <div className="flex items-center gap-3">
                                          <span className="text-[11px] font-extrabold text-slate-500">
                                            الإجابة الصحيحة:
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => setEpCorrectTF(true)}
                                            className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-extrabold ${
                                              epCorrectTF
                                                ? 'bg-emerald-600 text-white'
                                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                            }`}
                                          >
                                            صح ✓
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setEpCorrectTF(false)}
                                            className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-extrabold ${
                                              !epCorrectTF
                                                ? 'bg-rose-600 text-white'
                                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                            }`}
                                          >
                                            خطأ ✗
                                          </button>
                                        </div>
                                      )}

                                      {epType === 'fill_blank' && (
                                        <div>
                                          <label className="mb-1 block text-[11px] font-extrabold text-slate-500">
                                            الإجابات المقبولة (افصل بينهم بفاصلة)
                                          </label>
                                          <input
                                            type="text"
                                            dir="auto"
                                            value={epFillAccepted}
                                            onChange={(e) => setEpFillAccepted(e.target.value)}
                                            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"
                                          />
                                        </div>
                                      )}

                                      {epType === 'matching' && (
                                        <div className="space-y-1.5">
                                          <span className="text-[11px] font-extrabold text-slate-500">
                                            أزواج التوصيل
                                          </span>
                                          {epMatchPairs.map((pair, pIdx) => (
                                            <div key={pIdx} className="grid grid-cols-2 gap-2">
                                              <input
                                                type="text"
                                                dir="auto"
                                                value={pair.left}
                                                placeholder="العمود أ"
                                                onChange={(e) => {
                                                  const v = e.target.value;
                                                  setEpMatchPairs((prev) =>
                                                    prev.map((x, k) =>
                                                      k === pIdx ? { ...x, left: v } : x
                                                    )
                                                  );
                                                }}
                                                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
                                              />
                                              <input
                                                type="text"
                                                dir="auto"
                                                value={pair.right}
                                                placeholder="العمود ب"
                                                onChange={(e) => {
                                                  const v = e.target.value;
                                                  setEpMatchPairs((prev) =>
                                                    prev.map((x, k) =>
                                                      k === pIdx ? { ...x, right: v } : x
                                                    )
                                                  );
                                                }}
                                                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
                                              />
                                            </div>
                                          ))}
                                        </div>
                                      )}

                                      {epType === 'coding' && (
                                        <div className="space-y-2 rounded-xl border border-sky-200/80 bg-sky-50/50 p-2.5 dark:border-sky-900/60 dark:bg-sky-950/25">
                                          <label className="mb-1 block text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
                                            الحل النموذجي (Model SQL / Code) — تدريب بدون درجات
                                          </label>
                                          <textarea
                                            rows={4}
                                            dir="ltr"
                                            value={epGradingInstructions}
                                            onChange={(e) => setEpGradingInstructions(e.target.value)}
                                            className="w-full rounded-xl border border-slate-700 bg-[#0D1526] p-2.5 font-mono text-xs text-sky-100"
                                          />
                                        </div>
                                      )}

                                      {epType === 'essay' && (
                                        <div className="space-y-2 rounded-xl border border-blue-100 bg-blue-50/50 p-2.5 dark:border-sky-900/60 dark:bg-sky-950/25">
                                          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-extrabold text-slate-700 dark:text-slate-200">
                                            <input
                                              type="checkbox"
                                              checked={epAiGrading}
                                              onChange={(e) => setEpAiGrading(e.target.checked)}
                                              className="accent-[#0080FF]"
                                            />
                                            <span>تصحيح تلقائي مرن بواسطة الـ AI</span>
                                          </label>
                                          <div>
                                            <label className="mb-1 block text-[11px] font-extrabold text-slate-500">
                                              الحل النموذجي / معايير التصحيح
                                            </label>
                                            <textarea
                                              rows={3}
                                              dir="auto"
                                              value={epGradingInstructions}
                                              onChange={(e) => setEpGradingInstructions(e.target.value)}
                                              className="w-full rounded-xl border border-slate-200 bg-white p-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
                                            />
                                          </div>
                                        </div>
                                      )}

                                      <div>
                                        <label className="mb-1 block text-[11px] font-extrabold text-slate-500">
                                          الشرح / التوضيح للطالب (اختياري)
                                        </label>
                                        <input
                                          type="text"
                                          dir="auto"
                                          value={epExplanation}
                                          onChange={(e) => setEpExplanation(e.target.value)}
                                          className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
                                        />
                                      </div>

                                      <div className="flex items-center justify-end gap-2">
                                        <button
                                          type="button"
                                          onClick={() => setEditingPreviewIdx(null)}
                                          className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                                        >
                                          إلغاء
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => savePreviewEditor(item.index)}
                                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#0080FF] px-3.5 py-1.5 text-[11px] font-extrabold text-white hover:bg-[#0861C5]"
                                        >
                                          <Check className="h-3.5 w-3.5" />
                                          <span>حفظ التعديل</span>
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    /* Standard + Expandable Inspection View */
                                    <>
                                      <div
                                        dir="auto"
                                        className="mt-2 font-bold text-slate-900 dark:text-white"
                                      >
                                        {item.question.prompt || '(بدون نص سؤال)'}
                                      </div>

                                      <div
                                        dir="auto"
                                        className="mt-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400"
                                      >
                                        الإجابة: {formatCandidateAnswerPreview(item)}
                                      </div>

                                      {isExpanded && (
                                        <div className="mt-2.5 space-y-2 border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
                                          {item.question.options && item.question.options.length > 0 && (
                                            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                              {item.question.options.map((opt, optIdx) => {
                                                const isCorrect =
                                                  Array.isArray(item.key.correctAnswer)
                                                    ? item.key.correctAnswer.includes(opt.id)
                                                    : item.key.correctAnswer === opt.id;
                                                return (
                                                  <div
                                                    key={opt.id}
                                                    dir="auto"
                                                    className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold ${
                                                      isCorrect
                                                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200'
                                                        : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300'
                                                    }`}
                                                  >
                                                    <span className="font-mono font-black uppercase">
                                                      {OPTION_LETTERS[optIdx] ?? opt.id})
                                                    </span>
                                                    <span className="flex-1">{opt.text}</span>
                                                    {isCorrect && (
                                                      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                                                    )}
                                                  </div>
                                                );
                                              })}
                                            </div>
                                          )}

                                          {item.question.questionType === 'matching' &&
                                            item.question.matchingLeft &&
                                            item.question.matchingRight && (
                                              <div className="space-y-1">
                                                {item.question.matchingLeft.map((l) => {
                                                  const cmap =
                                                    item.key.correctAnswer &&
                                                    typeof item.key.correctAnswer === 'object' &&
                                                    !Array.isArray(item.key.correctAnswer)
                                                      ? (item.key.correctAnswer as Record<string, string>)
                                                      : {};
                                                  const matchR = item.question.matchingRight?.find(
                                                    (r) => r.id === cmap[l.id]
                                                  );
                                                  return (
                                                    <div
                                                      key={l.id}
                                                      dir="auto"
                                                      className="rounded-lg bg-slate-50 px-2.5 py-1 text-[11px] font-semibold dark:bg-slate-800/60"
                                                    >
                                                      {l.text} ← {matchR?.text ?? '؟'}
                                                    </div>
                                                  );
                                                })}
                                              </div>
                                            )}

                                          {item.question.questionType === 'essay' && (
                                            <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-2.5 text-[11px] dark:border-sky-900/50 dark:bg-sky-950/30">
                                              <div className="font-extrabold text-[#0080FF] dark:text-sky-300">
                                                {item.question.aiGradingEnabled
                                                  ? 'تصحيح تلقائي بالـ AI (مرن)'
                                                  : 'تصحيح يدوي من الأدمن'}
                                              </div>
                                              {item.key.gradingInstructions && (
                                                <div
                                                  dir="auto"
                                                  className="mt-1 whitespace-pre-wrap font-semibold text-slate-700 dark:text-slate-200"
                                                >
                                                  {item.key.gradingInstructions}
                                                </div>
                                              )}
                                            </div>
                                          )}

                                          {item.key.explanation && (
                                            <div
                                              dir="auto"
                                              className="rounded-xl bg-emerald-50/70 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 dark:bg-emerald-950/35 dark:text-emerald-200"
                                            >
                                              <strong>الشرح:</strong> {item.key.explanation}
                                            </div>
                                          )}
                                        </div>
                                      )}

                                      {item.issues.length > 0 && (
                                        <div className="mt-2 space-y-0.5 rounded-lg border border-amber-200/80 bg-amber-50/75 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200">
                                          {item.issues.map((iss, j) => (
                                            <div key={j}>• {iss.msg}</div>
                                          ))}
                                        </div>
                                      )}
                                    </>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                    </fieldset>
                  </div>
                </div>
              </ModalLayer>
            );
          })()}
        {examModalNode}
        {studyGuideModalNode}
      </div>
    );
  }

  // =========================================================================
  // MAIN VIEW: Test Management Cards Grid (Image 5)
  // =========================================================================
  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="app-card flex flex-wrap items-center justify-between gap-3 rounded-3xl p-5">
        <div>
          <h2 className="font-heading text-lg font-black text-slate-900 dark:text-white">
            إدارة الاختبارات
          </h2>
          <p className="text-xs font-semibold text-slate-500">
            إنشاء وتعديل الاختبارات وإدارة الأسئلة والتصدير
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setAnnType(announcement?.type ?? 'event');
              setAnnTitle(announcement?.title ?? '');
              setAnnMessage(announcement?.message ?? '');
              setAnnouncementOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-extrabold text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <Megaphone className="h-4 w-4 text-amber-500" />
            إعلان / تنبيه للمنصة
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0080FF] px-5 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#0861C5]"
          >
            <Plus className="h-4 w-4" />
            إنشاء اختبار جديد
          </button>
        </div>
      </div>

      {/* Year Tabs + Folder Filter + Search Bar */}
      {(() => {
        const yearFolders = folders.filter(
          (f) => yearFilter === 0 || f.academicYearId === yearFilter
        );
        const q = examSearch.trim().toLowerCase();
        const filteredExams = exams.filter((exam) => {
          const folder = folders.find((f) => f.id === exam.folderId);
          if (yearFilter !== 0 && folder?.academicYearId !== yearFilter) return false;
          if (folderFilter !== 'ALL' && exam.folderId !== folderFilter) return false;
          if (q) {
            const folderPath = getFolderPathLabel(exam.folderId).toLowerCase();
            if (
              !exam.title.toLowerCase().includes(q) &&
              !exam.description.toLowerCase().includes(q) &&
              !folderPath.includes(q)
            ) {
              return false;
            }
          }
          return true;
        });

        const groupedByYear = ACADEMIC_YEARS.map((yr) => ({
          year: yr,
          items: filteredExams.filter((ex) => {
            const f = folders.find((fl) => fl.id === ex.folderId);
            return (f?.academicYearId ?? 2) === yr.id;
          }),
        })).filter((g) => g.items.length > 0);

        const renderExamCard = (exam: Exam) => {
          const folder = folders.find((f) => f.id === exam.folderId);
          const folderPath = getFolderPathLabel(exam.folderId);
          const yr =
            ACADEMIC_YEARS.find((y) => y.id === folder?.academicYearId)?.shortLabel ?? 'الفرقة 2';
          const qCount = getQuestionsForExam(exam.id).length;

          return (
            <div
              key={exam.id}
              className="app-card relative flex flex-col justify-between rounded-3xl p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                        exam.isPublished
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {exam.isPublished ? 'نشط' : 'غير نشط'}
                    </span>
                    <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-extrabold text-[#0080FF] dark:bg-blue-950/60 dark:text-blue-300">
                      {yr}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateExam(exam.id, { allowGuest: !exam.allowGuest })}
                      title={
                        exam.allowGuest
                          ? 'متاح للزوار (اضغط لقفله عن الزوار)'
                          : 'للمسجلين فقط (اضغط لإتاحته للزوار)'
                      }
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold transition ${
                        exam.allowGuest
                          ? 'bg-sky-50 text-[#0080FF] hover:bg-sky-100 dark:bg-sky-500/15 dark:text-sky-300'
                          : 'bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {exam.allowGuest ? (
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
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateExam(exam.id, { allowPdfDownload: !exam.allowPdfDownload })
                      }
                      title={
                        exam.allowPdfDownload
                          ? 'تحميل PDF متاح للطلاب (اضغط لإيقافه)'
                          : 'تحميل PDF مغلق عن الطلاب (اضغط لتفعيله)'
                      }
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold transition ${
                        exam.allowPdfDownload
                          ? 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300'
                          : 'bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      <FileDown className="h-3 w-3" />
                      {exam.allowPdfDownload ? 'PDF متاح' : 'PDF مغلق'}
                    </button>
                  </div>

                  {/* 3-Dots Context Menu */}
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenMenuExamId((prev) => (prev === exam.id ? null : exam.id))
                      }
                      className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                    >
                      <MoreVertical className="h-4 w-4" />
                    </button>

                    {openMenuExamId === exam.id && (
                      <div className="absolute left-0 z-20 mt-1 min-h-0 max-h-[min(16rem,40dvh)] w-48 overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                        <button
                          type="button"
                          onClick={() => openEditModal(exam)}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-right text-xs font-bold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="h-3.5 w-3.5 text-[#0080FF]" />
                          تعديل الاختبار
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuExamId(null);
                            setManagingExamId(exam.id);
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-right text-xs font-bold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <ListChecks className="h-3.5 w-3.5 text-emerald-600" />
                          إدارة الأسئلة
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportExamJson(exam)}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-right text-xs font-bold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <Download className="h-3.5 w-3.5 text-purple-600" />
                          تصدير الأسئلة (JSON)
                        </button>
                        <Link
                          to={`/exam/${exam.id}/pdf`}
                          onClick={() => setOpenMenuExamId(null)}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-right text-xs font-bold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <FileDown className="h-3.5 w-3.5 text-indigo-600" />
                          معاينة / تحميل PDF
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuExamId(null);
                            deleteExam(exam.id);
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-right text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          حذف الاختبار
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Clear Folder / Subject Tag */}
                <div className="mt-2.5 inline-flex max-w-full items-center gap-1.5 rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:border-slate-700/80 dark:bg-[#131E33] dark:text-slate-200">
                  <FolderIcon className="h-3.5 w-3.5 shrink-0 text-[#0080FF] dark:text-sky-400" />
                  <span className="truncate">{folderPath}</span>
                </div>

                <h3 className="mt-2.5 font-heading text-base font-black text-slate-900 dark:text-white">
                  {exam.title}
                </h3>
                {exam.description && (
                  <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                    {exam.description}
                  </p>
                )}

                <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                  <div className="flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-[#0080FF]" />
                    <span>{qCount} سؤال</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-amber-500" />
                    <span>{exam.durationMinutes ? `${exam.durationMinutes} دقيقة` : 'وقت مفتوح'}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {exam.maxAttempts === 0 ? (
                      <InfinityIcon className="h-3.5 w-3.5 text-purple-500" />
                    ) : (
                      <Users className="h-3.5 w-3.5 text-purple-500" />
                    )}
                    <span>{exam.maxAttempts === 0 ? 'محاولات مفتوحة' : `${exam.maxAttempts} محاولات`}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Shuffle className="h-3.5 w-3.5 text-emerald-500" />
                    <span>{exam.shuffleQuestions ? 'عشوائي' : 'مرتب'}</span>
                  </div>
                </div>
              </div>

              <div className="mt-5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setManagingExamId(exam.id)}
                  className="touch-target flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 py-2.5 text-xs font-extrabold text-slate-800 transition hover:border-[#0080FF] hover:bg-[#0080FF] hover:text-white dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:border-[#0080FF] dark:hover:bg-[#0080FF]"
                >
                  <ListChecks className="h-4 w-4" />
                  إدارة الأسئلة
                </button>
                <button
                  type="button"
                  onClick={() => setStudyGuideExamId(exam.id)}
                  className={`touch-target inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl border px-3.5 py-2.5 text-xs font-extrabold transition ${
                    studyGuidesByExamId.has(exam.id)
                      ? 'border-indigo-300 bg-indigo-50 text-indigo-700 hover:bg-indigo-600 hover:text-white dark:border-indigo-500/50 dark:bg-indigo-950/50 dark:text-indigo-200'
                      : 'border-slate-200 bg-white text-indigo-700 hover:border-indigo-400 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-900 dark:text-indigo-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <BookMarked className="h-3.5 w-3.5" />
                  <span>
                    {studyGuidesByExamId.has(exam.id)
                      ? `الملخص (${studyGuidesByExamId.get(exam.id)?.definitions.length ?? 0})`
                      : 'ملخص وتعريفات'}
                  </span>
                </button>
              </div>
            </div>
          );
        };

        return (
          <>
            <div className="app-card space-y-3.5 rounded-3xl p-4 sm:p-5">
              {/* Academic Year Tabs */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setYearFilter(0);
                    setFolderFilter('ALL');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                    yearFilter === 0
                      ? 'bg-[#0080FF] text-white shadow-xs'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>كل الفرق</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                      yearFilter === 0
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {exams.length}
                  </span>
                </button>
                {ACADEMIC_YEARS.map((yr) => {
                  const count = exams.filter((ex) => {
                    const f = folders.find((fl) => fl.id === ex.folderId);
                    return f?.academicYearId === yr.id;
                  }).length;
                  const active = yearFilter === yr.id;
                  return (
                    <button
                      key={yr.id}
                      type="button"
                      onClick={() => {
                        setYearFilter(yr.id);
                        setFolderFilter('ALL');
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                        active
                          ? 'bg-[#0080FF] text-white shadow-xs'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span>{yr.nameAr}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Search + Folder Filter */}
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={examSearch}
                    onChange={(e) => setExamSearch(e.target.value)}
                    placeholder="ابحث باسم الاختبار أو المجلد..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-10 pl-3.5 text-xs font-bold text-slate-900 focus:border-[#0080FF] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#131E33] dark:text-white"
                  />
                </div>
                <select
                  value={folderFilter}
                  onChange={(e) => setFolderFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 focus:border-[#0080FF] focus:bg-white focus:outline-none sm:min-w-[230px] dark:border-slate-700 dark:bg-[#131E33] dark:text-slate-100"
                >
                  <option value="ALL">كل المجلدات ({yearFolders.length})</option>
                  {yearFolders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {getFolderPathLabel(f.id)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Organized Exam Cards Grouped by Academic Year */}
            {filteredExams.length === 0 ? (
              <div className="app-card rounded-3xl p-10 text-center text-sm font-bold text-slate-500 dark:text-slate-400">
                لا توجد اختبارات مطابقة للفرقة أو المجلد المحدد.
              </div>
            ) : yearFilter === 0 ? (
              <div className="space-y-8">
                {groupedByYear.map(({ year, items }) => (
                  <div key={year.id} className="space-y-4">
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex items-center gap-2 rounded-xl bg-blue-50 px-3.5 py-1.5 font-heading text-sm font-black text-[#0080FF] dark:bg-blue-950/60 dark:text-sky-300">
                        <GraduationCap className="h-4 w-4" />
                        <span>{year.nameAr}</span>
                      </span>
                      <span className="text-xs font-bold text-slate-400">
                        ({items.length} اختبار)
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                      {items.map(renderExamCard)}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                {filteredExams.map(renderExamCard)}
              </div>
            )}
          </>
        );
      })()}

      {/* Create / Edit Test Modal (Portaled with Direct Cover Upload) */}
      {examModalNode}
      {studyGuideModalNode}

      {/* Platform Announcement / Alert Publisher Modal */}
      {announcementOpen && (
        <ModalLayer onDismiss={() => setAnnouncementOpen(false)} className="z-50 flex items-center justify-center bg-slate-950/65 p-3 sm:p-4">
          <div className="app-card w-full max-w-lg rounded-3xl p-6">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h3 className="font-heading text-base font-black text-slate-900 dark:text-white">
                  نشر إعلان أو تنبيه عام للمنصة
                </h3>
                <p className="text-xs text-slate-500">
                  يظهر للطلاب والزوار والأدمن ويتغير تصميمه حسب نوع التنبيه
                </p>
              </div>
              <button
                aria-label="إغلاق"
                type="button"
                onClick={() => setAnnouncementOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div data-scroll-lock-allow className="modal-scroll space-y-4 py-4">
              {/* 4 Alert Type Selector Cards */}
              <div className="grid grid-cols-2 gap-2.5">
                {(
                  [
                    {
                      id: 'event',
                      label: 'حدث بالمنصة',
                      desc: 'إطلاق / امتحانات جديدة',
                      Icon: Megaphone,
                      activeCls: 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
                    },
                    {
                      id: 'info',
                      label: 'تنويه عام',
                      desc: 'معلومة أو تحديث',
                      Icon: Info,
                      activeCls: 'border-[#0080FF] bg-blue-50 text-[#0080FF] dark:bg-blue-950/50 dark:text-blue-300',
                    },
                    {
                      id: 'warning',
                      label: 'تحذير / صيانة',
                      desc: 'تنبيه قبل إجراء مهم',
                      Icon: AlertTriangle,
                      activeCls: 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
                    },
                    {
                      id: 'critical',
                      label: 'تنبيه عاجل',
                      desc: 'مشكلة أو عطل طارئ',
                      Icon: ShieldAlert,
                      activeCls: 'border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
                    },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.Icon;
                  const active = annType === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setAnnType(opt.id)}
                      className={`flex items-center gap-2.5 rounded-2xl border-2 p-3 text-right transition ${
                        active
                          ? opt.activeCls
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <div>
                        <div className="text-xs font-extrabold">{opt.label}</div>
                        <div className="text-[10px] opacity-80">{opt.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <input
                type="text"
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="عنوان التنبيه (مثال: تم فتح امتحانات مراجعة الميدتيرم!)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
              />

              <textarea
                rows={2}
                value={annMessage}
                onChange={(e) => setAnnMessage(e.target.value)}
                placeholder="تفاصيل إضافية (اختياري)..."
                className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div className="modal-actions flex flex-wrap items-center justify-between gap-2 pt-1">
              {announcement ? (
                <button
                  type="button"
                  onClick={() => {
                    setAnnouncement(null);
                    setAnnouncementOpen(false);
                  }}
                  className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-extrabold text-rose-600 transition hover:bg-rose-600 hover:text-white dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white"
                >
                  إخفاء الإعلان الحالي
                </button>
              ) : (
                <span />
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setAnnouncementOpen(false)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!annTitle.trim()) return;
                    setAnnouncement({
                      type: annType,
                      title: annTitle.trim(),
                      message: annMessage.trim(),
                      updatedAt: new Date().toISOString(),
                    });
                    setAnnouncementOpen(false);
                  }}
                  className="rounded-xl bg-[#0080FF] px-5 py-2 text-xs font-extrabold text-white hover:bg-[#0861C5]"
                >
                  نشر التنبيه الآن
                </button>
              </div>
            </div>
          </div>
        </ModalLayer>
      )}
    </div>
  );
};
