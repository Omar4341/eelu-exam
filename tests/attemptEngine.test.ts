import { describe, expect, it, vi } from 'vitest';
import { examDraft } from '../src/lib/examDraft';
import { parseDraftPayload, type AnswerDraft } from '../src/lib/examPayload';
import { createAttemptEngine, type AttemptApi } from '../src/services/attemptEngine';
import type { AnswerPayload, Attempt, Exam, StudentQuestion } from '../src/types/domain';

const now = '2026-12-25T10:15:00Z';
const answer: AnswerPayload = { type: 'single_choice', optionId: 'a' };
const other: AnswerPayload = { type: 'single_choice', optionId: 'b' };
const base: Attempt = {
  id: 'server-id', examId: 'exam', examVersionId: 'v1', userId: 'learner', attemptNumber: 1,
  status: 'in_progress', startedAt: now, endsAt: null, submittedAt: null, score: null, maxScore: 10,
  needsManualGrading: false, lastSyncedAt: now, answers: {}, questionOrder: ['q1'],
};
const exam: Exam = {
  id: 'exam', folderId: 'folder', title: 'Practice', description: '', totalPoints: 10, durationMinutes: null,
  equalWeight: true, maxAttempts: 1, reviewPolicy: 'after_submit', isPublished: true, allowGuest: true,
  allowInstantCheck: true, currentVersionId: 'v1', createdAt: now,
};
const q: StudentQuestion = {
  id: 'q1', examId: 'exam', prompt: 'Prompt', questionType: 'single_choice', rawPoints: 2, sortOrder: 1,
};
const draft: AnswerDraft = { q1: { payload: answer, clientSeq: 1 } };
const receipt = {
  attempt_id: base.id, status: 'graded', score: 8, max_score: 10, needs_manual_grading: false, submitted_at: now,
};
const response = (data: unknown) => ({ data, error: null });
const ack = (seq: number) => response({ ok: true, server_now: now, accepted_seq: seq });
const feedback = { isCorrect: true, correctAnswer: 'a' };

function session(guest = false) {
  const state = {
    currentUserId: guest ? null : base.userId, users: [], exams: [{ ...exam }], questions: [{ ...q }],
    versions: [], questionKeys: {}, attempts: [] as Attempt[],
  };
  const api = {
    startAttemptRemote: vi.fn<AttemptApi['startAttemptRemote']>(async () => response({
      attempt_id: base.id, exam_version_id: base.examVersionId, status: base.status, server_now: now,
    })),
    fetchAttemptRemote: vi.fn<AttemptApi['fetchAttemptRemote']>(async () => ({ ...base })),
    fetchAttemptQuestionsRemote: vi.fn<AttemptApi['fetchAttemptQuestionsRemote']>(async () => [{ ...q }]),
    saveAnswersRemote: vi.fn<AttemptApi['saveAnswersRemote']>(async (_id, _answers, seq) => ack(seq)),
    lockAndCheckAnswerRemote: vi.fn<AttemptApi['lockAndCheckAnswerRemote']>(async () => response({ ok: true, locked: true, feedback })),
    submitAttemptRemote: vi.fn<AttemptApi['submitAttemptRemote']>(async () => response(receipt)),
    checkGuestAnswerRemote: vi.fn<AttemptApi['checkGuestAnswerRemote']>(async () => ({ ok: true, feedback })),
    gradeGuestAnswersRemote: vi.fn<AttemptApi['gradeGuestAnswersRemote']>(async () => ({ mode: 'details', scores: { q1: 2 } })),
  };
  const publish = vi.fn((attempt: Attempt, _event: string, assigned?: StudentQuestion[]) => {
    state.attempts = [attempt];
    if (assigned) state.questions = assigned;
  });
  const engine = createAttemptEngine(() => state, publish, api);
  return { api, state, engine, publish };
}

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    data,
    get length() { return data.size; },
    key: vi.fn((i: number) => Array.from(data.keys())[i] ?? null),
    getItem: vi.fn((key: string) => data.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { data.set(key, value); }),
    removeItem: vi.fn((key: string) => { data.delete(key); }),
  };
}

