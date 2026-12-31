import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  BookMarked,
  Check,
  Code2,
  Copy,
  ExternalLink,
  FileUp,
  Globe,
  Lightbulb,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { ModalLayer } from '../ModalLayer';
import {
  parseStudyGuideJson,
  STUDY_GUIDE_EXTERNAL_LLM_PROMPT,
  studyGuideService,
} from '../../services/studyGuideService';
import { parseMarkdownTable, tableToMarkdown } from '../../lib/studyGuideFormat';
import type {
  ChapterStudyGuide,
  Exam,
  StudyDefinitionItem,
  StudyKeyPoint,
  StudyKeyPointKind,
} from '../../types/domain';

interface AdminStudyGuideModalProps {
  exam: Exam;
  existingGuide: ChapterStudyGuide | null;
  onClose: () => void;
  onSave: (
    guide: ChapterStudyGuide
  ) => Promise<{ ok: true; guide: ChapterStudyGuide } | { ok: false; error: string }>;
  onDelete: (examId: string) => Promise<{ ok: true } | { ok: false; error: string }>;
}

function makeItemId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const AdminStudyGuideModal: React.FC<AdminStudyGuideModalProps> = ({
  exam,
  existingGuide,
  onClose,
  onSave,
  onDelete,
}) => {
  const [title, setTitle] = useState(existingGuide?.title ?? `ملخص وتعريفات: ${exam.title}`);
  const [subtitle, setSubtitle] = useState(existingGuide?.subtitle ?? '');
  const [overview, setOverview] = useState(existingGuide?.overview ?? '');
  const [definitions, setDefinitions] = useState<StudyDefinitionItem[]>(
    existingGuide?.definitions ?? []
  );
  const [keyPoints, setKeyPoints] = useState<StudyKeyPoint[]>(
    existingGuide?.keyPoints ?? []
  );
  const [isPublished, setIsPublished] = useState(existingGuide?.isPublished ?? true);
  const [allowGuest, setAllowGuest] = useState(
    existingGuide?.allowGuest ?? Boolean(exam.allowGuest)
  );

  // Assistant Panels
  const [toolPanel, setToolPanel] = useState<'none' | 'ai' | 'json'>('none');
  const [aiFile, setAiFile] = useState<File | null>(null);
  const [aiText, setAiText] = useState('');
  const [importMode, setImportMode] = useState<'append' | 'replace'>(
    existingGuide && existingGuide.definitions.length > 0 ? 'append' : 'replace'
  );
  const [aiLoading, setAiLoading] = useState(false);
  const [jsonInput, setJsonInput] = useState('');
  const [promptCopied, setPromptCopied] = useState(false);

  // Per-Definition AI Refine State
  const [refineOpenId, setRefineOpenId] = useState<string | null>(null);
  const [refineCustomInstruction, setRefineCustomInstruction] = useState('');
  const [refiningId, setRefiningId] = useState<string | null>(null);

  // Feedback & Save State
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [defFilter, setDefFilter] = useState('');

  const filteredDefinitions = useMemo(() => {
    const q = defFilter.trim().toLowerCase();
    if (!q) return definitions;
    return definitions.filter(
      (d) =>
        d.term.toLowerCase().includes(q) ||
        d.definition.toLowerCase().includes(q) ||
        (d.arabicNote ?? '').toLowerCase().includes(q) ||
        (d.tag ?? '').toLowerCase().includes(q)
    );
  }, [definitions, defFilter]);

  const applyImportedData = (data: {
    title?: string;
    subtitle?: string;
    overview?: string;
    definitions: StudyDefinitionItem[];
    keyPoints: StudyKeyPoint[];
  }) => {
    if (importMode === 'replace') {
      if (data.title) setTitle(data.title);
      if (data.subtitle) setSubtitle(data.subtitle);
      if (data.overview) setOverview(data.overview);
      setDefinitions(data.definitions);
      setKeyPoints(data.keyPoints);
    } else {
      if (!overview.trim() && data.overview) setOverview(data.overview);
      if (!subtitle.trim() && data.subtitle) setSubtitle(data.subtitle);
      setDefinitions((prev) => [...prev, ...data.definitions]);
      setKeyPoints((prev) => [...prev, ...data.keyPoints]);
    }
    setNotice(
      `تم استيراد ${data.definitions.length} تعريف و${data.keyPoints.length} نقطة مهمة بنجاح — راجعهم ثم اضغط «حفظ الملخص».`
    );
    setError(null);
  };

  const handleAiExtract = async () => {
    setError(null);
    setNotice(null);
    if (!aiFile && !aiText.trim()) {
      setError('ارفع ملف PDF أو صورة، أو الصق نص الشابتر أولاً.');
      return;
    }
    if (aiFile) {
      const isPdf = aiFile.type === 'application/pdf' || aiFile.name.toLowerCase().endsWith('.pdf');
      const maxSize = isPdf ? 10 * 1024 * 1024 : 5 * 1024 * 1024;
      if (aiFile.size > maxSize) {
        setError(isPdf ? 'الحد الأقصى لملف PDF هو 10 ميجابايت.' : 'الحد الأقصى للصورة هو 5 ميجابايت.');
        return;
      }
    }

    setAiLoading(true);
    const res = await studyGuideService.extractStudyGuideWithAi({
      file: aiFile,
      text: aiText,
      chapterTitle: exam.title,
    });
    setAiLoading(false);

    if (!res.ok) {
      setError(res.error);
      return;
    }
    applyImportedData(res.data);
    setAiFile(null);
    setAiText('');
    setToolPanel('none');
  };

  const handleJsonImport = () => {
    setError(null);
    setNotice(null);
    const parsed = parseStudyGuideJson(jsonInput);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    applyImportedData(parsed.data);
    setJsonInput('');
    setToolPanel('none');
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(STUDY_GUIDE_EXTERNAL_LLM_PROMPT);
      setPromptCopied(true);
      setTimeout(() => setPromptCopied(false), 2500);
    } catch {
      setError('تعذر النسخ التلقائي للحافظة.');
    }
  };

  const addDefinition = () => {
    const newItem: StudyDefinitionItem = {
      id: makeItemId('def'),
      term: '',
      definition: '',
      arabicNote: '',
      tag: '',
      example: '',
    };
    setDefinitions((prev) => [...prev, newItem]);
  };

  const updateDefinition = (id: string, patch: Partial<StudyDefinitionItem>) => {
    setDefinitions((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  const removeDefinition = (id: string) => {
    setDefinitions((prev) => prev.filter((d) => d.id !== id));
    if (refineOpenId === id) setRefineOpenId(null);
  };

  const moveDefinition = (id: string, dir: -1 | 1) => {
    setDefinitions((prev) => {
      const idx = prev.findIndex((d) => d.id === id);
      if (idx === -1) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const handleRefineDefinition = async (
    item: StudyDefinitionItem,
    mode: 'simplify' | 'arabic_hook' | 'academic' | 'custom'
  ) => {
    if (!item.term.trim() && !item.definition.trim()) {
      setError('اكتب المصطلح أو التعريف أولاً قبل تحسينه بالذكاء الاصطناعي.');
      return;
    }
    if (mode === 'custom' && !refineCustomInstruction.trim()) {
      setError('اكتب طلب التعديل الذي تريده من الذكاء الاصطناعي.');
      return;
    }
    setError(null);
    setNotice(null);
    setRefiningId(item.id);
    const res = await studyGuideService.refineDefinitionWithAi({
      term: item.term,
      definition: item.definition,
      arabicNote: item.arabicNote,
      example: item.example,
      tag: item.tag,
      mode,
      instruction: mode === 'custom' ? refineCustomInstruction.trim() : undefined,
      chapterTitle: exam.title,
    });
    setRefiningId(null);

    if (!res.ok) {
      setError(res.error);
      return;
    }

    updateDefinition(item.id, {
      term: res.item.term || item.term,
      definition: res.item.definition || item.definition,
      arabicNote: res.item.arabicNote ?? item.arabicNote,
      example: res.item.example ?? item.example,
      tag: res.item.tag ?? item.tag,
    });
    setRefineCustomInstruction('');
    setNotice(`تم تحديث تعريف «${res.item.term || item.term}» بالذكاء الاصطناعي — اضغط حفظ الملخص لتثبيته.`);
  };

  const addKeyPoint = (kind: StudyKeyPointKind = 'note') => {
    const template: StudyKeyPoint =
      kind === 'table'
        ? {
            id: makeItemId('kp'),
            title: '',
            kind: 'table',
            body: '| وجه المقارنة | العنصر الأول | العنصر الثاني |\n| --- | --- | --- |\n| الخاصية 1 | ... | ... |\n| الخاصية 2 | ... | ... |',
          }
        : kind === 'trap'
          ? {
              id: makeItemId('kp'),
              title: 'فخاخ الامتحان',
              kind: 'trap',
              body: '- ',
            }
          : { id: makeItemId('kp'), title: '', kind: 'note', body: '' };
    setKeyPoints((prev) => [...prev, template]);
  };

  const updateKeyPoint = (id: string, patch: Partial<StudyKeyPoint>) => {
    setKeyPoints((prev) => prev.map((k) => (k.id === id ? { ...k, ...patch } : k)));
  };

  const removeKeyPoint = (id: string) => {
    setKeyPoints((prev) => prev.filter((k) => k.id !== id));
  };

  const moveKeyPoint = (id: string, dir: -1 | 1) => {
    setKeyPoints((prev) => {
      const idx = prev.findIndex((k) => k.id === id);
      if (idx === -1) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const handleSave = async () => {
    setError(null);
    setNotice(null);

    const cleanedDefs = definitions
      .map((d) => ({
        id: d.id || makeItemId('def'),
        term: d.term.trim(),
        definition: d.definition.trim(),
        ...(d.arabicNote?.trim() ? { arabicNote: d.arabicNote.trim() } : {}),
        ...(d.tag?.trim() ? { tag: d.tag.trim() } : {}),
        ...(d.example?.trim() ? { example: d.example.trim() } : {}),
      }))
      .filter((d) => d.term || d.definition);

    const cleanedPoints = keyPoints
      .map((k): StudyKeyPoint => {
        const trimmedBody = k.body.trim();
        const parsedMd = trimmedBody ? parseMarkdownTable(trimmedBody) : null;
        const nextTable = parsedMd ? parsedMd.table : k.table;
        const nextBody = parsedMd
          ? [parsedMd.leadText, parsedMd.trailingText].filter(Boolean).join('\n')
          : trimmedBody;
        const nextKind: StudyKeyPointKind | undefined =
          k.kind ?? (nextTable ? 'table' : undefined);
        return {
          id: k.id || makeItemId('kp'),
          title: k.title.trim() || (nextKind === 'trap' ? 'فخاخ الامتحان' : 'نقطة مهمة'),
          body: nextBody,
          ...(nextKind ? { kind: nextKind } : {}),
          ...(nextTable ? { table: nextTable } : {}),
          ...(k.badge?.trim() ? { badge: k.badge.trim() } : {}),
        };
      })
      .filter((k) => k.body || k.table || (k.title && k.title !== 'نقطة مهمة'));

    if (!overview.trim() && cleanedDefs.length === 0 && cleanedPoints.length === 0) {
      setError('أضف تعريفاً واحداً على الأقل أو ملخصاً للشابتر قبل الحفظ.');
      return;
    }

    setSaving(true);
    const result = await onSave({
      examId: exam.id,
      title: title.trim() || `ملخص وتعريفات: ${exam.title}`,
      subtitle: subtitle.trim(),
      overview: overview.trim(),
      definitions: cleanedDefs,
      keyPoints: cleanedPoints,
      ...(existingGuide?.unitReviews?.length ? { unitReviews: existingGuide.unitReviews } : {}),
      isPublished,
      allowGuest,
      updatedAt: new Date().toISOString(),
    });
    setSaving(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    onClose();
  };

  const handleDelete = async () => {
    if (!existingGuide) return;
    if (!window.confirm(`هل أنت متأكد من حذف ملخص الامتحان «${exam.title}» بالكامل؟`)) {
      return;
    }
    setDeleting(true);
    setError(null);
    const res = await onDelete(exam.id);
    setDeleting(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onClose();
  };

  return (
    <ModalLayer
      onDismiss={onClose}
      className="z-50 flex items-center justify-center bg-slate-950/70 p-2 sm:p-4"
    >
      <div className="app-card flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl">
        {/* Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 px-5 py-4 dark:border-slate-800">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0B2D64] to-[#0080FF] text-white shadow-sm">
              <BookMarked className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate font-heading text-base font-black text-slate-900 sm:text-lg dark:text-white">
                ملخص وتعريفات الامتحان — {exam.title}
              </h3>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                صفحة داخلية خفيفة مع جداول مقارنات وتصدير PDF منظم ووضع تسميع وتعديل بالـ AI
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {existingGuide && (
              <Link
                to={`/exam/${exam.id}/summary`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-extrabold text-[#0080FF] transition hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900 dark:text-sky-400 dark:hover:bg-slate-800"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                معاينة صفحة الطالب
              </Link>
            )}
            <button
              type="button"
              aria-label="إغلاق"
              onClick={onClose}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div
          data-scroll-lock-allow
          className="modal-scroll flex-1 space-y-5 overflow-y-auto px-5 py-4"
        >
          {/* Feedback Banners */}
          {notice && (
            <div className="flex items-start justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200">
              <span>{notice}</span>
              <button type="button" onClick={() => setNotice(null)} className="shrink-0 opacity-70 hover:opacity-100">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {error && (
            <div className="flex items-start justify-between gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
              <span>{error}</span>
              <button type="button" onClick={() => setError(null)} className="shrink-0 opacity-70 hover:opacity-100">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Quick Import / AI Extraction Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-200/80 bg-indigo-50/70 p-3.5 dark:border-indigo-500/30 dark:bg-indigo-950/25">
            <div className="text-xs font-extrabold text-indigo-950 dark:text-indigo-200">
              تقدر تبني الملخص يدوياً، أو تخلي الـ AI يستخرج التعريفات من PDF / نص، أو تلصق JSON جاهز:
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setToolPanel((p) => (p === 'ai' ? 'none' : 'ai'))}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                  toolPanel === 'ai'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-white text-indigo-700 shadow-xs hover:bg-indigo-100 dark:bg-slate-900 dark:text-indigo-300 dark:hover:bg-slate-800'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                استخراج بالـ AI (PDF / نص)
              </button>
              <button
                type="button"
                onClick={() => setToolPanel((p) => (p === 'json' ? 'none' : 'json'))}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                  toolPanel === 'json'
                    ? 'bg-[#0080FF] text-white shadow-sm'
                    : 'bg-white text-slate-700 shadow-xs hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                استيراد JSON / برومبت
              </button>
            </div>
          </div>

          {/* Panel: AI Study Guide Extractor */}
          {toolPanel === 'ai' && (
            <div className="space-y-3 rounded-2xl border border-indigo-200 bg-white p-4 shadow-xs dark:border-indigo-500/35 dark:bg-[#0F192D]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="inline-flex items-center gap-1.5 font-heading text-sm font-black text-indigo-900 dark:text-indigo-200">
                  <Sparkles className="h-4 w-4 text-indigo-500" />
                  استخراج ملخص وتعريفات الشابتر بالذكاء الاصطناعي
                </h4>
                <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-[11px] font-extrabold dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => setImportMode('append')}
                    className={`rounded-md px-2.5 py-1 transition ${
                      importMode === 'append'
                        ? 'bg-[#0080FF] text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    إضافة على الموجود
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportMode('replace')}
                    className={`rounded-md px-2.5 py-1 transition ${
                      importMode === 'replace'
                        ? 'bg-rose-600 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    استبدال الكل
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 text-center transition hover:border-indigo-400 hover:bg-indigo-50/40 dark:border-slate-700 dark:bg-slate-900/60">
                  <FileUp className="h-6 w-6 text-indigo-500" />
                  <span className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                    {aiFile ? aiFile.name : 'اختر ملف PDF أو صورة للشابتر (اختياري)'}
                  </span>
                  <span className="text-[10px] font-semibold text-slate-400">
                    PDF حتى 10MB أو صورة PNG/JPG/WebP حتى 5MB — لا يُخزَّن على R2
                  </span>
                  <input
                    type="file"
                    accept="application/pdf,image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      setAiFile(e.target.files?.[0] ?? null);
                      e.target.value = '';
                    }}
                  />
                </label>

                <textarea
                  rows={4}
                  value={aiText}
                  onChange={(e) => setAiText(e.target.value)}
                  placeholder="أو الصق نص السلايدات / الملخص / التعليمات الإضافية هنا..."
                  className="w-full rounded-2xl border border-slate-200 bg-white p-3 text-xs font-semibold outline-none focus:border-indigo-400 dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                {aiFile ? (
                  <button
                    type="button"
                    onClick={() => setAiFile(null)}
                    className="text-xs font-bold text-rose-600 hover:underline"
                  >
                    إزالة الملف المحدد
                  </button>
                ) : (
                  <span className="text-[11px] font-semibold text-slate-400">
                    الـ AI يبقي المصطلحات التقنية بالإنجليزي ويكتب شرح مبسط بالعربي لكل تعريف.
                  </span>
                )}
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => void handleAiExtract()}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
                >
                  {aiLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      جاري استخراج التعريفات...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      استخراج التعريفات الآن
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Panel: JSON Import & Copyable External Prompt */}
          {toolPanel === 'json' && (
            <div className="space-y-3 rounded-2xl border border-sky-200 bg-white p-4 shadow-xs dark:border-sky-500/35 dark:bg-[#0F192D]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="inline-flex items-center gap-1.5 font-heading text-sm font-black text-slate-900 dark:text-white">
                  <Code2 className="h-4 w-4 text-[#0080FF]" />
                  استيراد JSON جاهز
                </h4>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyPrompt()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-extrabold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    {promptCopied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                        تم نسخ البرومبت
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        نسخ برومبت جاهز لأي AI
                      </>
                    )}
                  </button>
                  <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-[11px] font-extrabold dark:bg-slate-900">
                    <button
                      type="button"
                      onClick={() => setImportMode('append')}
                      className={`rounded-md px-2.5 py-1 transition ${
                        importMode === 'append'
                          ? 'bg-[#0080FF] text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      إضافة
                    </button>
                    <button
                      type="button"
                      onClick={() => setImportMode('replace')}
                      className={`rounded-md px-2.5 py-1 transition ${
                        importMode === 'replace'
                          ? 'bg-rose-600 text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      استبدال
                    </button>
                  </div>
                </div>
              </div>

              <textarea
                dir="ltr"
                rows={5}
                value={jsonInput}
                onChange={(e) => setJsonInput(e.target.value)}
                placeholder='{"overview": "...", "definitions": [{"term": "OSI Model", "definition": "...", "arabicNote": "..."}], "keyPoints": []}'
                className="w-full rounded-2xl border border-slate-200 bg-slate-50/60 p-3 font-mono text-xs outline-none focus:border-[#0080FF] dark:border-slate-700 dark:bg-slate-900"
              />

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleJsonImport}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0080FF] px-5 py-2 text-xs font-extrabold text-white transition hover:bg-[#0861C5]"
                >
                  <Check className="h-3.5 w-3.5" />
                  استيراد JSON
                </button>
              </div>
            </div>
          )}

          {/* Basic Settings */}
          <div className="grid grid-cols-1 gap-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 sm:grid-cols-2 dark:border-slate-800 dark:bg-[#0E172A]">
            <div>
              <label className="mb-1 block text-xs font-extrabold text-slate-700 dark:text-slate-300">
                عنوان الملخص
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={`ملخص وتعريفات: ${exam.title}`}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold outline-none focus:border-[#0080FF] dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-extrabold text-slate-700 dark:text-slate-300">
                وصف مختصر تحت العنوان (اختياري)
              </label>
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="مثال: أهم تعريفات ومفاهيم الشابتر قبل الحل"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold outline-none focus:border-[#0080FF] dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-extrabold text-slate-700 dark:text-slate-300">
                ملخص عام للشابتر (Overview)
              </label>
              <textarea
                rows={3}
                value={overview}
                onChange={(e) => setOverview(e.target.value)}
                placeholder="نظرة سريعة عن فكرة الشابتر قبل الدخول في التعريفات..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold leading-relaxed outline-none focus:border-[#0080FF] dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-extrabold text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={isPublished}
                  onChange={(e) => setIsPublished(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#0080FF]"
                />
                <span>منشور للطلاب (إخفاء = مسودة للأدمن فقط)</span>
              </label>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-extrabold text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={allowGuest}
                  onChange={(e) => setAllowGuest(e.target.checked)}
                  className="h-4 w-4 rounded accent-emerald-600"
                />
                <Globe className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>متاح للزوار بدون تسجيل</span>
              </label>
            </div>
          </div>

          {/* Definitions Section */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h4 className="font-heading text-sm font-black text-slate-900 dark:text-white">
                  التعريفات والمصطلحات ({definitions.length})
                </h4>
                {definitions.length > 4 && (
                  <input
                    type="search"
                    value={defFilter}
                    onChange={(e) => setDefFilter(e.target.value)}
                    placeholder="فلترة التعريفات..."
                    className="w-44 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold outline-none focus:border-[#0080FF] dark:border-slate-700 dark:bg-slate-900"
                  />
                )}
              </div>
              <button
                type="button"
                onClick={addDefinition}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0080FF] px-3.5 py-2 text-xs font-extrabold text-white transition hover:bg-[#0861C5]"
              >
                <Plus className="h-3.5 w-3.5" />
                إضافة تعريف
              </button>
            </div>

            {definitions.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center dark:border-slate-700">
                <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  لا توجد تعريفات بعد — اضغط «إضافة تعريف» أو استخدم «استخراج بالـ AI» من الأعلى.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredDefinitions.map((item, visibleIdx) => {
                  const actualIdx = definitions.findIndex((d) => d.id === item.id);
                  const isRefining = refiningId === item.id;
                  const isRefineOpen = refineOpenId === item.id;

                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#111B2E]"
                    >
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-black text-[#0080FF] dark:text-sky-400">
                          #{actualIdx + 1}
                          {visibleIdx !== actualIdx && (
                            <span className="font-sans text-[10px] text-slate-400">(نتيجة بحث)</span>
                          )}
                        </span>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setRefineOpenId((prev) => (prev === item.id ? null : item.id));
                              setRefineCustomInstruction('');
                            }}
                            className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
                              isRefineOpen
                                ? 'border-indigo-500 bg-indigo-600 text-white'
                                : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-950/50 dark:text-indigo-300'
                            }`}
                          >
                            <Wand2 className="h-3 w-3" />
                            تحسين بالـ AI
                          </button>
                          <button
                            type="button"
                            title="تحريك لأعلى"
                            disabled={actualIdx <= 0}
                            onClick={() => moveDefinition(item.id, -1)}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="تحريك لأسفل"
                            disabled={actualIdx >= definitions.length - 1}
                            onClick={() => moveDefinition(item.id, 1)}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="حذف التعريف"
                            onClick={() => removeDefinition(item.id)}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Inline AI Definition Refiner Bar */}
                      {isRefineOpen && (
                        <div className="mb-3 space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 dark:border-indigo-500/35 dark:bg-indigo-950/30">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-extrabold text-indigo-900 dark:text-indigo-200">
                              أوامر سريعة بالـ AI:
                            </span>
                            {(
                              [
                                { mode: 'simplify', label: 'تبسيط للحفظ' },
                                { mode: 'arabic_hook', label: 'إضافة بصمجة بالعربي' },
                                { mode: 'academic', label: 'صياغة أكاديمية دقيقة' },
                              ] as const
                            ).map((btn) => (
                              <button
                                key={btn.mode}
                                type="button"
                                disabled={isRefining}
                                onClick={() => void handleRefineDefinition(item, btn.mode)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-extrabold text-indigo-700 shadow-2xs transition hover:bg-indigo-600 hover:text-white disabled:opacity-60 dark:bg-slate-900 dark:text-indigo-300"
                              >
                                {isRefining ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Sparkles className="h-3 w-3" />
                                )}
                                {btn.label}
                              </button>
                            ))}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={refineCustomInstruction}
                              onChange={(e) => setRefineCustomInstruction(e.target.value)}
                              placeholder="أو اكتب تعديل مخصص (مثلاً: اختصره في سطرين وضيف مثال عملي)..."
                              className="min-w-0 flex-1 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold outline-none focus:border-indigo-500 dark:border-indigo-500/40 dark:bg-slate-900"
                            />
                            <button
                              type="button"
                              disabled={isRefining}
                              onClick={() => void handleRefineDefinition(item, 'custom')}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-extrabold text-white transition hover:bg-indigo-700 disabled:opacity-60"
                            >
                              {isRefining ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Wand2 className="h-3.5 w-3.5" />
                              )}
                              تطبيق
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        <div className="sm:col-span-2">
                          <label className="mb-1 block text-[11px] font-extrabold text-slate-600 dark:text-slate-400">
                            المصطلح (Term)
                          </label>
                          <input
                            type="text"
                            dir="auto"
                            value={item.term}
                            onChange={(e) => updateDefinition(item.id, { term: e.target.value })}
                            placeholder="مثال: Encapsulation أو OSI Model"
                            className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-extrabold outline-none focus:border-[#0080FF] focus:bg-white dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-extrabold text-slate-600 dark:text-slate-400">
                            التصنيف (اختياري)
                          </label>
                          <input
                            type="text"
                            dir="auto"
                            value={item.tag ?? ''}
                            onChange={(e) => updateDefinition(item.id, { tag: e.target.value })}
                            placeholder="مثال: Protocols / Layer 3"
                            className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-bold outline-none focus:border-[#0080FF] focus:bg-white dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="mb-1 block text-[11px] font-extrabold text-slate-600 dark:text-slate-400">
                            التعريف الأساسي (Definition)
                          </label>
                          <textarea
                            rows={2}
                            dir="auto"
                            value={item.definition}
                            onChange={(e) => updateDefinition(item.id, { definition: e.target.value })}
                            placeholder="التعريف الدقيق والمختصر للامتحان..."
                            className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-semibold outline-none focus:border-[#0080FF] focus:bg-white dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="mb-1 block text-[11px] font-extrabold text-amber-700 dark:text-amber-300">
                            بصمجة / شرح مبسط بالعربي (اختياري)
                          </label>
                          <input
                            type="text"
                            value={item.arabicNote ?? ''}
                            onChange={(e) => updateDefinition(item.id, { arabicNote: e.target.value })}
                            placeholder="مثال: يعني تغليف الـ Data بـ Header في كل Layer..."
                            className="w-full rounded-xl border border-amber-200/80 bg-amber-50/40 px-3 py-2 text-xs font-semibold outline-none focus:border-amber-400 focus:bg-white dark:border-amber-700/40 dark:bg-amber-950/15"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-extrabold text-slate-600 dark:text-slate-400">
                            مثال (اختياري)
                          </label>
                          <input
                            type="text"
                            dir="auto"
                            value={item.example ?? ''}
                            onChange={(e) => updateDefinition(item.id, { example: e.target.value })}
                            placeholder="مثال: TCP, HTTP, Router"
                            className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-semibold outline-none focus:border-[#0080FF] focus:bg-white dark:border-slate-700 dark:bg-slate-900"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Key Points, Tables & Traps Section */}
          <div className="space-y-3 border-t border-slate-200/80 pt-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="inline-flex items-center gap-1.5 font-heading text-sm font-black text-slate-900 dark:text-white">
                <Lightbulb className="h-4 w-4 text-amber-500" />
                مقارنات وجداول وفخاخ الامتحان ({keyPoints.length})
              </h4>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => addKeyPoint('table')}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-extrabold text-[#0B3C7D] transition hover:bg-blue-100 dark:border-sky-700/60 dark:bg-sky-950/40 dark:text-sky-200"
                >
                  <Plus className="h-3.5 w-3.5" />
                  جدول مقارنة
                </button>
                <button
                  type="button"
                  onClick={() => addKeyPoint('trap')}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-orange-300 bg-orange-50 px-3 py-1.5 text-xs font-extrabold text-orange-800 transition hover:bg-orange-100 dark:border-orange-700/60 dark:bg-orange-950/40 dark:text-orange-200"
                >
                  <Plus className="h-3.5 w-3.5" />
                  فخ امتحان
                </button>
                <button
                  type="button"
                  onClick={() => addKeyPoint('note')}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-extrabold text-amber-800 transition hover:bg-amber-100 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  <Plus className="h-3.5 w-3.5" />
                  نقطة مهمة
                </button>
              </div>
            </div>

            {keyPoints.length > 0 && (
              <div className="space-y-2.5">
                {keyPoints.map((kp, idx) => {
                  const effectiveText = kp.table
                    ? [kp.body.trim(), tableToMarkdown(kp.table)].filter(Boolean).join('\n')
                    : kp.body;
                  return (
                    <div
                      key={kp.id}
                      className={`rounded-2xl border p-3.5 ${
                        kp.kind === 'trap'
                          ? 'border-orange-200 bg-orange-50/45 dark:border-orange-800/40 dark:bg-orange-950/15'
                          : kp.kind === 'table' || kp.table
                            ? 'border-blue-200 bg-blue-50/35 dark:border-sky-800/40 dark:bg-sky-950/15'
                            : 'border-amber-200/70 bg-amber-50/35 dark:border-amber-800/40 dark:bg-amber-950/15'
                      }`}
                    >
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <select
                          aria-label="نوع البند"
                          value={kp.kind ?? (kp.table ? 'table' : 'note')}
                          onChange={(e) =>
                            updateKeyPoint(kp.id, { kind: e.target.value as StudyKeyPointKind })
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-extrabold outline-none dark:border-slate-700 dark:bg-slate-900"
                        >
                          <option value="table">📊 جدول مقارنة</option>
                          <option value="note">💡 نقطة مهمة</option>
                          <option value="trap">⚠️ فخ امتحان</option>
                        </select>
                        <input
                          type="text"
                          dir="auto"
                          value={kp.title}
                          onChange={(e) => updateKeyPoint(kp.id, { title: e.target.value })}
                          placeholder="عنوان الجدول أو المقارنة (مثلاً: TCP vs UDP)"
                          className="min-w-[180px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-extrabold outline-none focus:border-[#0080FF] dark:border-slate-700 dark:bg-slate-900"
                        />
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx <= 0}
                            onClick={() => moveKeyPoint(kp.id, -1)}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx >= keyPoints.length - 1}
                            onClick={() => moveKeyPoint(kp.id, 1)}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeKeyPoint(kp.id)}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <textarea
                        rows={kp.table || kp.kind === 'table' ? 4 : 2}
                        dir="auto"
                        value={effectiveText}
                        onChange={(e) => updateKeyPoint(kp.id, { body: e.target.value, table: undefined })}
                        placeholder={
                          kp.kind === 'table'
                            ? 'اكتب جدول بصيغة | عمود 1 | عمود 2 | أو سطور بصيغة المفهوم: الشرح'
                            : 'تفاصيل النقطة أو سطور تبدأ بـ - ...'
                        }
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-semibold outline-none focus:border-[#0080FF] dark:border-slate-700 dark:bg-slate-900"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="modal-actions flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 bg-slate-50/80 px-5 py-3.5 dark:border-slate-800 dark:bg-[#0B1221]">
          <div>
            {existingGuide && (
              <button
                type="button"
                disabled={deleting || saving}
                onClick={() => void handleDelete()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-extrabold text-rose-600 transition hover:bg-rose-600 hover:text-white disabled:opacity-60 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deleting ? 'جاري الحذف...' : 'حذف الملخص'}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              إلغاء
            </button>
            <button
              type="button"
              disabled={saving || deleting}
              onClick={() => void handleSave()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0080FF] px-5 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#0861C5] disabled:opacity-60"
            >
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  جاري الحفظ...
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5" />
                  حفظ الملخص ({definitions.length} تعريف)
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </ModalLayer>
  );
};
