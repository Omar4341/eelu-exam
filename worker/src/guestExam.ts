import { isQuestionAnswered, isRecord, parseObjectiveAnswer, type ObjectiveAnswer } from '../../src/lib/examPayload';
import { autoGradeQuestionRaw, calculateGrade } from '../../src/lib/grading';
import type { AttemptAnswer, PracticeGrade, QuestionKey, StudentQuestion } from '../../src/types/domain';
import { readJsonObject, RequestError } from './request';
import {
  getClientIp, hashRateLimitKey, jsonResponse, normalizeExactOrigin, type RateLimiterStore, type WorkerEnv,
} from './security';

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_QUESTIONS = 1000;
const PAGE_SIZE = 60;
type ReadRows = (query: string) => Promise<Record<string, unknown>[]>;
type Item = Pick<StudentQuestion, 'id' | 'questionType' | 'rawPoints'>;

function readAnswers(body: Record<string, unknown>, batch: boolean) {
  if (batch ? !isRecord(body.answers) : typeof body.questionId !== 'string') throw new RequestError(400);
  const entries = batch ? Object.entries(body.answers as Record<string, unknown>) : [[body.questionId, body.payload]];
  if (entries.length > MAX_QUESTIONS) throw new RequestError(413);
  const answers = new Map<string, ObjectiveAnswer>();
  for (const [id, value] of entries) {
    const parsed = parseObjectiveAnswer(value);
    if (typeof id !== 'string' || !ID.test(id) || !parsed || !isQuestionAnswered(parsed)) throw new RequestError(400);
    answers.set(id, parsed);
  }
  return answers;
}

function toKey(id: string, row: unknown): QuestionKey | null {
  if (!isRecord(row) || row.correct_answer == null) return null;
  return {
    questionId: id, correctAnswer: row.correct_answer as QuestionKey['correctAnswer'],
    acceptedAnswers: Array.isArray(row.accepted_answers) ? row.accepted_answers.filter(s => typeof s === 'string') : [],
  };
}

function parsePositiveNumber(value: unknown): number | null {
  const num = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  return Number.isFinite(num) && num > 0 ? num : null;
}

function parseNonNegativeNumber(value: unknown): number | null {
  const num = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  return Number.isFinite(num) && num >= 0 ? num : null;
}

async function gradePractice(
  read: ReadRows, examId: string, exam: Record<string, unknown>, order: string[], answers: Map<string, ObjectiveAnswer>
): Promise<PracticeGrade | null> {
  // With instant checking disabled the Worker alone knows each mark. Include every question
  // in the denominator, including unanswered/essay questions, and return just one total.
  const summary = exam.allow_instant_check !== true;
  const ids = summary ? order : Array.from(answers.keys());
  const items: Item[] = [];
  const responses: Record<string, AttemptAnswer> = {};
  const scores: Record<string, number> = {};
  const now = new Date().toISOString();
  for (let i = 0; i < ids.length; i += PAGE_SIZE) {
    const slice = ids.slice(i, i + PAGE_SIZE);
    const query = 'questions?exam_id=eq.' + examId + '&archived_at=is.null&id=in.(' + slice.join(',') +
      ')&select=id,question_type,raw_points,question_keys(correct_answer,accepted_answers)';
    const rows = await read(query);
    const byId = new Map(rows.map(r => [r.id, r]));
    for (const id of slice) {
      const row = byId.get(id);
      const qType = row?.question_type as Item['questionType'] | undefined;
      const rawPoints = row
        ? qType === 'coding'
          ? parseNonNegativeNumber(row.raw_points)
          : parsePositiveNumber(row.raw_points)
        : null;
      if (!row || !qType || rawPoints === null) return null;
      const item: Item = { id, rawPoints, questionType: qType };
      items.push(item);
      if (qType === 'coding') continue;
      const payload = answers.get(id);
      if (!payload) continue;
      if (payload.type !== item.questionType) throw new RequestError(400);
      const embedded = row.question_keys;
      const key = toKey(id, Array.isArray(embedded) ? embedded[0] : embedded);
      if (!key) return null;
      scores[id] = autoGradeQuestionRaw(item, key, { payload }) ?? 0;
      if (summary) responses[id] = { questionId: id, payload, clientSeq: 0, updatedAt: now };
    }
  }
  if (!summary) return { mode: 'details', scores };
  const totalPoints = parseNonNegativeNumber(exam.total_points);
  if (totalPoints === null || typeof exam.equal_weight !== 'boolean') return null;
  const result = calculateGrade({ equalWeight: exam.equal_weight, totalPoints }, items,
    {}, { questionOrder: order, answers: responses }, now, scores);
  return { mode: 'summary', score: result.score, maxScore: result.maxScore, hasEssay: result.needsManualGrading };
}