describe('Student attempt acknowledgements', () => {
  it('shares concurrent starts, binds all actions to the server id and trusts only its grade', async () => {
    const { engine, state, api } = session();
    const first = engine.startOrResumeAttempt(exam.id);
    const second = engine.startOrResumeAttempt(exam.id);
    expect(state.attempts).toEqual([]);
    expect(first).toBe(second);
    const { attempt } = await first;
    expect(api.startAttemptRemote).toHaveBeenCalledTimes(1);
    expect(attempt?.id).toBe(base.id);
    expect(api.fetchAttemptRemote).toHaveBeenCalledWith(base.id, base.userId);
    expect((await engine.saveAttemptAnswers(base.id, draft)).ok).toBe(true);
    expect(api.saveAnswersRemote).toHaveBeenCalledWith(base.id, { q1: answer }, 1);
    expect((await engine.lockAndCheckAnswer(base.id, 'q1', answer, 1)).ok).toBe(true);
    expect(api.lockAndCheckAnswerRemote).toHaveBeenCalledWith(base.id, 'q1', answer, 1);
    const submitted = await engine.submitAttempt(base.id, draft);
    expect(api.submitAttemptRemote).toHaveBeenCalledWith(base.id, {}, 0);
    expect(submitted.attempt?.score).toBe(8);
    expect(state.attempts[0].status).toBe('graded');
    await engine.submitAttempt(base.id, draft);
    expect(api.submitAttemptRemote).toHaveBeenCalledTimes(1);
  });

  it('does not publish a temporary attempt if starting or loading its version fails', async () => {
    const { engine, api, publish } = session();
    api.startAttemptRemote.mockResolvedValueOnce(null);
    expect((await engine.startOrResumeAttempt(exam.id)).error).toBeTruthy();
    api.fetchAttemptRemote.mockResolvedValueOnce({ ...base, examVersionId: 'previous' });
    expect((await engine.startOrResumeAttempt(exam.id)).error).toBeTruthy();
    expect(publish).not.toHaveBeenCalled();
  });

  it('loads the first assignment after the start RPC, then restores the matching local draft', async () => {
    const { state, engine, api } = session();
    state.questions = [];
    const local = examDraft(base.userId, base.id, memoryStorage());
    local.save(draft, 0);
    const result = await engine.startOrResumeAttempt(exam.id);
    if (!result.attempt) throw new Error(result.error);
    expect(api.fetchAttemptQuestionsRemote).toHaveBeenCalledWith(exam.id, [q.id]);
    expect(api.startAttemptRemote.mock.invocationCallOrder[0]).toBeLessThan(api.fetchAttemptQuestionsRemote.mock.invocationCallOrder[0]);
    expect(state.questions).toEqual([q]);
    expect(local.restore(result.attempt, result.questions).answers).toEqual(draft);
    expect((await engine.lockAndCheckAnswer(base.id, q.id, answer, 1)).ok).toBe(true);
  });

  it('only fetches missing IDs for a newer version and keeps server order', async () => {
    const { engine, api } = session();
    const q2 = { ...q, id: 'q2' };
    api.fetchAttemptRemote.mockResolvedValueOnce({ ...base, questionOrder: ['q2', 'q1'] });
    api.fetchAttemptQuestionsRemote.mockResolvedValueOnce([q2]);
    const result = await engine.startOrResumeAttempt(exam.id);
    expect(api.fetchAttemptQuestionsRemote).toHaveBeenCalledWith(exam.id, ['q2']);
    expect(result.attempt && result.questions).toEqual([q2, q]);
  });

  it('does not publish incomplete questions, unrelated rows, or a delayed response after logout', async () => {
    const { state, engine, api, publish } = session();
    state.questions = [];
    for (const rows of [null, [], [{ ...q, id: 'q-other' }], [{ ...q, examId: 'other' }], [{ ...q, archivedAt: now }]]) {
      api.fetchAttemptQuestionsRemote.mockResolvedValueOnce(rows);
      expect((await engine.startOrResumeAttempt(exam.id)).error).toBeTruthy();
    }
    api.fetchAttemptQuestionsRemote.mockImplementationOnce(async () => { engine.reset(); return [q]; });
    expect((await engine.startOrResumeAttempt(exam.id)).error).toBeTruthy();
    expect(publish).not.toHaveBeenCalled();
  });

  it('preserves the assigned order and the answers when resuming an existing attempt', async () => {
    const { engine, state, api } = session();
    state.questions.push({ ...q, id: 'q2' });
    state.attempts.push(base);
    const resumed = { ...base, questionOrder: ['q2', 'q1'], answers: {
      q2: { ...draft.q1, questionId: 'q2', locked: true, updatedAt: now },
    } };
    api.fetchAttemptRemote.mockResolvedValueOnce(resumed);
    expect((await engine.startOrResumeAttempt(exam.id)).attempt).toEqual(resumed);
  });

  it('queues a newer answer and a submit behind a slow save without losing edits', async () => {
    const { engine, state, api } = session();
    await engine.startOrResumeAttempt(exam.id);
    let finish!: (v: ReturnType<typeof ack>) => void;
    const pending = new Promise<ReturnType<typeof ack>>(resolve => { finish = resolve; });
    api.saveAnswersRemote.mockReturnValueOnce(pending);
    const first = engine.saveAttemptAnswers(base.id, draft);
    const latest = { q1: { clientSeq: 2, payload: other } };
    const next = engine.saveAttemptAnswers(base.id, latest);
    const submit = engine.submitAttempt(base.id, latest);
    await Promise.resolve();
    expect(state.attempts[0].answers).toEqual({});
    expect(api.submitAttemptRemote).not.toHaveBeenCalled();
    finish(ack(1));
    await Promise.all([first, next, submit]);
    expect(api.saveAnswersRemote).toHaveBeenCalledTimes(2);
    expect(api.saveAnswersRemote).toHaveBeenLastCalledWith(base.id, { q1: other }, 2);
    expect(state.attempts[0].answers.q1.payload).toEqual(other);
    expect(state.attempts[0].status).toBe('graded');
  });

  it('reuses the final changes after an unacknowledged save or an interrupted submit', async () => {
    const { engine, state, api } = session();
    await engine.startOrResumeAttempt(exam.id);
    api.saveAnswersRemote.mockResolvedValueOnce(ack(0));
    expect((await engine.saveAttemptAnswers(base.id, draft)).ok).toBe(false);
    expect(state.attempts[0].answers).toEqual({});
    api.submitAttemptRemote.mockRejectedValueOnce(new Error('connection interrupted'))
      .mockResolvedValueOnce(response({ ...receipt, attempt_id: 'different' }))
      .mockResolvedValueOnce(response({ ...receipt, submitted_at: null }));
    for (let i = 0; i < 3; i++) {
      expect((await engine.submitAttempt(base.id, draft)).error).toBeTruthy();
      expect(state.attempts[0].status).toBe('in_progress');
    }
    expect((await engine.submitAttempt(base.id, draft)).attempt?.score).toBe(8);
    expect(api.submitAttemptRemote).toHaveBeenLastCalledWith(base.id, { q1: answer }, 1);
  });

  it('recovers the final record if the submission committed before the reply was lost', async () => {
    const { engine, state, api } = session();
    await engine.startOrResumeAttempt(exam.id);
    api.submitAttemptRemote.mockRejectedValueOnce(new Error('connection interrupted'));
    const committed: Attempt = { ...base, status: 'graded', score: 9, submittedAt: now };
    api.fetchAttemptRemote.mockResolvedValueOnce(committed);
    const result = await engine.submitAttempt(base.id, draft);
    expect(result.attempt?.score).toBe(9);
    expect(state.attempts[0].status).toBe('graded');
    expect(api.submitAttemptRemote).toHaveBeenCalledTimes(1);
  });

  it('recovers the saved lock after a lost reply and skips subsequent edits to it', async () => {
    const { engine, state, api } = session();
    await engine.startOrResumeAttempt(exam.id);
    api.lockAndCheckAnswerRemote.mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(response({ ok: true, locked: true, already_locked: true, feedback }));
    expect((await engine.lockAndCheckAnswer(base.id, 'q1', answer, 1)).ok).toBe(false);
    expect(state.attempts[0].answers.q1).toBeUndefined();
    api.fetchAttemptRemote.mockResolvedValueOnce({ ...base, answers: {
      q1: { ...draft.q1, questionId: 'q1', updatedAt: now, locked: true },
    } });
    const locked = await engine.lockAndCheckAnswer(base.id, 'q1', other, 2);
    expect(locked.ok && locked.answer?.payload).toEqual(answer);
    await engine.saveAttemptAnswers(base.id, { q1: { clientSeq: 3, payload: other } });
    expect(api.saveAnswersRemote).not.toHaveBeenCalled();
    expect(state.attempts[0].answers.q1.payload).toEqual(answer);
  });

  it('discards an outstanding start and pending writes when changing account', async () => {
    const { engine, state, publish } = session();
    const pending = engine.startOrResumeAttempt(exam.id);
    engine.reset();
    state.currentUserId = 'another-learner';
    expect((await pending).error).toBeTruthy();
    expect(publish).not.toHaveBeenCalled();
    state.currentUserId = base.userId;
    await engine.startOrResumeAttempt(exam.id);
    const save = engine.saveAttemptAnswers(base.id, draft);
    await Promise.resolve();
    engine.reset();
    expect((await save).ok).toBe(false);
    expect(publish).toHaveBeenCalledTimes(1);
  });
});

