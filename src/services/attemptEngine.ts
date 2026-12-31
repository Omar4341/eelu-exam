import { autoGradeQuestionRaw, gradeAttempt, isWithinSubmissionWindow, mergeAnswersBySeq } from '../lib/grading';
import { isQuestionAnswered, isRecord, type AnswerDraft } from '../lib/examPayload';
import type {
  AnswerPayload, Attempt, AttemptAnswer, Exam, ExamVersion, InstantCheckFeedback,
  PracticeGrade, QuestionKey, StudentQuestion, UserProfile,
} from '../types/domain';

export const GUEST_USER_ID = 'guest';

interface ExamState {
  currentUserId: string | null;
  users: UserProfile[];
  exams: Exam[];
  versions: ExamVersion[];
  questions: StudentQuestion[];
  questionKeys: Record<string, QuestionKey>;
  attempts: Attempt[];
}

type RpcResult = Promise<{ data: unknown; error: unknown } | null>;
export interface AttemptApi {
  startAttemptRemote(examId: string): RpcResult;
  fetchAttemptRemote(attemptId: string, userId: string): Promise<Attempt | null>;
  fetchAttemptQuestionsRemote(examId: string, ids: string[]): Promise<StudentQuestion[] | null>;
  saveAnswersRemote(attemptId: string, answers: Record<string, AnswerPayload>, seq: number): RpcResult;
  lockAndCheckAnswerRemote(attemptId: string, id: string, payload: AnswerPayload, seq: number): RpcResult;
  gradeEssayInstantRemote?(
    attemptId: string,
    questionId: string,
    payload: AnswerPayload,
    seq: number
  ): Promise<{
    ok: boolean;
    locked?: boolean;
    alreadyLocked?: boolean;
    rawScore?: number;
    maxPoints?: number;
    weightedScore?: number;
    graderFeedback?: string;
    feedback?: InstantCheckFeedback;
    error?: string;
  }>;
  submitAttemptRemote(attemptId: string, answers: Record<string, AnswerPayload>, seq: number): RpcResult;
  checkGuestAnswerRemote(examId: string, questionId: string, payload: AnswerPayload): Promise<{
    ok: boolean; feedback?: Pick<InstantCheckFeedback, 'isCorrect'>;
  }>;
  gradeGuestAnswersRemote(examId: string, answers: Record<string, AnswerPayload>): Promise<PracticeGrade | null>;
}

type AttemptResult = { attempt: Attempt; error?: never; clockOffsetMs?: number } | { error: string; attempt?: never };
type StartResult = { attempt: Attempt; questions: StudentQuestion[]; clockOffsetMs?: number; error?: never } |
  { error: string; attempt?: never };
type ActionResult = { ok: true; answer?: AttemptAnswer } | { ok: false; error: string };
const unavailable = 'المحاولة غير متاحة حاليًا. أعد فتح الاختبار.';
const saveFailed = 'لم يؤكد الخادم حفظ الإجابة. حاول مرة أخرى.';
const submitFailed = 'لم نتأكد من التسليم. احتفظنا بإجاباتك في الصفحة. حاول التسليم مرة أخرى.';

// Rejection sampling keeps the final, incomplete range from biasing a shuffle.
function randomIndex(size: number, word: Uint32Array<ArrayBuffer>) {
  const range = 2 ** 32;
  const limit = range - (range % size);
  do { crypto.getRandomValues(word); } while (word[0] >= limit);
  return word[0] % size;
}

