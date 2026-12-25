import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  AnswerPayload,
  Attempt,
  AttemptAnswer,
  Exam,
  ExamVersion,
  Folder,
  FolderResource,
  InstantCheckFeedback,
  QuestionKey,
  QuestionOption,
  QuestionType,
  ReviewPolicy,
  StudentQuestion,
} from '../types/domain';

export interface RemoteCatalogSnapshot {
  folders: Folder[];
  resources: FolderResource[];
  exams: Exam[];
  versions: ExamVersion[];
  questions: StudentQuestion[];
  attempts: Attempt[];
  adminQuestionKeys?: Record<string, QuestionKey>;
}

function mapFolder(row: Record<string, unknown>): Folder {
  return {
    id: String(row.id),
    parentId: typeof row.parent_id === 'string' ? row.parent_id : null,
    academicYearId: Number(row.academic_year_id ?? 1),
    title: String(row.title ?? ''),
    code: String(row.code ?? ''),
    description: String(row.description ?? ''),
    icon: (row.icon as Folder['icon']) ?? 'book',
    coverImageUrl: typeof row.cover_image_url === 'string' ? row.cover_image_url : undefined,
    coverFit: (row.cover_fit as Folder['coverFit']) ?? 'auto',
    allowGuest: Boolean(row.allow_guest),
    isArchived: Boolean(row.is_archived),
  };
}

function mapResource(row: Record<string, unknown>): FolderResource {
  return {
    id: String(row.id),
    folderId: String(row.folder_id),
    resourceType: (row.resource_type as FolderResource['resourceType']) ?? 'link',
    title: String(row.title ?? ''),
    url: String(row.url ?? ''),
    description: typeof row.description === 'string' ? row.description : undefined,
    durationOrSize: typeof row.duration_or_size === 'string' ? row.duration_or_size : undefined,
    allowGuest: Boolean(row.allow_guest),
    isArchived: Boolean(row.is_archived),
  };
}

