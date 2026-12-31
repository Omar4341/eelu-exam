import type {
  AnswerPayload,
  Attempt,
  AttemptAnswer,
  Exam,
  QuestionKey,
  StudentQuestion,
} from '../types/domain';

export const SUBMISSION_GRACE_SECONDS = 45;

export function normalizeArabicText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u0652]/g, '')
    .replace(/\s+/g, ' ');
}

/**
 * Strip any accidental key fields before sending a question object to the student client.
 */
export function sanitizeQuestionForStudent(
  q: StudentQuestion & Partial<QuestionKey>
): StudentQuestion {
  const {
    correctAnswer: _c,
    acceptedAnswers: _a,
    answerImage: _i,
    explanation: _e,
    gradingInstructions: _g,
    ...safe
  } = q;
  return safe;
}

/**
 * Validate whether an answer save or submission is still within server time + grace window.
 */
export function isWithinSubmissionWindow(
  endsAtIso: string | null,
  serverNowIso: string,
  graceSeconds: number = SUBMISSION_GRACE_SECONDS
): boolean {
  if (!endsAtIso) return true; // Untimed open exam
  const endsAtMs = new Date(endsAtIso).getTime();
  const nowMs = new Date(serverNowIso).getTime();
  return nowMs <= endsAtMs + graceSeconds * 1000;
}

/**
 * Merge incoming client answers using monotonic `client_seq` per question so stale
 * offline requests never overwrite newer answers.
 */
export function mergeAnswersBySeq(
  existing: Record<string, AttemptAnswer>,
  incoming: Record<string, { payload: AnswerPayload; clientSeq: number }>,
  nowIso: string
): Record<string, AttemptAnswer> {
  const next: Record<string, AttemptAnswer> = { ...existing };
  for (const [questionId, item] of Object.entries(incoming)) {
    const prev = next[questionId];
    if (!prev || (!prev.locked && item.clientSeq > prev.clientSeq)) {
      next[questionId] = {
        ...prev,
        questionId,
        payload: item.payload,
        clientSeq: item.clientSeq,
        updatedAt: nowIso,
      };
    }
  }
  return next;
}

/**
 * Auto-grade a single non-essay question and return its raw score in [0, rawPoints].
 * Returns `null` for essay questions (pending manual grading).
 */
