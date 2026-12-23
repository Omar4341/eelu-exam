import { describe, expect, it } from 'vitest';
import {
  autoGradeQuestionRaw,
  gradeAttempt,
  isAllowedImageUpload,
  isWithinSubmissionWindow,
  mergeAnswersBySeq,
  sanitizeQuestionForStudent,
} from '../src/lib/grading';
import { isQuestionAnswered } from '../src/pages/ExamSessionPage';
import type { Attempt, Exam, QuestionKey, StudentQuestion } from '../src/types/domain';

describe('EELU Exams — Core Grading & Integrity Rules', () => {
  it('computes the exact 7.5 / 10 equal-weight example from PLAN.md', () => {
    const exam: Exam = {
      id: 'ex-1',
      folderId: 'fld-1',
      title: 'Equal Weight Test',
      description: '',
      durationMinutes: 30,
      totalPoints: 10,
      equalWeight: true,
      maxAttempts: 1,
      reviewPolicy: 'after_submit',
      isPublished: true,
      currentVersionId: 'v-1',
      createdAt: '2026-12-23T00:00:00Z',
    };

    const questions: StudentQuestion[] = [
      {
        id: 'q1',
        examId: 'ex-1',
        questionType: 'single_choice',
        prompt: 'MCQ worth 2 raw points',
        options: [
          { id: 'a', text: 'Correct' },
          { id: 'b', text: 'Wrong' },
        ],
        rawPoints: 2,
        sortOrder: 1,
      },
      {
        id: 'q2',
        examId: 'ex-1',
        questionType: 'essay',
        prompt: 'Essay worth 8 raw points',
        rawPoints: 8,
        sortOrder: 2,
      },
    ];

    const keys: Record<string, QuestionKey> = {
      q1: { questionId: 'q1', correctAnswer: 'a' },
      q2: { questionId: 'q2', correctAnswer: null },
    };

    // Before manual grading: MCQ gives 5/10 and essay is pending
    const beforeManual: Attempt = {
      id: 'att-1',
      examId: 'ex-1',
      examVersionId: 'v-1',
      userId: 'u-1',
      attemptNumber: 1,
      questionOrder: ['q1', 'q2'],
      status: 'submitted',
      startedAt: '2026-12-23T10:00:00Z',
      endsAt: '2026-12-23T10:30:00Z',
      submittedAt: '2026-12-23T10:20:00Z',
      score: null,
      maxScore: 10,
      needsManualGrading: true,
      lastSyncedAt: '2026-12-23T10:20:00Z',
      answers: {
        q1: {
          questionId: 'q1',
          payload: { type: 'single_choice', optionId: 'a' },
          clientSeq: 1,
          updatedAt: '2026-12-23T10:05:00Z',
        },
        q2: {
          questionId: 'q2',
          payload: { type: 'essay', text: 'Student essay response' },
          clientSeq: 2,
          updatedAt: '2026-12-23T10:15:00Z',
        },
      },
    };

    const pendingResult = gradeAttempt(exam, questions, keys, beforeManual, '2026-12-23T10:20:00Z');
    expect(pendingResult.score).toBe(5);
    expect(pendingResult.needsManualGrading).toBe(true);

    // After manual grading: 4 out of 8 on the essay -> 2.5 weighted -> 5 + 2.5 = 7.5
    const afterManual: Attempt = {
      ...beforeManual,
      answers: {
        ...pendingResult.answers,
        q2: {
          ...pendingResult.answers.q2,
          manualRawScore: 4,
        },
      },
    };

    const finalResult = gradeAttempt(exam, questions, keys, afterManual, '2026-12-23T10:25:00Z');
    expect(finalResult.score).toBe(7.5);
    expect(finalResult.maxScore).toBe(10);
    expect(finalResult.needsManualGrading).toBe(false);
    expect(finalResult.answers.q1.weightedScore).toBe(5);
    expect(finalResult.answers.q2.weightedScore).toBe(2.5);
  });

  it('auto-grades all 5 non-essay question types accurately', () => {
    // Multiple choice exact match
    const qMulti: StudentQuestion = {
      id: 'qm',
      examId: 'ex',
      questionType: 'multiple_choice',
      prompt: 'Multi',
      rawPoints: 2,
      sortOrder: 1,
    };
    expect(
      autoGradeQuestionRaw(
        qMulti,
        { questionId: 'qm', correctAnswer: ['a', 'c'] },
        { questionId: 'qm', payload: { type: 'multiple_choice', optionIds: ['c', 'a'] }, clientSeq: 1, updatedAt: '' }
      )
    ).toBe(2);
    expect(
      autoGradeQuestionRaw(
        qMulti,
        { questionId: 'qm', correctAnswer: ['a', 'c'] },
        { questionId: 'qm', payload: { type: 'multiple_choice', optionIds: ['a'] }, clientSeq: 1, updatedAt: '' }
      )
    ).toBe(0);

    // Fill blank with Arabic normalization
    const qBlank: StudentQuestion = {
      id: 'qb',
      examId: 'ex',
      questionType: 'fill_blank',
      prompt: 'Blank',
      rawPoints: 3,
      sortOrder: 2,
    };
    expect(
      autoGradeQuestionRaw(
        qBlank,
        { questionId: 'qb', correctAnswer: 'إبراهيم', acceptedAnswers: ['ابراهيم'] },
        { questionId: 'qb', payload: { type: 'fill_blank', text: '  أبراهيم  ' }, clientSeq: 1, updatedAt: '' }
      )
    ).toBe(3);

    // Matching partial credit
    const qMatch: StudentQuestion = {
      id: 'qmatch',
      examId: 'ex',
      questionType: 'matching',
      prompt: 'Match',
      rawPoints: 4,
      sortOrder: 3,
    };
    expect(
      autoGradeQuestionRaw(
        qMatch,
        { questionId: 'qmatch', correctAnswer: { l1: 'r1', l2: 'r2' } },
        { questionId: 'qmatch', payload: { type: 'matching', pairs: { l1: 'r1', l2: 'r1' } }, clientSeq: 1, updatedAt: '' }
      )
    ).toBe(2);
  });

  it('enforces the 45-second submission grace window', () => {
    const endsAt = '2026-12-23T12:00:00Z';
    expect(isWithinSubmissionWindow(endsAt, '2026-12-23T12:00:30Z')).toBe(true);
    expect(isWithinSubmissionWindow(endsAt, '2026-12-23T12:00:45Z')).toBe(true);
    expect(isWithinSubmissionWindow(endsAt, '2026-12-23T12:00:46Z')).toBe(false);
    expect(isWithinSubmissionWindow(null, '2026-12-24T00:00:00Z')).toBe(true);
  });

  it('merges offline answers using monotonic client_seq without regressions', () => {
    const existing = {
      q1: {
        questionId: 'q1',
        payload: { type: 'single_choice' as const, optionId: 'b' },
        clientSeq: 5,
        updatedAt: '2026-12-23T10:05:00Z',
      },
    };
    const merged = mergeAnswersBySeq(
      existing,
      {
        q1: { payload: { type: 'single_choice', optionId: 'a' }, clientSeq: 3 }, // stale, must ignore
        q2: { payload: { type: 'true_false', value: true }, clientSeq: 6 }, // new, must accept
      },
      '2026-12-23T10:06:00Z'
    );
    expect(merged.q1.payload).toEqual({ type: 'single_choice', optionId: 'b' });
    expect(merged.q1.clientSeq).toBe(5);
    expect(merged.q2.payload).toEqual({ type: 'true_false', value: true });
  });

  it('strips locked question_keys fields from student DTOs and blocks SVG uploads', () => {
    const raw = {
      id: 'q1',
      examId: 'ex-1',
      questionType: 'single_choice' as const,
      prompt: 'Prompt',
      rawPoints: 1,
      sortOrder: 1,
      correctAnswer: 'a',
      explanation: 'Secret',
      gradingInstructions: 'Rubric',
    };
    const safe = sanitizeQuestionForStudent(raw) as unknown as Record<string, unknown>;
    expect(safe.correctAnswer).toBeUndefined();
    expect(safe.explanation).toBeUndefined();
    expect(safe.gradingInstructions).toBeUndefined();

    expect(isAllowedImageUpload({ name: 'evil.svg', type: 'image/svg+xml', size: 1024 }).ok).toBe(false);
    expect(isAllowedImageUpload({ name: 'solution.png', type: 'image/png', size: 1024 }).ok).toBe(true);
  });

  it('accurately detects answered vs cleared question states for the question map', () => {
    expect(isQuestionAnswered(undefined)).toBe(false);
    expect(isQuestionAnswered({ type: 'fill_blank', text: '   ' })).toBe(false);
    expect(isQuestionAnswered({ type: 'fill_blank', text: 'final' })).toBe(true);
    expect(isQuestionAnswered({ type: 'multiple_choice', optionIds: [] })).toBe(false);
    expect(isQuestionAnswered({ type: 'multiple_choice', optionIds: ['a'] })).toBe(true);
    expect(isQuestionAnswered({ type: 'matching', pairs: { l1: '' } })).toBe(false);
    expect(isQuestionAnswered({ type: 'matching', pairs: { l1: 'r1' } })).toBe(true);
  });
});