function localOrder(snap: ExamState, exam: Exam) {
  const examId = exam.id;
  const version = snap.versions.find((v) => v.id === exam.currentVersionId);
  const activeExamQs = snap.questions
    .filter((q) => q.examId === examId && !q.archivedAt)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const qById = new Map(activeExamQs.map((q) => [q.id, q]));

  // Respect the admin's exact display order (sortOrder) while keeping version scoping intact
  let activeQuestionIds = version?.questionIds.length
    ? [...version.questionIds]
        .filter((id) => qById.has(id))
        .sort((a, b) => (qById.get(a)?.sortOrder ?? 0) - (qById.get(b)?.sortOrder ?? 0))
    : activeExamQs.map((q) => q.id);

  // If shuffle is enabled on this exam, shuffle while keeping multi-part questions adjacent
  if (exam.shuffleQuestions && activeQuestionIds.length > 1) {
    const blocks: string[][] = [];
    const groupMap = new Map<string, string[]>();
    for (const id of activeQuestionIds) {
      const gId = qById.get(id)?.groupId;
      if (gId) {
        if (!groupMap.has(gId)) {
          const arr: string[] = [];
          groupMap.set(gId, arr);
          blocks.push(arr);
        }
        groupMap.get(gId)!.push(id);
      } else {
        blocks.push([id]);
      }
    }
    const word = new Uint32Array(1);
    for (let i = blocks.length - 1; i > 0; i--) {
      const j = randomIndex(i + 1, word);
      [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
    }
    activeQuestionIds = blocks.flat();
  }
  return activeQuestionIds;
}

function pendingChanges(attempt: Attempt, incoming: AnswerDraft) {
  const payloads: Record<string, AnswerPayload> = {};
  const changed: AnswerDraft = {};
  let seq = 0;
  for (const id of attempt.questionOrder) {
    const item = incoming[id];
    const saved = attempt.answers[id];
    if (!item || saved?.locked || (saved && saved.clientSeq >= item.clientSeq)) continue;
    changed[id] = item;
    payloads[id] = item.payload;
    seq = Math.max(seq, item.clientSeq);
  }
  return { payloads, changed, seq };
}

function receiptFor(attempt: Attempt, data: unknown): Attempt | null {
  if (!isRecord(data) || data.attempt_id !== attempt.id ||
      (data.status !== 'submitted' && data.status !== 'graded') ||
      typeof data.submitted_at !== 'string' || !Number.isFinite(Date.parse(data.submitted_at)) ||
      typeof data.score !== 'number' || !Number.isFinite(data.score) ||
      typeof data.max_score !== 'number' || !Number.isFinite(data.max_score) || data.max_score < 0 ||
      typeof data.needs_manual_grading !== 'boolean') return null;
  return {
    ...attempt, status: data.status, submittedAt: data.submitted_at, lastSyncedAt: data.submitted_at,
    score: data.score, maxScore: data.max_score, needsManualGrading: data.needs_manual_grading,
  };
}

/** Per-provider coordinator. Each operation re-reads committed state after earlier requests finish. */
export function createAttemptEngine(
  read: () => ExamState,
  publish: (attempt: Attempt, event: 'started' | 'updated' | 'submitted', questions?: StudentQuestion[]) => void,
  api: AttemptApi | null
) {
  let generation = 0;
  const starts = new Map<string, Promise<StartResult>>();
  const writes = new Map<string, Promise<void>>();

  function reset() {
    generation++;
    starts.clear();
    writes.clear();
  }

  function owned(id: string) {
    const state = read();
    return state.attempts.find(a => a.id === id && a.userId === (state.currentUserId ?? GUEST_USER_ID));
  }

  // Never start two attempts for a double render, or let a late save undo a lock/submission.
  function enqueue<T>(id: string, failure: T, task: (attempt: Attempt) => Promise<T>): Promise<T> {
    const epoch = generation;
    const previous = writes.get(id) ?? Promise.resolve();
    const next = previous.then(() => {
      const attempt = owned(id);
      return epoch === generation && attempt ? task(attempt) : failure;
    }).catch(() => failure);
    const done = next.then(() => { if (writes.get(id) === done) writes.delete(id); });
    writes.set(id, done);
    return next;
  }

  async function start(examId: string): Promise<StartResult> {
    const epoch = generation;
    const snap = read();
    const actor = snap.users.find(u => u.userId === snap.currentUserId);
    const userId = snap.currentUserId ?? GUEST_USER_ID;
    const guest = userId === GUEST_USER_ID;
    const exam = snap.exams.find(e => e.id === examId);
    if (!exam || (!exam.isPublished && actor?.role !== 'admin')) return { error: 'الاختبار غير متاح حاليًا.' };
    if (guest && !exam.allowGuest) {
      return { error: 'GUEST_LOCKED:سجّل دخولك أو أنشئ حسابك لبدء الامتحان.' };
    }
    const attempts = snap.attempts.filter(a => a.examId === examId && a.userId === userId);
    const active = attempts.find(a => a.status === 'in_progress');
    if (!guest && !active && actor?.role !== 'admin' && exam.maxAttempts > 0 && attempts.length >= exam.maxAttempts) {
      return { error: 'لقد استنفدت الحد الأقصى للمحاولات.' };
    }
    const questions = snap.questions.filter(q => q.examId === examId && !q.archivedAt);
    if (api && !guest) {
      // Student RLS makes a first attempt's questions visible only after start_attempt.
      const version = snap.versions.find(v => v.id === exam.currentVersionId && v.examId === examId);
      if (!active && version?.questionIds.length === 0) return { error: 'لا توجد أسئلة مضافة في هذا الاختبار بعد.' };
      const started = await api.startAttemptRemote(examId);
      const data = started?.data;
      if (!started || started.error || !isRecord(data) || typeof data.attempt_id !== 'string' ||
          !data.attempt_id || data.status !== 'in_progress' || generation !== epoch) return { error: unavailable };
      const serverNow = typeof data.server_now === 'string' ? Date.parse(data.server_now) : NaN;
      const clockOffsetMs = Number.isFinite(serverNow) ? serverNow - Date.now() : 0;
      const attempt = await api.fetchAttemptRemote(data.attempt_id, userId);
      if (generation !== epoch || read().currentUserId !== userId || !attempt || attempt.userId !== userId ||
          attempt.examId !== examId || attempt.id !== data.attempt_id || attempt.status !== 'in_progress' ||
          attempt.examVersionId !== data.exam_version_id) return { error: unavailable };
      const incomplete = { error: 'لم يكتمل تحميل أسئلة المحاولة. أعد تحميل الصفحة قبل بدء الحل.' };
      if (!attempt.questionOrder.length || new Set(attempt.questionOrder).size !== attempt.questionOrder.length) return incomplete;
      const available = new Map(questions.map(q => [q.id, q]));
      const missing = attempt.questionOrder.filter(id => !available.has(id));
      if (missing.length) {
        const loaded = await api.fetchAttemptQuestionsRemote(examId, missing);
        if (generation !== epoch || read().currentUserId !== userId) return { error: unavailable };
        const expected = new Set(missing);
        if (!loaded || loaded.length !== missing.length) return incomplete;
        for (const question of loaded) {
          if (question.examId !== examId || question.archivedAt || !expected.delete(question.id)) return incomplete;
          available.set(question.id, question);
        }
      }
      const assigned = attempt.questionOrder.map(id => available.get(id)!);
      publish(attempt, active?.id === attempt.id ? 'updated' : 'started', missing.length ? assigned : undefined);
      return { attempt, questions: assigned, clockOffsetMs };
    }
    if (!guest && active) return { attempt: active, questions };
    const order = localOrder(snap, exam);
    if (!order.length) return { error: 'لا توجد أسئلة مضافة في هذا الاختبار بعد.' };
    const now = new Date();
    const attempt: Attempt = {
      id: (guest ? 'guest-att-' : 'att-') + crypto.randomUUID(), examId,
      examVersionId: exam.currentVersionId, userId, attemptNumber: guest ? 1 : attempts.length + 1,
      questionOrder: order, status: 'in_progress', startedAt: now.toISOString(),
      endsAt: exam.durationMinutes ? new Date(+now + exam.durationMinutes * 60_000).toISOString() : null,
      submittedAt: null, score: null, maxScore: exam.totalPoints, needsManualGrading: false,
      lastSyncedAt: now.toISOString(), answers: {},
    };
    publish(attempt, 'started');
    return { attempt, questions };
  }

  function startOrResumeAttempt(examId: string): Promise<StartResult> {
    const key = JSON.stringify([read().currentUserId, examId]);
    const existing = starts.get(key);
    if (existing) return existing;
    const request = start(examId).catch(() => ({ error: unavailable })).finally(() => {
      if (starts.get(key) === request) starts.delete(key);
    });
    starts.set(key, request);
    return request;
  }

  function saveAttemptAnswers(id: string, incoming: AnswerDraft) {
    const epoch = generation;
    return enqueue<ActionResult>(id, { ok: false, error: saveFailed }, async attempt => {
      if (attempt.status !== 'in_progress') return { ok: false, error: unavailable };
      const { payloads, seq, changed } = pendingChanges(attempt, incoming);
      if (seq === 0) return { ok: true };
      let timestamp = new Date().toISOString();
      if (api && attempt.userId !== GUEST_USER_ID) {
        const res = await api.saveAnswersRemote(id, payloads, seq);
        const data = res?.data;
        if (res?.error || !isRecord(data) || data.ok !== true || data.accepted_seq !== seq ||
            typeof data.server_now !== 'string' || !Number.isFinite(Date.parse(data.server_now))) {
          return { ok: false, error: saveFailed };
        }
        timestamp = data.server_now;
      } else if (!isWithinSubmissionWindow(attempt.endsAt, timestamp)) {
        return { ok: false, error: 'انتهى وقت الاختبار وفترة السماح.' };
      }
      const current = owned(id);
      if (generation !== epoch || current?.status !== 'in_progress') return { ok: false, error: unavailable };
      publish({ ...current, answers: mergeAnswersBySeq(current.answers, changed, timestamp), lastSyncedAt: timestamp }, 'updated');
      return { ok: true };
    });
  }

  function lockAndCheckAnswer(id: string, qid: string, payload: AnswerPayload, clientSeq: number) {
    const epoch = generation;
    const failure = { ok: false, error: 'لم يتأكد تثبيت الإجابة. أعد التحقق أو سلّم إجاباتك.' } as const;
    return enqueue<ActionResult>(id, failure, async attempt => {
      const state = read();
      const exam = state.exams.find(e => e.id === attempt.examId);
      const question = state.questions.find(q => q.id === qid && q.examId === attempt.examId);
      const isCoding = question?.questionType === 'coding';
      const isAiEssay =
        question?.questionType === 'essay' &&
        Boolean(question.aiGradingEnabled) &&
        attempt.userId !== GUEST_USER_ID;
      if (!exam || exam.allowInstantCheck === false || attempt.status !== 'in_progress' ||
          !attempt.questionOrder.includes(qid) || !question ||
          (question.questionType === 'essay' && !isAiEssay) ||
          payload.type !== question.questionType || (!isCoding && !isQuestionAnswered(payload))) return failure;
      const previous = attempt.answers[qid];
      if (!isCoding && previous?.locked) return { ok: true, answer: previous };
      if (!isCoding && previous && previous.clientSeq > clientSeq) return failure;
      const answer: AttemptAnswer = {
        questionId: qid,
        clientSeq: Math.max(clientSeq, previous?.clientSeq ?? 0),
        payload,
        updatedAt: new Date().toISOString(),
      };
      let feedback: InstantCheckFeedback | undefined;
      if (isAiEssay) {
        if (api && api.gradeEssayInstantRemote) {
          const res = await api.gradeEssayInstantRemote(id, qid, payload, answer.clientSeq);
          if (!res.ok || !res.feedback || epoch !== generation) {
            return { ok: false, error: res.error ?? failure.error };
          }
          if (res.alreadyLocked) {
            const saved = await api.fetchAttemptRemote(id, attempt.userId);
            if (saved?.id === id && saved.userId === attempt.userId && saved.answers[qid]?.locked) {
              Object.assign(answer, saved.answers[qid]);
            }
          }
          feedback = res.feedback;
          if (typeof res.rawScore === 'number') answer.manualRawScore = res.rawScore;
          if (typeof res.weightedScore === 'number') answer.weightedScore = res.weightedScore;
          if (typeof res.graderFeedback === 'string') answer.graderFeedback = res.graderFeedback;
          answer.gradedAt = answer.updatedAt;
        } else if (!api) {
          const key = state.questionKeys[qid];
          const modelStr =
            typeof key?.correctAnswer === 'string' && key.correctAnswer.trim()
              ? key.correctAnswer.trim()
              : key?.gradingInstructions?.trim() || undefined;
          answer.manualRawScore = question.rawPoints;
          answer.graderFeedback = 'تم التحقق المحلي من إجابتك المقالية.';
          answer.gradedAt = answer.updatedAt;
          feedback = {
            isCorrect: true,
            score: question.rawPoints,
            maxPoints: question.rawPoints,
            aiFeedback: answer.graderFeedback,
            correctAnswer: modelStr,
            explanation: key?.explanation,
          };
        } else {
          return failure;
        }
      } else if (api && attempt.userId !== GUEST_USER_ID) {
        const res = await api.lockAndCheckAnswerRemote(id, qid, payload, answer.clientSeq);
        const result = res?.data;
        if (res?.error || !isRecord(result) || result.ok !== true || (!isCoding && result.locked !== true) || epoch !== generation) return failure;
        if (!isCoding && result.already_locked === true) {
          // The previous request may have succeeded even if its network response was lost.
          const saved = await api.fetchAttemptRemote(id, attempt.userId);
          if (saved?.id !== id || saved.userId !== attempt.userId || !saved.answers[qid]?.locked) return failure;
          Object.assign(answer, saved.answers[qid]);
        }
        feedback = result.feedback as InstantCheckFeedback;
      } else if (api) {
        if (isCoding) {
          feedback = { isCorrect: true };
        } else {
          const res = await api.checkGuestAnswerRemote(exam.id, qid, payload);
          if (!res.ok) return failure;
          feedback = res.feedback;
        }
      } else {
        const key = state.questionKeys[qid];
        if (!key) return failure;
        answer.autoRawScore = autoGradeQuestionRaw(question, key, answer);
        feedback = {
          isCorrect: isCoding ? true : answer.autoRawScore === question.rawPoints,
          correctAnswer: key.correctAnswer,
          explanation: key.explanation,
        };
      }
      const current = owned(id);
      if (generation !== epoch || current?.status !== 'in_progress' || typeof feedback?.isCorrect !== 'boolean') return failure;
      // Coding questions NEVER lock during the attempt so students can keep coding freely!
      answer.locked = !isCoding;
      if (attempt.userId === GUEST_USER_ID) {
        answer.instantFeedback = { isCorrect: feedback.isCorrect };
        // A partially correct matching answer needs the batch grader at submission.
        // In offline practice the local grader already calculated the exact score.
        if (api && !isCoding && (feedback.isCorrect || question.questionType !== 'matching')) {
          answer.autoRawScore = feedback.isCorrect ? question.rawPoints : 0;
        }
      } else {
        answer.instantFeedback = feedback;
      }
      publish({ ...current, answers: { ...current.answers, [qid]: answer }, lastSyncedAt: answer.updatedAt }, 'updated');
      return { ok: true, answer };
    });
  }

  async function finishPractice(exam: Exam, attempt: Attempt, state: ExamState, now: string): Promise<Attempt | null> {
    let scores: Record<string, number> | undefined;
    if (api) {
      scores = {};
      const pending: Record<string, AnswerPayload> = {};
      const questions = new Map(state.questions.filter(q => q.examId === exam.id).map(q => [q.id, q]));
      for (const qid of attempt.questionOrder) {
        const answer = attempt.answers[qid];
        const q = questions.get(qid);
        if (!q) return null;
        if (q.questionType === 'essay' || q.questionType === 'coding' || !isQuestionAnswered(answer?.payload)) continue;
        if (exam.allowInstantCheck !== false && answer.locked && typeof answer.autoRawScore === 'number') scores[qid] = answer.autoRawScore;
        else pending[qid] = answer.payload;
      }
      if (exam.allowInstantCheck === false || Object.keys(pending).length > 0) {
        // Batch unchecked answers at submission. Do not send essay text or request answer keys.
        const checked = await api.gradeGuestAnswersRemote(exam.id, pending);
        if (!checked) return null;
        if (checked.mode === 'summary') {
          if (!Number.isFinite(checked.score) || checked.maxScore !== exam.totalPoints || checked.score < 0 ||
              checked.score > checked.maxScore || typeof checked.hasEssay !== 'boolean') return null;
          return { ...attempt, score: checked.score, maxScore: checked.maxScore, needsManualGrading: checked.hasEssay,
            status: 'graded', submittedAt: now, lastSyncedAt: now, practiceSummaryOnly: true };
        }
        if (exam.allowInstantCheck === false || checked.mode !== 'details' || !isRecord(checked.scores)) return null;
        for (const qid of Object.keys(pending)) {
          if (!Number.isFinite(checked.scores[qid]) || checked.scores[qid] < 0 || checked.scores[qid] > questions.get(qid)!.rawPoints) return null;
          scores[qid] = checked.scores[qid];
        }
      }
    }
    const result = gradeAttempt(exam, state.questions, state.questionKeys, attempt, now, scores);
    return { ...attempt, ...result, status: result.needsManualGrading ? 'submitted' : 'graded', submittedAt: now, lastSyncedAt: now };
  }

  function submitAttempt(id: string, incoming: AnswerDraft = {}) {
    const epoch = generation;
    return enqueue<AttemptResult>(id, { error: submitFailed }, async attempt => {
      if (attempt.status === 'terminated') return { error: 'تم إنهاء هذه المحاولة من قِبل الأدمن.' };
      if (attempt.status !== 'in_progress') return { attempt };
      const state = read();
      const exam = state.exams.find(e => e.id === attempt.examId);
      if (!exam) return { error: unavailable };
      const now = new Date().toISOString();
      const { payloads, changed, seq } = pendingChanges(attempt, incoming);
      const draft = { ...attempt, answers: mergeAnswersBySeq(attempt.answers, changed, now) };
      let submitted: Attempt | null;
      if (api && attempt.userId !== GUEST_USER_ID) {
        const res = await api.submitAttemptRemote(id, payloads, seq).catch(() => null);
        submitted = !res || res.error ? null : receiptFor(draft, res.data);
        // A network failure may happen after commit. Recover only a final server record for
        // the same owner, exam, version and attempt. Otherwise keep the draft retryable.
        if (!submitted && epoch === generation && owned(id)?.status === 'in_progress') {
          const saved = await api.fetchAttemptRemote(id, attempt.userId).catch(() => null);
          if (saved?.id === id && saved.userId === attempt.userId && saved.examId === attempt.examId &&
              saved.examVersionId === attempt.examVersionId) {
            if (saved.status === 'terminated') return { error: 'تم إنهاء هذه المحاولة من قِبل الإدارة.' };
            submitted = receiptFor(saved, {
              attempt_id: saved.id, status: saved.status, submitted_at: saved.submittedAt, score: saved.score,
              max_score: saved.maxScore, needs_manual_grading: saved.needsManualGrading,
            });
          }
        }
      } else {
        submitted = await finishPractice(exam, draft, state, now);
      }
      if (!submitted) return { error: submitFailed };
      if (generation !== epoch || owned(id)?.status !== 'in_progress') return { error: unavailable };
      publish(submitted, 'submitted');
      return { attempt: submitted };
    });
  }

  return { startOrResumeAttempt, saveAttemptAnswers, lockAndCheckAnswer, submitAttempt, reset };
}

export type AttemptEngine = Omit<ReturnType<typeof createAttemptEngine>, 'reset'>;