describe('Guest practice', () => {
  it('uses a fair draw for each block and keeps grouped questions in order', async () => {
    const { engine, state } = session(true);
    state.exams[0].shuffleQuestions = true;
    state.questions = [
      { ...q, groupId: 'g' }, { ...q, id: 'q2', sortOrder: 2 },
      { ...q, id: 'q3', sortOrder: 3, groupId: 'g' }, { ...q, id: 'q4', sortOrder: 4 },
    ];
    // For three blocks, 2^32 - 1 must be discarded before selecting index 0.
    const draws = [0xffffffff, 0, 1];
    const rng = vi.spyOn(crypto, 'getRandomValues').mockImplementation(array => {
      if (!(array instanceof Uint32Array) || !draws.length) throw new Error('Unexpected random draw');
      array[0] = draws.shift()!;
      return array;
    });
    try {
      const { attempt } = await engine.startOrResumeAttempt(exam.id);
      expect(attempt?.questionOrder).toEqual(['q4', 'q2', 'q1', 'q3']);
      expect(draws).toEqual([]);
    } finally {
      rng.mockRestore();
    }
  });

  it('turns an accepted alternative into full marks without needing a local answer key', async () => {
    const { engine, state, api } = session(true);
    state.questions[0].questionType = 'fill_blank';
    api.checkGuestAnswerRemote.mockResolvedValueOnce({ ok: true, feedback: { isCorrect: true } });
    const { attempt } = await engine.startOrResumeAttempt(exam.id);
    const id = attempt!.id;
    const locked = await engine.lockAndCheckAnswer(id, q.id, { type: 'fill_blank', text: '1' }, 1);
    expect(locked.ok).toBe(true);
    expect((await engine.submitAttempt(id)).attempt?.score).toBe(10);
    expect(api.gradeGuestAnswersRemote).not.toHaveBeenCalled();
    expect(api.submitAttemptRemote).not.toHaveBeenCalled();
  });

  it('preserves partial matching credit for instant feedback', async () => {
    const { engine, state, api } = session(true);
    state.questions[0].questionType = 'matching';
    api.checkGuestAnswerRemote.mockResolvedValueOnce({ ok: true, feedback: { isCorrect: false } });
    api.gradeGuestAnswersRemote.mockResolvedValueOnce({ mode: 'details', scores: { q1: 1 } });
    const id = (await engine.startOrResumeAttempt(exam.id)).attempt!.id;
    const payload = { type: 'matching' as const, pairs: { a: '1' } };
    const locked = await engine.lockAndCheckAnswer(id, q.id, payload, 1);
    expect(locked.ok && locked.answer?.instantFeedback).toEqual({ isCorrect: false });
    expect(state.attempts[0].answers.q1.autoRawScore).toBeUndefined();
    expect((await engine.submitAttempt(id)).attempt?.score).toBe(5);
    expect(api.gradeGuestAnswersRemote).toHaveBeenCalledWith(exam.id, { q1: payload });
  });

  it('only sends unconfirmed objective answers and keeps the practice retryable if a grade is missing', async () => {
    const { engine, state, api } = session(true);
    state.questions.push({ ...q, id: 'essay', questionType: 'essay' });
    const id = (await engine.startOrResumeAttempt(exam.id)).attempt!.id;
    const input: AnswerDraft = { ...draft, essay: { payload: { type: 'essay', text: 'training only' }, clientSeq: 2 } };
    api.gradeGuestAnswersRemote.mockResolvedValueOnce({ mode: 'details', scores: {} });
    expect((await engine.submitAttempt(id, input)).error).toBeTruthy();
    expect(state.attempts[0].status).toBe('in_progress');
    expect((await engine.submitAttempt(id, input)).attempt?.score).toBe(5);
    expect(api.gradeGuestAnswersRemote).toHaveBeenLastCalledWith(exam.id, { q1: answer });
  });

  it('rounds equal practice shares once without exceeding the maximum', async () => {
    const { engine, state, api } = session(true);
    state.questions = Array.from({ length: 6 }, (_, i) => ({ ...q, id: 'q' + i, sortOrder: i }));
    const id = (await engine.startOrResumeAttempt(exam.id)).attempt!.id;
    const all = Object.fromEntries(state.questions.map(item => [item.id, draft.q1]));
    const scores = Object.fromEntries(state.questions.map(item => [item.id, item.rawPoints]));
    api.gradeGuestAnswersRemote.mockResolvedValueOnce({ mode: 'details', scores });
    expect((await engine.submitAttempt(id, all)).attempt?.score).toBe(10);
  });

  it('keeps aggregate-only practice results when instant checking is disabled', async () => {
    const { engine, state, api } = session(true);
    state.exams[0].allowInstantCheck = false;
    const id = (await engine.startOrResumeAttempt(exam.id)).attempt!.id;
    expect((await engine.lockAndCheckAnswer(id, q.id, answer, 1)).ok).toBe(false);
    expect(api.checkGuestAnswerRemote).not.toHaveBeenCalled();
    api.gradeGuestAnswersRemote.mockResolvedValueOnce({ mode: 'summary', score: 10, maxScore: 10, hasEssay: false });
    const { attempt } = await engine.submitAttempt(id, draft);
    expect(attempt?.practiceSummaryOnly).toBe(true);
    expect(attempt?.score).toBe(10);
    expect(attempt?.answers.q1.autoRawScore).toBeUndefined();
  });
});

