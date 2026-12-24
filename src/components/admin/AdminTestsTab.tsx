import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Edit3,
  FileText,
  Folder as FolderIcon,
  GraduationCap,
  Image as ImageIcon,
  Infinity as InfinityIcon,
  Info,
  ListChecks,
  Megaphone,
  MoreVertical,
  Plus,
  Search,
  ShieldAlert,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { FolderCoverImage } from '../FolderCoverImage';
import { useApp } from '../../context/AppContext';
import { ACADEMIC_YEARS } from '../../data/seedData';
import { isAllowedImageUpload } from '../../lib/grading';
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
};

interface AdminTestsTabProps {
  initialExamId?: string | null;
  onClearInitialExam?: () => void;
}

export const AdminTestsTab: React.FC<AdminTestsTabProps> = ({
  initialExamId = null,
  onClearInitialExam,
}) => {
  const {
    exams,
    folders,
    announcement,
    setAnnouncement,
    getQuestionsForExam,
    getAdminQuestionKey,
    createExam,
    updateExam,
    deleteExam,
    addQuestionWithKey,
    archiveQuestion,
    importQuestionsBulk,
    reorderExamUnitTag,
  } = useApp();

  // Sub-view: null = Test Cards Grid, examId = Manage Questions View
  const [managingExamId, setManagingExamId] = useState<string | null>(initialExamId);
  const [openMenuExamId, setOpenMenuExamId] = useState<string | null>(null);
  const [yearFilter, setYearFilter] = useState<number>(0); // 0 = all years
  const [folderFilter, setFolderFilter] = useState<string>('ALL');
  const [examSearch, setExamSearch] = useState('');

  // Open a specific exam directly when navigated from inside a folder
  useEffect(() => {
    if (initialExamId) {
      setManagingExamId(initialExamId);
      onClearInitialExam?.();
    }
  }, [initialExamId, onClearInitialExam]);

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

  const handleExamCoverUpload = (file: File | undefined) => {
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
    const reader = new FileReader();
    reader.onload = () => {
      setExCover(String(reader.result));
    };
    reader.readAsDataURL(file);
  };
  const [exDuration, setExDuration] = useState<number>(0);
  const [exMaxAttempts, setExMaxAttempts] = useState<number>(0);
  const [exTotalPoints, setExTotalPoints] = useState<number>(10);
  const [exPublished, setExPublished] = useState<boolean>(true);
  const [exExternalUrl, setExExternalUrl] = useState('');
  const [exExternalBtnText, setExExternalBtnText] = useState('');
  const [exShuffle, setExShuffle] = useState(false);
  const [exInstantCheck, setExInstantCheck] = useState(true);

  // Manage Questions state (Image 13)
  const [selectedQIds, setSelectedQIds] = useState<string[]>([]);
  const [addQModalOpen, setAddQModalOpen] = useState(false);
  const [extractModalOpen, setExtractModalOpen] = useState(false);
  const [extractText, setExtractText] = useState('');
  const [extractUnitTag, setExtractUnitTag] = useState('الوحدة الأولى');
  const [extractPreview, setExtractPreview] = useState<
    Array<{
      question: Omit<StudentQuestion, 'id' | 'examId' | 'sortOrder'>;
      key: Omit<QuestionKey, 'questionId'>;
    }>
  >([]);
  const [extractMsg, setExtractMsg] = useState<string | null>(null);

  // Add Single Question Form
  const [qType, setQType] = useState<QuestionType>('single_choice');
  const [qPrompt, setQPrompt] = useState('');
  const [qUnitTag, setQUnitTag] = useState('الوحدة الأولى');
  const [qPoints, setQPoints] = useState(1);
  const [qOptA, setQOptA] = useState('');
  const [qOptB, setQOptB] = useState('');
  const [qOptC, setQOptC] = useState('');
  const [qOptD, setQOptD] = useState('');
  const [qCorrectSingle, setQCorrectSingle] = useState('a');
  const [qCorrectMulti, setQCorrectMulti] = useState<string[]>(['a', 'c']);
  const [qCorrectTF, setQCorrectTF] = useState(true);
  const [qFillAccepted, setQFillAccepted] = useState('');
  const [qExplanation, setQExplanation] = useState('');

  const openCreateModal = () => {
    setEditingExamId(null);
    setExTitle('');
    setExDesc('');
    setExCover('');
    setExFolderId(folders[0]?.id ?? '');
    setExDuration(0);
    setExMaxAttempts(0);
    setExTotalPoints(10);
    setExPublished(true);
    setExExternalUrl('');
    setExExternalBtnText('');
    setExShuffle(false);
    setExInstantCheck(true);
    setAdvancedOpen(false);
    setExamModalOpen(true);
  };

  const openEditModal = (exam: Exam) => {
    setEditingExamId(exam.id);
    setExTitle(exam.title);
    setExDesc(exam.description);
    setExCover(exam.coverImageUrl ?? '');
    setExFolderId(exam.folderId);
    setExDuration(exam.durationMinutes ?? 0);
    setExMaxAttempts(exam.maxAttempts);
    setExTotalPoints(exam.totalPoints);
    setExPublished(exam.isPublished);
    setExExternalUrl(exam.externalUrl ?? '');
    setExExternalBtnText(exam.externalButtonText ?? '');
    setExShuffle(Boolean(exam.shuffleQuestions));
    setExInstantCheck(exam.allowInstantCheck !== false);
    setAdvancedOpen(false);
    setOpenMenuExamId(null);
    setExamModalOpen(true);
  };

  const handleSaveExam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!exTitle.trim()) return;
    const payload = {
      title: exTitle.trim(),
      description: exDesc.trim(),
      coverImageUrl: exCover.trim() || undefined,
      folderId: exFolderId || folders[0]?.id || '',
      durationMinutes: exDuration > 0 ? exDuration : null,
      totalPoints: exTotalPoints || 10,
      equalWeight: true,
      maxAttempts: Math.max(0, exMaxAttempts),
      reviewPolicy: 'after_submit' as const,
      isPublished: exPublished,
      shuffleQuestions: exShuffle,
      allowInstantCheck: exInstantCheck,
      externalUrl: exExternalUrl.trim() || undefined,
      externalButtonText: exExternalBtnText.trim() || undefined,
    };

    if (editingExamId) {
      updateExam(editingExamId, payload);
    } else {
      createExam(payload);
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

  const groupedByUnit = useMemo(() => {
    const map = new Map<string, StudentQuestion[]>();
    for (const q of examQuestions) {
      const tag = q.unitTag?.trim() || 'عام';
      if (!map.has(tag)) map.set(tag, []);
      map.get(tag)!.push(q);
    }
    return Array.from(map.entries());
  }, [examQuestions]);

  const handleAddSingleQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!managingExamId || !qPrompt.trim()) return;

    const base = {
      examId: managingExamId,
      questionType: qType,
      prompt: qPrompt.trim(),
      rawPoints: Math.max(1, qPoints),
      unitTag: qUnitTag.trim() || 'عام',
    };

    if (qType === 'single_choice' || qType === 'multiple_choice') {
      const opts = [
        { id: 'a', text: qOptA.trim() || 'الخيار الأول' },
        { id: 'b', text: qOptB.trim() || 'الخيار الثاني' },
        ...(qOptC.trim() ? [{ id: 'c', text: qOptC.trim() }] : []),
        ...(qOptD.trim() ? [{ id: 'd', text: qOptD.trim() }] : []),
      ];
      addQuestionWithKey(
        { ...base, options: opts },
        {
          correctAnswer: qType === 'single_choice' ? qCorrectSingle : qCorrectMulti,
          explanation: qExplanation.trim() || undefined,
        }
      );
    } else if (qType === 'true_false') {
      addQuestionWithKey(base, {
        correctAnswer: qCorrectTF,
        explanation: qExplanation.trim() || undefined,
      });
    } else if (qType === 'fill_blank') {
      const accepted = qFillAccepted
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      addQuestionWithKey(base, {
        correctAnswer: accepted[0] ?? '',
        acceptedAnswers: accepted,
        explanation: qExplanation.trim() || undefined,
      });
    } else if (qType === 'essay') {
      addQuestionWithKey(base, {
        correctAnswer: null,
        explanation: qExplanation.trim() || undefined,
        gradingInstructions: qExplanation.trim() || 'تقييم شامل بواسطة AI / الأدمن',
      });
    } else {
      addQuestionWithKey(
        {
          ...base,
          matchingLeft: [
            { id: 'l1', text: qOptA.trim() || 'عنصر 1' },
            { id: 'l2', text: qOptB.trim() || 'عنصر 2' },
          ],
          matchingRight: [
            { id: 'r1', text: qOptC.trim() || 'مقابل 1' },
            { id: 'r2', text: qOptD.trim() || 'مقابل 2' },
          ],
        },
        {
          correctAnswer: { l1: 'r1', l2: 'r2' },
          explanation: qExplanation.trim() || undefined,
        }
      );
    }

    setQPrompt('');
    setQOptA('');
    setQOptB('');
    setQOptC('');
    setQOptD('');
    setQExplanation('');
    setAddQModalOpen(false);
  };

  const handleParseAiExtract = () => {
    setExtractMsg(null);
    const trimmed = extractText.trim();
    if (!trimmed) return;

    // 1. Try JSON array first
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        const items = parsed.map((row) => ({
          question: {
            questionType: (row.questionType ?? 'single_choice') as QuestionType,
            prompt: String(row.prompt ?? ''),
            options: row.options,
            rawPoints: Number(row.rawPoints ?? 1),
            unitTag: String(row.unitTag ?? extractUnitTag),
          },
          key: {
            correctAnswer: row.correctAnswer ?? 'a',
            explanation: row.explanation,
          },
        }));
        setExtractPreview(items);
        return;
      }
    } catch {
      // Fall through to smart text line parser
    }

    // 2. Smart plain-text extractor (Q: ... / A) ... / B) ... / Answer: B)
    const blocks = trimmed.split(/\n\s*\n/).filter(Boolean);
    const extracted: typeof extractPreview = [];
    for (const block of blocks) {
      const lines = block
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) continue;
      const promptLine = lines[0].replace(/^(\d+[.)\-]\s*|Q:\s*)/i, '');
      const opts: Array<{ id: string; text: string }> = [];
      let answer = 'a';
      let explanation: string | undefined;

      for (const line of lines.slice(1)) {
        const optMatch = line.match(/^([A-Da-d])[.)\-]\s*(.+)$/);
        const ansMatch = line.match(/^(?:Answer|Ans|الإجابة)[:\s]+(.+)$/i);
        const expMatch = line.match(/^(?:Explanation|الشرح)[:\s]+(.+)$/i);
        if (optMatch) {
          opts.push({ id: optMatch[1].toLowerCase(), text: optMatch[2].trim() });
        } else if (ansMatch) {
          answer = ansMatch[1].trim().toLowerCase().charAt(0);
        } else if (expMatch) {
          explanation = expMatch[1].trim();
        }
      }

      if (opts.length >= 2) {
        extracted.push({
          question: {
            questionType: 'single_choice',
            prompt: promptLine,
            options: opts,
            rawPoints: 1,
            unitTag: extractUnitTag,
          },
          key: { correctAnswer: answer, explanation },
        });
      } else {
        extracted.push({
          question: {
            questionType: 'true_false',
            prompt: promptLine,
            rawPoints: 1,
            unitTag: extractUnitTag,
          },
          key: { correctAnswer: answer !== 'f' && answer !== 'خ', explanation },
        });
      }
    }

    if (extracted.length === 0) {
      setExtractMsg('لم يتم العثور على أسئلة صالحة. جرّب لصق نص منسق أو JSON.');
    }
    setExtractPreview(extracted);
  };

  const examModalNode =
    examModalOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            dir="rtl"
            onClick={() => setExamModalOpen(false)}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
          >
            <form
              onSubmit={handleSaveExam}
              onClick={(e) => e.stopPropagation()}
              className="app-card flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl"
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
                  type="button"
                  onClick={() => setExamModalOpen(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Scrollable Form Body */}
              <div className="tickets-scroll flex-1 space-y-4 overflow-y-auto overscroll-y-contain p-6">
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
                      <FolderCoverImage src={exCover} alt="غلاف الامتحان" fit="contain" zoomOnHover={false} />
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
                      المجلد (المادة)
                    </label>
                    <select
                      value={exFolderId}
                      onChange={(e) => setExFolderId(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                    >
                      {folders.map((f) => {
                        const yrShort =
                          ACADEMIC_YEARS.find((y) => y.id === f.academicYearId)?.shortLabel ?? '';
                        return (
                          <option key={f.id} value={f.id}>
                            {yrShort ? `${yrShort} — ` : ''}
                            {getFolderPathLabel(f.id)} ({f.code})
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                      الدرجة الكلية
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={exTotalPoints}
                      onChange={(e) => setExTotalPoints(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                    />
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
              </div>

              {/* Pinned Footer */}
              <div className="flex shrink-0 justify-end gap-2 border-t border-slate-100 px-6 py-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setExamModalOpen(false)}
                  className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#0080FF] px-6 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#0861C5]"
                >
                  {editingExamId ? 'تحديث الامتحان' : 'إنشاء الامتحان'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )
      : null;

  if (managingExam) {
    let runningNumber = 0;

    return (
      <div className="space-y-6">
        {/* Top Questions Management Toolbar */}
        <div className="app-card flex flex-wrap items-center justify-between gap-3 rounded-3xl p-5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setManagingExamId(null);
                setSelectedQIds([]);
              }}
              className="touch-target flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
            <div>
              <h2 className="font-heading text-lg font-black text-slate-900 dark:text-white">
                {managingExam.title}
              </h2>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                {getFolderPathLabel(managingExam.folderId)} • {examQuestions.length} سؤال
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openEditModal(managingExam)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <Edit3 className="h-3.5 w-3.5 text-[#0080FF] dark:text-sky-400" />
              تعديل الإعدادات
            </button>
            {selectedQIds.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  selectedQIds.forEach((id) => archiveQuestion(id));
                  setSelectedQIds([]);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-extrabold text-white transition hover:bg-rose-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                أرشفة المحدد ({selectedQIds.length})
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                setSelectedQIds(
                  selectedQIds.length === examQuestions.length
                    ? []
                    : examQuestions.map((q) => q.id)
                )
              }
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-extrabold text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              {selectedQIds.length === examQuestions.length && examQuestions.length > 0
                ? 'إلغاء التحديد'
                : 'تحديد الكل'}
            </button>

            <button
              type="button"
              onClick={() => {
                setExtractPreview([]);
                setExtractMsg(null);
                setExtractModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-extrabold text-[#0080FF] transition hover:bg-[#0080FF] hover:text-white dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
            >
              <Sparkles className="h-4 w-4" />
              استخراج الأسئلة بالـ AI
            </button>

            <button
              type="button"
              onClick={() => setAddQModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0080FF] px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#0861C5]"
            >
              <Plus className="h-4 w-4" />
              إضافة سؤال
            </button>
          </div>
        </div>

        <p className="text-xs font-bold text-slate-500">
          استخدم السهمين بجانب اسم كل تصنيف لترتيب التصنيفات — أول تصنيف في القائمة هو اللي يظهر
          للطالب الأول.
        </p>

        {/* Questions Grouped by Unit / Category */}
        {groupedByUnit.length === 0 ? (
          <div className="app-card rounded-3xl p-10 text-center text-sm text-slate-500">
            لا توجد أسئلة في هذا الاختبار بعد. اضغط «إضافة سؤال» أو «استخراج الأسئلة بالـ AI».
          </div>
        ) : (
          <div className="space-y-8">
            {groupedByUnit.map(([unitTag, qs], groupIdx) => (
              <div key={unitTag} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-r-4 border-[#0080FF] pr-3">
                  <div className="flex items-center gap-2.5">
                    <h3 className="font-heading text-base font-black text-slate-900 dark:text-white">
                      {unitTag}
                    </h3>
                    <span className="rounded-lg bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {qs.length} سؤال
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-400">ترتيب العرض</span>
                    <button
                      type="button"
                      disabled={groupIdx === 0}
                      onClick={() => reorderExamUnitTag(managingExam.id, unitTag, 'up')}
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={groupIdx === groupedByUnit.length - 1}
                      onClick={() => reorderExamUnitTag(managingExam.id, unitTag, 'down')}
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {qs.map((q) => {
                  runningNumber += 1;
                  const key = getAdminQuestionKey(q.id);
                  return (
                    <div key={q.id} className="app-card rounded-2xl p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={selectedQIds.includes(q.id)}
                            onChange={(e) =>
                              setSelectedQIds((prev) =>
                                e.target.checked
                                  ? [...prev, q.id]
                                  : prev.filter((id) => id !== q.id)
                              )
                            }
                          />
                          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-50 font-mono text-xs font-black text-[#0080FF] dark:bg-blue-950/60 dark:text-blue-300">
                            {runningNumber}
                          </span>
                          <span className="rounded-lg bg-[#0E335D] px-2.5 py-0.5 text-[11px] font-extrabold text-white dark:bg-[#0080FF]">
                            {QUESTION_TYPE_LABELS[q.questionType]}
                          </span>
                          <span className="rounded-lg bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            {q.rawPoints} نقطة
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => archiveQuestion(q.id)}
                          title="أرشفة السؤال (بدون حذف)"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <p className="mt-3 font-heading text-sm font-extrabold text-slate-900 dark:text-white">
                        {q.prompt}
                      </p>

                      {q.options && (
                        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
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
                                    ? 'border-emerald-300 bg-emerald-50/80 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200'
                                    : 'border-slate-200 bg-slate-50/70 text-slate-700 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300'
                                }`}
                              >
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`flex h-6 w-6 items-center justify-center rounded-full font-mono text-[11px] font-black ${
                                      isRight
                                        ? 'bg-emerald-500 text-white'
                                        : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                    }`}
                                  >
                                    {OPTION_LETTERS[idx] ?? idx + 1}
                                  </span>
                                  <span>{opt.text}</span>
                                </div>
                                {isRight && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {q.questionType === 'true_false' && key && (
                        <div className="mt-2 text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                          الإجابة الصحيحة: {key.correctAnswer ? 'صح ✓' : 'خطأ ✗'}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}

        {/* Modal: Add Single Question */}
        {addQModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
            <form
              onSubmit={handleAddSingleQuestion}
              className="app-card max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-3xl p-6"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                <h3 className="font-heading text-lg font-black">إضافة سؤال جديد</h3>
                <button
                  type="button"
                  onClick={() => setAddQModalOpen(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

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
                  <label className="mb-1 block text-xs font-bold text-slate-500">التصنيف / الوحدة</label>
                  <input
                    type="text"
                    value={qUnitTag}
                    onChange={(e) => setQUnitTag(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-500">الدرجة الخام</label>
                  <input
                    type="number"
                    min={1}
                    value={qPoints}
                    onChange={(e) => setQPoints(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-500">نص السؤال *</label>
                <textarea
                  required
                  rows={2}
                  value={qPrompt}
                  onChange={(e) => setQPrompt(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm font-bold dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              {(qType === 'single_choice' || qType === 'multiple_choice' || qType === 'matching') && (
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

              {qType === 'single_choice' && (
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-500">الإجابة الصحيحة</label>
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

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddQModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold dark:border-slate-700"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#0080FF] px-5 py-2 text-xs font-extrabold text-white hover:bg-[#0861C5]"
                >
                  حفظ السؤال
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Modal: AI Question Extractor ("استخراج الأسئلة بالـ AI") */}
        {extractModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
            <div className="app-card max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-3xl p-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-[#0080FF]" />
                  <h3 className="font-heading text-lg font-black">استخراج الأسئلة بالـ AI ومعاينتها</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setExtractModalOpen(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <p className="text-xs leading-relaxed text-slate-500">
                الصق نص الأسئلة (من ملف PDF أو Word أو JSON) ليتم تحليلها واستخراجها تلقائياً مع
                المعاينة قبل الإضافة للاختبار.
              </p>

              <input
                type="text"
                value={extractUnitTag}
                onChange={(e) => setExtractUnitTag(e.target.value)}
                placeholder="اسم التصنيف / الوحدة (مثال: Revision 2026)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold dark:border-slate-700 dark:bg-slate-900"
              />

              <textarea
                rows={6}
                value={extractText}
                onChange={(e) => setExtractText(e.target.value)}
                placeholder={'1. What is polymorphism in OOP?\nA) Single inheritance\nB) Many forms of a method\nAnswer: B\nExplanation: Polymorphism allows objects to take many forms.'}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
              />

              {extractMsg && (
                <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-600">
                  {extractMsg}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleParseAiExtract}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E335D] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#0080FF]"
                >
                  <Sparkles className="h-4 w-4" />
                  تحليل ومعاينة الأسئلة
                </button>

                {extractPreview.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      importQuestionsBulk(managingExam.id, extractPreview);
                      setExtractModalOpen(false);
                      setExtractText('');
                      setExtractPreview([]);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#10B981] px-5 py-2 text-xs font-extrabold text-white hover:bg-[#059669]"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    اعتماد واستيراد ({extractPreview.length} سؤال)
                  </button>
                )}
              </div>

              {extractPreview.length > 0 && (
                <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="text-xs font-extrabold text-emerald-600">
                    معاينة ({extractPreview.length} سؤال جاهز للاستيراد):
                  </div>
                  {extractPreview.map((item, i) => (
                    <div
                      key={i}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-900"
                    >
                      <div className="font-bold">
                        {i + 1}. {item.question.prompt}
                      </div>
                      <div className="mt-1 text-[11px] text-emerald-600">
                        الإجابة الصحيحة: {String(item.key.correctAnswer)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
        {examModalNode}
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
                      <div className="absolute left-0 z-20 mt-1 w-48 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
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

              <button
                type="button"
                onClick={() => setManagingExamId(exam.id)}
                className="touch-target mt-5 flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 py-2.5 text-xs font-extrabold text-slate-800 transition hover:border-[#0080FF] hover:bg-[#0080FF] hover:text-white dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:border-[#0080FF] dark:hover:bg-[#0080FF]"
              >
                <ListChecks className="h-4 w-4" />
                إدارة الأسئلة
              </button>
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

      {/* Platform Announcement / Alert Publisher Modal */}
      {announcementOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="app-card max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-3xl p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h3 className="font-heading text-base font-black text-slate-900 dark:text-white">
                  نشر إعلان أو تنبيه عام للمنصة
                </h3>
                <p className="text-xs text-slate-500">
                  يظهر للطلاب والزوار والأدمن ويتغير تصميمه حسب نوع التنبيه
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAnnouncementOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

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

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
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
        </div>
      )}
    </div>
  );
};