function mapExam(row: Record<string, unknown>): Exam {
  return {
    id: String(row.id),
    folderId: String(row.folder_id),
    title: String(row.title ?? ''),
    description: String(row.description ?? ''),
    coverImageUrl: typeof row.cover_image_url === 'string' ? row.cover_image_url : undefined,
    durationMinutes: typeof row.duration_minutes === 'number' ? row.duration_minutes : null,
    totalPoints: Number(row.total_points ?? 10),
    equalWeight: row.equal_weight !== false,
    maxAttempts: Number(row.max_attempts ?? 0),
    reviewPolicy: (row.review_policy as ReviewPolicy) ?? 'after_submit',
    isPublished: Boolean(row.is_published),
    allowGuest: Boolean(row.allow_guest),
    shuffleQuestions: Boolean(row.shuffle_questions),
    allowInstantCheck: row.allow_instant_check !== false,
    externalUrl: typeof row.external_url === 'string' ? row.external_url : undefined,
    externalButtonText:
      typeof row.external_button_text === 'string' ? row.external_button_text : undefined,
    currentVersionId: String(row.current_version_id ?? ''),
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapVersion(row: Record<string, unknown>): ExamVersion {
  return {
    id: String(row.id),
    examId: String(row.exam_id),
    versionNumber: Number(row.version_number ?? 1),
    questionIds: Array.isArray(row.question_ids) ? row.question_ids.map(String) : [],
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapQuestion(row: Record<string, unknown>): StudentQuestion {
  return {
    id: String(row.id),
    examId: String(row.exam_id),
    questionType: (row.question_type as QuestionType) ?? 'single_choice',
    prompt: String(row.prompt ?? ''),
    codeSnippet: typeof row.code_snippet === 'string' ? row.code_snippet : undefined,
    codeLanguage: typeof row.code_language === 'string' ? row.code_language : undefined,
    mathLatex: typeof row.math_latex === 'string' ? row.math_latex : undefined,
    imageUrl: typeof row.image_url === 'string' ? row.image_url : undefined,
    options: Array.isArray(row.options) ? (row.options as QuestionOption[]) : undefined,
    matchingLeft: Array.isArray(row.matching_left)
      ? (row.matching_left as Array<{ id: string; text: string }>)
      : undefined,
    matchingRight: Array.isArray(row.matching_right)
      ? (row.matching_right as Array<{ id: string; text: string }>)
      : undefined,
    rawPoints: Number(row.raw_points ?? 1),
    unitTag: typeof row.unit_tag === 'string' ? row.unit_tag : undefined,
    sortOrder: Number(row.sort_order ?? 0),
    archivedAt: typeof row.archived_at === 'string' ? row.archived_at : null,
  };
}

function mapAttemptAnswer(row: Record<string, unknown>): AttemptAnswer {
  return {
    questionId: String(row.question_id),
    payload: (row.answer_payload as AnswerPayload) ?? { type: 'single_choice', optionId: null },
    clientSeq: Number(row.client_seq ?? 0),
    locked: Boolean(row.locked),
    instantFeedback: (row.instant_feedback as InstantCheckFeedback | undefined) ?? undefined,
    autoRawScore: typeof row.auto_raw_score === 'number' ? row.auto_raw_score : null,
    manualRawScore: typeof row.manual_raw_score === 'number' ? row.manual_raw_score : null,
    weightedScore: typeof row.weighted_score === 'number' ? row.weighted_score : null,
    graderFeedback: typeof row.grader_feedback === 'string' ? row.grader_feedback : undefined,
    gradedBy: typeof row.graded_by === 'string' ? row.graded_by : undefined,
    gradedAt: typeof row.graded_at === 'string' ? row.graded_at : undefined,
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapAttempt(row: Record<string, unknown>, answerRows: Record<string, unknown>[]): Attempt {
  const answers: Record<string, AttemptAnswer> = {};
  for (const ar of answerRows) {
    if (String(ar.attempt_id) === String(row.id)) {
      const mapped = mapAttemptAnswer(ar);
      answers[mapped.questionId] = mapped;
    }
  }
  return {
    id: String(row.id),
    examId: String(row.exam_id),
    examVersionId: String(row.exam_version_id),
    userId: String(row.user_id),
    attemptNumber: Number(row.attempt_number ?? 1),
    questionOrder: Array.isArray(row.question_order) ? row.question_order.map(String) : [],
    status: (row.status as Attempt['status']) ?? 'in_progress',
    startedAt: String(row.started_at ?? new Date().toISOString()),
    endsAt: typeof row.ends_at === 'string' ? row.ends_at : null,
    submittedAt: typeof row.submitted_at === 'string' ? row.submitted_at : null,
    score: typeof row.score === 'number' ? row.score : null,
    maxScore: Number(row.max_score ?? 10),
    needsManualGrading: Boolean(row.needs_manual_grading),
    lastSyncedAt: String(row.last_synced_at ?? new Date().toISOString()),
    answers,
  };
}

export const examService = {
  async fetchCatalogAndAttempts(options: {
    isAuthenticated: boolean;
    isVerifiedAdmin: boolean;
  }): Promise<RemoteCatalogSnapshot | null> {
    if (!isSupabaseConfigured || !supabase) return null;
    const client = supabase;

    const [foldersRes, resourcesRes, examsRes, versionsRes, questionsRes] = await Promise.all([
      client.from('folders').select('*').order('sort_order', { ascending: true }),
      client.from('folder_resources').select('*').order('sort_order', { ascending: true }),
      client.from('exams').select('*').order('created_at', { ascending: false }),
      client.from('exam_versions').select('*'),
      client.from('questions').select('*').order('sort_order', { ascending: true }),
    ]);

    const folders = ((foldersRes.data ?? []) as Record<string, unknown>[]).map(mapFolder);
    const resources = ((resourcesRes.data ?? []) as Record<string, unknown>[]).map(mapResource);
    const exams = ((examsRes.data ?? []) as Record<string, unknown>[]).map(mapExam);
    const versions = ((versionsRes.data ?? []) as Record<string, unknown>[]).map(mapVersion);
    const questions = ((questionsRes.data ?? []) as Record<string, unknown>[]).map(mapQuestion);

    let attempts: Attempt[] = [];
    if (options.isAuthenticated) {
      const [attRes, ansRes] = await Promise.all([
        client.from('attempts').select('*').order('started_at', { ascending: false }),
        client.from('attempt_answers').select('*'),
      ]);
      const ansRows = (ansRes.data ?? []) as Record<string, unknown>[];
      attempts = ((attRes.data ?? []) as Record<string, unknown>[]).map((r) =>
        mapAttempt(r, ansRows)
      );
    }

    // NEVER fetch question_keys for students or guests — ONLY verified aal2 admins!
    let adminQuestionKeys: Record<string, QuestionKey> | undefined;
    if (options.isVerifiedAdmin) {
      const keysRes = await client.from('question_keys').select('*');
      if (!keysRes.error && Array.isArray(keysRes.data)) {
        adminQuestionKeys = {};
        for (const row of keysRes.data as Record<string, unknown>[]) {
          const qid = String(row.question_id);
          adminQuestionKeys[qid] = {
            questionId: qid,
            correctAnswer: (row.correct_answer as QuestionKey['correctAnswer']) ?? null,
            acceptedAnswers: Array.isArray(row.accepted_answers)
              ? row.accepted_answers.map(String)
              : undefined,
            answerImage: typeof row.answer_image === 'string' ? row.answer_image : undefined,
            explanation: typeof row.explanation === 'string' ? row.explanation : undefined,
            gradingInstructions:
              typeof row.grading_instructions === 'string' ? row.grading_instructions : undefined,
          };
        }
      }
    }

    return {
      folders,
      resources,
      exams,
      versions,
      questions,
      attempts,
      adminQuestionKeys,
    };
  },

  async startAttemptRemote(examId: string) {
    if (!isSupabaseConfigured || !supabase) return null;
    return supabase.rpc('start_attempt', { p_exam_id: examId });
  },

  async saveAnswersRemote(
    attemptId: string,
    answers: Record<string, AnswerPayload>,
    clientSeq: number
  ) {
    if (!isSupabaseConfigured || !supabase) return null;
    return supabase.rpc('save_attempt_answers', {
      p_attempt_id: attemptId,
      p_answers: answers,
      p_client_seq: clientSeq,
    });
  },

  /**
   * Calls server RPC `lock_and_check_answer`: LOCKS the answer FIRST in Postgres
   * before evaluating `question_keys` and returning feedback for that single question.
   */
  async lockAndCheckAnswerRemote(
    attemptId: string,
    questionId: string,
    payload: AnswerPayload,
    clientSeq: number
  ) {
    if (!isSupabaseConfigured || !supabase) return null;
    return supabase.rpc('lock_and_check_answer', {
      p_attempt_id: attemptId,
      p_question_id: questionId,
      p_payload: payload,
      p_client_seq: clientSeq,
    });
  },

  async submitAttemptRemote(
    attemptId: string,
    finalAnswers: Record<string, AnswerPayload>,
    clientSeq: number
  ) {
    if (!isSupabaseConfigured || !supabase) return null;
    return supabase.rpc('submit_attempt', {
      p_attempt_id: attemptId,
      p_final_answers: finalAnswers,
      p_client_seq: clientSeq,
    });
  },

  async fetchAttemptReviewKeysRemote(attemptId: string): Promise<Record<string, QuestionKey>> {
    if (!isSupabaseConfigured || !supabase) return {};
    const res = await supabase.rpc('get_attempt_review_keys', { p_attempt_id: attemptId });
    if (res.error || !Array.isArray(res.data)) return {};
    const map: Record<string, QuestionKey> = {};
    for (const row of res.data as Record<string, unknown>[]) {
      const qid = String(row.question_id);
      map[qid] = {
        questionId: qid,
        correctAnswer: (row.correct_answer as QuestionKey['correctAnswer']) ?? null,
        acceptedAnswers: Array.isArray(row.accepted_answers)
          ? row.accepted_answers.map(String)
          : undefined,
        answerImage: typeof row.answer_image === 'string' ? row.answer_image : undefined,
        explanation: typeof row.explanation === 'string' ? row.explanation : undefined,
      };
    }
    return map;
  },

  /**
   * Rate-limited guest check via Worker (`POST /api/public/exams/:examId/check-answer`).
   * Keeps `question_keys` completely inaccessible to `anon` browsers!
   */
  async checkGuestAnswerRemote(
    examId: string,
    questionId: string,
    payload: AnswerPayload
  ): Promise<{ ok: boolean; feedback?: InstantCheckFeedback; error?: string }> {
    try {
      const res = await fetch(`/api/public/exams/${encodeURIComponent(examId)}/check-answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId, payload }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        feedback?: InstantCheckFeedback;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        return { ok: false, error: data.error ?? 'تعذر التحقق من الإجابة حالياً.' };
      }
      return { ok: true, feedback: data.feedback };
    } catch {
      return { ok: false, error: 'تعذر الاتصال بالخادم.' };
    }
  },

  async gradeEssayRemote(
    attemptId: string,
    questionId: string,
    manualScore: number,
    feedback: string,
    reason: string
  ) {
    if (!isSupabaseConfigured || !supabase) return null;
    return supabase.rpc('grade_essay_answer', {
      p_attempt_id: attemptId,
      p_question_id: questionId,
      p_manual_score: manualScore,
      p_feedback: feedback,
      p_reason: reason,
    });
  },
};
