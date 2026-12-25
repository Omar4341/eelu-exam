import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdminSaveFeedback } from '../src/components/admin/useAdminSave';
import { describe, expect, it, vi } from 'vitest';
import { createAdminCatalogActions, type AdminCatalog, type AdminCatalogActions } from '../src/services/adminCatalog';

const folder = { title: 'رياضيات', code: 'M', academicYearId: 1, icon: 'book', description: '' } as const;
const exam = {
  title: 'الجبر', description: '', folderId: 'f1', durationMinutes: null, totalPoints: 10,
  equalWeight: true, maxAttempts: 0, reviewPolicy: 'after_submit', isPublished: true,
} as const;
const item = {
  question: { questionType: 'true_false', prompt: 'هل العبارة صحيحة؟', rawPoints: 1 },
  key: { correctAnswer: true },
} as const;
const addOne = (actions: AdminCatalogActions) => actions.addQuestionWithKey({ ...item.question, examId: 'e1' }, item.key);

function setup(write: (() => Promise<{ ok: boolean; error?: string; conflict?: boolean }>) | null) {
  const remote = write && {
    createFolderRemote: vi.fn(write), createExamRemote: vi.fn(write), addQuestionsWithKeysRemote: vi.fn(write),
  };
  const auth = { userId: 'admin' as string | null, session: 1 };
  const state: AdminCatalog = {
    folders: [{ ...folder, id: 'f1' }], exams: [{ ...exam, id: 'e1', createdAt: '', currentVersionId: 'v1' }],
    questions: [], questionKeys: {},
    versions: [{ examId: 'e1', id: 'v1', versionNumber: 1, questionIds: [], createdAt: '' }],
  };
  let seq = 0;
  const audit: string[] = [];
  const actions = createAdminCatalogActions({
    remote, read: () => state, nextId: () => 'generated-' + ++seq,
    adminId: () => auth.userId, session: () => auth.session,
    commit: (update, action) => {
      Object.assign(state, update(state));
      audit.push(action);
    },
  });
  return { state, actions, audit, remote, auth };
}

const writes = [
  ['حفظ المجلد', (a: AdminCatalogActions) => a.createFolder(folder)],
  ['حفظ الاختبار', (a: AdminCatalogActions) => a.createExam(exam)],
  ['حفظ السؤال', addOne],
  ['استيراد الأسئلة', (a: AdminCatalogActions) => a.importQuestionsBulk('e1', [item, item])],
] as const;

