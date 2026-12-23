import React, { useMemo, useState } from 'react';
import {
  Activity,
  Archive,
  BarChart3,
  BookPlus,
  CheckCircle2,
  FileUp,
  PenLine,
  ShieldAlert,
  StopCircle,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ACADEMIC_YEARS } from '../data/seedData';
import type { QuestionKey, QuestionType, StudentQuestion } from '../types/domain';

type AdminTab = 'content' | 'grading' | 'active' | 'users' | 'analytics';

export const AdminPage: React.FC = () => {
  const {
    currentUser,
    users,
    folders,
    exams,
    attempts,
    revisions,
    auditLogs,
    getQuestionsForExam,
    getAdminQuestionKey,
    createFolder,
    addFolderResource,
    createExam,
    addQuestionWithKey,
    archiveQuestion,
    importQuestionsBulk,
    gradeEssayAnswer,
    terminateAttempt,
    updateAcademicYear,
    updateUserRole,
  } = useApp();

  const [tab, setTab] = useState<AdminTab>('grading');

  // Folder form
  const [fldTitle, setFldTitle] = useState('');
  const [fldCode, setFldCode] = useState('');
  const [fldYear, setFldYear] = useState(2);

  // Resource form
  const [resFolderId, setResFolderId] = useState(folders[0]?.id ?? '');
  const [resType, setResType] = useState<'pdf' | 'video' | 'image' | 'link'>('pdf');
  const [resTitle, setResTitle] = useState('');
  const [resUrl, setResUrl] = useState('');

  // Exam form
  const [exFolderId, setExFolderId] = useState(folders[0]?.id ?? '');
  const [exTitle, setExTitle] = useState('');
  const [exDuration, setExDuration] = useState<string>('30');
  const [exTotalPoints, setExTotalPoints] = useState<string>('10');
  const [exEqualWeight, setExEqualWeight] = useState(true);
  const [exMaxAttempts, setExMaxAttempts] = useState<string>('1');

  // Question & Import state
  const [selectedExamId, setSelectedExamId] = useState(exams[0]?.id ?? '');
  const [qType, setQType] = useState<QuestionType>('single_choice');
  const [qPrompt, setQPrompt] = useState('');
  const [qRawPoints, setQRawPoints] = useState('2');
  const [qCorrectText, setQCorrectText] = useState('a');
  const [qOptA, setQOptA] = useState('');
  const [qOptB, setQOptB] = useState('');
  const [importJson, setImportJson] = useState('');
  const [importPreview, setImportPreview] = useState<
    Array<{
      question: Omit<StudentQuestion, 'id' | 'examId' | 'sortOrder'>;
      key: Omit<QuestionKey, 'questionId'>;
    }>
  >([]);
  const [importMsg, setImportMsg] = useState<string | null>(null);

  // Essay Grading inputs
  const [gradeInputs, setGradeInputs] = useState<
    Record<string, { score: string; feedback: string; reason: string }>
  >({});

  // Strict RBAC guard
  if (currentUser?.role !== 'admin') {
    return (
      <div className="app-card mx-auto max-w-lg rounded-3xl p-10 text-center">
        <ShieldAlert className="mx-auto h-12 w-12 text-rose-500" />
        <h1 className="mt-3 font-heading text-xl font-bold">غير مصرّح لك بالدخول</h1>
        <p className="mt-1 text-sm text-slate-500">
          هذه الصفحة متاحة لحسابات الأدمن فقط (المسجّلة في جدول `user_roles`).
        </p>
      </div>
    );
  }

  const activeAttempts = attempts.filter((a) => a.status === 'in_progress');

  const essayItems = useMemo(() => {
    const items: Array<{
      attemptId: string;
      studentName: string;
      examTitle: string;
      question: StudentQuestion;
      answerText: string;
      attachment?: string;
      currentScore: number | null;
      needsGrading: boolean;
    }> = [];

    for (const att of attempts) {
      if (att.status === 'in_progress') continue;
      const exam = exams.find((e) => e.id === att.examId);
      const student = users.find((u) => u.userId === att.userId);
      const qs = getQuestionsForExam(att.examId);
      for (const q of qs) {
        if (q.questionType !== 'essay') continue;
        const ans = att.answers[q.id];
        items.push({
          attemptId: att.id,
          studentName: student?.fullName ?? att.userId,
          examTitle: exam?.title ?? att.examId,
          question: q,
          answerText: ans?.payload.type === 'essay' ? ans.payload.text : '—',
          attachment: ans?.payload.type === 'essay' ? ans.payload.attachmentDataUrl : undefined,
          currentScore: ans?.manualRawScore ?? null,
          needsGrading: ans?.manualRawScore === undefined || ans?.manualRawScore === null,
        });
      }
    }
    return items;
  }, [attempts, exams, users, getQuestionsForExam]);

  const handleParseImport = () => {
    try {
      const parsed = JSON.parse(importJson) as Array<{
        prompt: string;
        questionType?: QuestionType;
        rawPoints?: number;
        options?: { id: string; text: string }[];
        correctAnswer: QuestionKey['correctAnswer'];
        explanation?: string;
      }>;
      if (!Array.isArray(parsed)) throw new Error('يجب أن يكون JSON عبارة عن مصفوفة.');
      const mapped = parsed.map((item) => ({
        question: {
          questionType: item.questionType ?? 'single_choice',
          prompt: item.prompt,
          options: item.options,
          rawPoints: Number(item.rawPoints ?? 2),
        },
        key: {
          correctAnswer: item.correctAnswer,
          explanation: item.explanation,
        },
      }));
      setImportPreview(mapped);
      setImportMsg(`تمت قراءة ${mapped.length} أسئلة للمعاينة. اضغط "تأكيد الاستيراد" لإضافتها.`);
    } catch (err) {
      setImportMsg(`خطأ في صيغة JSON: ${(err as Error).message}`);
      setImportPreview([]);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-extrabold text-slate-900 dark:text-white">
          لوحة تحكم الأدمن (المدرّس)
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          إدارة المواد، الامتحانات، الاستيراد، تصحيح المقالي، المحاولات الجارية، الصلاحيات، وسجل
          المتابعة (SOC).
        </p>
      </div>

      {/* Admin Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'grading', label: `تصحيح المقالي (${essayItems.filter((x) => x.needsGrading).length})`, icon: PenLine },
          { id: 'content', label: 'المواد والامتحانات والاستيراد', icon: BookPlus },
          { id: 'active', label: `المحاولات الجارية (${activeAttempts.length})`, icon: Activity },
          { id: 'users', label: 'المستخدمون والصلاحيات', icon: Users },
          { id: 'analytics', label: 'التحليل وسجل SOC', icon: BarChart3 },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as AdminTab)}
              className={`touch-target inline-flex items-center gap-2 rounded-2xl px-4 py-2 text-xs font-bold transition sm:text-sm ${
                tab === t.id
                  ? 'bg-[#1565C0] text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Essay Grading & Revisions */}
      {tab === 'grading' && (
        <div className="space-y-5">
          {essayItems.length === 0 ? (
            <div className="app-card rounded-3xl p-8 text-center text-sm text-slate-500">
              لا توجد إجابات مقالية مسلّمة حالياً.
            </div>
          ) : (
            essayItems.map((item) => {
              const keyId = `${item.attemptId}_${item.question.id}`;
              const input = gradeInputs[keyId] ?? {
                score: item.currentScore !== null ? String(item.currentScore) : '',
                feedback: '',
                reason: '',
              };
              const qKey = getAdminQuestionKey(item.question.id);

              return (
                <div key={keyId} className="app-card rounded-3xl p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-heading text-base font-bold">{item.studentName}</span>
                      <span className="mx-2 text-slate-400">•</span>
                      <span className="text-xs font-semibold text-blue-600">{item.examTitle}</span>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold ${
                        item.needsGrading
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {item.needsGrading
                        ? 'بانتظار التصحيح'
                        : `تم التصحيح (${item.currentScore}/${item.question.rawPoints})`}
                    </span>
                  </div>

                  <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                    {item.question.prompt}
                  </p>
                  {qKey?.gradingInstructions && (
                    <p className="mt-1 text-xs text-slate-500">
                      إرشادات التصحيح: {qKey.gradingInstructions}
                    </p>
                  )}

                  <div className="mt-3 rounded-2xl bg-slate-50 p-4 text-sm dark:bg-slate-800/60">
                    {item.answerText}
                    {item.attachment && (
                      <img
                        src={item.attachment}
                        alt="مرفق الطالب"
                        className="mt-3 max-h-48 rounded-xl object-contain"
                      />
                    )}
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={item.question.rawPoints}
                      placeholder={`الدرجة من ${item.question.rawPoints}`}
                      value={input.score}
                      onChange={(e) =>
                        setGradeInputs((p) => ({
                          ...p,
                          [keyId]: { ...input, score: e.target.value },
                        }))
                      }
                      className="touch-target rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                    />
                    <input
                      type="text"
                      placeholder="ملاحظة للطالب"
                      value={input.feedback}
                      onChange={(e) =>
                        setGradeInputs((p) => ({
                          ...p,
                          [keyId]: { ...input, feedback: e.target.value },
                        }))
                      }
                      className="touch-target rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                    />
                    <input
                      type="text"
                      placeholder="سبب التعديل (للتدقيق)"
                      value={input.reason}
                      onChange={(e) =>
                        setGradeInputs((p) => ({
                          ...p,
                          [keyId]: { ...input, reason: e.target.value },
                        }))
                      }
                      className="touch-target rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const num = Number(input.score);
                        if (Number.isNaN(num)) return;
                        gradeEssayAnswer(
                          item.attemptId,
                          item.question.id,
                          num,
                          input.feedback,
                          input.reason
                        );
                      }}
                      className="touch-target inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1F8A4C] px-4 py-2 text-sm font-bold text-white hover:bg-[#19743F]"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      حفظ الدرجة
                    </button>
                  </div>
                </div>
              );
            })
          )}

          {revisions.length > 0 && (
            <div className="app-card rounded-3xl p-5">
              <h3 className="font-heading text-sm font-bold">سجل إعادة التصحيح (Grade Revisions)</h3>
              <div className="mt-3 space-y-2 text-xs">
                {revisions.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap justify-between rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/60"
                  >
                    <span>
                      {r.changedByName}: {r.oldScore ?? 'جديد'} ← <strong>{r.newScore}</strong> ({r.reason})
                    </span>
                    <span className="text-slate-400">
                      {new Date(r.createdAt).toLocaleString('ar-EG')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Folders, Resources, Exams, Questions & Bulk Import */}
      {tab === 'content' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Create Folder */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!fldTitle.trim()) return;
              createFolder({
                title: fldTitle.trim(),
                code: fldCode.trim() || 'NEW101',
                academicYearId: fldYear,
                description: 'مادة دراسية مضافة من لوحة الأدمن.',
                icon: 'book',
              });
              setFldTitle('');
              setFldCode('');
            }}
            className="app-card space-y-3 rounded-3xl p-5"
          >
            <h3 className="font-heading text-base font-bold">إنشاء مجلد مادة جديد</h3>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                placeholder="اسم المادة"
                value={fldTitle}
                onChange={(e) => setFldTitle(e.target.value)}
                className="touch-target rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
              <input
                type="text"
                placeholder="الكود (مثل CS301)"
                value={fldCode}
                onChange={(e) => setFldCode(e.target.value)}
                className="touch-target rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div className="flex gap-2">
              <select
                value={fldYear}
                onChange={(e) => setFldYear(Number(e.target.value))}
                className="touch-target flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              >
                {ACADEMIC_YEARS.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.nameAr}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="touch-target rounded-xl bg-[#1565C0] px-5 py-2 text-xs font-bold text-white"
              >
                إضافة المادة
              </button>
            </div>
          </form>

          {/* Add Study Resource */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!resTitle.trim() || !resUrl.trim()) return;
              addFolderResource({
                folderId: resFolderId || folders[0]?.id,
                resourceType: resType,
                title: resTitle.trim(),
                url: resUrl.trim(),
              });
              setResTitle('');
              setResUrl('');
            }}
            className="app-card space-y-3 rounded-3xl p-5"
          >
            <h3 className="font-heading text-base font-bold">إضافة مورد (PDF / فيديو / رابط)</h3>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={resFolderId}
                onChange={(e) => setResFolderId(e.target.value)}
                className="touch-target rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              >
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.title}
                  </option>
                ))}
              </select>
              <select
                value={resType}
                onChange={(e) => setResType(e.target.value as typeof resType)}
                className="touch-target rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="pdf">ملف PDF</option>
                <option value="video">فيديو YouTube غير مدرج</option>
                <option value="image">صورة</option>
                <option value="link">رابط خارجي</option>
              </select>
            </div>
            <input
              type="text"
              required
              placeholder="عنوان المورد"
              value={resTitle}
              onChange={(e) => setResTitle(e.target.value)}
              className="touch-target w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
            <div className="flex gap-2">
              <input
                type="url"
                required
                placeholder="https://..."
                value={resUrl}
                onChange={(e) => setResUrl(e.target.value)}
                className="touch-target flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
              <button
                type="submit"
                className="touch-target rounded-xl bg-[#1565C0] px-5 py-2 text-xs font-bold text-white"
              >
                إضافة
              </button>
            </div>
          </form>

          {/* Create Exam */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!exTitle.trim()) return;
              const newId = createExam({
                folderId: exFolderId || folders[0]?.id,
                title: exTitle.trim(),
                description: 'اختبار مضاف من لوحة الأدمن.',
                durationMinutes: exDuration.trim() ? Number(exDuration) : null,
                totalPoints: Number(exTotalPoints) || 10,
                equalWeight: exEqualWeight,
                maxAttempts: Number(exMaxAttempts) || 1,
                reviewPolicy: 'after_submit',
                isPublished: true,
              });
              setSelectedExamId(newId);
              setExTitle('');
            }}
            className="app-card space-y-3 rounded-3xl p-5"
          >
            <h3 className="font-heading text-base font-bold">إنشاء اختبار جديد</h3>
            <select
              value={exFolderId}
              onChange={(e) => setExFolderId(e.target.value)}
              className="touch-target w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            >
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.title}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              placeholder="عنوان الاختبار"
              value={exTitle}
              onChange={(e) => setExTitle(e.target.value)}
              className="touch-target w-full rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                placeholder="المدة بالدقائق (فارغ = مفتوح)"
                value={exDuration}
                onChange={(e) => setExDuration(e.target.value)}
                className="touch-target rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <input
                type="number"
                placeholder="الدرجة الكلية"
                value={exTotalPoints}
                onChange={(e) => setExTotalPoints(e.target.value)}
                className="touch-target rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <input
                type="number"
                min={1}
                placeholder="عدد المحاولات"
                value={exMaxAttempts}
                onChange={(e) => setExMaxAttempts(e.target.value)}
                className="touch-target rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={exEqualWeight}
                  onChange={(e) => setExEqualWeight(e.target.checked)}
                />
                توزيع درجات متساوٍ (الافتراضي)
              </label>
              <button
                type="submit"
                className="touch-target rounded-xl bg-[#1F8A4C] px-5 py-2 text-xs font-bold text-white"
              >
                إنشاء ونشر
              </button>
            </div>
          </form>

          {/* Add Question & Bulk JSON Import with Preview */}
          <div className="app-card space-y-4 rounded-3xl p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-heading text-base font-bold">إضافة أو استيراد أسئلة</h3>
              <select
                value={selectedExamId}
                onChange={(e) => setSelectedExamId(e.target.value)}
                className="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              >
                {exams.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.title}
                  </option>
                ))}
              </select>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!qPrompt.trim() || !selectedExamId) return;
                const options =
                  qType === 'single_choice' || qType === 'multiple_choice'
                    ? [
                        { id: 'a', text: qOptA || 'الخيار الأول' },
                        { id: 'b', text: qOptB || 'الخيار الثاني' },
                      ]
                    : undefined;
                const correctAnswer: QuestionKey['correctAnswer'] =
                  qType === 'true_false'
                    ? qCorrectText.toLowerCase() === 'true'
                    : qType === 'multiple_choice'
                      ? qCorrectText.split(',').map((s) => s.trim())
                      : qType === 'essay'
                        ? null
                        : qCorrectText.trim();

                addQuestionWithKey(
                  {
                    examId: selectedExamId,
                    questionType: qType,
                    prompt: qPrompt.trim(),
                    options,
                    rawPoints: Number(qRawPoints) || 2,
                  },
                  { correctAnswer }
                );
                setQPrompt('');
                setQOptA('');
                setQOptB('');
              }}
              className="space-y-2"
            >
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={qType}
                  onChange={(e) => setQType(e.target.value as QuestionType)}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="single_choice">اختيار واحد</option>
                  <option value="multiple_choice">اختيارات متعددة</option>
                  <option value="true_false">صح وخطأ</option>
                  <option value="fill_blank">إكمال فراغ</option>
                  <option value="essay">مقالي</option>
                </select>
                <input
                  type="number"
                  value={qRawPoints}
                  onChange={(e) => setQRawPoints(e.target.value)}
                  placeholder="الدرجة الخام"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <input
                type="text"
                required
                placeholder="نص السؤال"
                value={qPrompt}
                onChange={(e) => setQPrompt(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              {(qType === 'single_choice' || qType === 'multiple_choice') && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="الخيار a"
                    value={qOptA}
                    onChange={(e) => setQOptA(e.target.value)}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <input
                    type="text"
                    placeholder="الخيار b"
                    value={qOptB}
                    onChange={(e) => setQOptB(e.target.value)}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                </div>
              )}
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="المفتاح الصحيح (a أو true أو نص)"
                  value={qCorrectText}
                  onChange={(e) => setQCorrectText(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-[#1565C0] px-4 py-2 text-xs font-bold text-white"
                >
                  إضافة سؤال
                </button>
              </div>
            </form>

            {/* Bulk Import with Preview */}
            <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="mb-1 flex items-center gap-1.5 text-xs font-bold">
                <FileUp className="h-4 w-4 text-blue-600" />
                استيراد أسئلة من JSON (بمعاينة قبل الحفظ)
              </div>
              <textarea
                rows={3}
                dir="ltr"
                value={importJson}
                onChange={(e) => setImportJson(e.target.value)}
                placeholder='[{"prompt":"2+2=?","questionType":"fill_blank","rawPoints":2,"correctAnswer":"4"}]'
                className="w-full rounded-xl border border-slate-200 p-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={handleParseImport}
                  className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  معاينة الاستيراد
                </button>
                {importPreview.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const count = importQuestionsBulk(selectedExamId, importPreview);
                      setImportMsg(`تم استيراد ${count} أسئلة بنجاح وإنشاء إصدار جديد للاختبار.`);
                      setImportPreview([]);
                      setImportJson('');
                    }}
                    className="rounded-xl bg-[#1F8A4C] px-3 py-1.5 text-xs font-bold text-white"
                  >
                    تأكيد استيراد ({importPreview.length})
                  </button>
                )}
              </div>
              {importMsg && <p className="mt-1.5 text-xs text-blue-600">{importMsg}</p>}
            </div>

            {/* Active Questions List with Archive (no delete) */}
            <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="mb-2 text-xs font-bold text-slate-500">
                الأسئلة الحالية في الاختبار (تُؤرشف ولا تُحذف):
              </div>
              <div className="max-h-40 space-y-1.5 overflow-y-auto">
                {getQuestionsForExam(selectedExamId).map((q) => (
                  <div
                    key={q.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-1.5 text-xs dark:bg-slate-800/60"
                  >
                    <span className="truncate">{q.prompt}</span>
                    <button
                      type="button"
                      onClick={() => archiveQuestion(q.id)}
                      className="inline-flex shrink-0 items-center gap-1 text-rose-600 hover:underline"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      أرشفة
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Active Attempts Monitor */}
      {tab === 'active' && (
        <div className="space-y-3">
          {activeAttempts.length === 0 ? (
            <div className="app-card rounded-3xl p-8 text-center text-sm text-slate-500">
              لا توجد محاولات جارية في هذه اللحظة.
            </div>
          ) : (
            activeAttempts.map((att) => {
              const student = users.find((u) => u.userId === att.userId);
              const exam = exams.find((e) => e.id === att.examId);
              return (
                <div
                  key={att.id}
                  className="app-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5"
                >
                  <div>
                    <div className="font-heading text-base font-bold">
                      {student?.fullName ?? att.userId} — {exam?.title}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      أجاب على {Object.keys(att.answers).length} من {att.questionOrder.length} •
                      آخر مزامنة: {new Date(att.lastSyncedAt).toLocaleTimeString('ar-EG')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => terminateAttempt(att.id)}
                    className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
                  >
                    <StopCircle className="h-4 w-4" />
                    إنهاء المحاولة الآن
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 4: Users & Roles */}
      {tab === 'users' && (
        <div className="app-card overflow-x-auto rounded-3xl p-5">
          <table className="w-full text-right text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-700">
                <th className="py-3">الاسم</th>
                <th className="py-3">البريد</th>
                <th className="py-3">الفرقة</th>
                <th className="py-3">الصلاحية (user_roles)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u) => (
                <tr key={u.userId}>
                  <td className="py-3 font-bold">{u.fullName}</td>
                  <td className="py-3 text-xs text-slate-500">{u.email}</td>
                  <td className="py-3">
                    <select
                      value={u.academicYearId ?? 2}
                      onChange={(e) => updateAcademicYear(u.userId, Number(e.target.value))}
                      className="rounded-lg border border-slate-200 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                    >
                      {ACADEMIC_YEARS.map((y) => (
                        <option key={y.id} value={y.id}>
                          {y.shortLabel}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-3">
                    <select
                      value={u.role}
                      onChange={(e) => updateUserRole(u.userId, e.target.value as 'student' | 'admin')}
                      className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
                    >
                      <option value="student">طالب</option>
                      <option value="admin">أدمن</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 5: Analytics & SOC Audit Log */}
      {tab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {exams.map((ex) => {
              const exAttempts = attempts.filter((a) => a.examId === ex.id && a.score !== null);
              const avg =
                exAttempts.length > 0
                  ? (
                      exAttempts.reduce((s, a) => s + (a.score ?? 0), 0) / exAttempts.length
                    ).toFixed(1)
                  : '—';
              return (
                <div key={ex.id} className="app-card rounded-2xl p-5">
                  <div className="font-heading text-sm font-bold">{ex.title}</div>
                  <div className="mt-2 flex items-baseline justify-between">
                    <span className="text-xs text-slate-500">عدد المحاولات: {exAttempts.length}</span>
                    <span className="font-heading text-xl font-extrabold text-[#1565C0]">
                      {avg} / {ex.totalPoints}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="app-card rounded-3xl p-6">
            <h3 className="font-heading text-base font-bold">سجل المتابعة والأمان (SOC Audit Log)</h3>
            <div className="mt-4 space-y-2">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-2.5 text-xs dark:bg-slate-800/60"
                >
                  <div>
                    <span className="ml-2 rounded-md bg-blue-100 px-2 py-0.5 font-mono text-[10px] font-bold text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                      {log.action}
                    </span>
                    <span className="font-semibold">{log.actorName}:</span> {log.summary}
                  </div>
                  <span className="text-slate-400">
                    {new Date(log.createdAt).toLocaleString('ar-EG')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