export function autoGradeQuestionRaw(
  question: StudentQuestion | Pick<StudentQuestion, 'questionType' | 'rawPoints'>,
  key: QuestionKey | undefined,
  answer: AttemptAnswer | Pick<AttemptAnswer, 'payload'> | undefined
): number | null {
  if (question.questionType === 'essay') {
    return null;
  }
  if (question.questionType === 'coding') {
    return 0;
  }
  if (!key || !answer) {
    return 0;
  }

  const p = answer.payload;

  switch (question.questionType) {
    case 'single_choice': {
      if (p.type !== 'single_choice' || !p.optionId) return 0;
      return p.optionId === key.correctAnswer ? question.rawPoints : 0;
    }
    case 'true_false': {
      if (p.type !== 'true_false' || p.value === null) return 0;
      return p.value === key.correctAnswer ? question.rawPoints : 0;
    }
    case 'multiple_choice': {
      if (p.type !== 'multiple_choice') return 0;
      const expected = Array.isArray(key.correctAnswer)
        ? [...key.correctAnswer].sort()
        : [];
      const actual = [...new Set(p.optionIds)].sort();
      if (expected.length === 0) return 0;
      const exactMatch =
        expected.length === actual.length &&
        expected.every((val, idx) => val === actual[idx]);
      return exactMatch ? question.rawPoints : 0;
    }
    case 'fill_blank': {
      if (p.type !== 'fill_blank' || !p.text.trim()) return 0;
      const normalizedActual = normalizeArabicText(p.text);
      const candidates = [
        ...(typeof key.correctAnswer === 'string' ? [key.correctAnswer] : []),
        ...(key.acceptedAnswers ?? []),
      ].map(normalizeArabicText);
      return candidates.includes(normalizedActual) ? question.rawPoints : 0;
    }
    case 'matching': {
      if (p.type !== 'matching') return 0;
      const expectedMap =
        key.correctAnswer && typeof key.correctAnswer === 'object' && !Array.isArray(key.correctAnswer)
          ? (key.correctAnswer as Record<string, string>)
          : {};
      const keys = Object.keys(expectedMap);
      if (keys.length === 0) return 0;
      let correctCount = 0;
      for (const leftId of keys) {
        if (p.pairs[leftId] === expectedMap[leftId]) {
          correctCount += 1;
        }
      }
      const ratio = correctCount / keys.length;
      return round2(ratio * question.rawPoints);
    }
    default:
      return 0;
  }
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export interface GradedAttemptResult {
  score: number;
  maxScore: number;
  needsManualGrading: boolean;
  answers: Record<string, AttemptAnswer>;
}

/**
 * Grade an entire attempt using either Equal-Weight distribution (default in PLAN.md)
 * or raw-point proportionality.
 *
 * Equal-weight formula (PLAN.md example):
 *   Exam total = 10, 2 questions: Q1 (raw=2, earned=2) & Q2 essay (raw=8, earned=4)
 *   Each question share = 10 / 2 = 5
 *   Q1 weighted = (2/2) * 5 = 5.0
 *   Q2 weighted = (4/8) * 5 = 2.5
 *   Total = 7.5 / 10
 */
export function gradeAttempt(
  exam: Exam,
  questions: StudentQuestion[],
  keysByQuestionId: Record<string, QuestionKey>,
  attempt: Attempt,
  nowIso: string,
  // Practice results come from the Worker. Never interpret missing answer keys as wrong.
  practiceScores?: Readonly<Record<string, number>>
): GradedAttemptResult {
  return calculateGrade(exam, questions, keysByQuestionId, attempt, nowIso, practiceScores);
}

// The Worker needs no question text, user profile or other attempt metadata to grade practice.
export function calculateGrade(
  exam: Pick<Exam, 'equalWeight' | 'totalPoints'>,
  questions: Pick<StudentQuestion, 'id' | 'questionType' | 'rawPoints'>[],
  keysByQuestionId: Record<string, QuestionKey>,
  attempt: Pick<Attempt, 'questionOrder' | 'answers'>,
  nowIso: string,
  practiceScores?: Readonly<Record<string, number>>
): GradedAttemptResult {
  const questionMap = new Map(questions.map(q => [q.id, q]));
  const orderedQuestions = attempt.questionOrder
    .map((id) => questionMap.get(id))
    .filter((q): q is NonNullable<typeof q> => Boolean(q));

  const gradedQuestions = orderedQuestions.filter((q) => q.questionType !== 'coding');
  const gradedCount = gradedQuestions.length;
  const totalRaw = gradedQuestions.reduce((acc, q) => acc + q.rawPoints, 0);
  const effectiveMaxScore = gradedCount === 0 ? 0 : exam.totalPoints;
  const equalShare = gradedCount > 0 ? effectiveMaxScore / gradedCount : 0;

  let totalScore = 0;
  let needsManualGrading = false;
  const nextAnswers: Record<string, AttemptAnswer> = { ...attempt.answers };

  for (const q of orderedQuestions) {
    const existing = nextAnswers[q.id];
    const key = keysByQuestionId[q.id];

    if (q.questionType === 'coding') {
      nextAnswers[q.id] = {
        ...(existing ?? {
          questionId: q.id,
          payload: { type: 'coding', code: '' },
          clientSeq: 0,
          updatedAt: nowIso,
        }),
        autoRawScore: 0,
        weightedScore: 0,
      };
      continue;
    }

    const questionWeight = exam.equalWeight
      ? equalShare
      : totalRaw > 0
        ? (q.rawPoints / totalRaw) * effectiveMaxScore
        : 0;

    if (q.questionType === 'essay') {
      const manualRaw = existing?.manualRawScore;
      if (manualRaw === undefined || manualRaw === null) {
        needsManualGrading = true;
        if (existing) {
          nextAnswers[q.id] = {
            ...existing,
            autoRawScore: null,
            weightedScore: null,
          };
        }
      } else {
        const clamped = Math.max(0, Math.min(q.rawPoints, manualRaw));
        const weighted = round2((clamped / q.rawPoints) * questionWeight);
        totalScore += weighted;
        nextAnswers[q.id] = {
          ...(existing ?? {
            questionId: q.id,
            payload: { type: 'essay', text: '' },
            clientSeq: 0,
            updatedAt: nowIso,
          }),
          manualRawScore: clamped,
          weightedScore: weighted,
        };
      }
    } else {
      const autoRaw = practiceScores
        ? Math.min(q.rawPoints, Math.max(0, practiceScores[q.id] ?? 0))
        : (autoGradeQuestionRaw(q, key, existing) ?? 0);
      const contribution = q.rawPoints > 0 ? (autoRaw / q.rawPoints) * questionWeight : 0;
      const weighted = round2(contribution);
      // Practice totals are rounded once. Rounding each equal share can yield 10.02/10.
      totalScore += practiceScores ? contribution : weighted;
      nextAnswers[q.id] = {
        ...(existing ?? {
          questionId: q.id,
          payload: defaultEmptyPayload(q.questionType),
          clientSeq: 0,
          updatedAt: nowIso,
        }),
        autoRawScore: autoRaw,
        weightedScore: weighted,
      };
    }
  }

  return {
    score: round2(totalScore),
    maxScore: effectiveMaxScore,
    needsManualGrading,
    answers: nextAnswers,
  };
}

export function defaultEmptyPayload(type: StudentQuestion['questionType']): AnswerPayload {
  switch (type) {
    case 'single_choice':
      return { type: 'single_choice', optionId: null };
    case 'multiple_choice':
      return { type: 'multiple_choice', optionIds: [] };
    case 'true_false':
      return { type: 'true_false', value: null };
    case 'fill_blank':
      return { type: 'fill_blank', text: '' };
    case 'matching':
      return { type: 'matching', pairs: {} };
    case 'essay':
      return { type: 'essay', text: '' };
    case 'coding':
      return { type: 'coding', code: '' };
  }
}

/**
 * Reject SVG files for student uploads (essay attachments & ticket images) per PLAN.md.
 */
export function isAllowedImageUpload(file: { name: string; type: string; size: number }): {
  ok: boolean;
  reason?: string;
} {
  const MAX_BYTES = 2 * 1024 * 1024; // 2MB
  const lowerName = file.name.toLowerCase();
  if (file.type === 'image/svg+xml' || lowerName.endsWith('.svg')) {
    return { ok: false, reason: 'ملفات SVG غير مسموح بها لأسباب أمنية.' };
  }
  const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
  if (!allowedTypes.includes(file.type)) {
    return { ok: false, reason: 'يُسمح فقط بصور PNG أو JPG أو WebP.' };
  }
  if (file.size > MAX_BYTES) {
    return { ok: false, reason: 'حجم الصورة يجب ألا يتجاوز 2 ميجابايت.' };
  }
  return { ok: true };
}
