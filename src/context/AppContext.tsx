import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  autoGradeQuestionRaw,
  gradeAttempt,
  isWithinSubmissionWindow,
  mergeAnswersBySeq,
  sanitizeQuestionForStudent,
} from '../lib/grading';
import {
  ticketService,
  type CreateTicketInput,
  type CreateTicketResult,
  type ReplyTicketInput,
  type ReplyTicketResult,
  type SetTicketStatusResult,
  type TicketListItem,
} from '../services/ticketService';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { safeHttpsUrl, safeYouTubeEmbedUrl } from '../lib/safeUrl';
import { examService } from '../services/examService';
import { fileService } from '../services/fileService';
import { platformService } from '../services/platformService';
import { socService } from '../services/socService';
import type { SocEventAction } from '../types/soc';
import type {
  AnswerPayload,
  AppNotification,
  Attempt,
  AuditLogEntry,
  Exam,
  ExamVersion,
  Folder,
  FolderResource,
  InstantCheckFeedback,
  PlatformAnnouncement,
  QuestionKey,
  StudentQuestion,
  Ticket,
  TicketCategory,
  TicketStatus,
  UserProfile,
  UserRole,
} from '../types/domain';

interface PersistedState {
  currentUserId: string | null;
  darkMode: boolean;
  announcement: PlatformAnnouncement | null;
  users: UserProfile[];
  folders: Folder[];
  resources: FolderResource[];
  exams: Exam[];
  versions: ExamVersion[];
  questions: StudentQuestion[];
  questionKeys: Record<string, QuestionKey>;
  attempts: Attempt[];
  tickets: Ticket[];
  notifications: AppNotification[];
  auditLogs: AuditLogEntry[];
}

const GUEST_USER_ID = 'guest';

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function readInitialDarkMode(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem('etqan_theme') === 'dark';
  } catch {
    return false;
  }
}

function createEmptyState(): PersistedState {
  return {
    currentUserId: null,
    darkMode: readInitialDarkMode(),
    announcement: null,
    users: [],
    folders: [],
    resources: [],
    exams: [],
    versions: [],
    questions: [],
    questionKeys: {},
    attempts: [],
    tickets: [],
    notifications: [],
    auditLogs: [],
  };
}

interface AppContextValue {
  currentUser: UserProfile | null;
  authLoading: boolean;
  darkMode: boolean;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  toggleDarkMode: () => void;
  users: UserProfile[];
  folders: Folder[];
  resources: FolderResource[];
  exams: Exam[];
  versions: ExamVersion[];
  attempts: Attempt[];
  tickets: Ticket[];
  notifications: AppNotification[];
  auditLogs: AuditLogEntry[];

  // Student-safe getters (never expose keys before review is allowed)
  getQuestionsForExam: (examId: string) => StudentQuestion[];
  getReviewKeyForAttempt: (attemptId: string, questionId: string) => QuestionKey | null;
  // Admin-only getters
  getAdminQuestionKey: (questionId: string) => QuestionKey | undefined;

  // Auth & Profile
  isGuest: boolean;
  signInWithEmail: (email: string, fullName?: string, yearId?: number | null) => void;
  signOut: () => void;
  updateAcademicYear: (userId: string, yearId: number) => Promise<{ ok: boolean; error?: string }>;
  autoChangeStudentAcademicYear: (targetYearId: number) => Promise<{
    ok: boolean;
    alreadyUsed?: boolean;
    error?: string;
    fromYearId?: number | null;
    toYearId?: number;
  }>;
  updateUserRole: (userId: string, role: UserRole) => void;

  // Exam Engine (mirrors server RPCs, StrictMode-safe synchronous ref transitions)
  startOrResumeAttempt: (examId: string) => { attempt?: Attempt; error?: string };
  saveAttemptAnswers: (
    attemptId: string,
    incoming: Record<string, { payload: AnswerPayload; clientSeq: number }>
  ) => { ok: boolean; error?: string; serverNow: string };
  lockAndCheckAnswer: (
    attemptId: string,
    questionId: string,
    payload: AnswerPayload,
    clientSeq: number
  ) => { ok: boolean; locked?: boolean; feedback?: InstantCheckFeedback; error?: string };
  submitAttempt: (
    attemptId: string,
    finalAnswers?: Record<string, { payload: AnswerPayload; clientSeq: number }>
  ) => { attempt?: Attempt; error?: string };

  // Admin Operations
  announcement: PlatformAnnouncement | null;
  setAnnouncement: (
    ann: PlatformAnnouncement | null
  ) => Promise<{ ok: boolean; error?: string }>;
  refreshAuditLogs: () => Promise<void>;
  addUser: (data: {
    fullName: string;
    email: string;
    role: UserRole;
    academicYearId: number | null;
  }) => { ok: boolean; error?: string };
  updateUserProfile: (
    userId: string,
    patch: {
      fullName?: string;
      academicYearId?: number | null;
      role?: UserRole;
    }
  ) => void;
  createFolder: (folder: Omit<Folder, 'id'>) => void;
  updateFolder: (folderId: string, patch: Partial<Omit<Folder, 'id'>>) => void;
  deleteFolder: (folderId: string) => void;
  updateFolderCover: (folderId: string, coverImageUrl: string | undefined) => void;
  addFolderResource: (res: Omit<FolderResource, 'id'>) => void;
  archiveFolderResource: (resourceId: string) => void;
  createExam: (exam: Omit<Exam, 'id' | 'currentVersionId' | 'createdAt'>) => string;
  updateExam: (examId: string, patch: Partial<Omit<Exam, 'id' | 'currentVersionId' | 'createdAt'>>) => void;
  deleteExam: (examId: string) => void;
  reorderExamUnitTag: (examId: string, unitTag: string, direction: 'up' | 'down') => void;
  reorderQuestionInExam: (examId: string, questionId: string, direction: 'up' | 'down') => void;
  assignQuestionsUnitTag: (examId: string, questionIds: string[], newUnitTag: string) => void;
  renameExamUnitTag: (examId: string, oldUnitTag: string, newUnitTag: string) => void;
  addQuestionWithKey: (
    question: Omit<StudentQuestion, 'id' | 'sortOrder'>,
    key: Omit<QuestionKey, 'questionId'>
  ) => void;
  archiveQuestion: (questionId: string) => void;
  importQuestionsBulk: (
    examId: string,
    items: Array<{
      question: Omit<StudentQuestion, 'id' | 'examId' | 'sortOrder'>;
      key: Omit<QuestionKey, 'questionId'>;
    }>
  ) => number;
  gradeEssayAnswer: (
    attemptId: string,
    questionId: string,
    manualRawScore: number,
    feedback: string,
    reason: string
  ) => void;
  terminateAttempt: (attemptId: string) => void;

