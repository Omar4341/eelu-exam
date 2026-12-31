export type UserRole = 'student' | 'admin';

export type QuestionType =
  | 'single_choice'
  | 'multiple_choice'
  | 'true_false'
  | 'fill_blank'
  | 'matching'
  | 'essay'
  | 'coding';

export type ResourceType = 'pdf' | 'video' | 'image' | 'link';
export type AttemptStatus = 'in_progress' | 'submitted' | 'graded' | 'terminated';
export type TicketStatus = 'open' | 'answered' | 'closed';
export type TicketCategory = 'technical' | 'grade_review' | 'exam_issue' | 'general';
export type ReviewPolicy = 'after_submit' | 'after_grading' | 'never';
export type AnnouncementType = 'event' | 'info' | 'warning' | 'critical';

export const TICKET_CATEGORIES: Array<{ id: TicketCategory; labelAr: string }> = [
  { id: 'technical', labelAr: 'مشكلة تقنية' },
  { id: 'grade_review', labelAr: 'مراجعة درجة اختبار' },
  { id: 'exam_issue', labelAr: 'استفسار عن مادة أو اختبار' },
  { id: 'general', labelAr: 'استفسار عام' },
];

export interface PlatformAnnouncement {
  title: string;
  message: string;
  type: AnnouncementType;
  updatedAt: string;
}

export interface AcademicYear {
  id: number;
  nameAr: string;
  shortLabel: string;
}

export interface UserProfile {
  userId: string;
  fullName: string;
  email: string;
  role: UserRole;
  academicYearId: number | null;
  /** ISO timestamp if student already used the one-time automatic academic year self-correction */
  academicYearAutoChangedAt?: string | null;
  createdAt: string;
}

export interface Folder {
  id: string;
  parentId?: string | null;
  academicYearId: number;
  title: string;
  code: string;
  description: string;
  icon: 'code' | 'database' | 'sigma' | 'book' | 'network' | 'layers';
  coverImageUrl?: string;
  coverFit?: 'auto' | 'contain' | 'cover';
  allowGuest?: boolean;
  /** Marked by admin as a dedicated exams folder so it appears directly in the exam creation picker */
  isExamFolder?: boolean;
  hasNewExams?: boolean;
  isArchived?: boolean;
}

export interface FolderResource {
  id: string;
  folderId: string;
  resourceType: ResourceType;
  title: string;
  url: string;
  /** Optional custom cover/thumbnail URL (private R2 `/api/files/...` or safe data URL) */
  thumbnailUrl?: string;
  /** IndexedDB stored blob ID for directly uploaded PDF/image files */
  fileId?: string;
  fileName?: string;
  description?: string;
  durationOrSize?: string;
  sortOrder?: number;
  allowGuest?: boolean;
  isArchived?: boolean;
}

export interface StudyDefinitionItem {
  id: string;
  term: string;
  definition: string;
  arabicNote?: string;
  tag?: string;
  example?: string;
}

export type StudyKeyPointKind = 'note' | 'table' | 'comparison' | 'trap';

export interface StudyKeyPointTable {
  headers: string[];
  rows: string[][];
}

export interface StudyKeyPoint {
  id: string;
  title: string;
  body: string;
  kind?: StudyKeyPointKind;
  table?: StudyKeyPointTable;
  badge?: string;
}

export interface UnitQuickReview {
  unitTag: string;
  title: string;
  summary: string;
  bullets: string[];
  sqlSyntax?: string;
  traps?: string[];
}

export interface ChapterStudyGuide {
  examId: string;
  title: string;
  subtitle: string;
  overview: string;
  definitions: StudyDefinitionItem[];
  keyPoints: StudyKeyPoint[];
  unitReviews?: UnitQuickReview[];
  isPublished: boolean;
  allowGuest: boolean;
  updatedAt: string;
}

export type ExamStudyGuide = ChapterStudyGuide;

export interface QuestionOption {
  id: string;
  text: string;
}

/**
 * Student-safe Question DTO.
 * NEVER contains correct_answer, accepted_answers, explanation, or grading_instructions.
 */
