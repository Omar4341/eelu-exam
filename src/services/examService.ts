import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { extractServerFileId } from './fileService';
import { mapStudyGuideRow, normalizeUnitReviews } from './studyGuideService';
import type {
  AnswerPayload,
  Attempt,
  AttemptAnswer,
  ChapterStudyGuide,
  Exam,
  ExamPdfBundle,
  ExamVersion,
  Folder,
  FolderResource,
  InstantCheckFeedback,
  PracticeGrade,
  QuestionKey,
  QuestionOption,
  QuestionType,
  ReviewPolicy,
  StudentQuestion,
} from '../types/domain';

export interface RemoteCatalogSnapshot {
  folders: Folder[];
  resources: FolderResource[];
  studyGuides: ChapterStudyGuide[];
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
    isExamFolder: Boolean(row.is_exam_folder),
    isArchived: Boolean(row.is_archived),
  };
}

function mapResource(row: Record<string, unknown>): FolderResource {
  const url = String(row.url ?? '');
  return {
    id: String(row.id),
    folderId: String(row.folder_id),
    resourceType: (row.resource_type as FolderResource['resourceType']) ?? 'link',
    title: String(row.title ?? ''),
    url,
    thumbnailUrl: typeof row.thumbnail_url === 'string' ? row.thumbnail_url : undefined,
    fileId: extractServerFileId(url) ?? undefined,
    description: typeof row.description === 'string' ? row.description : undefined,
    durationOrSize: typeof row.duration_or_size === 'string' ? row.duration_or_size : undefined,
    sortOrder: typeof row.sort_order === 'number' ? row.sort_order : 0,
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
    allowPdfDownload: Boolean(row.allow_pdf_download),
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
    aiGradingEnabled: Boolean(row.ai_grading_enabled),
    archivedAt: typeof row.archived_at === 'string' ? row.archived_at : null,
  };
}