describe('Account and attempt specific drafts', () => {
  it('restores newer local edits, while respecting server locks and sequence numbers', () => {
    const store = memoryStorage();
    const local = examDraft(base.userId, base.id, store);
    const remote = { ...base, questionOrder: ['q1', 'q2', 'q3'], answers: {
      q1: { ...draft.q1, questionId: 'q1', locked: true, updatedAt: now },
      q2: { ...draft.q1, questionId: 'q2', clientSeq: 3, updatedAt: now },
    } };
    local.save({ q1: { payload: other, clientSeq: 5 }, q2: { payload: other, clientSeq: 3 }, q3: { payload: other, clientSeq: 4 } }, 2);
    const restored = local.restore(remote, remote.questionOrder.map(id => ({ ...q, id })));
    expect(restored.dirty).toBe(true);
    expect(restored.index).toBe(2);
    expect(restored.nextSeq).toBe(5);
    expect(restored.answers.q1.payload).toEqual(answer);
    expect(restored.answers.q2.payload).toEqual(answer);
    expect(restored.answers.q3.payload).toEqual(other);
    expect(examDraft('next-student', base.id, store).restore({ ...base, userId: 'next-student' }, [q]).answers).toEqual({});
  });

  it('reads the legacy attempt draft and clears only after a matching receipt', () => {
    const store = memoryStorage();
    const local = examDraft(base.userId, base.id, store);
    store.data.set('etqan_draft_' + base.id, JSON.stringify(draft));
    store.data.set('etqan_idx_' + base.id, '12');
    expect(local.restore(base, [q])).toEqual({ answers: draft, nextSeq: 2, dirty: true, index: 0 });
    local.save(draft, 0);
    local.clearSubmitted(base);
    const submitted: Attempt = { ...base, status: 'graded', score: 10, submittedAt: now };
    local.clearSubmitted({ ...submitted, userId: 'someone-else' });
    local.clearSubmitted({ ...submitted, id: 'another-id' });
    expect(store.removeItem).not.toHaveBeenCalled();
    local.clearSubmitted(submitted);
    expect(store.data.size).toBe(0);
  });

  it('removes acknowledged answer text while keeping the last question and a newer draft from another tab', () => {
    const store = memoryStorage();
    const first = examDraft(base.userId, base.id, store);
    first.restore(base, [q]);
    first.save(draft, 0);
    first.markSynced(0);
    expect(JSON.parse(Array.from(store.data.values())[0])).toEqual({ answers: {}, index: 0, savedAt: expect.any(String) });
    const second = examDraft(base.userId, base.id, store);
    second.restore(base, [q]);
    second.save({ q1: { payload: other, clientSeq: 2 } }, 0);
    first.markSynced(0);
    first.clearSubmitted({ ...base, status: 'graded', score: 10, submittedAt: now });
    expect(second.restore(base, [q]).answers.q1.payload).toEqual(other);
  });

  it('expires only dated drafts older than a week for the same account and scans once', () => {
    const store = memoryStorage();
    const ago = (days: number) => JSON.stringify({ answers: {}, index: 0, savedAt: new Date(Date.now() - days * 86400000).toISOString() });
    const prefix = 'etqan_draft_v2_' + base.userId + '_';
    store.data.set(prefix + 'old', ago(8));
    store.data.set(prefix + 'recent', ago(2));
    store.data.set(prefix + base.id, ago(9));
    store.data.set(prefix + 'undated', '{}');
    store.data.set(prefix + 'legacy', '{');
    store.data.set('etqan_draft_v2_other_old', ago(8));
    const student = examDraft(base.userId, base.id, store);
    student.restore(base, [q]);
    expect(student.save(draft, 0)).toBe(true);
    expect(store.removeItem).toHaveBeenCalledTimes(1);
    expect(store.removeItem).toHaveBeenCalledWith(prefix + 'old');
    expect(store.data.has(prefix + 'old')).toBe(false);
    expect(store.data.size).toBe(5);
    expect(Date.parse(JSON.parse(store.data.get(prefix + base.id)!).savedAt)).toBeGreaterThan(Date.now() - 60000);
    store.key.mockClear();
    expect(student.save(draft, 0)).toBe(true);
    expect(store.key).not.toHaveBeenCalled();
  });

  it('can still save the active attempt if storage enumeration is unavailable', () => {
    const store = memoryStorage();
    store.data.set('unrelated', 'value');
    store.key.mockImplementationOnce(() => { throw new Error('enumeration unavailable'); });
    const student = examDraft(base.userId, base.id, store);
    expect(student.save(draft, 0)).toBe(true);
    expect(student.restore(base, [q]).answers).toEqual(draft);
  });

  it('does not use storage in guest mode, and tolerates corrupt or unavailable local storage', () => {
    const store = memoryStorage();
    const guest = examDraft(undefined, 'temporary', store);
    expect(guest.save(draft, 0)).toBe(false);
    guest.restore({ ...base, id: 'temporary', userId: 'guest' }, [q]);
    expect(store.getItem).not.toHaveBeenCalled();
    expect(store.setItem).not.toHaveBeenCalled();
    const student = examDraft(base.userId, base.id, store);
    store.getItem.mockReturnValueOnce('{');
    expect(student.restore(base, [q]).answers).toEqual({});
    store.setItem.mockImplementationOnce(() => { throw new Error('storage unavailable'); });
    expect(student.save(draft, 0)).toBe(false);
    expect(parseDraftPayload({ type: 'essay', text: 12 }, 'essay')).toBeNull();
    expect(parseDraftPayload({ ...answer, extra: 'ignored' }, 'single_choice')).toEqual(answer);
    expect(parseDraftPayload({ type: 'true_false', value: true }, 'single_choice')).toBeNull();
  });
});