describe('Admin catalog save confirmation', () => {
  it('renders an accessible pending status and a visible error, clearing both after success', async () => {
    const render = (pending: boolean, error: string | null) =>
      renderToStaticMarkup(createElement(AdminSaveFeedback, { pending, error }));
    expect(render(true, null)).toContain('role="status"');
    const { actions } = setup(async () => ({ ok: false, error: 'private service details' }));
    const result = await actions.createExam(exam);
    const alert = render(false, result.ok ? null : result.error);
    expect(alert).toContain('role="alert"');
    expect(alert).toContain('حفظ الاختبار');
    expect(alert).not.toContain('private service details');
    expect(render(false, null)).toBe('');
  });

  it.each(writes)('preserves the catalog and gives a safe notice for %s on rejection or network loss', async (label, run) => {
    for (const write of [
      async () => ({ ok: false, error: 'private database detail' }),
      async () => { throw new Error('private network detail'); },
    ]) {
      const { state, audit, actions } = setup(write);
      const before = structuredClone(state);
      const result = await run(actions);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain(label);
        expect(result.error).toContain('الاتصال');
        expect(result.error).toContain('التحقق بخطوتين');
        expect(result.error).not.toContain('private');
      }
      expect(audit).toEqual([]);
      expect(state).toEqual(before);
    }
  });

  it('applies only confirmed rows with matching keys, order and version and permits a retry', async () => {
    let complete!: (result: { ok: boolean }) => void;
    const pending = new Promise<{ ok: boolean }>(resolve => { complete = resolve; });
    const { state, actions, audit, remote } = setup(() => pending);
    const request = addOne(actions);
    expect(state.questions).toHaveLength(0);
    expect(audit).toHaveLength(0);
    complete({ ok: false });
    expect((await request).ok).toBe(false);
    remote!.addQuestionsWithKeysRemote.mockResolvedValue({ ok: true });
    expect(await addOne(actions)).toEqual({ ok: true, value: 1 });
    expect(await actions.importQuestionsBulk('e1', [item, item])).toEqual({ ok: true, value: 2 });
    const ids = state.questions.map(q => q.id);
    expect(state.questions.map(q => q.sortOrder)).toEqual([1, 2, 3]);
    expect(Object.keys(state.questionKeys)).toEqual(ids);
    expect(state.versions[0]).toMatchObject({ versionNumber: 3, questionIds: ids });
    expect(state.exams[0].currentVersionId).toBe(state.versions[0].id);
    expect(remote!.addQuestionsWithKeysRemote).toHaveBeenLastCalledWith(
      state.questions.slice(1), ids.slice(1).map(id => state.questionKeys[id]), state.versions[0], 'admin', state.versions[1].id
    );
    expect(audit).toEqual(['QUESTION_ADDED', 'QUESTIONS_IMPORTED']);
  });

  it('does not apply delayed confirmation to a new session or a different account', async () => {
    const { auth, actions, audit, state } = setup(async () => ({ ok: true }));
    const first = actions.createExam(exam);
    auth.session++;
    expect((await first).ok).toBe(false);
    const second = addOne(actions);
    auth.userId = 'another-admin';
    expect((await second).ok).toBe(false);
    expect(state.exams).toHaveLength(1);
    expect(state.questionKeys).toEqual({});
    expect(audit).toHaveLength(0);
  });

  it('requires an active admin and an actual selection before saving', async () => {
    const write = vi.fn(async () => ({ ok: true }));
    const { auth, actions, audit } = setup(write);
    expect((await actions.importQuestionsBulk('e1', [])).ok).toBe(false);
    expect((await actions.importQuestionsBulk('missing', [item])).ok).toBe(false);
    auth.userId = null;
    for (const [, run] of writes) expect((await run(actions)).ok).toBe(false);
    expect(write).not.toHaveBeenCalled();
    expect(audit).toEqual([]);
  });

  it('links the folder, exam and first version in local mode as well as after remote confirmation', async () => {
    for (const write of [null, async () => ({ ok: true })]) {
      const { actions, state, audit, remote } = setup(write);
      const created = await actions.createFolder(folder);
      if (!created.ok) throw new Error(created.error);
      const saved = await actions.createExam({ ...exam, folderId: created.value });
      expect(saved).toEqual({ ok: true, value: state.exams[0].id });
      expect(state.exams[0].folderId).toBe(state.folders[1].id);
      expect(state.versions[0]).toMatchObject({ id: state.exams[0].currentVersionId, examId: state.exams[0].id });
      if (remote) {
        expect(remote.createFolderRemote).toHaveBeenCalledWith(state.folders[1], 'admin');
        expect(remote.createExamRemote).toHaveBeenCalledWith(state.exams[0], state.versions[0], 'admin');
      }
      expect(audit).toEqual(['FOLDER_CREATED', 'EXAM_CREATED']);
    }
  });

  it('surfaces a dedicated conflict message on PT409 version conflicts without mutating local state', async () => {
    const { state, actions, audit } = setup(async () => ({ ok: false, conflict: true, error: 'Exam version changed' }));
    const before = structuredClone(state);
    const res = await addOne(actions);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain('جلسة أو جهاز آخر');
    }
    expect(state).toEqual(before);
    expect(audit).toEqual([]);
  });

  it('reuses the same exam and version IDs when retrying exam creation after a dropped reply', async () => {
    const { actions, remote } = setup(async () => ({ ok: false, error: 'network dropped' }));
    const first = await actions.createExam(exam);
    expect(first.ok).toBe(false);
    remote!.createExamRemote.mockResolvedValueOnce({ ok: true });
    const retry = await actions.createExam(exam);
    expect(retry.ok).toBe(true);
    const calls = remote!.createExamRemote.mock.calls as unknown as Array<[{ id: string }, { id: string }]>;
    const [firstExam, firstVer] = calls[0];
    const [retryExam, retryVer] = calls[1];
    expect(retryExam.id).toBe(firstExam.id);
    expect(retryVer.id).toBe(firstVer.id);
  });
});