  // Tickets & Notifications (routed through async ticketService)
  refreshTickets: () => Promise<void>;
  listTickets: (filters?: {
    status?: 'all' | TicketStatus;
    category?: 'all' | TicketCategory;
    search?: string;
  }) => Promise<TicketListItem[]>;
  createTicket: (data: CreateTicketInput) => Promise<CreateTicketResult>;
  replyToTicket: (data: ReplyTicketInput) => Promise<ReplyTicketResult>;
  setTicketStatus: (ticketId: string, status: 'open' | 'closed') => Promise<SetTicketStatusResult>;
  getTicketAttachmentUrl: (attachmentId: string) => Promise<string | null>;
  markNotificationRead: (notificationId: string) => void;
  markAllNotificationsRead: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setStateRaw] = useState<PersistedState>(createEmptyState);
  const stateRef = useRef<PersistedState>(state);
  const [searchQuery, setSearchQuery] = useState('');
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);

  const commitState = useCallback((updater: (prev: PersistedState) => PersistedState) => {
    const next = updater(stateRef.current);
    stateRef.current = next;
    setStateRaw(next);
    return next;
  }, []);

  const refreshAuditLogs = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) return;
    const logs = await platformService.fetchAdminAuditLogs(100);
    if (logs) {
      commitState((prev) => ({ ...prev, auditLogs: logs }));
    }
  }, [commitState]);

  const setAnnouncement = useCallback(
    async (ann: PlatformAnnouncement | null): Promise<{ ok: boolean; error?: string }> => {
      const res = await platformService.saveAnnouncement(ann);
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      commitState((prev) => ({
        ...prev,
        announcement: res.announcement,
        auditLogs: isSupabaseConfigured
          ? prev.auditLogs
          : appendAudit(
              prev,
              res.announcement ? 'ANNOUNCEMENT_PUBLISHED' : 'ANNOUNCEMENT_CLEARED',
              'platform',
              'announcement',
              res.announcement
                ? `نشر تنبيه (${res.announcement.type}): ${res.announcement.title}`
                : 'إخفاء إعلان المنصة'
            ),
      }));
      if (isSupabaseConfigured) {
        void refreshAuditLogs();
      }
      return { ok: true };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [commitState, refreshAuditLogs]
  );

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  // Step 1: Hydrate live Supabase Auth session, profile, and authoritative role from Postgres
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthLoading(false);
      return;
    }

    const client = supabase;
    let active = true;
    let hydrationSeq = 0;

    const hydrateSession = async (
      authUser: {
        id: string;
        email?: string;
        user_metadata?: Record<string, unknown>;
        created_at?: string;
      } | null
    ) => {
      const seq = ++hydrationSeq;
      if (!active) return;
      if (!authUser) {
        const [guestCatalog, activeAnnouncement] = await Promise.all([
          examService.fetchCatalogAndAttempts({
            isAuthenticated: false,
            isVerifiedAdmin: false,
          }),
          platformService.fetchActiveAnnouncement(),
        ]);
        if (!active || seq !== hydrationSeq) return;
        commitState((prev) => ({
          ...prev,
          currentUserId: null,
          announcement: activeAnnouncement,
          folders: guestCatalog?.folders ?? prev.folders,
          resources: guestCatalog?.resources ?? prev.resources,
          exams: guestCatalog?.exams ?? prev.exams,
          versions: guestCatalog?.versions ?? prev.versions,
          questions: guestCatalog?.questions ?? prev.questions,
          attempts: [],
          tickets: [],
          notifications: [],
          auditLogs: [],
          questionKeys: {},
        }));
        setAuthLoading(false);
        return;
      }

      try {
        const [profileRes, roleRes] = await Promise.all([
          client
            .from('profiles')
            .select('user_id, full_name, email, academic_year_id, academic_year_changed_at, created_at')
            .eq('user_id', authUser.id)
            .maybeSingle(),
          client
            .from('user_roles')
            .select('role')
            .eq('user_id', authUser.id)
            .maybeSingle(),
        ]);

        if (!active || seq !== hydrationSeq) return;

        const role: UserRole = roleRes.data?.role === 'admin' ? 'admin' : 'student';
        const fallbackName =
          (typeof authUser.user_metadata?.full_name === 'string' && authUser.user_metadata.full_name.trim()) ||
          (typeof authUser.user_metadata?.name === 'string' && authUser.user_metadata.name.trim()) ||
          (authUser.email?.split('@')[0] ?? 'طالب');

        const profile: UserProfile = {
          userId: authUser.id,
          fullName: profileRes.data?.full_name ?? fallbackName,
          email: profileRes.data?.email ?? authUser.email ?? '',
          role,
          academicYearId: profileRes.data?.academic_year_id ?? null,
          academicYearAutoChangedAt: profileRes.data?.academic_year_changed_at ?? null,
          createdAt: profileRes.data?.created_at ?? authUser.created_at ?? new Date().toISOString(),
        };

        // Phase 1: Immediately commit authenticated user & unblock UI routes (~150ms)
        // while catalog, tickets, notifications, and admin data load in parallel!
        commitState((prev) => ({
          ...prev,
          currentUserId: profile.userId,
          users: prev.users.some((u) => u.userId === profile.userId)
            ? prev.users.map((u) => (u.userId === profile.userId ? profile : u))
            : [profile, ...prev.users],
        }));
        setAuthLoading(false);

        let adminUsersList: UserProfile[] | null = null;
        let isVerifiedAdmin = false;
        if (role === 'admin') {
          const listRes = await client.rpc('admin_list_users');
          if (!listRes.error && Array.isArray(listRes.data)) {
            isVerifiedAdmin = true;
            adminUsersList = listRes.data.map((row: Record<string, unknown>) => ({
              userId: String(row.user_id),
              fullName: String(row.full_name ?? ''),
              email: String(row.email ?? ''),
              role: row.role === 'admin' ? 'admin' : 'student',
              academicYearId: typeof row.academic_year_id === 'number' ? row.academic_year_id : null,
              academicYearAutoChangedAt:
                typeof row.academic_year_changed_at === 'string' ? row.academic_year_changed_at : null,
              createdAt: String(row.created_at ?? new Date().toISOString()),
            }));
          }
        }

        const usersForMerge = adminUsersList ?? [profile];
        const [
          remoteCatalog,
          remoteTickets,
          remoteNotifications,
          activeAnnouncement,
          remoteAuditLogs,
        ] = await Promise.all([
          examService.fetchCatalogAndAttempts({
            isAuthenticated: true,
            isVerifiedAdmin,
          }),
          ticketService.fetchRemoteTickets(usersForMerge),
          ticketService.fetchRemoteNotifications(),
          platformService.fetchActiveAnnouncement(),
          isVerifiedAdmin ? platformService.fetchAdminAuditLogs(100) : Promise.resolve(null),
        ]);

        if (!active || seq !== hydrationSeq) return;
        commitState((prev) => {
          const baseUsers = adminUsersList ?? prev.users.filter((u) => u.userId !== profile.userId);
          const mergedUsers = baseUsers.some((u) => u.userId === profile.userId)
            ? baseUsers.map((u) => (u.userId === profile.userId ? profile : u))
            : [profile, ...baseUsers];
          return {
            ...prev,
            currentUserId: profile.userId,
            announcement: activeAnnouncement,
            users: mergedUsers,
            auditLogs: isVerifiedAdmin ? (remoteAuditLogs ?? prev.auditLogs) : [],
            ...(remoteTickets ? { tickets: remoteTickets } : {}),
            ...(remoteNotifications ? { notifications: remoteNotifications } : {}),
            ...(remoteCatalog
              ? {
                  folders: remoteCatalog.folders,
                  resources: remoteCatalog.resources,
                  exams: remoteCatalog.exams,
                  versions: remoteCatalog.versions,
                  questions: remoteCatalog.questions,
                  attempts: remoteCatalog.attempts,
                  // NEVER hydrate questionKeys for non-admin sessions
                  questionKeys: isVerifiedAdmin ? (remoteCatalog.adminQuestionKeys ?? {}) : {},
                }
              : {}),
          };
        });
      } finally {
        if (active && seq === hydrationSeq) setAuthLoading(false);
      }
    };

    const { data: sub } = client.auth.onAuthStateChange((event, session) => {
      if (event === 'TOKEN_REFRESHED') return;
      void hydrateSession(session?.user ?? null);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [commitState]);

  useEffect(() => {
    const root = document.documentElement;
    if (state.darkMode) {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }
    try {
      localStorage.setItem('etqan_theme', state.darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage quota errors for theme hint
    }
  }, [state.darkMode]);

  const currentUser = useMemo(
    () => state.users.find((u) => u.userId === state.currentUserId) ?? null,
    [state.users, state.currentUserId]
  );

  const appendAudit = (
    prev: PersistedState,
    action: string,
    targetType: string,
    targetId: string,
    summary: string
  ): AuditLogEntry[] => {
    const actor = prev.users.find((u) => u.userId === prev.currentUserId);
    const entry: AuditLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actorId: actor?.userId ?? 'system',
      actorName: actor?.fullName ?? 'النظام',
      action,
      targetType,
      targetId,
      summary,
      createdAt: new Date().toISOString(),
    };

    const socAction: SocEventAction =
      action === 'ATTEMPT_SUBMITTED' ? 'exam_submit' : 'admin_action';
    void socService.recordEvent({
      user_id: actor?.userId ?? null,
      actor_name: actor?.fullName ?? 'النظام',
      actor_email: actor?.email ?? null,
      action: socAction,
      result: 'success',
      severity: 'low',
      summary,
      metadata: { legacy_action: action, target_type: targetType, target_id: targetId },
    });

    return [entry, ...prev.auditLogs];
  };

  const getQuestionsForExam = useCallback(
    (examId: string): StudentQuestion[] => {
      return state.questions
        .filter((q) => q.examId === examId && !q.archivedAt)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((q) => sanitizeQuestionForStudent(q));
    },
    [state.questions]
  );

  const getReviewKeyForAttempt = useCallback(
    (attemptId: string, questionId: string): QuestionKey | null => {
      const attempt = state.attempts.find((a) => a.id === attemptId);
      if (!attempt) return null;
      if (currentUser?.role === 'admin') {
        return state.questionKeys[questionId] ?? null;
      }
      const actorId = currentUser?.userId ?? GUEST_USER_ID;
      if (attempt.userId !== actorId) return null;
      // STRICT RULE: Answer keys NEVER leave the server while attempt is in_progress
      if (attempt.status === 'in_progress') return null;
      const exam = state.exams.find((e) => e.id === attempt.examId);
      if (!exam || exam.reviewPolicy === 'never') return null;
      if (exam.reviewPolicy === 'after_grading' && attempt.needsManualGrading) return null;
      return state.questionKeys[questionId] ?? null;
    },
    [state.attempts, state.exams, state.questionKeys, currentUser]
  );

  const getAdminQuestionKey = useCallback(
    (questionId: string): QuestionKey | undefined => {
      if (currentUser?.role !== 'admin') return undefined;
      return state.questionKeys[questionId];
    },
    [currentUser, state.questionKeys]
  );

  const signInWithEmail = useCallback(
    (email: string, fullName?: string, yearId?: number | null) => {
      const normalized = email.trim().toLowerCase();
      let signedUser: UserProfile | null = null;
      commitState((prev) => {
        const existing = prev.users.find((u) => u.email.toLowerCase() === normalized);
        if (existing) {
          signedUser = existing;
          return { ...prev, currentUserId: existing.userId };
        }
        const newUser: UserProfile = {
          userId: `stu-${Date.now()}`,
          fullName: fullName?.trim() || normalized.split('@')[0],
          email: normalized,
          role: 'student',
          academicYearId: yearId ?? null,
          createdAt: new Date().toISOString(),
        };
        signedUser = newUser;
        return {
          ...prev,
          users: [...prev.users, newUser],
          currentUserId: newUser.userId,
        };
      });
      if (signedUser) {
        const u = signedUser as UserProfile;
        void socService.recordEvent({
          user_id: u.userId,
          actor_name: u.fullName,
          actor_email: u.email,
          action: 'login_success',
          result: 'success',
          severity: 'low',
          summary: `تسجيل دخول بالبريد الإلكتروني: ${u.fullName}`,
          metadata: { role: u.role },
        });
      }
    },
    [commitState]
  );

  const signOut = useCallback(() => {
    if (isSupabaseConfigured && supabase) {
      void supabase.auth.signOut();
    }
    fileService.revokeCachedUrls();
    commitState((prev) => ({
      ...prev,
      currentUserId: null,
      attempts: prev.attempts.filter((a) => a.userId !== GUEST_USER_ID),
    }));
  }, [commitState]);

  const updateAcademicYear = useCallback(
    async (userId: string, yearId: number): Promise<{ ok: boolean; error?: string }> => {
      const snap = stateRef.current;
      const actor = snap.users.find((u) => u.userId === snap.currentUserId) ?? null;
      const target = snap.users.find((u) => u.userId === userId) ?? null;
      if (!target) return { ok: false, error: 'تعذر العثور على الحساب.' };

      const isAdminActor = actor?.role === 'admin';
      const isInitialOnboarding = actor?.userId === userId && target.academicYearId === null;
      if (!isAdminActor && !isInitialOnboarding) {
        void socService.recordEvent({
          user_id: actor?.userId ?? null,
          actor_name: actor?.fullName ?? null,
          actor_email: actor?.email ?? null,
          action: 'permission_denied',
          result: 'blocked',
          severity: 'medium',
          summary: `محاولة تغيير الفرقة الدراسية مباشرة بعد تثبيتها (الهدف: الفرقة ${yearId})`,
          metadata: { targetUserId: userId, requestedYearId: yearId },
        });
        return { ok: false, error: 'لا يمكنك تعديل الفرقة مباشرة بعد تثبيتها.' };
      }

      if (isSupabaseConfigured && supabase) {
        if (isInitialOnboarding) {
          const rpcRes = await supabase.rpc('change_my_academic_year', { p_year: yearId });
          if (rpcRes.error) {
            return { ok: false, error: 'تعذر حفظ الفرقة الدراسية على الخادم. حاول مرة أخرى.' };
          }
          const payload = (rpcRes.data ?? {}) as { ok?: boolean; reason?: string };
          if (payload.ok === false && payload.reason !== 'same_year') {
            return { ok: false, error: 'تعذر تثبيت الفرقة الدراسية المختارة.' };
          }
        } else if (isAdminActor) {
          const rpcRes = await supabase.rpc('admin_update_user_profile', {
            p_target_user_id: userId,
            p_academic_year_id: yearId,
          });
          if (rpcRes.error) {
            return {
              ok: false,
              error: rpcRes.error.message.toLowerCase().includes('mfa')
                ? 'يتطلب تعديل فرقة مستخدم آخر تأكيد التحقق بخطوتين (MFA) للأدمن.'
                : 'تعذر حفظ الفرقة الدراسية على الخادم.',
            };
          }
          void refreshAuditLogs();
        }

        // Refresh catalog for newly assigned academic year if updating own profile
        if (actor?.userId === userId) {
          const refreshedCatalog = await examService.fetchCatalogAndAttempts({
            isAuthenticated: true,
            isVerifiedAdmin: false,
          });
          commitState((prev) => ({
            ...prev,
            users: prev.users.map((u) => (u.userId === userId ? { ...u, academicYearId: yearId } : u)),
            ...(refreshedCatalog
              ? {
                  folders: refreshedCatalog.folders,
                  resources: refreshedCatalog.resources,
                  exams: refreshedCatalog.exams,
                  versions: refreshedCatalog.versions,
                  questions: refreshedCatalog.questions,
                  attempts: refreshedCatalog.attempts,
                }
              : {}),
          }));
          return { ok: true };
        }
      }

      commitState((prev) => ({
        ...prev,
        users: prev.users.map((u) => (u.userId === userId ? { ...u, academicYearId: yearId } : u)),
        auditLogs: appendAudit(
          prev,
          'USER_YEAR_UPDATED',
          'user',
          userId,
          `تحديث الفرقة الدراسية إلى الفرقة ${yearId}`
        ),
      }));
      return { ok: true };
    },
    [commitState, refreshAuditLogs]
  );

  const autoChangeStudentAcademicYear = useCallback(
    async (targetYearId: number) => {
      const snap = stateRef.current;
      const actor = snap.users.find((u) => u.userId === snap.currentUserId) ?? null;
      if (!actor) {
        return { ok: false, error: 'يجب تسجيل الدخول أولاً لتعديل الفرقة الدراسية.' };
      }
      if (![1, 2, 3, 4].includes(targetYearId)) {
        return { ok: false, error: 'رقم الفرقة الدراسية غير صالح.' };
      }
      if (actor.academicYearId === targetYearId) {
        return { ok: false, error: `حسابك مسجل بالفعل على الفرقة ${targetYearId}.` };
      }
      if (actor.role !== 'admin' && actor.academicYearAutoChangedAt) {
        return {
          ok: false,
          alreadyUsed: true,
          fromYearId: actor.academicYearId,
          toYearId: targetYearId,
          error:
            'تم استخدام ميزة التصحيح التلقائي للفرقة مرة واحدة مسبقاً. يمكنك إرسال طلب تغيير الفرقة ليراجعه أدمن المنصة.',
        };
      }

      const fromYearId = actor.academicYearId;
      const now = new Date().toISOString();
      const yearNames: Record<number, string> = {
        1: 'الفرقة الأولى',
        2: 'الفرقة الثانية',
        3: 'الفرقة الثالثة',
        4: 'الفرقة الرابعة',
      };
      const targetName = yearNames[targetYearId] ?? `الفرقة ${targetYearId}`;

      if (isSupabaseConfigured && supabase) {
        const rpcRes = await supabase.rpc('change_my_academic_year', { p_year: targetYearId });
        if (rpcRes.error) {
          return {
            ok: false,
            error: 'تعذر تنفيذ تغيير الفرقة على الخادم حالياً. يمكنك فتح تذكرة للأدمن.',
          };
        }
        const rpcData = (rpcRes.data ?? {}) as { ok?: boolean; reason?: string };
        if (!rpcData.ok) {
          if (rpcData.reason === 'already_used') {
            commitState((prev) => ({
              ...prev,
              users: prev.users.map((u) =>
                u.userId === actor.userId && !u.academicYearAutoChangedAt
                  ? { ...u, academicYearAutoChangedAt: now }
                  : u
              ),
            }));
            return {
              ok: false,
              alreadyUsed: true,
              fromYearId,
              toYearId: targetYearId,
              error:
                'تم استخدام ميزة التصحيح التلقائي للفرقة مرة واحدة مسبقاً. يمكنك إرسال طلب تغيير الفرقة ليراجعه أدمن المنصة.',
            };
          }
          return {
            ok: false,
            error: 'تعذر تغيير الفرقة الدراسية. يرجى التواصل مع الأدمن.',
          };
        }

        // Refresh student catalog (new academic year folders/exams) and persisted notifications
        const [refreshedCatalog, refreshedNotifications] = await Promise.all([
          examService.fetchCatalogAndAttempts({
            isAuthenticated: true,
            isVerifiedAdmin: false,
          }),
          ticketService.fetchRemoteNotifications(),
        ]);

        commitState((prev) => ({
          ...prev,
          users: prev.users.map((u) =>
            u.userId === actor.userId
              ? {
                  ...u,
                  academicYearId: targetYearId,
                  academicYearAutoChangedAt:
                    actor.role === 'admin' ? u.academicYearAutoChangedAt : now,
                }
              : u
          ),
          ...(refreshedNotifications ? { notifications: refreshedNotifications } : {}),
          ...(refreshedCatalog
            ? {
                folders: refreshedCatalog.folders,
                resources: refreshedCatalog.resources,
                exams: refreshedCatalog.exams,
                versions: refreshedCatalog.versions,
                questions: refreshedCatalog.questions,
                attempts: refreshedCatalog.attempts,
              }
            : {}),
        }));

        return { ok: true, fromYearId, toYearId: targetYearId };
      }

      commitState((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.userId === actor.userId
            ? {
                ...u,
                academicYearId: targetYearId,
                academicYearAutoChangedAt: actor.role === 'admin' ? u.academicYearAutoChangedAt : now,
              }
            : u
        ),
        notifications: [
          {
            id: `notif-yr-${Date.now()}`,
            userId: actor.userId,
            title: `تم تحويلك إلى ${targetName} بنجاح`,
            body: 'تم تنفيذ طلب التصحيح التلقائي للفرقة الدراسية وإغلاق الطلب فوراً.',
            link: '/account',
            isRead: false,
            createdAt: now,
          },
          ...prev.notifications,
        ],
        auditLogs: appendAudit(
          prev,
          'USER_YEAR_AUTO_CORRECTED',
          'user',
          actor.userId,
          `تصحيح تلقائي للفرقة الدراسية من الفرقة ${fromYearId ?? 'غير محددة'} إلى ${targetName}`
        ),
      }));

      void socService.recordEvent({
        user_id: actor.userId,
        actor_name: actor.fullName,
        actor_email: actor.email,
        action: 'admin_action',
        result: 'success',
        severity: 'low',
        summary: `تحويل تلقائي للفرقة الدراسية بواسطة المساعد الذكي: ${actor.fullName} → ${targetName}`,
        metadata: { fromYearId, toYearId: targetYearId, automated: true },
      });

      return { ok: true, fromYearId, toYearId: targetYearId };
    },
    [commitState]
  );

  const updateUserRole = useCallback(
    (userId: string, role: UserRole) => {
      const actor = stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId);
      if (actor?.role !== 'admin') {
        return;
      }
      if (userId === actor.userId && role !== 'admin') {
        return;
      }
      if (isSupabaseConfigured && supabase) {
        void supabase
          .rpc('admin_update_user_profile', {
            p_target_user_id: userId,
            p_role: role,
          })
          .then(({ error }) => {
            if (!error) void refreshAuditLogs();
          });
      }
      commitState((prev) => ({
        ...prev,
        users: prev.users.map((u) => (u.userId === userId ? { ...u, role } : u)),
        auditLogs: appendAudit(
          prev,
          'USER_ROLE_CHANGED',
          'user',
          userId,
          `تغيير صلاحية المستخدم إلى ${role === 'admin' ? 'أدمن' : 'طالب'}`
        ),
      }));
    },
    [commitState]
  );

  // StrictMode-safe synchronous start/resume using stateRef (supports ephemeral Guest attempts)
  const startOrResumeAttempt = useCallback(
    (examId: string): { attempt?: Attempt; error?: string } => {
      const snap = stateRef.current;
      const actor = snap.users.find((u) => u.userId === snap.currentUserId);
      const isGuestActor = !actor;
      const actorId = actor?.userId ?? GUEST_USER_ID;

      const exam = snap.exams.find((e) => e.id === examId);
      if (!exam || (!exam.isPublished && actor?.role !== 'admin')) {
        return { error: 'الاختبار غير متاح حالياً.' };
      }

      if (isGuestActor && !exam.allowGuest) {
        void socService.recordEvent({
          user_id: null,
          actor_name: 'زائر',
          action: 'permission_denied',
          result: 'blocked',
          severity: 'medium',
          summary: `منع زائر من بدء اختبار مقفول: ${exam.title}`,
          metadata: { exam_id: exam.id },
        });
        return {
          error:
            'GUEST_LOCKED:هذا الامتحان متاح للطلاب المسجلين فقط. سجّل دخولك أو أنشئ حسابك لبدء الامتحان.',
        };
      }

      if (!isGuestActor) {
        const existingActive = snap.attempts.find(
          (a) => a.examId === examId && a.userId === actorId && a.status === 'in_progress'
        );
        if (existingActive) {
          return { attempt: existingActive };
        }

        const userAttempts = snap.attempts.filter(
          (a) => a.examId === examId && a.userId === actorId
        );
        if (exam.maxAttempts > 0 && userAttempts.length >= exam.maxAttempts && actor.role !== 'admin') {
          return { error: `لقد استنفدت الحد الأقصى للمحاولات (${exam.maxAttempts}).` };
        }
      }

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
        for (let i = blocks.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
        }
        activeQuestionIds = blocks.flat();
      }

      if (activeQuestionIds.length === 0) {
        return { error: 'لا توجد أسئلة مضافة في هذا الاختبار بعد.' };
      }

      const now = new Date();
      const endsAt = exam.durationMinutes
        ? new Date(now.getTime() + exam.durationMinutes * 60 * 1000).toISOString()
        : null;

      const priorCount = snap.attempts.filter(
        (a) => a.examId === examId && a.userId === actorId
      ).length;

      const newAttempt: Attempt = {
        id: isGuestActor
          ? `guest-att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
          : `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        examId: exam.id,
        examVersionId: exam.currentVersionId,
        userId: actorId,
        attemptNumber: isGuestActor ? 1 : priorCount + 1,
        questionOrder: activeQuestionIds,
        status: 'in_progress',
        startedAt: now.toISOString(),
        endsAt,
        submittedAt: null,
        score: null,
        maxScore: exam.totalPoints,
        needsManualGrading: false,
        lastSyncedAt: now.toISOString(),
        answers: {},
      };

      commitState((prev) => ({
        ...prev,
        attempts: isGuestActor
          ? [newAttempt, ...prev.attempts.filter((a) => a.userId !== GUEST_USER_ID)]
          : [newAttempt, ...prev.attempts],
      }));

      void socService.recordEvent({
        user_id: actor?.userId ?? null,
        actor_name: actor?.fullName ?? 'زائر',
        actor_email: actor?.email ?? null,
        action: 'exam_start',
        result: 'success',
        severity: 'low',
        summary: `بدء محاولة #${newAttempt.attemptNumber} في اختبار «${exam.title}»`,
        metadata: { exam_id: exam.id, attempt_id: newAttempt.id, guest: isGuestActor },
      });

      if (isSupabaseConfigured && !isGuestActor) {
        void examService.startAttemptRemote(exam.id).then((res) => {
          if (!res || res.error || !res.data) return;
          const d = res.data as Record<string, unknown>;
          const remoteId = String(d.attempt_id ?? '');
          if (!remoteId) return;
          commitState((prev) => ({
            ...prev,
            attempts: prev.attempts.map((a) =>
              a.id === newAttempt.id
                ? {
                    ...a,
                    id: remoteId,
                    examVersionId: String(d.exam_version_id ?? a.examVersionId),
                    startedAt: String(d.started_at ?? a.startedAt),
                    endsAt: typeof d.ends_at === 'string' ? d.ends_at : null,
                    questionOrder: Array.isArray(d.question_order)
                      ? d.question_order.map(String)
                      : a.questionOrder,
                  }
                : a
            ),
          }));
        });
      }

      return { attempt: newAttempt };
    },
    [commitState]
  );

  const saveAttemptAnswers = useCallback(
    (
      attemptId: string,
      incoming: Record<string, { payload: AnswerPayload; clientSeq: number }>
    ) => {
      const serverNow = new Date().toISOString();
      const snap = stateRef.current;
      const actor = snap.users.find((u) => u.userId === snap.currentUserId);
      const actorId = actor?.userId ?? GUEST_USER_ID;
      const target = snap.attempts.find((a) => a.id === attemptId);
      if (!target || target.userId !== actorId) {
        return { ok: false, error: 'المحاولة غير موجودة.', serverNow };
      }
      if (target.status !== 'in_progress') {
        return { ok: false, error: 'تم إغلاق هذه المحاولة بالفعل.', serverNow };
      }
      if (!isWithinSubmissionWindow(target.endsAt, serverNow)) {
        return { ok: false, error: 'انتهى وقت الاختبار وفترة السماح.', serverNow };
      }

      commitState((prev) => ({
        ...prev,
        attempts: prev.attempts.map((a) => {
          if (a.id !== attemptId) return a;
          // Never overwrite answers that were already locked by instant check!
          const filteredIncoming: Record<string, { payload: AnswerPayload; clientSeq: number }> = {};
          for (const [qId, item] of Object.entries(incoming)) {
            if (!a.answers[qId]?.locked) {
              filteredIncoming[qId] = item;
            }
          }
          return {
            ...a,
            answers: mergeAnswersBySeq(a.answers, filteredIncoming, serverNow),
            lastSyncedAt: serverNow,
          };
        }),
      }));

      if (isSupabaseConfigured && actor) {
        const remotePayload: Record<string, AnswerPayload> = {};
        let maxSeq = 0;
        for (const [qId, item] of Object.entries(incoming)) {
          if (!target.answers[qId]?.locked) {
            remotePayload[qId] = item.payload;
            if (item.clientSeq > maxSeq) maxSeq = item.clientSeq;
          }
        }
        if (Object.keys(remotePayload).length > 0) {
          void examService.saveAnswersRemote(attemptId, remotePayload, maxSeq);
        }
      }

      return { ok: true, serverNow };
    },
    [commitState]
  );

  /**
   * Server-side instant check & permanent answer lock for a single question.
   * Once checked, the question CANNOT be modified again and its score is counted immediately.
   */
  const lockAndCheckAnswer = useCallback(
    (
      attemptId: string,
      questionId: string,
      payload: AnswerPayload,
      clientSeq: number
    ): { ok: boolean; locked?: boolean; feedback?: InstantCheckFeedback; error?: string } => {
      const serverNow = new Date().toISOString();
      const snap = stateRef.current;
      const actor = snap.users.find((u) => u.userId === snap.currentUserId);
      const actorId = actor?.userId ?? GUEST_USER_ID;
      const target = snap.attempts.find((a) => a.id === attemptId);

      if (!target || target.userId !== actorId) {
        return { ok: false, error: 'المحاولة غير موجودة.' };
      }
      if (target.status !== 'in_progress') {
        return { ok: false, error: 'تم إغلاق هذه المحاولة بالفعل.' };
      }

      // STRICT LOCK GUARD: If already locked, refuse any modification and return existing feedback!
      const existingAns = target.answers[questionId];
      if (existingAns?.locked) {
        return {
          ok: true,
          locked: true,
          feedback: existingAns.instantFeedback,
        };
      }

      const question = snap.questions.find((q) => q.id === questionId);
      const key = snap.questionKeys[questionId];
      if (!question) {
        return { ok: false, error: 'السؤال غير موجود.' };
      }
      if (question.questionType === 'essay') {
        return { ok: false, error: 'السؤال المقالي يصححه المدرّس بعد التسليم.' };
      }

      const tempAnswer = {
        questionId,
        payload,
        clientSeq,
        updatedAt: serverNow,
      };

      // On Staging/Production (Supabase configured), question_keys are NEVER in the browser:
      // Lock FIRST on server (`lock_and_check_answer` RPC for students, rate-limited Worker for guests)
      if (isSupabaseConfigured) {
        commitState((prev) => ({
          ...prev,
          attempts: prev.attempts.map((a) =>
            a.id === attemptId
              ? {
                  ...a,
                  lastSyncedAt: serverNow,
                  answers: {
                    ...a.answers,
                    [questionId]: {
                      ...tempAnswer,
                      locked: true,
                    },
                  },
                }
              : a
          ),
        }));

        if (actor) {
          void examService
            .lockAndCheckAnswerRemote(attemptId, questionId, payload, clientSeq)
            .then((res) => {
              const fb = (res?.data as { feedback?: InstantCheckFeedback } | null)?.feedback;
              if (!fb) return;
              commitState((prev) => ({
                ...prev,
                attempts: prev.attempts.map((a) =>
                  a.id === attemptId && a.answers[questionId]
                    ? {
                        ...a,
                        answers: {
                          ...a.answers,
                          [questionId]: {
                            ...a.answers[questionId],
                            locked: true,
                            instantFeedback: fb,
                          },
                        },
                      }
                    : a
                ),
              }));
            });
        } else {
          void examService.checkGuestAnswerRemote(target.examId, questionId, payload).then((res) => {
            if (!res.ok || !res.feedback) return;
            commitState((prev) => ({
              ...prev,
              attempts: prev.attempts.map((a) =>
                a.id === attemptId && a.answers[questionId]
                  ? {
                      ...a,
                      answers: {
                        ...a.answers,
                        [questionId]: {
                          ...a.answers[questionId],
                          locked: true,
                          instantFeedback: res.feedback,
                        },
                      },
                    }
                  : a
              ),
            }));
          });
        }

        return { ok: true, locked: true };
      }

      const rawEarned = autoGradeQuestionRaw(question, key, tempAnswer) ?? 0;
      const isCorrect = rawEarned >= question.rawPoints;
      const feedback: InstantCheckFeedback = {
        isCorrect,
        correctAnswer: key?.correctAnswer ?? null,
        explanation: key?.explanation,
      };

      commitState((prev) => ({
        ...prev,
        attempts: prev.attempts.map((a) =>
          a.id === attemptId
            ? {
                ...a,
                lastSyncedAt: serverNow,
                answers: {
                  ...a.answers,
                  [questionId]: {
                    ...tempAnswer,
                    locked: true,
                    autoRawScore: rawEarned,
                    instantFeedback: feedback,
                  },
                },
              }
            : a
        ),
      }));

      return { ok: true, locked: true, feedback };
    },
    [commitState]
  );

  const submitAttempt = useCallback(
    (
      attemptId: string,
      finalAnswers?: Record<string, { payload: AnswerPayload; clientSeq: number }>
    ): { attempt?: Attempt; error?: string } => {
      const serverNow = new Date().toISOString();
      const snap = stateRef.current;
      const target = snap.attempts.find((a) => a.id === attemptId);
      if (!target) return { error: 'المحاولة غير موجودة.' };

      // Idempotent double-submit protection
      if (target.status === 'submitted' || target.status === 'graded') {
        return { attempt: target };
      }
      if (target.status === 'terminated') {
        return { error: 'تم إنهاء هذه المحاولة من قِبل الأدمن.' };
      }

      const exam = snap.exams.find((e) => e.id === target.examId);
      if (!exam) return { error: 'الاختبار غير موجود.' };

      const mergedAnswers = finalAnswers
        ? mergeAnswersBySeq(target.answers, finalAnswers, serverNow)
        : target.answers;

      const draftAttempt: Attempt = { ...target, answers: mergedAnswers };
      const graded = gradeAttempt(exam, snap.questions, snap.questionKeys, draftAttempt, serverNow);

      const submittedAttempt: Attempt = {
        ...draftAttempt,
        status: graded.needsManualGrading ? 'submitted' : 'graded',
        submittedAt: serverNow,
        lastSyncedAt: serverNow,
        score: graded.score,
        maxScore: graded.maxScore,
        needsManualGrading: graded.needsManualGrading,
        answers: graded.answers,
      };

      commitState((prev) => ({
        ...prev,
        attempts: prev.attempts.map((a) => (a.id === attemptId ? submittedAttempt : a)),
        auditLogs:
          target.userId === GUEST_USER_ID
            ? prev.auditLogs
            : appendAudit(
                prev,
                'ATTEMPT_SUBMITTED',
                'attempt',
                attemptId,
                `تسليم اختبار "${exam.title}" — الدرجة: ${submittedAttempt.score}/${submittedAttempt.maxScore}${
                  submittedAttempt.needsManualGrading ? ' (بانتظار تصحيح المقالي)' : ''
                }`
              ),
      }));

      if (isSupabaseConfigured && target.userId !== GUEST_USER_ID) {
        const finalPayloadMap: Record<string, AnswerPayload> = {};
        let maxSeq = 0;
        for (const [qId, ans] of Object.entries(mergedAnswers)) {
          if (!ans.locked) {
            finalPayloadMap[qId] = ans.payload;
            if (ans.clientSeq > maxSeq) maxSeq = ans.clientSeq;
          }
        }
        void examService.submitAttemptRemote(attemptId, finalPayloadMap, maxSeq).then(async (res) => {
          if (!res || res.error || !res.data) return;
          const d = res.data as Record<string, unknown>;
          const reviewKeys = await examService.fetchAttemptReviewKeysRemote(attemptId);
          commitState((prev) => ({
            ...prev,
            questionKeys: { ...prev.questionKeys, ...reviewKeys },
            attempts: prev.attempts.map((a) =>
              a.id === attemptId
                ? {
                    ...a,
                    status: (d.status as Attempt['status']) ?? a.status,
                    score: typeof d.score === 'number' ? d.score : a.score,
                    maxScore: typeof d.max_score === 'number' ? d.max_score : a.maxScore,
                    needsManualGrading: Boolean(d.needs_manual_grading),
                    submittedAt: typeof d.submitted_at === 'string' ? d.submitted_at : a.submittedAt,
                  }
                : a
            ),
          }));
        });
      }

      return { attempt: submittedAttempt };
    },
    [commitState]
  );

  const addUser = useCallback(
    (data: {
      fullName: string;
      email: string;
      role: UserRole;
      academicYearId: number | null;
    }): { ok: boolean; error?: string } => {
      if (stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId)?.role !== 'admin') {
        return { ok: false, error: 'صلاحية الأدمن مطلوبة.' };
      }
      const normalized = data.email.trim().toLowerCase();
      if (!normalized || !data.fullName.trim()) {
        return { ok: false, error: 'يرجى إدخال الاسم والبريد الإلكتروني.' };
      }
      if (stateRef.current.users.some((u) => u.email.toLowerCase() === normalized)) {
        return { ok: false, error: 'هذا البريد الإلكتروني مسجل بالفعل.' };
      }
      const newUser: UserProfile = {
        userId: `usr-${Date.now()}`,
        fullName: data.fullName.trim(),
        email: normalized,
        role: data.role,
        academicYearId: data.academicYearId,
        createdAt: new Date().toISOString(),
      };
      commitState((prev) => ({
        ...prev,
        users: [newUser, ...prev.users],
        auditLogs: appendAudit(
          prev,
          'USER_CREATED',
          'user',
          newUser.userId,
          `إضافة مستخدم جديد: ${newUser.fullName} (${newUser.role})`
        ),
      }));
      return { ok: true };
    },
    [commitState]
  );

  const updateUserProfile = useCallback(
    (
      userId: string,
      patch: {
        fullName?: string;
        academicYearId?: number | null;
        role?: UserRole;
      }
    ) => {
      const actor = stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId);
      if (actor?.role !== 'admin') {
        return;
      }
      const safeRole = userId === actor.userId ? undefined : patch.role;

      if (isSupabaseConfigured && supabase) {
        void supabase
          .rpc('admin_update_user_profile', {
            p_target_user_id: userId,
            p_full_name: patch.fullName?.trim() || null,
            p_academic_year_id: patch.academicYearId ?? null,
            p_role: safeRole ?? null,
          })
          .then(({ error }) => {
            if (!error) void refreshAuditLogs();
          });
      }

      // Note: Email is NEVER editable by admins from the application
      commitState((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.userId === userId
            ? {
                ...u,
                ...(patch.fullName !== undefined ? { fullName: patch.fullName.trim() || u.fullName } : {}),
                ...(patch.academicYearId !== undefined ? { academicYearId: patch.academicYearId } : {}),
                ...(safeRole !== undefined ? { role: safeRole } : {}),
              }
            : u
        ),
        auditLogs: appendAudit(
          prev,
          'USER_PROFILE_UPDATED',
          'user',
          userId,
          `تحديث بيانات بروفايل المستخدم إدارياً`
        ),
      }));
    },
    [commitState]
  );

  const createFolder = useCallback(
    (folder: Omit<Folder, 'id'>) => {
      const actor = stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId);
      if (actor?.role !== 'admin') return;
      const id = generateUuid();
      const created: Folder = { ...folder, id };
      commitState((prev) => ({
        ...prev,
        folders: [...prev.folders, created],
        auditLogs: appendAudit(prev, 'FOLDER_CREATED', 'folder', id, `إنشاء مجلد مادة: ${folder.title}`),
      }));
      if (isSupabaseConfigured) {
        void examService.createFolderRemote(created, actor.userId);
      }
    },
    [commitState]
  );

  const updateFolder = useCallback(
    (folderId: string, patch: Partial<Omit<Folder, 'id'>>) => {
      if (stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId)?.role !== 'admin') return;
      commitState((prev) => ({
        ...prev,
        folders: prev.folders.map((f) => (f.id === folderId ? { ...f, ...patch } : f)),
        auditLogs: appendAudit(prev, 'FOLDER_UPDATED', 'folder', folderId, `تحديث بيانات المجلد`),
      }));
      if (isSupabaseConfigured) {
        void examService.updateFolderRemote(folderId, patch);
      }
    },
    [commitState]
  );

  const deleteFolder = useCallback(
    (folderId: string) => {
      if (stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId)?.role !== 'admin') return;
      let deletedFolderIds: string[] = [];
      commitState((prev) => {
        const target = prev.folders.find((f) => f.id === folderId);
        if (!target) return prev;
        // Collect target folder and all nested descendant subfolders
        const toDelete = new Set<string>([folderId]);
        let added = true;
        while (added) {
          added = false;
          for (const f of prev.folders) {
            if (f.parentId && toDelete.has(f.parentId) && !toDelete.has(f.id)) {
              toDelete.add(f.id);
              added = true;
            }
          }
        }
        deletedFolderIds = Array.from(toDelete);
        return {
          ...prev,
          folders: prev.folders.filter((f) => !toDelete.has(f.id)),
          resources: prev.resources.filter((r) => !toDelete.has(r.folderId)),
          exams: prev.exams.filter((e) => !toDelete.has(e.folderId)),
          auditLogs: appendAudit(
            prev,
            'FOLDER_DELETED',
            'folder',
            folderId,
            `حذف المجلد: ${target.title}`
          ),
        };
      });
      if (isSupabaseConfigured && deletedFolderIds.length > 0) {
        void examService.deleteFolderRemote(folderId, deletedFolderIds);
      }
    },
    [commitState]
  );

  const updateFolderCover = useCallback(
    (folderId: string, coverImageUrl: string | undefined) => {
      if (stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId)?.role !== 'admin') return;
      commitState((prev) => ({
        ...prev,
        folders: prev.folders.map((f) =>
          f.id === folderId ? { ...f, coverImageUrl } : f
        ),
        auditLogs: appendAudit(prev, 'FOLDER_UPDATED', 'folder', folderId, 'تحديث صورة غلاف مجلد المادة'),
      }));
      if (isSupabaseConfigured) {
        void examService.updateFolderRemote(folderId, { coverImageUrl });
      }
    },
    [commitState]
  );

  const addFolderResource = useCallback(
    (res: Omit<FolderResource, 'id'>) => {
      if (stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId)?.role !== 'admin') return;
      // Enforce strict URL allowlist (Audit H5) on all non-file resource URLs
      let sanitizedUrl = res.url;
      if (!res.fileId && res.url.trim()) {
        const checked =
          res.resourceType === 'video' ? safeYouTubeEmbedUrl(res.url) : safeHttpsUrl(res.url);
        if (!checked) return;
        sanitizedUrl = checked;
      }
      const id = generateUuid();
      const created: FolderResource = { ...res, url: sanitizedUrl, id };
      commitState((prev) => ({
        ...prev,
        resources: [created, ...prev.resources],
        auditLogs: appendAudit(prev, 'RESOURCE_ADDED', 'resource', id, `إضافة مورد (${res.resourceType}): ${res.title}`),
      }));
      if (isSupabaseConfigured) {
        void examService.addFolderResourceRemote(created);
      }
    },
    [commitState]
  );

  const archiveFolderResource = useCallback(
    (resourceId: string) => {
      if (stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId)?.role !== 'admin') return;
      commitState((prev) => {
        const target = prev.resources.find((r) => r.id === resourceId);
        return {
          ...prev,
          resources: prev.resources.map((r) =>
            r.id === resourceId ? { ...r, isArchived: true } : r
          ),
          auditLogs: appendAudit(
            prev,
            'RESOURCE_ARCHIVED',
            'resource',
            resourceId,
            `أرشفة مورد: ${target?.title ?? resourceId}`
          ),
        };
      });
      if (isSupabaseConfigured) {
        void examService.archiveFolderResourceRemote(resourceId);
      }
    },
    [commitState]
  );

  const createExam = useCallback(
    (examData: Omit<Exam, 'id' | 'currentVersionId' | 'createdAt'>): string => {
      const actor = stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId);
      const examId = generateUuid();
      const versionId = generateUuid();
      const now = new Date().toISOString();
      const newVersion: ExamVersion = {
        id: versionId,
        examId,
        versionNumber: 1,
        questionIds: [],
        createdAt: now,
      };
      const newExam: Exam = {
        ...examData,
        id: examId,
        currentVersionId: versionId,
        createdAt: now,
      };
      commitState((prev) => ({
        ...prev,
        exams: [newExam, ...prev.exams],
        versions: [newVersion, ...prev.versions],
        auditLogs: appendAudit(prev, 'EXAM_CREATED', 'exam', examId, `إنشاء اختبار جديد: ${examData.title}`),
      }));
      if (isSupabaseConfigured) {
        void examService.createExamRemote(newExam, newVersion, actor?.userId);
      }
      return examId;
    },
    [commitState]
  );

  const updateExam = useCallback(
    (examId: string, patch: Partial<Omit<Exam, 'id' | 'currentVersionId' | 'createdAt'>>) => {
      if (stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId)?.role !== 'admin') return;
      commitState((prev) => ({
        ...prev,
        exams: prev.exams.map((e) => (e.id === examId ? { ...e, ...patch } : e)),
        auditLogs: appendAudit(prev, 'EXAM_UPDATED', 'exam', examId, `تحديث إعدادات الاختبار`),
      }));
      if (isSupabaseConfigured) {
        void examService.updateExamRemote(examId, patch);
      }
    },
    [commitState]
  );

  const deleteExam = useCallback(
    (examId: string) => {
      if (stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId)?.role !== 'admin') return;
      commitState((prev) => {
        const target = prev.exams.find((e) => e.id === examId);
        return {
          ...prev,
          exams: prev.exams.filter((e) => e.id !== examId),
          auditLogs: appendAudit(
            prev,
            'EXAM_DELETED',
            'exam',
            examId,
            `حذف الاختبار: ${target?.title ?? examId}`
          ),
        };
      });
      if (isSupabaseConfigured) {
        void examService.deleteExamRemote(examId);
      }
    },
    [commitState]
  );

  const reorderExamUnitTag = useCallback(
    (examId: string, unitTag: string, direction: 'up' | 'down') => {
      if (stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId)?.role !== 'admin') return;
      let syncBatch: {
        updated: Array<{ id: string; sortOrder: number; unitTag?: string }>;
        versionId?: string;
        orderedIds: string[];
      } | null = null;
      commitState((prev) => {
        const examQs = prev.questions
          .filter((q) => q.examId === examId && !q.archivedAt)
          .sort((a, b) => a.sortOrder - b.sortOrder);
        const unitOrder: string[] = [];
        for (const q of examQs) {
          const tag = q.unitTag?.trim() || 'عام';
          if (!unitOrder.includes(tag)) unitOrder.push(tag);
        }
        const idx = unitOrder.indexOf(unitTag);
        const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (idx < 0 || swapIdx < 0 || swapIdx >= unitOrder.length) return prev;
        [unitOrder[idx], unitOrder[swapIdx]] = [unitOrder[swapIdx], unitOrder[idx]];

        const reordered: StudentQuestion[] = [];
        for (const tag of unitOrder) {
          reordered.push(
            ...examQs.filter((q) => (q.unitTag?.trim() || 'عام') === tag)
          );
        }
        const orderedIds = reordered.map((q) => q.id);
        const orderMap = new Map(reordered.map((q, i) => [q.id, i + 1]));
        const targetExam = prev.exams.find((e) => e.id === examId);
        syncBatch = {
          updated: reordered.map((q, i) => ({ id: q.id, sortOrder: i + 1, unitTag: q.unitTag })),
          versionId: targetExam?.currentVersionId,
          orderedIds,
        };
        return {
          ...prev,
          questions: prev.questions.map((q) =>
            orderMap.has(q.id) ? { ...q, sortOrder: orderMap.get(q.id)! } : q
          ),
          versions: targetExam
            ? prev.versions.map((v) =>
                v.id === targetExam.currentVersionId ? { ...v, questionIds: orderedIds } : v
              )
            : prev.versions,
        };
      });
      if (isSupabaseConfigured && syncBatch) {
        const b = syncBatch as {
          updated: Array<{ id: string; sortOrder: number; unitTag?: string }>;
          versionId?: string;
          orderedIds: string[];
        };
        void examService.syncQuestionOrderAndTagsRemote(b.updated, b.versionId, b.orderedIds);
      }
    },
    [commitState]
  );

  const reorderQuestionInExam = useCallback(
    (examId: string, questionId: string, direction: 'up' | 'down') => {
      if (stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId)?.role !== 'admin') return;
      let syncBatch: {
        updated: Array<{ id: string; sortOrder: number; unitTag?: string }>;
        versionId?: string;
        orderedIds: string[];
      } | null = null;
      commitState((prev) => {
        const examQs = prev.questions
          .filter((q) => q.examId === examId && !q.archivedAt)
          .sort((a, b) => a.sortOrder - b.sortOrder);
        const target = examQs.find((q) => q.id === questionId);
        if (!target) return prev;
        const tag = target.unitTag?.trim() || 'عام';

        // Keep unit groups contiguous while moving the question up/down within its unit
        const unitOrder: string[] = [];
        for (const q of examQs) {
          const u = q.unitTag?.trim() || 'عام';
          if (!unitOrder.includes(u)) unitOrder.push(u);
        }

        const reordered: StudentQuestion[] = [];
        for (const u of unitOrder) {
          const group = examQs.filter((q) => (q.unitTag?.trim() || 'عام') === u);
          if (u === tag) {
            const idx = group.findIndex((q) => q.id === questionId);
            const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
            if (idx >= 0 && swapIdx >= 0 && swapIdx < group.length) {
              [group[idx], group[swapIdx]] = [group[swapIdx], group[idx]];
            }
          }
          reordered.push(...group);
        }

        const orderedIds = reordered.map((q) => q.id);
        const orderMap = new Map(reordered.map((q, i) => [q.id, i + 1]));
        const targetExam = prev.exams.find((e) => e.id === examId);
        syncBatch = {
          updated: reordered.map((q, i) => ({ id: q.id, sortOrder: i + 1, unitTag: q.unitTag })),
          versionId: targetExam?.currentVersionId,
          orderedIds,
        };
        return {
          ...prev,
          questions: prev.questions.map((q) =>
            orderMap.has(q.id) ? { ...q, sortOrder: orderMap.get(q.id)! } : q
          ),
          versions: targetExam
            ? prev.versions.map((v) =>
                v.id === targetExam.currentVersionId ? { ...v, questionIds: orderedIds } : v
              )
            : prev.versions,
        };
      });
      if (isSupabaseConfigured && syncBatch) {
        const b = syncBatch as {
          updated: Array<{ id: string; sortOrder: number; unitTag?: string }>;
          versionId?: string;
          orderedIds: string[];
        };
        void examService.syncQuestionOrderAndTagsRemote(b.updated, b.versionId, b.orderedIds);
      }
    },
    [commitState]
  );

  const assignQuestionsUnitTag = useCallback(
    (examId: string, questionIds: string[], newUnitTag: string) => {
      if (stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId)?.role !== 'admin') return;
      const cleanTag = newUnitTag.trim() || 'عام';
      const idSet = new Set(questionIds);
      if (idSet.size === 0) return;

      let syncBatch: {
        updated: Array<{ id: string; sortOrder: number; unitTag?: string }>;
        versionId?: string;
        orderedIds: string[];
      } | null = null;

      commitState((prev) => {
        const examQs = prev.questions
          .filter((q) => q.examId === examId && !q.archivedAt)
          .sort((a, b) => a.sortOrder - b.sortOrder);

        // Preserve existing unit display order, append new tag at the end if brand new
        const unitOrder: string[] = [];
        for (const q of examQs) {
          const tag = q.unitTag?.trim() || 'عام';
          if (!unitOrder.includes(tag)) unitOrder.push(tag);
        }
        if (!unitOrder.includes(cleanTag)) {
          unitOrder.push(cleanTag);
        }

        const updatedExamQs = examQs.map((q) =>
          idSet.has(q.id) ? { ...q, unitTag: cleanTag } : q
        );

        const reordered: StudentQuestion[] = [];
        for (const tag of unitOrder) {
          reordered.push(
            ...updatedExamQs.filter((q) => (q.unitTag?.trim() || 'عام') === tag)
          );
        }

        const orderedIds = reordered.map((q) => q.id);
        const orderMap = new Map(reordered.map((q, i) => [q.id, i + 1]));
        const targetExam = prev.exams.find((e) => e.id === examId);
        syncBatch = {
          updated: reordered.map((q, i) => ({ id: q.id, sortOrder: i + 1, unitTag: q.unitTag })),
          versionId: targetExam?.currentVersionId,
          orderedIds,
        };

        return {
          ...prev,
          questions: prev.questions.map((q) => {
            if (!orderMap.has(q.id)) return q;
            return {
              ...q,
              unitTag: idSet.has(q.id) ? cleanTag : q.unitTag,
              sortOrder: orderMap.get(q.id)!,
            };
          }),
          versions: targetExam
            ? prev.versions.map((v) =>
                v.id === targetExam.currentVersionId ? { ...v, questionIds: orderedIds } : v
              )
            : prev.versions,
          auditLogs: appendAudit(
            prev,
            'QUESTIONS_CLASSIFIED',
            'exam',
            examId,
            `نقل/تصنيف ${idSet.size} سؤال إلى "${cleanTag}"`
          ),
        };
      });
      if (isSupabaseConfigured && syncBatch) {
        const b = syncBatch as {
          updated: Array<{ id: string; sortOrder: number; unitTag?: string }>;
          versionId?: string;
          orderedIds: string[];
        };
        void examService.syncQuestionOrderAndTagsRemote(b.updated, b.versionId, b.orderedIds);
      }
    },
    [commitState]
  );

  const renameExamUnitTag = useCallback(
    (examId: string, oldUnitTag: string, newUnitTag: string) => {
      if (stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId)?.role !== 'admin') return;
      const cleanNew = newUnitTag.trim();
      if (!cleanNew || cleanNew === oldUnitTag) return;

      let syncBatch: {
        updated: Array<{ id: string; sortOrder: number; unitTag?: string }>;
        versionId?: string;
        orderedIds: string[];
      } | null = null;

      commitState((prev) => {
        const examQs = prev.questions
          .filter((q) => q.examId === examId && !q.archivedAt)
          .sort((a, b) => a.sortOrder - b.sortOrder);

        const unitOrder: string[] = [];
        for (const q of examQs) {
          const raw = q.unitTag?.trim() || 'عام';
          const mapped = raw === oldUnitTag ? cleanNew : raw;
          if (!unitOrder.includes(mapped)) unitOrder.push(mapped);
        }

        const updatedExamQs = examQs.map((q) => {
          const raw = q.unitTag?.trim() || 'عام';
          return raw === oldUnitTag ? { ...q, unitTag: cleanNew } : q;
        });

        const reordered: StudentQuestion[] = [];
        for (const tag of unitOrder) {
          reordered.push(
            ...updatedExamQs.filter((q) => (q.unitTag?.trim() || 'عام') === tag)
          );
        }
        const orderedIds = reordered.map((q) => q.id);
        const orderMap = new Map(reordered.map((q, i) => [q.id, i + 1]));
        const targetExam = prev.exams.find((e) => e.id === examId);
        syncBatch = {
          updated: reordered.map((q, i) => ({ id: q.id, sortOrder: i + 1, unitTag: q.unitTag })),
          versionId: targetExam?.currentVersionId,
          orderedIds,
        };

        return {
          ...prev,
          questions: prev.questions.map((q) => {
            if (!orderMap.has(q.id)) return q;
            const raw = q.unitTag?.trim() || 'عام';
            return {
              ...q,
              unitTag: raw === oldUnitTag ? cleanNew : q.unitTag,
              sortOrder: orderMap.get(q.id)!,
            };
          }),
          versions: targetExam
            ? prev.versions.map((v) =>
                v.id === targetExam.currentVersionId ? { ...v, questionIds: orderedIds } : v
              )
            : prev.versions,
          auditLogs: appendAudit(
            prev,
            'UNIT_RENAMED',
            'exam',
            examId,
            `إعادة تسمية التصنيف "${oldUnitTag}" إلى "${cleanNew}"`
          ),
        };
      });
      if (isSupabaseConfigured && syncBatch) {
        const b = syncBatch as {
          updated: Array<{ id: string; sortOrder: number; unitTag?: string }>;
          versionId?: string;
          orderedIds: string[];
        };
        void examService.syncQuestionOrderAndTagsRemote(b.updated, b.versionId, b.orderedIds);
      }
    },
    [commitState]
  );

  const addQuestionWithKey = useCallback(
    (
      questionData: Omit<StudentQuestion, 'id' | 'sortOrder'>,
      keyData: Omit<QuestionKey, 'questionId'>
    ) => {
      const actor = stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId);
      if (actor?.role !== 'admin') return;
      const qId = generateUuid();
      const now = new Date().toISOString();
      let remotePayload: { q: StudentQuestion; key: QuestionKey; ver: ExamVersion } | null = null;

      commitState((prev) => {
        const existingExamQs = prev.questions.filter(
          (q) => q.examId === questionData.examId && !q.archivedAt
        );
        const newQ: StudentQuestion = {
          ...questionData,
          id: qId,
          sortOrder: existingExamQs.length + 1,
        };
        const newKey: QuestionKey = { ...keyData, questionId: qId };

        const examVersions = prev.versions.filter((v) => v.examId === questionData.examId);
        const nextVersionNum = examVersions.reduce((m, v) => Math.max(m, v.versionNumber), 0) + 1;
        const newVersionId = generateUuid();
        const newVersion: ExamVersion = {
          id: newVersionId,
          examId: questionData.examId,
          versionNumber: nextVersionNum,
          questionIds: [...existingExamQs.map((q) => q.id), qId],
          createdAt: now,
        };
        remotePayload = { q: newQ, key: newKey, ver: newVersion };

        return {
          ...prev,
          questions: [...prev.questions, newQ],
          questionKeys: { ...prev.questionKeys, [qId]: newKey },
          versions: [newVersion, ...prev.versions],
          exams: prev.exams.map((e) =>
            e.id === questionData.examId ? { ...e, currentVersionId: newVersionId } : e
          ),
          auditLogs: appendAudit(
            prev,
            'QUESTION_ADDED',
            'exam',
            questionData.examId,
            `إضافة سؤال (${questionData.questionType}) وإنشاء الإصدار رقم ${nextVersionNum}`
          ),
        };
      });

      if (isSupabaseConfigured && remotePayload) {
        const p = remotePayload as { q: StudentQuestion; key: QuestionKey; ver: ExamVersion };
        void examService.addQuestionsWithKeysRemote([p.q], [p.key], p.ver, actor.userId);
      }
    },
    [commitState]
  );

  const archiveQuestion = useCallback(
    (questionId: string) => {
      const actor = stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId);
      if (actor?.role !== 'admin') return;
      const now = new Date().toISOString();
      let createdVersion: ExamVersion | null = null;
      commitState((prev) => {
        const target = prev.questions.find((q) => q.id === questionId);
        if (!target) return prev;
        const updatedQuestions = prev.questions.map((q) =>
          q.id === questionId ? { ...q, archivedAt: now } : q
        );
        const activeIds = updatedQuestions
          .filter((q) => q.examId === target.examId && !q.archivedAt)
          .map((q) => q.id);
        const examVersions = prev.versions.filter((v) => v.examId === target.examId);
        const nextVersionNum = examVersions.reduce((m, v) => Math.max(m, v.versionNumber), 0) + 1;
        const newVersionId = generateUuid();
        const newVersion: ExamVersion = {
          id: newVersionId,
          examId: target.examId,
          versionNumber: nextVersionNum,
          questionIds: activeIds,
          createdAt: now,
        };
        createdVersion = newVersion;
        return {
          ...prev,
          questions: updatedQuestions,
          versions: [newVersion, ...prev.versions],
          exams: prev.exams.map((e) =>
            e.id === target.examId ? { ...e, currentVersionId: newVersionId } : e
          ),
          auditLogs: appendAudit(
            prev,
            'QUESTION_ARCHIVED',
            'question',
            questionId,
            `أرشفة السؤال (بدون حذف) وإنشاء الإصدار رقم ${nextVersionNum}`
          ),
        };
      });
      if (isSupabaseConfigured && createdVersion) {
        void examService.archiveQuestionRemote(questionId, now, createdVersion, actor.userId);
      }
    },
    [commitState]
  );

  const importQuestionsBulk = useCallback(
    (
      examId: string,
      items: Array<{
        question: Omit<StudentQuestion, 'id' | 'examId' | 'sortOrder'>;
        key: Omit<QuestionKey, 'questionId'>;
      }>
    ): number => {
      const actor = stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId);
      if (actor?.role !== 'admin' || items.length === 0) {
        return 0;
      }
      const now = new Date().toISOString();
      let remoteBatch: { qs: StudentQuestion[]; keys: QuestionKey[]; ver: ExamVersion } | null =
        null;
      commitState((prev) => {
        const existingExamQs = prev.questions.filter((q) => q.examId === examId && !q.archivedAt);
        const addedQuestions: StudentQuestion[] = [];
        const addedKeys: Record<string, QuestionKey> = {};
        const addedKeysList: QuestionKey[] = [];

        items.forEach((item, idx) => {
          const qId = generateUuid();
          addedQuestions.push({
            ...item.question,
            id: qId,
            examId,
            sortOrder: existingExamQs.length + idx + 1,
          });
          const keyObj: QuestionKey = { ...item.key, questionId: qId };
          addedKeys[qId] = keyObj;
          addedKeysList.push(keyObj);
        });

        const examVersions = prev.versions.filter((v) => v.examId === examId);
        const nextVersionNum = examVersions.reduce((m, v) => Math.max(m, v.versionNumber), 0) + 1;
        const newVersionId = generateUuid();
        const newVersion: ExamVersion = {
          id: newVersionId,
          examId,
          versionNumber: nextVersionNum,
          questionIds: [...existingExamQs.map((q) => q.id), ...addedQuestions.map((q) => q.id)],
          createdAt: now,
        };
        remoteBatch = { qs: addedQuestions, keys: addedKeysList, ver: newVersion };

        return {
          ...prev,
          questions: [...prev.questions, ...addedQuestions],
          questionKeys: { ...prev.questionKeys, ...addedKeys },
          versions: [newVersion, ...prev.versions],
          exams: prev.exams.map((e) =>
            e.id === examId ? { ...e, currentVersionId: newVersionId } : e
          ),
          auditLogs: appendAudit(
            prev,
            'QUESTIONS_IMPORTED',
            'exam',
            examId,
            `استيراد ${addedQuestions.length} أسئلة للاختبار وإنشاء الإصدار ${nextVersionNum}`
          ),
        };
      });
      if (isSupabaseConfigured && remoteBatch) {
        const b = remoteBatch as { qs: StudentQuestion[]; keys: QuestionKey[]; ver: ExamVersion };
        void examService.addQuestionsWithKeysRemote(b.qs, b.keys, b.ver, actor.userId);
      }
      return items.length;
    },
    [commitState]
  );

  const gradeEssayAnswer = useCallback(
    (
      attemptId: string,
      questionId: string,
      manualRawScore: number,
      feedback: string,
      reason: string
    ) => {
      const actor = stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId);
      if (actor?.role !== 'admin') return;
      const now = new Date().toISOString();

      if (isSupabaseConfigured) {
        void platformService
          .gradeEssayAnswer({ attemptId, questionId, manualRawScore, feedback, reason })
          .then((res) => {
            if (res.ok) void refreshAuditLogs();
          });
      }

      commitState((prev) => {
        const attempt = prev.attempts.find((a) => a.id === attemptId);
        if (!attempt) return prev;
        const exam = prev.exams.find((e) => e.id === attempt.examId);
        if (!exam) return prev;

        const prevAnswer = attempt.answers[questionId];
        const oldScore = prevAnswer?.manualRawScore ?? null;

        const updatedAttemptDraft: Attempt = {
          ...attempt,
          answers: {
            ...attempt.answers,
            [questionId]: {
              ...(prevAnswer ?? {
                questionId,
                payload: { type: 'essay', text: '' },
                clientSeq: 0,
                updatedAt: now,
              }),
              manualRawScore,
              graderFeedback: feedback,
              gradedBy: actor.userId,
              gradedAt: now,
              updatedAt: now,
            },
          },
        };

        const regraded = gradeAttempt(
          exam,
          prev.questions,
          prev.questionKeys,
          updatedAttemptDraft,
          now
        );

        const finalAttempt: Attempt = {
          ...updatedAttemptDraft,
          score: regraded.score,
          maxScore: regraded.maxScore,
          needsManualGrading: regraded.needsManualGrading,
          status: regraded.needsManualGrading ? 'submitted' : 'graded',
          answers: regraded.answers,
        };

        const studentNotif: AppNotification = {
          id: `notif-${Date.now()}`,
          userId: attempt.userId,
          title: 'تم تصحيح سؤالك المقالي',
          body: `تم تحديث درجتك في "${exam.title}" لتصبح ${finalAttempt.score} من ${finalAttempt.maxScore}.`,
          link: `/results/${attempt.id}`,
          isRead: false,
          createdAt: now,
        };

        return {
          ...prev,
          attempts: prev.attempts.map((a) => (a.id === attemptId ? finalAttempt : a)),
          notifications: [studentNotif, ...prev.notifications],
          auditLogs: appendAudit(
            prev,
            oldScore === null ? 'ESSAY_GRADED' : 'GRADE_REVISED',
            'attempt',
            attemptId,
            `تصحيح مقالي (${oldScore ?? 'جديد'} → ${manualRawScore}) — الدرجة الكلية: ${finalAttempt.score}/${finalAttempt.maxScore}`
          ),
        };
      });
    },
    [commitState, refreshAuditLogs]
  );

  const terminateAttempt = useCallback(
    (attemptId: string) => {
      const actor = stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId);
      if (actor?.role !== 'admin') return;
      const now = new Date().toISOString();
      if (isSupabaseConfigured) {
        void platformService.terminateAttempt(attemptId).then((res) => {
          if (res.ok) void refreshAuditLogs();
        });
      }
      commitState((prev) => {
        const target = prev.attempts.find((a) => a.id === attemptId);
        if (!target || target.status !== 'in_progress') return prev;
        const exam = prev.exams.find((e) => e.id === target.examId);
        const graded = exam
          ? gradeAttempt(exam, prev.questions, prev.questionKeys, target, now)
          : null;

        return {
          ...prev,
          attempts: prev.attempts.map((a) =>
            a.id === attemptId
              ? {
                  ...a,
                  status: 'terminated',
                  submittedAt: now,
                  score: graded?.score ?? 0,
                  needsManualGrading: graded?.needsManualGrading ?? false,
                  answers: graded?.answers ?? a.answers,
                }
              : a
          ),
          auditLogs: appendAudit(
            prev,
            'ATTEMPT_TERMINATED',
            'attempt',
            attemptId,
            `إنهاء محاولة جارية إدارياً للطالب ${target.userId}`
          ),
        };
      });
    },
    [commitState, refreshAuditLogs]
  );

  const tryPersistStateWithTickets = useCallback(
    (
      nextTickets: Ticket[],
      extraNotifs: AppNotification[] = [],
      extraAudit?: AuditLogEntry
    ): { ok: boolean; error?: string } => {
      const prev = stateRef.current;
      const next: PersistedState = {
        ...prev,
        tickets: nextTickets,
        notifications:
          extraNotifs.length > 0 ? [...extraNotifs, ...prev.notifications] : prev.notifications,
        auditLogs: extraAudit ? [extraAudit, ...prev.auditLogs] : prev.auditLogs,
      };
      stateRef.current = next;
      setStateRaw(next);
      return { ok: true };
    },
    []
  );

  const listTickets: AppContextValue['listTickets'] = useCallback(
    async (filters) => {
      const snap = stateRef.current;
      const actor = snap.users.find((u) => u.userId === snap.currentUserId) ?? null;
      return ticketService.listTickets({
        tickets: snap.tickets,
        users: snap.users,
        actor,
        status: filters?.status,
        category: filters?.category,
        search: filters?.search,
      });
    },
    []
  );

  const createTicket: AppContextValue['createTicket'] = useCallback(
    async (input) => {
      const snap = stateRef.current;
      const actor = snap.users.find((u) => u.userId === snap.currentUserId) ?? null;
      let pendingTickets: Ticket[] | null = null;

      const res = await ticketService.createTicket(input, {
        actor,
        existingTickets: snap.tickets,
        users: snap.users,
        persistTickets: (nextTickets) => {
          pendingTickets = nextTickets;
          return tryPersistStateWithTickets(nextTickets);
        },
      });

      if (res.ok && pendingTickets) {
        tryPersistStateWithTickets(pendingTickets, res.notifications ?? [], res.auditLog);
      }
      return res;
    },
    [tryPersistStateWithTickets]
  );

  const replyToTicket: AppContextValue['replyToTicket'] = useCallback(
    async (input) => {
      const snap = stateRef.current;
      const actor = snap.users.find((u) => u.userId === snap.currentUserId) ?? null;
      let pendingTickets: Ticket[] | null = null;

      const res = await ticketService.replyToTicket(input, {
        actor,
        existingTickets: snap.tickets,
        users: snap.users,
        persistTickets: (nextTickets) => {
          pendingTickets = nextTickets;
          return tryPersistStateWithTickets(nextTickets);
        },
      });

      if (res.ok && pendingTickets) {
        tryPersistStateWithTickets(pendingTickets, res.notifications ?? [], res.auditLog);
      }
      return res;
    },
    [tryPersistStateWithTickets]
  );

  const setTicketStatus: AppContextValue['setTicketStatus'] = useCallback(
    async (ticketId, status) => {
      const snap = stateRef.current;
      const actor = snap.users.find((u) => u.userId === snap.currentUserId) ?? null;
      let pendingTickets: Ticket[] | null = null;

      const res = await ticketService.setTicketStatus(
        { ticketId, status },
        {
          actor,
          existingTickets: snap.tickets,
          users: snap.users,
          persistTickets: (nextTickets) => {
            pendingTickets = nextTickets;
            return tryPersistStateWithTickets(nextTickets);
          },
        }
      );

      if (res.ok && pendingTickets) {
        tryPersistStateWithTickets(pendingTickets, res.notifications ?? [], res.auditLog);
      }
      return res;
    },
    [tryPersistStateWithTickets]
  );

  const refreshTickets = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase || !stateRef.current.currentUserId) return;
    const [remoteTickets, remoteNotifications] = await Promise.all([
      ticketService.fetchRemoteTickets(stateRef.current.users),
      ticketService.fetchRemoteNotifications(),
    ]);
    commitState((prev) => ({
      ...prev,
      ...(remoteTickets ? { tickets: remoteTickets } : {}),
      ...(remoteNotifications ? { notifications: remoteNotifications } : {}),
    }));
  }, [commitState]);

  const getTicketAttachmentUrl: AppContextValue['getTicketAttachmentUrl'] = useCallback(
    async (attachmentId) => ticketService.getAttachmentUrl(attachmentId),
    []
  );

  const markNotificationRead = useCallback(
    (notificationId: string) => {
      const uid = stateRef.current.currentUserId;
      if (!uid) return;
      void ticketService.markRemoteNotificationRead(notificationId);
      commitState((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) =>
          n.id === notificationId && n.userId === uid ? { ...n, isRead: true } : n
        ),
      }));
    },
    [commitState]
  );

  const markAllNotificationsRead = useCallback(() => {
    const uid = stateRef.current.currentUserId;
    if (!uid) return;
    void ticketService.markAllRemoteNotificationsRead(uid);
    commitState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.userId === uid ? { ...n, isRead: true } : n
      ),
    }));
  }, [commitState]);

  const toggleDarkMode = useCallback(() => {
    commitState((p) => {
      const nextDark = !p.darkMode;
      const root = document.documentElement;
      root.classList.toggle('dark', nextDark);
      root.style.colorScheme = nextDark ? 'dark' : 'light';
      return { ...p, darkMode: nextDark };
    });
  }, [commitState]);

  const userNotifications = useMemo(
    () => state.notifications.filter((n) => n.userId === currentUser?.userId),
    [state.notifications, currentUser?.userId]
  );

  const value: AppContextValue = useMemo(
    () => ({
      currentUser,
      authLoading,
      darkMode: state.darkMode,
      searchQuery,
      setSearchQuery,
      toggleDarkMode,
      users: state.users,
      folders: state.folders,
      resources: state.resources,
      exams: state.exams,
      versions: state.versions,
      attempts: state.attempts,
      tickets: state.tickets,
      notifications: userNotifications,
      auditLogs: state.auditLogs,
      getQuestionsForExam,
      getReviewKeyForAttempt,
      getAdminQuestionKey,
      isGuest: !currentUser,
      signInWithEmail,
      signOut,
      updateAcademicYear,
      autoChangeStudentAcademicYear,
      updateUserRole,
      startOrResumeAttempt,
      saveAttemptAnswers,
      lockAndCheckAnswer,
      submitAttempt,
      announcement: state.announcement ?? null,
      setAnnouncement,
      refreshAuditLogs,
      addUser,
      updateUserProfile,
      createFolder,
      updateFolder,
      deleteFolder,
      updateFolderCover,
      addFolderResource,
      archiveFolderResource,
      createExam,
      updateExam,
      deleteExam,
      reorderExamUnitTag,
      reorderQuestionInExam,
      assignQuestionsUnitTag,
      renameExamUnitTag,
      addQuestionWithKey,
      archiveQuestion,
      importQuestionsBulk,
      gradeEssayAnswer,
      terminateAttempt,
      refreshTickets,
      listTickets,
      createTicket,
      replyToTicket,
      setTicketStatus,
      getTicketAttachmentUrl,
      markNotificationRead,
      markAllNotificationsRead,
    }),
    [
      currentUser,
      authLoading,
      state.darkMode,
      searchQuery,
      toggleDarkMode,
      state.users,
      state.folders,
      state.resources,
      state.exams,
      state.versions,
      state.attempts,
      state.tickets,
      userNotifications,
      state.auditLogs,
      state.announcement,
      getQuestionsForExam,
      getReviewKeyForAttempt,
      getAdminQuestionKey,
      signInWithEmail,
      signOut,
      updateAcademicYear,
      autoChangeStudentAcademicYear,
      updateUserRole,
      startOrResumeAttempt,
      saveAttemptAnswers,
      lockAndCheckAnswer,
      submitAttempt,
      setAnnouncement,
      refreshAuditLogs,
      addUser,
      updateUserProfile,
      createFolder,
      updateFolder,
      deleteFolder,
      updateFolderCover,
      addFolderResource,
      archiveFolderResource,
      createExam,
      updateExam,
      deleteExam,
      reorderExamUnitTag,
      reorderQuestionInExam,
      assignQuestionsUnitTag,
      renameExamUnitTag,
      addQuestionWithKey,
      archiveQuestion,
      importQuestionsBulk,
      gradeEssayAnswer,
      terminateAttempt,
      refreshTickets,
      listTickets,
      createTicket,
      replyToTicket,
      setTicketStatus,
      getTicketAttachmentUrl,
      markNotificationRead,
      markAllNotificationsRead,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
