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
  'createFolderRemote' | 'createExamRemote' | 'addQuestionsWithKeysRemote'>;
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

export function createAdminCatalogActions(store: CatalogStore) {
  // Publish rows and their success audit together, only after the server confirms the write.
  async function save<T>(
    label: string,
    value: T,
    write: (remote: CatalogRemote, userId: string) => Promise<{ ok: boolean }>,
    onSaved: () => void
  ): Promise<AdminSaveResult<T>> {
    const userId = store.adminId();
    if (!userId) return { ok: false, error: sessionError };
    if (store.remote) {
      const session = store.session();
      const error = 'تعذّر تأكيد ' + label + ' على الخادم. تأكد من الاتصال وصلاحية جلسة التحقق بخطوتين، وراجع ما تم حفظه قبل إعادة المحاولة.';
      try {
        const result = await write(store.remote, userId);
        if (!result.ok) return { ok: false, error };
      } catch {
        return { ok: false, error };
      }
      if (store.session() !== session || store.adminId() !== userId) {
        return { ok: false, error: sessionError };
      }
    }
    onSaved();
    return { ok: true, value };
  }

  function createFolder(data: Omit<Folder, 'id'>) {
    const folder = { ...data, id: store.nextId() };
    return save('حفظ المجلد', folder.id,
      (remote, userId) => remote.createFolderRemote(folder, userId),
      () => store.commit(prev => ({ folders: [...prev.folders, folder] }),
        'FOLDER_CREATED', 'folder', folder.id, 'إنشاء مجلد مادة ' + folder.title));
  }

  function createExam(data: Omit<Exam, 'id' | 'currentVersionId' | 'createdAt'>) {
    const exam: Exam = {
      ...data, id: store.nextId(), currentVersionId: store.nextId(), createdAt: new Date().toISOString(),
    };
    const version: ExamVersion = {
      id: exam.currentVersionId, examId: exam.id, versionNumber: 1, questionIds: [], createdAt: exam.createdAt,
    };
    return save('حفظ الاختبار', exam.id,
      (remote, userId) => remote.createExamRemote(exam, version, userId),
      () => store.commit(prev => ({ exams: [exam, ...prev.exams], versions: [version, ...prev.versions] }),
        'EXAM_CREATED', 'exam', exam.id, 'إنشاء اختبار جديد ' + exam.title));
  }

  async function saveQuestions(examId: string, items: NewQuestion[], bulk: boolean): Promise<AdminSaveResult<number>> {
    if (!items.length) return { ok: false, error: 'لا توجد أسئلة جاهزة للاستيراد.' };
    const catalog = store.read();
    if (!catalog.exams.some(exam => exam.id === examId)) {
      return { ok: false, error: 'تعذّر العثور على الاختبار. راجع قائمة الاختبارات.' };
    }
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
      (remote, userId) => remote.addQuestionsWithKeysRemote(questions, keys, version, userId),
      () => store.commit(prev => ({
        questions: [...prev.questions, ...questions],
        questionKeys: { ...prev.questionKeys, ...Object.fromEntries(keys.map(k => [k.questionId, k])) },
        versions: [version, ...prev.versions],
        exams: prev.exams.map(e => e.id === examId ? { ...e, currentVersionId: version.id } : e),
      }), bulk ? 'QUESTIONS_IMPORTED' : 'QUESTION_ADDED', 'exam', examId, summary));
  }

  return {
    createFolder,
    createExam,
    addQuestionWithKey({ examId, ...question }: Omit<StudentQuestion, 'id' | 'sortOrder'>, key: NewQuestion['key']) {
      return saveQuestions(examId, [{ question, key }], false);
    },
    importQuestionsBulk(examId: string, items: NewQuestion[]) {
      return saveQuestions(examId, items, true);
    },
  };
}

export type AdminCatalogActions = ReturnType<typeof createAdminCatalogActions>;
