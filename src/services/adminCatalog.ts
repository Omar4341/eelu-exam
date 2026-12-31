import type { Exam, ExamVersion, Folder, QuestionKey, StudentQuestion } from '../types/domain';
import type { examService } from './examService';

export interface AdminCatalog {
  folders: Folder[];
  exams: Exam[];
  versions: ExamVersion[];
  questions: StudentQuestion[];
  questionKeys: Record<string, QuestionKey>;
}

type CatalogRemote = Pick<typeof examService,
  'createFolderRemote' | 'createExamRemote' | 'addQuestionsWithKeysRemote'> &
  Partial<Pick<typeof examService, 'updateQuestionWithKeyRemote'>>;
type NewQuestion = {
  question: Omit<StudentQuestion, 'id' | 'examId' | 'sortOrder'>;
  key: Omit<QuestionKey, 'questionId'>;
};
export type AdminSaveResult<T = unknown> = { ok: true; value: T } | { ok: false; error: string };

interface CatalogStore {
  read: () => AdminCatalog;
  adminId: () => string | null;
  session: () => number;
  nextId: () => string;
  remote: CatalogRemote | null;
  commit: (
    update: (prev: AdminCatalog) => Partial<AdminCatalog>,
    action: string, targetType: 'exam' | 'folder', targetId: string, summary: string
  ) => void;
}

const sessionError = 'تعذّر تأكيد الحفظ. راجع حساب الأدمن وأعد التحقق بخطوتين.';
const mfaError =
  'انتهت صلاحية جلسة التحقق بخطوتين (MFA) للأدمن. يرجى إعادة تأكيد التحقق بخطوتين ثم المحاولة مجدداً.';
const validationError =
  'تعذّر حفظ البيانات: راجع الحقول المطلوبة (مثل نص السؤال والإجابة الصحيحة والدرجة) ثم أعد المحاولة.';
const conflictError =
  'تم تعديل هذا الاختبار من جلسة أو جهاز آخر أثناء عملك. حدّث الصفحة للحصول على أحدث إصدار قبل الحفظ.';

function computeAutoTotalPoints(exam: Exam, activeQuestions: StudentQuestion[]): number {
  if (exam.equalWeight) return exam.totalPoints;
  const graded = activeQuestions.filter((q) => q.questionType !== 'coding');
  if (graded.length === 0) return 0;
  const sum = graded.reduce((acc, q) => acc + (Number.isFinite(q.rawPoints) ? q.rawPoints : 1), 0);
  return Math.max(0, Math.round(sum * 100) / 100);
}