function mapAttemptAnswer(row: Record<string, unknown>): AttemptAnswer {
  const autoRaw =
    row.auto_raw_score !== null && row.auto_raw_score !== undefined && Number.isFinite(Number(row.auto_raw_score))
      ? Number(row.auto_raw_score)
      : null;
  const manualRaw =
    row.manual_raw_score !== null && row.manual_raw_score !== undefined && Number.isFinite(Number(row.manual_raw_score))
      ? Number(row.manual_raw_score)
      : null;
  const weighted =
    row.weighted_score !== null && row.weighted_score !== undefined && Number.isFinite(Number(row.weighted_score))
      ? Number(row.weighted_score)
      : null;
  return {
    questionId: String(row.question_id),
    payload: (row.answer_payload as AnswerPayload) ?? { type: 'single_choice', optionId: null },
    clientSeq: Number(row.client_seq ?? 0),
    locked: Boolean(row.locked),
    instantFeedback: (row.instant_feedback as InstantCheckFeedback | undefined) ?? undefined,
    autoRawScore: autoRaw,
    manualRawScore: manualRaw,
    weightedScore: weighted,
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

// Keep stalled requests from blocking the attempt's entire save/submit queue.
function requestDeadline() {
  return typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(15_000) : new AbortController().signal;
}

export const examService = {
  async fetchCatalogAndAttempts(options: {
    isAuthenticated: boolean;
    isVerifiedAdmin: boolean;
  }): Promise<RemoteCatalogSnapshot | null> {
    if (!isSupabaseConfigured || !supabase) return null;
    const client = supabase;

    const [
      foldersRes,
      resourcesRes,
      studyGuidesRes,
      examsRes,
      versionsRes,
      questionsRes,
      attRes,
      ansRes,
      keysRes,
    ] = await Promise.all([
      client.from('folders').select('*').order('sort_order', { ascending: true }),
      client
        .from('folder_resources')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
      client.from('exam_study_guides').select('*'),
      client.from('exams').select('*').order('created_at', { ascending: false }),
      client.from('exam_versions').select('*'),
      client.from('questions').select('*').order('sort_order', { ascending: true }),
      options.isAuthenticated
        ? client.from('attempts').select('*').order('started_at', { ascending: false })
        : Promise.resolve({ data: null, error: null }),
      options.isAuthenticated
        ? client.from('attempt_answers').select('*')
        : Promise.resolve({ data: null, error: null }),
      // NEVER fetch question_keys for students or guests — ONLY verified aal2 admins!
      options.isVerifiedAdmin
        ? client.from('question_keys').select('*')
        : Promise.resolve({ data: null, error: null }),
    ]);

    const folders = ((foldersRes.data ?? []) as Record<string, unknown>[]).map(mapFolder);
    const resources = ((resourcesRes.data ?? []) as Record<string, unknown>[]).map(mapResource);
    const studyGuides = ((studyGuidesRes.data ?? []) as Record<string, unknown>[]).map(mapStudyGuideRow);
    const exams = ((examsRes.data ?? []) as Record<string, unknown>[]).map(mapExam);
    const versions = ((versionsRes.data ?? []) as Record<string, unknown>[]).map(mapVersion);
    const questions = ((questionsRes.data ?? []) as Record<string, unknown>[]).map(mapQuestion);

    let attempts: Attempt[] = [];
    if (options.isAuthenticated) {
      const ansRows = (ansRes.data ?? []) as Record<string, unknown>[];
      attempts = ((attRes.data ?? []) as Record<string, unknown>[]).map((r) =>
        mapAttempt(r, ansRows)
      );
    }

    let adminQuestionKeys: Record<string, QuestionKey> | undefined;
    if (options.isVerifiedAdmin && !keysRes.error && Array.isArray(keysRes.data)) {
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

    return {
      folders,
      resources,
      studyGuides,
      exams,
      versions,
      questions,
      attempts,
      adminQuestionKeys,
    };
  },

  async startAttemptRemote(examId: string) {
    if (!isSupabaseConfigured || !supabase) return null;
    return supabase.rpc('start_attempt', { p_exam_id: examId }).abortSignal(requestDeadline());
  },

  /** Read one authoritative attempt, including its answers, independent of catalog pagination. */
  async fetchAttemptRemote(attemptId: string, userId: string): Promise<Attempt | null> {
    if (!isSupabaseConfigured || !supabase) return null;
    const result = await supabase.from('attempts').select('*')
      .eq('id', attemptId).eq('user_id', userId).abortSignal(requestDeadline()).maybeSingle();
    if (result.error || !result.data || result.data.id !== attemptId || result.data.user_id !== userId ||
        !['in_progress', 'submitted', 'graded', 'terminated'].includes(result.data.status) ||
        !Array.isArray(result.data.question_order) || !Number.isFinite(result.data.max_score) || result.data.max_score < 0 ||
        (result.data.ends_at !== null && !Number.isFinite(Date.parse(result.data.ends_at)))) return null;
    const rows: Record<string, unknown>[] = [];
    // Explicit range and stable ordering also work for exams larger than one PostgREST page.
    const pageSize = 500;
    for (let start = 0; ; start += pageSize) {
      const page = await supabase.from('attempt_answers').select('*')
        .eq('attempt_id', attemptId).order('question_id').range(start, start + pageSize - 1).abortSignal(requestDeadline());
      if (page.error || !page.data) return null;
      rows.push(...page.data);
      if (page.data.length < pageSize) break;
    }
    return mapAttempt(result.data, rows);
  },

  /** Load only questions newly assigned by start_attempt, after their RLS grant takes effect. */
  async fetchAttemptQuestionsRemote(examId: string, ids: string[]): Promise<StudentQuestion[] | null> {
    if (!isSupabaseConfigured || !supabase) return null;
    const questions: StudentQuestion[] = [];
    // Bound the PostgREST query length even for a large imported exam.
    const pageSize = 60;
    for (let start = 0; start < ids.length; start += pageSize) {
      const page = ids.slice(start, start + pageSize);
      const { data, error } = await supabase.from('questions').select('*')
        .eq('exam_id', examId).is('archived_at', null).in('id', page).abortSignal(requestDeadline());
      if (error || !Array.isArray(data) || data.length !== page.length) return null;
      questions.push(...data.map(mapQuestion));
    }
    return questions;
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
    }).abortSignal(requestDeadline());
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
    }).abortSignal(requestDeadline());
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
    }).abortSignal(requestDeadline());
  },

  async fetchAttemptReviewKeysRemote(attemptId: string): Promise<Record<string, QuestionKey> | null> {
    if (!isSupabaseConfigured || !supabase) return null;
    const res = await supabase.rpc('get_attempt_review_keys', { p_attempt_id: attemptId }).abortSignal(requestDeadline());
    if (res.error || !Array.isArray(res.data)) return null;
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
  ): Promise<{ ok: boolean; feedback?: Pick<InstantCheckFeedback, 'isCorrect'>; error?: string }> {
    try {
      const res = await fetch(`/api/public/exams/${encodeURIComponent(examId)}/check-answer`, {
        method: 'POST', signal: requestDeadline(),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId, payload }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        feedback?: Pick<InstantCheckFeedback, 'isCorrect'>;
        error?: string;
      };
      if (!res.ok || data.ok !== true || typeof data.feedback?.isCorrect !== 'boolean') {
        return { ok: false, error: data.error ?? 'تعذر التحقق من الإجابة حالياً.' };
      }
      return { ok: true, feedback: { isCorrect: data.feedback.isCorrect } };
    } catch {
      return { ok: false, error: 'تعذر الاتصال بالخادم.' };
    }
  },

  async gradeGuestAnswersRemote(
    examId: string,
    answers: Record<string, AnswerPayload>
  ): Promise<PracticeGrade | null> {
    const res = await fetch('/api/public/exams/' + encodeURIComponent(examId) + '/grade', {
      method: 'POST', signal: requestDeadline(),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; grade?: PracticeGrade };
    return data?.ok === true && data.grade ? data.grade : null;
  },

  async createFolderRemote(
    folder: Folder,
    createdBy?: string | null
  ): Promise<{ ok: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { ok: true };
    const { error } = await supabase.from('folders').insert({
      id: folder.id,
      parent_id: folder.parentId ?? null,
      academic_year_id: folder.academicYearId,
      title: folder.title,
      code: folder.code || null,
      description: folder.description || null,
      icon: folder.icon,
      cover_image_url: folder.coverImageUrl ?? null,
      cover_fit: folder.coverFit ?? 'auto',
      allow_guest: Boolean(folder.allowGuest),
      is_exam_folder: Boolean(folder.isExamFolder),
      is_archived: Boolean(folder.isArchived),
      created_by: createdBy ?? null,
    });
    return error ? { ok: false, error: error.message } : { ok: true };
  },

  async updateFolderRemote(
    folderId: string,
    patch: Partial<Omit<Folder, 'id'>>
  ): Promise<{ ok: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { ok: true };
    const dbPatch: Record<string, unknown> = {};
    if (patch.parentId !== undefined) dbPatch.parent_id = patch.parentId ?? null;
    if (patch.academicYearId !== undefined) dbPatch.academic_year_id = patch.academicYearId;
    if (patch.title !== undefined) dbPatch.title = patch.title;
    if (patch.code !== undefined) dbPatch.code = patch.code || null;
    if (patch.description !== undefined) dbPatch.description = patch.description || null;
    if (patch.icon !== undefined) dbPatch.icon = patch.icon;
    if ('coverImageUrl' in patch) dbPatch.cover_image_url = patch.coverImageUrl ?? null;
    if (patch.coverFit !== undefined) dbPatch.cover_fit = patch.coverFit;
    if (patch.allowGuest !== undefined) dbPatch.allow_guest = Boolean(patch.allowGuest);
    if (patch.isExamFolder !== undefined) dbPatch.is_exam_folder = Boolean(patch.isExamFolder);
    if (patch.isArchived !== undefined) dbPatch.is_archived = Boolean(patch.isArchived);
    if (Object.keys(dbPatch).length === 0) return { ok: true };

    const { error } = await supabase.from('folders').update(dbPatch).eq('id', folderId);
    return error ? { ok: false, error: error.message } : { ok: true };
  },

  async setFolderTreeGuestAccessRemote(
    folderIds: string[],
    examIds: string[],
    allowGuest: boolean
  ): Promise<{ ok: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { ok: true };
    const tasks: Array<PromiseLike<{ error: { message: string } | null }>> = [];
    if (folderIds.length > 0) {
      tasks.push(
        supabase.from('folders').update({ allow_guest: allowGuest }).in('id', folderIds),
        supabase.from('folder_resources').update({ allow_guest: allowGuest }).in('folder_id', folderIds)
      );
    }
    if (examIds.length > 0) {
      tasks.push(
        supabase.from('exams').update({ allow_guest: allowGuest }).in('id', examIds),
        supabase.from('exam_study_guides').update({ allow_guest: allowGuest }).in('exam_id', examIds)
      );
    }
    const results = await Promise.all(tasks);
    const failed = results.find((r) => r.error);
    return failed?.error ? { ok: false, error: failed.error.message } : { ok: true };
  },

  async deleteFolderRemote(
    rootFolderId: string,
    actorId?: string | null
  ): Promise<{ ok: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { ok: true };
    if (!actorId) return { ok: false, error: 'Missing admin session' };
    const { error } = await supabase.rpc('admin_delete_folder', {
      p_actor_id: actorId,
      p_folder_id: rootFolderId,
    });
    return error ? { ok: false, error: error.message } : { ok: true };
  },

  async addFolderResourceRemote(res: FolderResource): Promise<{ ok: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { ok: true };
    const { error } = await supabase.from('folder_resources').insert({
      id: res.id,
      folder_id: res.folderId,
      resource_type: res.resourceType,
      title: res.title,
      url: res.url,
      thumbnail_url: res.thumbnailUrl ?? null,
      description: res.description ?? null,
      duration_or_size: res.durationOrSize ?? null,
      sort_order: typeof res.sortOrder === 'number' ? res.sortOrder : 0,
      allow_guest: Boolean(res.allowGuest),
      is_archived: Boolean(res.isArchived),
    });
    return error ? { ok: false, error: error.message } : { ok: true };
  },

  async reorderFolderResourcesRemote(
    folderId: string,
    orderedIds: string[]
  ): Promise<{ ok: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase || orderedIds.length === 0) return { ok: true };
    const BATCH_SIZE = 10;
    for (let start = 0; start < orderedIds.length; start += BATCH_SIZE) {
      const slice = orderedIds.slice(start, start + BATCH_SIZE);
      const results = await Promise.all(
        slice.map((id, offset) =>
          supabase!
            .from('folder_resources')
            .update({ sort_order: start + offset })
            .eq('id', id)
            .eq('folder_id', folderId)
        )
      );
      const failed = results.find((r) => r.error);
      if (failed?.error) {
        return { ok: false, error: failed.error.message };
      }
    }
    return { ok: true };
  },

  async updateFolderResourceThumbnailRemote(
    resourceId: string,
    thumbnailUrl: string | null
  ): Promise<{ ok: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { ok: true };
    const { error } = await supabase
      .from('folder_resources')
      .update({ thumbnail_url: thumbnailUrl })
      .eq('id', resourceId);
    return error ? { ok: false, error: error.message } : { ok: true };
  },

  async updateFolderResourceDurationRemote(
    resourceId: string,
    durationOrSize: string | null
  ): Promise<{ ok: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { ok: true };
    const { error } = await supabase
      .from('folder_resources')
      .update({ duration_or_size: durationOrSize })
      .eq('id', resourceId);
    return error ? { ok: false, error: error.message } : { ok: true };
  },

  async archiveFolderResourceRemote(resourceId: string): Promise<{ ok: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { ok: true };
    const { error } = await supabase
      .from('folder_resources')
      .update({ is_archived: true })
      .eq('id', resourceId);
    return error ? { ok: false, error: error.message } : { ok: true };
  },

  async createExamRemote(
    exam: Exam,
    version: ExamVersion,
    createdBy?: string | null
  ): Promise<{ ok: boolean; error?: string; code?: string; conflict?: boolean }> {
    if (!isSupabaseConfigured || !supabase) return { ok: true };
    if (!createdBy) return { ok: false, code: '42501', error: 'Missing admin session' };
    const { error } = await supabase.rpc('admin_create_exam', {
      p_actor_id: createdBy,
      p_exam_id: exam.id,
      p_version_id: version.id,
      p_exam: {
        folder_id: exam.folderId,
        title: exam.title,
        description: exam.description || null,
        cover_image_url: exam.coverImageUrl ?? null,
        duration_minutes: exam.durationMinutes,
        total_points: exam.totalPoints,
        equal_weight: exam.equalWeight,
        max_attempts: exam.maxAttempts,
        review_policy: exam.reviewPolicy,
        is_published: exam.isPublished,
        allow_guest: Boolean(exam.allowGuest),
        shuffle_questions: Boolean(exam.shuffleQuestions),
        allow_instant_check: exam.allowInstantCheck !== false,
        allow_pdf_download: Boolean(exam.allowPdfDownload),
        external_url: exam.externalUrl ?? null,
        external_button_text: exam.externalButtonText ?? null,
      },
    });
    if (error) {
      return {
        ok: false,
        error: error.message,
        code: error.code,
        conflict: error.code === 'PT409' || error.code === '23505',
      };
    }
    return { ok: true };
  },

  async updateExamRemote(
    examId: string,
    patch: Partial<Omit<Exam, 'id' | 'currentVersionId' | 'createdAt'>>
  ): Promise<{ ok: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { ok: true };
    const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.folderId !== undefined) dbPatch.folder_id = patch.folderId;
    if (patch.title !== undefined) dbPatch.title = patch.title;
    if (patch.description !== undefined) dbPatch.description = patch.description || null;
    if ('coverImageUrl' in patch) dbPatch.cover_image_url = patch.coverImageUrl ?? null;
    if ('durationMinutes' in patch) dbPatch.duration_minutes = patch.durationMinutes ?? null;
    if (patch.totalPoints !== undefined) dbPatch.total_points = patch.totalPoints;
    if (patch.equalWeight !== undefined) dbPatch.equal_weight = patch.equalWeight;
    if (patch.maxAttempts !== undefined) dbPatch.max_attempts = patch.maxAttempts;
    if (patch.reviewPolicy !== undefined) dbPatch.review_policy = patch.reviewPolicy;
    if (patch.isPublished !== undefined) dbPatch.is_published = patch.isPublished;
    if (patch.allowGuest !== undefined) dbPatch.allow_guest = Boolean(patch.allowGuest);
    if (patch.shuffleQuestions !== undefined) dbPatch.shuffle_questions = Boolean(patch.shuffleQuestions);
    if (patch.allowInstantCheck !== undefined) dbPatch.allow_instant_check = Boolean(patch.allowInstantCheck);
    if (patch.allowPdfDownload !== undefined) dbPatch.allow_pdf_download = Boolean(patch.allowPdfDownload);
    if ('externalUrl' in patch) dbPatch.external_url = patch.externalUrl ?? null;
    if ('externalButtonText' in patch) dbPatch.external_button_text = patch.externalButtonText ?? null;

    const { error } = await supabase.from('exams').update(dbPatch).eq('id', examId);
    return error ? { ok: false, error: error.message } : { ok: true };
  },

  async deleteExamRemote(
    examId: string,
    actorId?: string | null
  ): Promise<{ ok: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { ok: true };
    if (!actorId) return { ok: false, error: 'Missing admin session' };
    const { error } = await supabase.rpc('admin_delete_exam', {
      p_actor_id: actorId,
      p_exam_id: examId,
    });
    return error ? { ok: false, error: error.message } : { ok: true };
  },

  async addQuestionsWithKeysRemote(
    questions: StudentQuestion[],
    keys: QuestionKey[],
    newVersion: ExamVersion,
    createdBy?: string | null,
    baseVersionId?: string
  ): Promise<{
    ok: boolean;
    error?: string;
    code?: string;
    conflict?: boolean;
    versionNumber?: number;
    questionIds?: string[];
    firstSortOrder?: number;
    totalPoints?: number;
  }> {
    if (!isSupabaseConfigured || !supabase || questions.length === 0) return { ok: true };
    if (!createdBy || !baseVersionId) {
      return { ok: false, code: '42501', error: 'Missing admin session or base version' };
    }

    const keyById = new Map(keys.map((k) => [k.questionId, k]));
    const items = questions.map((q) => {
      const k = keyById.get(q.id);
      return {
        id: q.id,
        question_type: q.questionType,
        prompt: q.prompt,
        code_snippet: q.codeSnippet ?? null,
        code_language: q.codeLanguage ?? null,
        math_latex: q.mathLatex ?? null,
        image_url: q.imageUrl ?? null,
        options: q.options ?? null,
        matching_left: q.matchingLeft ?? null,
        matching_right: q.matchingRight ?? null,
        raw_points: q.rawPoints,
        unit_tag: q.unitTag ?? null,
        ai_grading_enabled: q.questionType === 'essay' ? Boolean(q.aiGradingEnabled) : false,
        key: {
          correct_answer: k?.correctAnswer ?? null,
          accepted_answers: k?.acceptedAnswers ?? null,
          answer_image: k?.answerImage ?? null,
          explanation: k?.explanation ?? null,
          grading_instructions: k?.gradingInstructions ?? null,
        },
      };
    });

    const { data, error } = await supabase.rpc('admin_append_exam_questions', {
      p_actor_id: createdBy,
      p_exam_id: newVersion.examId,
      p_base_version_id: baseVersionId,
      p_version_id: newVersion.id,
      p_items: items,
    });
    if (error) {
      return {
        ok: false,
        error: error.message,
        code: error.code,
        conflict: error.code === 'PT409',
      };
    }

    const row = (data && typeof data === 'object' ? (data as Record<string, unknown>) : {}) as Record<
      string,
      unknown
    >;
    const parsedTotal = Number(row.total_points);
    return {
      ok: true,
      versionNumber: typeof row.version_number === 'number' ? row.version_number : undefined,
      questionIds: Array.isArray(row.question_ids) ? row.question_ids.map(String) : undefined,
      firstSortOrder: typeof row.first_sort_order === 'number' ? row.first_sort_order : undefined,
      totalPoints: Number.isFinite(parsedTotal) && parsedTotal >= 0 ? parsedTotal : undefined,
    };
  },

  async updateQuestionWithKeyRemote(
    examId: string,
    question: StudentQuestion,
    key: QuestionKey,
    actorId?: string | null
  ): Promise<{ ok: boolean; error?: string; code?: string; totalPoints?: number }> {
    if (!isSupabaseConfigured || !supabase) return { ok: true };
    if (!actorId) return { ok: false, code: '42501', error: 'Missing admin session' };

    const { data, error } = await supabase.rpc('admin_update_question', {
      p_actor_id: actorId,
      p_exam_id: examId,
      p_question_id: question.id,
      p_question: {
        question_type: question.questionType,
        prompt: question.prompt,
        code_snippet: question.codeSnippet ?? null,
        code_language: question.codeLanguage ?? null,
        math_latex: question.mathLatex ?? null,
        image_url: question.imageUrl ?? null,
        options: question.options ?? null,
        matching_left: question.matchingLeft ?? null,
        matching_right: question.matchingRight ?? null,
        raw_points: question.rawPoints,
        unit_tag: question.unitTag ?? null,
        ai_grading_enabled: question.questionType === 'essay' ? Boolean(question.aiGradingEnabled) : false,
      },
      p_key: {
        correct_answer: key.correctAnswer ?? null,
        accepted_answers: key.acceptedAnswers ?? null,
        answer_image: key.answerImage ?? null,
        explanation: key.explanation ?? null,
        grading_instructions: key.gradingInstructions ?? null,
      },
    });
    if (error) {
      return { ok: false, error: error.message, code: error.code };
    }
    const row = (data && typeof data === 'object' ? (data as Record<string, unknown>) : {}) as Record<
      string,
      unknown
    >;
    const parsedTotal = Number(row.total_points);
    return {
      ok: true,
      totalPoints: Number.isFinite(parsedTotal) && parsedTotal >= 0 ? parsedTotal : undefined,
    };
  },

  async gradeEssayInstantRemote(
    attemptId: string,
    questionId: string,
    payload: AnswerPayload,
    clientSeq: number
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
  }> {
    if (!isSupabaseConfigured || !supabase) {
      return { ok: false, error: 'التصحيح التلقائي بالذكاء الاصطناعي يتطلب الاتصال بالخادم.' };
    }
    const { data: sess } = await supabase.auth.getSession();
    const token = sess.session?.access_token;
    if (!token) return { ok: false, error: 'يرجى تسجيل الدخول أولاً.' };

    // Up to 2 attempts: safely handles transient mobile/edge connection drops
    // because the server RPC `apply_instant_ai_essay_grade` is strictly idempotent.
    for (let attemptIdx = 0; attemptIdx < 2; attemptIdx += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30_000);
      try {
        const res = await fetch(
          `/api/attempts/${encodeURIComponent(attemptId)}/grade-essay-instant`,
          {
            method: 'POST',
            signal: controller.signal,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ questionId, payload, clientSeq }),
          }
        );
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          locked?: boolean;
          alreadyLocked?: boolean;
          rawScore?: number;
          maxPoints?: number;
          weightedScore?: number;
          graderFeedback?: string;
          feedback?: InstantCheckFeedback;
          error?: string;
        };
        if (res.ok && data.ok === true && data.feedback) {
          return {
            ok: true,
            locked: data.locked !== false,
            alreadyLocked: Boolean(data.alreadyLocked),
            rawScore: data.rawScore,
            maxPoints: data.maxPoints,
            weightedScore: data.weightedScore,
            graderFeedback: data.graderFeedback,
            feedback: data.feedback,
          };
        }
        // Only retry on transient 502/503/504 gateway errors; return deterministic 4xx immediately
        if (attemptIdx === 0 && [502, 503, 504].includes(res.status)) {
          await new Promise((r) => setTimeout(r, 600));
          continue;
        }
        return {
          ok: false,
          error: data.error ?? 'تعذر تصحيح السؤال بالذكاء الاصطناعي حالياً. حاول مرة أخرى.',
        };
      } catch {
        if (attemptIdx === 0) {
          await new Promise((r) => setTimeout(r, 600));
          continue;
        }
        return { ok: false, error: 'تعذر الاتصال بخدمة التصحيح الذكي. تأكد من الإنترنت وحاول مجدداً.' };
      } finally {
        clearTimeout(timer);
      }
    }
    return { ok: false, error: 'تعذر الاتصال بخدمة التصحيح الذكي. تأكد من الإنترنت وحاول مجدداً.' };
  },

  async gradeAiEssaysRemote(attemptId: string): Promise<{
    ok: boolean;
    gradedCount?: number;
    score?: number;
    maxScore?: number;
    status?: string;
    needsManualGrading?: boolean;
    error?: string;
  }> {
    if (!isSupabaseConfigured || !supabase) return { ok: true, gradedCount: 0 };
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) return { ok: false, error: 'Missing session' };

      const res = await fetch(`/api/attempts/${encodeURIComponent(attemptId)}/grade-ai-essays`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        gradedCount?: number;
        score?: number;
        maxScore?: number;
        status?: string;
        needsManualGrading?: boolean;
        error?: string;
      };
      if (!res.ok || data.ok !== true) {
        return { ok: false, error: data.error ?? 'تعذر التصحيح بالذكاء الاصطناعي حالياً.' };
      }
      return {
        ok: true,
        gradedCount: data.gradedCount ?? 0,
        score: data.score,
        maxScore: data.maxScore,
        status: data.status,
        needsManualGrading: data.needsManualGrading,
      };
    } catch {
      return { ok: false, error: 'تعذر الاتصال بخدمة التصحيح الذكي.' };
    }
  },

  async explainQuestionRemote(
    attemptId: string,
    questionId: string
  ): Promise<{ ok: boolean; explanation?: string; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { ok: false, error: 'خدمة الشرح بالذكاء الاصطناعي تتطلب الاتصال بالخادم.' };
    }
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) return { ok: false, error: 'يرجى تسجيل الدخول أولاً.' };

      const res = await fetch('/api/ai/explain-question', {
        method: 'POST',
        signal: requestDeadline(),
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ attemptId, questionId }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        explanation?: string;
        error?: string;
      };
      if (!res.ok || data.ok !== true || !data.explanation) {
        return { ok: false, error: data.error ?? 'تعذر توليد شرح السؤال حالياً.' };
      }
      return { ok: true, explanation: data.explanation };
    } catch {
      return { ok: false, error: 'تعذر الاتصال بخدمة الشرح الذكي.' };
    }
  },

  async archiveQuestionRemote(
    questionId: string,
    archivedAt: string,
    newVersion: ExamVersion,
    createdBy?: string | null,
    baseVersionId?: string
  ): Promise<{ ok: boolean; error?: string; code?: string; conflict?: boolean; totalPoints?: number }> {
    if (!isSupabaseConfigured || !supabase) return { ok: true };
    if (!createdBy || !baseVersionId) {
      return { ok: false, code: '42501', error: 'Missing admin session or base version' };
    }
    const { data, error } = await supabase.rpc('admin_archive_question', {
      p_actor_id: createdBy,
      p_exam_id: newVersion.examId,
      p_question_id: questionId,
      p_base_version_id: baseVersionId,
      p_version_id: newVersion.id,
      p_archived_at: archivedAt,
    });
    if (error) {
      return { ok: false, error: error.message, code: error.code, conflict: error.code === 'PT409' };
    }
    const row = (data && typeof data === 'object' ? (data as Record<string, unknown>) : {}) as Record<
      string,
      unknown
    >;
    const parsedTotal = Number(row.total_points);
    return {
      ok: true,
      totalPoints: Number.isFinite(parsedTotal) && parsedTotal >= 0 ? parsedTotal : undefined,
    };
  },

  async syncQuestionOrderAndTagsRemote(
    examId: string,
    updatedQuestions: Array<{ id: string; sortOrder: number; unitTag?: string }>,
    versionId: string | undefined,
    orderedIds: string[],
    actorId?: string | null
  ): Promise<{ ok: boolean; error?: string; conflict?: boolean }> {
    if (!isSupabaseConfigured || !supabase) return { ok: true };
    if (!actorId || !versionId) {
      return { ok: false, error: 'Missing admin session or version' };
    }
    const { error } = await supabase.rpc('admin_sync_question_order_and_tags', {
      p_actor_id: actorId,
      p_exam_id: examId,
      p_base_version_id: versionId,
      p_updates: updatedQuestions.map((q) => ({
        id: q.id,
        sort_order: q.sortOrder,
        unit_tag: q.unitTag ?? null,
      })),
      p_ordered_ids: orderedIds,
    });
    if (error) {
      return { ok: false, error: error.message, conflict: error.code === 'PT409' };
    }
    return { ok: true };
  },

  async fetchExamPdfBundleRemote(
    examId: string,
    includeAnswers: boolean
  ): Promise<{ ok: boolean; bundle?: ExamPdfBundle; code?: string; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return { ok: false, code: 'LOCAL_MODE', error: 'Supabase is not configured' };
    }
    const { data, error } = await supabase.rpc('get_exam_pdf_bundle', {
      p_exam_id: examId,
      p_include_answers: includeAnswers,
    });
    if (error) {
      return { ok: false, code: error.code, error: error.message };
    }
    const raw = (data && typeof data === 'object' ? (data as Record<string, unknown>) : null);
    if (!raw || !raw.exam || typeof raw.exam !== 'object') {
      return { ok: false, error: 'Invalid exam PDF bundle response' };
    }
    const exam = mapExam(raw.exam as Record<string, unknown>);
    const folder =
      raw.folder && typeof raw.folder === 'object'
        ? mapFolder(raw.folder as Record<string, unknown>)
        : undefined;
    const rawQuestions = Array.isArray(raw.questions)
      ? (raw.questions as Record<string, unknown>[])
      : [];
    const questions: StudentQuestion[] = [];
    const keys: Record<string, QuestionKey> = {};
    const resolvedIncludeAnswers = Boolean(raw.include_answers);

    for (const row of rawQuestions) {
      const q = mapQuestion(row);
      questions.push(q);
      if (resolvedIncludeAnswers) {
        const hasKey =
          row.correct_answer !== undefined ||
          row.explanation !== undefined ||
          row.grading_instructions !== undefined ||
          row.answer_image !== undefined;
        if (hasKey) {
          keys[q.id] = {
            questionId: q.id,
            correctAnswer: (row.correct_answer ?? null) as QuestionKey['correctAnswer'],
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
      ok: true,
      bundle: {
        exam,
        folder,
        includeAnswers: resolvedIncludeAnswers,
        questions,
        keys,
        unitReviews: normalizeUnitReviews(raw.unit_reviews),
      },
    };
  },
};