export interface StudentQuestion {
  id: string;
  examId: string;
  questionType: QuestionType;
  prompt: string;
  codeSnippet?: string;
  codeLanguage?: string;
  mathLatex?: string;
  imageUrl?: string;
  options?: QuestionOption[];
  matchingLeft?: { id: string; text: string }[];
  matchingRight?: { id: string; text: string }[];
  rawPoints: number;
  unitTag?: string;
  groupId?: string;
  sortOrder: number;
  aiGradingEnabled?: boolean;
  archivedAt?: string | null;
}

/**
 * Server/Admin-only Question Key (mirrors locked Postgres `question_keys` table).
 */
export interface QuestionKey {
  questionId: string;
  correctAnswer: string | string[] | boolean | Record<string, string> | null;
  acceptedAnswers?: string[];
  answerImage?: string;
  explanation?: string;
  gradingInstructions?: string;
}

export interface ExamVersion {
  id: string;
  examId: string;
  versionNumber: number;
  questionIds: string[];
  createdAt: string;
}

export interface Exam {
  id: string;
  folderId: string;
  title: string;
  description: string;
  coverImageUrl?: string;
  durationMinutes: number | null; // null = open/untimed exam
  totalPoints: number;
  equalWeight: boolean;
  maxAttempts: number; // 0 = unlimited
  reviewPolicy: ReviewPolicy;
  isPublished: boolean;
  allowGuest?: boolean;
  shuffleQuestions?: boolean;
  allowInstantCheck?: boolean;
  allowPdfDownload?: boolean;
  externalUrl?: string;
  externalButtonText?: string;
  currentVersionId: string;
  createdAt: string;
}

export interface ExamPdfBundle {
  exam: Exam;
  folder?: Folder;
  includeAnswers: boolean;
  questions: StudentQuestion[];
  keys: Record<string, QuestionKey>;
  unitReviews: UnitQuickReview[];
}

export type AnswerPayload =
  | { type: 'single_choice'; optionId: string | null }
  | { type: 'multiple_choice'; optionIds: string[] }
  | { type: 'true_false'; value: boolean | null }
  | { type: 'fill_blank'; text: string }
  | { type: 'matching'; pairs: Record<string, string> }
  | { type: 'essay'; text: string; attachmentDataUrl?: string; attachmentName?: string }
  | { type: 'coding'; code: string };

export interface InstantCheckFeedback {
  isCorrect: boolean;
  // Only authenticated feedback can include an answer or explanation.
  correctAnswer?: QuestionKey['correctAnswer'];
  explanation?: string;
  // Instant AI essay grading details (authenticated only)
  score?: number;
  maxPoints?: number;
  aiFeedback?: string;
}

export interface AttemptAnswer {
  questionId: string;
  payload: AnswerPayload;
  clientSeq: number;
  locked?: boolean;
  instantFeedback?: InstantCheckFeedback;
  autoRawScore?: number | null;
  manualRawScore?: number | null;
  weightedScore?: number | null;
  graderFeedback?: string;
  gradedBy?: string;
  gradedAt?: string;
  updatedAt: string;
}

export type PracticeGrade =
  | { mode: 'summary'; score: number; maxScore: number; hasEssay: boolean }
  | { mode: 'details'; scores: Record<string, number> };

export interface Attempt {
  id: string;
  examId: string;
  examVersionId: string;
  userId: string;
  attemptNumber: number;
  questionOrder: string[];
  status: AttemptStatus;
  startedAt: string;
  endsAt: string | null;
  submittedAt: string | null;
  score: number | null;
  maxScore: number;
  needsManualGrading: boolean;
  lastSyncedAt: string;
  answers: Record<string, AttemptAnswer>;
  practiceSummaryOnly?: boolean;
}

export interface TicketMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  body: string;
  attachmentId?: string;
  attachmentMime?: 'image/png' | 'image/jpeg';
  attachmentSize?: number;
  attachmentDataUrl?: string; // Legacy read-only fallback; new uploads store IDs in IndexedDB
  attachmentName?: string;
  createdAt: string;
}

export interface Ticket {
  id: string;
  ticketNumber: string;
  userId: string;
  studentName: string;
  studentAcademicYearId?: number | null;
  subject: string;
  category: TicketCategory;
  status: TicketStatus;
  relatedExamId?: string;
  relatedExamTitle?: string;
  relatedAttemptId?: string;
  messages: TicketMessage[];
  lastMessagePreview: string;
  lastActivityAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  body: string;
  link?: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: string;
}