export function createAdminCatalogActions(store: CatalogStore) {
  // Track pending exam creation IDs per payload signature so retrying after a dropped network reply
  // reuses the same (examId, versionId) and hits the server's idempotent path without creating duplicates.
  let pendingExamRetry: { key: string; examId: string; versionId: string } | null = null;

  // Publish rows and their success audit together, only after the server confirms the write.
  async function save<T, R extends { ok: boolean; conflict?: boolean; code?: string; error?: string }>(
    label: string,
    value: T,
    write: (remote: CatalogRemote, userId: string) => Promise<R>,
    onSaved: (remoteResult?: R) => void
  ): Promise<AdminSaveResult<T>> {
    const userId = store.adminId();
    if (!userId) return { ok: false, error: sessionError };
    let remoteResult: R | undefined;
    if (store.remote) {
      const session = store.session();
      const networkError =
        'تعذّر تأكيد ' + label + ' على الخادم. تأكد من الاتصال وصلاحية جلسة التحقق بخطوتين، وراجع ما تم حفظه قبل إعادة المحاولة.';
      try {
        remoteResult = await write(store.remote, userId);
        if (!remoteResult.ok) {
          if (remoteResult.conflict) return { ok: false, error: conflictError };
          const code = remoteResult.code ?? '';
          const rawMsg = remoteResult.error ?? '';
          if (code === '42501' || /verified administrator|mfa|aal2|forbidden/i.test(rawMsg)) {
            return { ok: false, error: mfaError };
          }
          if (code === '22023' || code === '22P02' || /invalid question|invalid exam|invalid input/i.test(rawMsg)) {
            return { ok: false, error: validationError };
          }
          return { ok: false, error: networkError };
        }
      } catch {
        return { ok: false, error: networkError };
      }
      if (store.session() !== session || store.adminId() !== userId) {
        return { ok: false, error: sessionError };
      }
    }
    onSaved(remoteResult);
    return { ok: true, value };
  }

  function createFolder(data: Omit<Folder, 'id'>) {
    const folder = { ...data, id: store.nextId() };
    return save('حفظ المجلد', folder.id,
      (remote, userId) => remote.createFolderRemote(folder, userId),
      () => store.commit(prev => ({ folders: [...prev.folders, folder] }),
        'FOLDER_CREATED', 'folder', folder.id, 'إنشاء مجلد مادة ' + folder.title));
  }

  async function createExam(data: Omit<Exam, 'id' | 'currentVersionId' | 'createdAt'>) {
    const sig = JSON.stringify([data.folderId, data.title.trim(), data.totalPoints, data.durationMinutes]);
    const retryIds = pendingExamRetry && pendingExamRetry.key === sig ? pendingExamRetry : null;
    const examId = retryIds?.examId ?? store.nextId();
    const versionId = retryIds?.versionId ?? store.nextId();
    pendingExamRetry = { key: sig, examId, versionId };

    const exam: Exam = {
      ...data, id: examId, currentVersionId: versionId, createdAt: new Date().toISOString(),
    };
    const version: ExamVersion = {
      id: exam.currentVersionId, examId: exam.id, versionNumber: 1, questionIds: [], createdAt: exam.createdAt,
    };
    const res = await save('حفظ الاختبار', exam.id,
      (remote, userId) => remote.createExamRemote(exam, version, userId),
      () => {
        pendingExamRetry = null;
        store.commit(prev => ({ exams: [exam, ...prev.exams], versions: [version, ...prev.versions] }),
          'EXAM_CREATED', 'exam', exam.id, 'إنشاء اختبار جديد ' + exam.title);
      });
    return res;
  }

  async function saveQuestions(examId: string, items: NewQuestion[], bulk: boolean): Promise<AdminSaveResult<number>> {
    if (!items.length) return { ok: false, error: 'لا توجد أسئلة جاهزة للاستيراد.' };
    const catalog = store.read();
    const targetExam = catalog.exams.find(exam => exam.id === examId);
    if (!targetExam) {
      return { ok: false, error: 'تعذّر العثور على الاختبار. راجع قائمة الاختبارات.' };
    }
    const baseVersionId = targetExam.currentVersionId;
    const existing = catalog.questions.filter(q => q.examId === examId && !q.archivedAt);
    const questions = items.map(({ question }, index) => ({
      ...question, id: store.nextId(), examId, sortOrder: existing.length + index + 1,
    }));
    const keys = items.map(({ key }, index) => ({ ...key, questionId: questions[index].id }));
    const versionNumber = catalog.versions.filter(v => v.examId === examId)
      .reduce((n, v) => Math.max(n, v.versionNumber), 0) + 1;
    const version: ExamVersion = {
      id: store.nextId(), examId, versionNumber,
      questionIds: [...existing, ...questions].map(q => q.id), createdAt: new Date().toISOString(),
    };
    const summary = bulk
      ? 'استيراد ' + questions.length + ' أسئلة للاختبار وإنشاء الإصدار ' + versionNumber
      : 'إضافة سؤال (' + questions[0].questionType + ') وإنشاء الإصدار رقم ' + versionNumber;
    return save(bulk ? 'استيراد الأسئلة' : 'حفظ السؤال', questions.length,
      (remote, userId) => remote.addQuestionsWithKeysRemote(questions, keys, version, userId, baseVersionId),
      (remoteResult) => {
        const firstSort = remoteResult?.firstSortOrder;
        const finalQuestions =
          typeof firstSort === 'number'
            ? questions.map((q, idx) => ({ ...q, sortOrder: firstSort + idx }))
            : questions;
        const finalVersion: ExamVersion = {
          ...version,
          versionNumber: remoteResult?.versionNumber ?? version.versionNumber,
          questionIds: remoteResult?.questionIds ?? version.questionIds,
        };
        store.commit(prev => {
          const nextQuestions = [...prev.questions, ...finalQuestions];
          const activeForExam = nextQuestions.filter(q => q.examId === examId && !q.archivedAt);
          return {
            questions: nextQuestions,
            questionKeys: { ...prev.questionKeys, ...Object.fromEntries(keys.map(k => [k.questionId, k])) },
            versions: [finalVersion, ...prev.versions],
            exams: prev.exams.map(e => {
              if (e.id !== examId) return e;
              const nextTotal =
                typeof remoteResult?.totalPoints === 'number'
                  ? remoteResult.totalPoints
                  : computeAutoTotalPoints(e, activeForExam);
              return { ...e, currentVersionId: finalVersion.id, totalPoints: nextTotal };
            }),
          };
        }, bulk ? 'QUESTIONS_IMPORTED' : 'QUESTION_ADDED', 'exam', examId, summary);
      });
  }

  async function updateQuestionWithKey(
    examId: string,
    questionId: string,
    patch: Omit<StudentQuestion, 'id' | 'examId' | 'sortOrder'>,
    keyPatch: Omit<QuestionKey, 'questionId'>
  ): Promise<AdminSaveResult<string>> {
    const catalog = store.read();
    const existing = catalog.questions.find(q => q.id === questionId && q.examId === examId && !q.archivedAt);
    if (!existing) {
      return { ok: false, error: 'تعذّر العثور على السؤال المطلوب تعديله.' };
    }
    const updatedQuestion: StudentQuestion = {
      ...existing,
      ...patch,
      id: existing.id,
      examId: existing.examId,
      sortOrder: existing.sortOrder,
      aiGradingEnabled: patch.questionType === 'essay' ? Boolean(patch.aiGradingEnabled) : false,
    };
    const updatedKey: QuestionKey = { ...keyPatch, questionId: existing.id };
    return save(
      'تعديل السؤال',
      existing.id,
      (remote, userId) =>
        remote.updateQuestionWithKeyRemote
          ? remote.updateQuestionWithKeyRemote(examId, updatedQuestion, updatedKey, userId)
          : Promise.resolve({ ok: true }),
      (remoteResult) => {
        store.commit(
          prev => {
            const nextQuestions = prev.questions.map(q =>
              q.id === questionId ? updatedQuestion : q
            );
            const activeForExam = nextQuestions.filter(q => q.examId === examId && !q.archivedAt);
            return {
              questions: nextQuestions,
              questionKeys: { ...prev.questionKeys, [questionId]: updatedKey },
              exams: prev.exams.map(e => {
                if (e.id !== examId) return e;
                const nextTotal =
                  typeof remoteResult?.totalPoints === 'number'
                    ? remoteResult.totalPoints
                    : computeAutoTotalPoints(e, activeForExam);
                return { ...e, totalPoints: nextTotal };
              }),
            };
          },
          'QUESTION_UPDATED',
          'exam',
          examId,
          'تعديل سؤال (' + updatedQuestion.questionType + ')'
        );
      }
    );
  }

  return {
    createFolder,
    createExam,
    addQuestionWithKey({ examId, ...question }: Omit<StudentQuestion, 'id' | 'sortOrder'>, key: NewQuestion['key']) {
      return saveQuestions(examId, [{ question, key }], false);
    },
    updateQuestionWithKey,
    importQuestionsBulk(examId: string, items: NewQuestion[]) {
      return saveQuestions(examId, items, true);
    },
  };
}

export type AdminCatalogActions = ReturnType<typeof createAdminCatalogActions>;