export async function handleGuestExam(
  request: Request, env: WorkerEnv, examId: string, batch: boolean, rateLimiter: RateLimiterStore, fetchFn: typeof fetch
): Promise<Response> {
  if (!ID.test(examId)) throw new RequestError(400);
  const hash = await hashRateLimitKey(batch ? 'guest:grade:ip' : 'guest:check:ip', getClientIp(request), env.RATE_LIMIT_PEPPER);
  const limit = await rateLimiter.consume(hash, batch ? 6 : 40, 60);
  const unavailable = () => jsonResponse({ ok: false, code: 'SERVICE_UNAVAILABLE', error: 'تعذّر التصحيح مؤقتًا.' }, 503, request, env);
  const forbidden = () => jsonResponse({ ok: false, code: 'FORBIDDEN', error: 'هذا الإجراء غير متاح في وضع الزائر.' }, 403, request, env);
  if (limit.storageError) return unavailable();
  if (!limit.allowed) {
    return jsonResponse({ ok: false, code: 'RATE_LIMITED', error: 'محاولات كثيرة في وضع الزائر. يرجى الانتظار.' },
      429, request, env, { 'Retry-After': String(limit.retryAfterSec) });
  }
  const answers = readAnswers(await readJsonObject(request, batch ? 512 * 1024 : 32 * 1024), batch);
  const base = normalizeExactOrigin(env.SUPABASE_URL);
  if (!base || !env.SUPABASE_SERVICE_ROLE_KEY) return unavailable();
  const read: ReadRows = async query => {
    // Cloudflare Workers (workerd) only accepts redirect: 'follow' | 'manual' (NOT 'error').
    // Using 'manual' + explicit 3xx rejection preserves anti-redirect protection natively on Cloudflare.
    const res = await fetchFn(base + '/rest/v1/' + query, {
      method: 'GET', redirect: 'manual', headers: {
        Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY, apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      },
    });
    if (res.status >= 300 && res.status < 400) {
      console.error('[guest-exam] Unexpected redirect from PostgREST', { status: res.status });
      throw new Error('Unexpected redirect');
    }
    if (!res.ok) {
      console.error('[guest-exam] PostgREST read failed', { status: res.status });
      throw new Error('Practice data unavailable');
    }
    const rows: unknown = await res.json();
    if (!Array.isArray(rows) || !rows.every(isRecord)) throw new Error('Invalid practice data');
    return rows;
  };

  const [exam] = await read('exams?id=eq.' + examId +
    '&select=id,is_published,allow_guest,allow_instant_check,folder_id,current_version_id,total_points,equal_weight&limit=1');
  if (!exam || exam.id !== examId || exam.is_published !== true || exam.allow_guest !== true ||
      typeof exam.folder_id !== 'string' || !ID.test(exam.folder_id) || (!batch && exam.allow_instant_check !== true)) return forbidden();
  const [folder] = await read('folders?id=eq.' + exam.folder_id + '&select=id,is_archived,allow_guest&limit=1');
  if (!folder || folder.is_archived !== false || folder.allow_guest !== true) return forbidden();
  if (typeof exam.current_version_id !== 'string' || !ID.test(exam.current_version_id)) return unavailable();
  const [version] = await read('exam_versions?id=eq.' + exam.current_version_id + '&exam_id=eq.' + examId + '&select=question_ids&limit=1');
  const order = version?.question_ids;
  if (!Array.isArray(order) || !order.length || order.length > MAX_QUESTIONS ||
      !order.every(id => typeof id === 'string' && ID.test(id))) return unavailable();
  const allowedIds = new Set(order);
  if (allowedIds.size !== order.length || Array.from(answers.keys()).some(id => !allowedIds.has(id))) return forbidden();

  if (batch) {
    const grade = await gradePractice(read, examId, exam, order, answers);
    return grade ? jsonResponse({ ok: true, grade }, 200, request, env) : unavailable();
  }
  const [[id, payload]] = answers;
  const [question] = await read('questions?id=eq.' + id + '&exam_id=eq.' + examId +
    '&archived_at=is.null&select=id,question_type,raw_points&limit=1');
  if (question?.id !== id || question.question_type !== payload.type) throw new RequestError(400);
  const rawPoints = parsePositiveNumber(question.raw_points);
  if (rawPoints === null) return unavailable();
  const [row] = await read('question_keys?question_id=eq.' + id + '&select=correct_answer,accepted_answers&limit=1');
  const key = toKey(id, row);
  if (!key) return unavailable();
  const raw = autoGradeQuestionRaw({ questionType: payload.type, rawPoints }, key, { payload });
  return jsonResponse({ ok: true, feedback: { isCorrect: raw === rawPoints } }, 200, request, env);
}
