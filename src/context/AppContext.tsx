import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { gradeAttempt, sanitizeQuestionForStudent } from '../lib/grading';
import { createAttemptEngine, GUEST_USER_ID, type AttemptEngine } from '../services/attemptEngine';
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
import { safeHttpsUrl, safeVideoEmbedUrl } from '../lib/safeUrl';
import { examService } from '../services/examService';
import { createAdminCatalogActions, type AdminCatalog, type AdminCatalogActions } from '../services/adminCatalog';
import { fileService } from '../services/fileService';
import { platformService } from '../services/platformService';
import { socService } from '../services/socService';
import { studyGuideService } from '../services/studyGuideService';
import type { SocEventAction } from '../types/soc';
import type {
  AppNotification,
  Attempt,
  AuditLogEntry,
  ChapterStudyGuide,
  Exam,
  ExamVersion,
  Folder,
  FolderResource,
  PlatformAnnouncement,
  QuestionKey,
  StudentQuestion,
  Ticket,
  TicketCategory,
  TicketStatus,
  UserProfile,
  UserRole,
} from '../types/domain';

interface PersistedState extends AdminCatalog {
  currentUserId: string | null;
  darkMode: boolean;
  announcement: PlatformAnnouncement | null;
  users: UserProfile[];
  resources: FolderResource[];
  studyGuides: ChapterStudyGuide[];
  attempts: Attempt[];
  tickets: Ticket[];
  notifications: AppNotification[];
  auditLogs: AuditLogEntry[];
}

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
    studyGuides: [],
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

interface AppContextValue extends AttemptEngine, AdminCatalogActions {
  currentUser: UserProfile | null;
  authLoading: boolean;
  catalogLoading: boolean;
  darkMode: boolean;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  toggleDarkMode: (explicitDark?: boolean) => void;
  users: UserProfile[];
  folders: Folder[];
  resources: FolderResource[];
  studyGuides: ChapterStudyGuide[];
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
  updateMyDisplayName: (fullName: string) => Promise<{ ok: boolean; error?: string }>;
  updateAcademicYear: (userId: string, yearId: number) => Promise<{ ok: boolean; error?: string }>;
  autoChangeStudentAcademicYear: (targetYearId: number) => Promise<{
    ok: boolean;
    alreadyUsed?: boolean;
    error?: string;
    fromYearId?: number | null;
    toYearId?: number;
  }>;
  updateUserRole: (userId: string, role: UserRole) => void;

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
  updateFolder: (folderId: string, patch: Partial<Omit<Folder, 'id'>>) => void;
  deleteFolder: (folderId: string) => void;
  updateFolderCover: (folderId: string, coverImageUrl: string | undefined) => void;
  addFolderResource: (
    res: Omit<FolderResource, 'id'>
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  updateFolderResourceThumbnail: (resourceId: string, thumbnailUrl: string | undefined) => void;
  updateFolderResourceDuration: (resourceId: string, durationOrSize: string | undefined) => void;
  reorderFolderResources: (
    folderId: string,
    orderedIds: string[]
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  archiveFolderResource: (resourceId: string) => void;
  saveStudyGuide: (
    guide: ChapterStudyGuide
  ) => Promise<{ ok: true; guide: ChapterStudyGuide } | { ok: false; error: string }>;
  deleteStudyGuide: (examId: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  updateExam: (examId: string, patch: Partial<Omit<Exam, 'id' | 'currentVersionId' | 'createdAt'>>) => void;
  deleteExam: (examId: string) => void;
  reorderExamUnitTag: (examId: string, unitTag: string, direction: 'up' | 'down') => void;
  reorderQuestionInExam: (examId: string, questionId: string, direction: 'up' | 'down') => void;
  assignQuestionsUnitTag: (examId: string, questionIds: string[], newUnitTag: string) => void;
  renameExamUnitTag: (examId: string, oldUnitTag: string, newUnitTag: string) => void;
  archiveQuestion: (questionId: string) => void;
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

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setStateRaw] = useState<PersistedState>(createEmptyState);
  const stateRef = useRef<PersistedState>(state);
  const [searchQuery, setSearchQuery] = useState('');
  const [catalogLoading, setCatalogLoading] = useState(isSupabaseConfigured);
  const hydrationSeqRef = useRef(0);
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);

  const commitState = useCallback((updater: (prev: PersistedState) => PersistedState) => {
    const next = updater(stateRef.current);
    stateRef.current = next;
    setStateRaw(next);
    return next;
  }, []);

  const engine = useMemo(() => createAttemptEngine(
    () => stateRef.current,
    (attempt, event, assigned) => {
      const snapshot = stateRef.current;
      if ((snapshot.currentUserId ?? GUEST_USER_ID) !== attempt.userId) return;
      const guest = attempt.userId === GUEST_USER_ID;
      const exam = snapshot.exams.find(e => e.id === attempt.examId);
      if (!exam) return;
      const assignedIds = assigned && new Set(assigned.map(q => q.id));
      commitState(prev => ({
        ...prev,
        questions: assigned && assignedIds
          ? [...prev.questions.filter(q => !assignedIds.has(q.id)), ...assigned]
          : prev.questions,
        attempts: [attempt, ...prev.attempts.filter(a => a.id !== attempt.id && !(guest && a.userId === GUEST_USER_ID))],
        auditLogs: event === 'submitted' && !guest
          ? appendAudit(prev, 'ATTEMPT_SUBMITTED', 'attempt', attempt.id,
              'تسليم اختبار «' + exam.title + '» بدرجة ' + attempt.score + '/' + attempt.maxScore)
          : prev.auditLogs,
      }));
      if (event === 'started') {
        const actor = snapshot.users.find(u => u.userId === attempt.userId);
        void socService.recordEvent({
          user_id: actor?.userId ?? null,
          actor_name: actor?.fullName ?? 'زائر',
          actor_email: actor?.email ?? null,
          action: 'exam_start', result: 'success', severity: 'low',
          summary: 'بدء محاولة رقم ' + attempt.attemptNumber + ' في اختبار «' + exam.title + '»',
          metadata: { exam_id: exam.id, attempt_id: attempt.id, guest },
        });
      }
    },
    isSupabaseConfigured ? examService : null
  ), [commitState]);
  const { startOrResumeAttempt, saveAttemptAnswers, lockAndCheckAnswer, submitAttempt } = engine;

  const clearSession = useCallback(() => {
    engine.reset();
    fileService.revokeCachedUrls();
    setSearchQuery('');
    commitState(prev => ({ ...createEmptyState(), darkMode: prev.darkMode }));
  }, [commitState, engine]);

  const refreshAuditLogs = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) return;
    const session = hydrationSeqRef.current;
    const logs = await platformService.fetchAdminAuditLogs(100);
    if (logs && session === hydrationSeqRef.current) {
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

  // Step 1: Hydrate live Supabase Auth session, profile, and authoritative role from Postgres
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthLoading(false);
      return;
    }

    const client = supabase;
    let active = true;

    const hydrateSession = async (
      authUser: {
        id: string;
        email?: string;
        user_metadata?: Record<string, unknown>;
        created_at?: string;
      } | null
    ) => {
      const seq = ++hydrationSeqRef.current;
      if (!active) return;
      if (stateRef.current.currentUserId !== (authUser?.id ?? null)) {
        clearSession();
        setAuthLoading(true);
        setCatalogLoading(true);
      }
      if (!authUser) {
        const [guestCatalog, activeAnnouncement] = await Promise.all([
          examService.fetchCatalogAndAttempts({
            isAuthenticated: false,
            isVerifiedAdmin: false,
          }),
          platformService.fetchActiveAnnouncement(),
        ]);
        if (!active || seq !== hydrationSeqRef.current) return;
        commitState((prev) => ({
          ...prev,
          currentUserId: null,
          users: [],
          announcement: activeAnnouncement,
          folders: guestCatalog?.folders ?? prev.folders,
          resources: guestCatalog?.resources ?? prev.resources,
          studyGuides: guestCatalog?.studyGuides ?? prev.studyGuides,
          exams: guestCatalog?.exams ?? prev.exams,
          versions: guestCatalog?.versions ?? prev.versions,
          questions: guestCatalog?.questions ?? prev.questions,
          attempts: [],
          tickets: [],
          notifications: [],
          auditLogs: [],
          questionKeys: {},
        }));
        return;
      }

      {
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

        if (!active || seq !== hydrationSeqRef.current) return;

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
          users: [profile],
          ...(role === 'admin' ? {} : { questionKeys: {}, auditLogs: [] }),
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

        if (!active || seq !== hydrationSeqRef.current || profile.userId !== stateRef.current.currentUserId) return;
        commitState((prev) => {
          const baseUsers = adminUsersList ?? [];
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
                  studyGuides: remoteCatalog.studyGuides,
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
      }
    };

    const { data: sub } = client.auth.onAuthStateChange((event, session) => {
      if (event === 'TOKEN_REFRESHED') return;
      // Supabase may repeat SIGNED_IN on focus. Preserve edits in an open exam.
      if (event === 'SIGNED_IN' && session?.user.id === stateRef.current.currentUserId) return;
      const task = hydrateSession(session?.user ?? null);
      const seq = hydrationSeqRef.current;
      void task.catch(() => {
        if (active && seq === hydrationSeqRef.current) clearSession();
      }).finally(() => {
        if (active && seq === hydrationSeqRef.current) {
          setAuthLoading(false);
          setCatalogLoading(false);
        }
      });
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [clearSession, commitState]);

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
      // Reviews are separate from a single answer's instant feedback.
      if (!attempt.questionOrder.includes(questionId) ||
          (attempt.status !== 'submitted' && attempt.status !== 'graded')) return null;
      const exam = state.exams.find((e) => e.id === attempt.examId);
      if (!exam || exam.reviewPolicy === 'never') return null;
      if (exam.reviewPolicy === 'after_grading' && attempt.status !== 'graded') return null;
      if (actorId === GUEST_USER_ID) return null;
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
    hydrationSeqRef.current++;
    if (isSupabaseConfigured && supabase) {
      clearSession();
      setAuthLoading(false);
      setCatalogLoading(false);
      void supabase.auth.signOut();
      return;
    }
    engine.reset();
    fileService.revokeCachedUrls();
    commitState(prev => ({ ...prev, currentUserId: null, attempts: prev.attempts.filter(a => a.userId !== GUEST_USER_ID) }));
  }, [clearSession, commitState, engine]);

  const updateMyDisplayName = useCallback(
    async (rawName: string): Promise<{ ok: boolean; error?: string }> => {
      const snap = stateRef.current;
      const actor = snap.users.find((u) => u.userId === snap.currentUserId) ?? null;
      if (!actor) return { ok: false, error: 'يجب تسجيل الدخول أولاً.' };
      const cleaned = rawName.trim().replace(/\s+/g, ' ');
      if (cleaned.length < 2 || cleaned.length > 80) {
        return { ok: false, error: 'يجب أن يكون الاسم بين حرفين و80 حرفاً.' };
      }

      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase
          .from('profiles')
          .update({ full_name: cleaned })
          .eq('user_id', actor.userId);
        if (error) {
          return { ok: false, error: 'تعذر حفظ الاسم الجديد على الخادم. حاول مرة أخرى.' };
        }
        // Keep auth metadata best-effort synced (non-blocking)
        void supabase.auth.updateUser({ data: { full_name: cleaned } }).catch(() => undefined);
      }

      commitState((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.userId === actor.userId ? { ...u, fullName: cleaned } : u
        ),
      }));
      return { ok: true };
    },
    [commitState]
  );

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

  const { createFolder, createExam, addQuestionWithKey, updateQuestionWithKey, importQuestionsBulk } = useMemo(
    () => createAdminCatalogActions({
      read: () => stateRef.current,
      adminId: () => {
        const { users, currentUserId } = stateRef.current;
        return users.some(u => u.userId === currentUserId && u.role === 'admin') ? currentUserId : null;
      },
      session: () => hydrationSeqRef.current,
      nextId: generateUuid,
      remote: isSupabaseConfigured ? examService : null,
      commit: (update, ...audit) => commitState(prev => ({
        ...prev,
        ...update(prev),
        auditLogs: appendAudit(prev, ...audit),
      })),
    }),
    [commitState]
  );

  const updateFolder = useCallback(
    (folderId: string, patch: Partial<Omit<Folder, 'id'>>) => {
      if (stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId)?.role !== 'admin') return;

      // When toggling allowGuest on a folder, cascade it by default to all descendant
      // subfolders, resources, exams, and exam study guides inside that subtree.
      // Admins can still lock/unlock any specific child folder or exam individually afterwards.
      const isCascadingGuest = patch.allowGuest !== undefined;
      let subtreeFolderIds: string[] = [folderId];
      let subtreeExamIds: string[] = [];

      commitState((prev) => {
        if (!isCascadingGuest) {
          return {
            ...prev,
            folders: prev.folders.map((f) => (f.id === folderId ? { ...f, ...patch } : f)),
            auditLogs: appendAudit(prev, 'FOLDER_UPDATED', 'folder', folderId, `تحديث بيانات المجلد`),
          };
        }

        const allowGuest = Boolean(patch.allowGuest);
        const subtreeSet = new Set<string>([folderId]);
        let added = true;
        while (added) {
          added = false;
          for (const f of prev.folders) {
            if (f.parentId && subtreeSet.has(f.parentId) && !subtreeSet.has(f.id)) {
              subtreeSet.add(f.id);
              added = true;
            }
          }
        }
        subtreeFolderIds = Array.from(subtreeSet);
        const examSet = new Set<string>(
          prev.exams.filter((e) => subtreeSet.has(e.folderId)).map((e) => e.id)
        );
        subtreeExamIds = Array.from(examSet);

        return {
          ...prev,
          folders: prev.folders.map((f) => {
            if (f.id === folderId) return { ...f, ...patch, allowGuest };
            if (subtreeSet.has(f.id)) return { ...f, allowGuest };
            return f;
          }),
          resources: prev.resources.map((r) =>
            subtreeSet.has(r.folderId) ? { ...r, allowGuest } : r
          ),
          exams: prev.exams.map((e) =>
            examSet.has(e.id) ? { ...e, allowGuest } : e
          ),
          studyGuides: prev.studyGuides.map((g) =>
            examSet.has(g.examId) ? { ...g, allowGuest } : g
          ),
          auditLogs: appendAudit(
            prev,
            'FOLDER_UPDATED',
            'folder',
            folderId,
            allowGuest
              ? `إتاحة المجلد وكل ما بداخله للزوار (${subtreeFolderIds.length} مجلد، ${subtreeExamIds.length} اختبار)`
              : `قفل المجلد وكل ما بداخله عن الزوار`
          ),
        };
      });

      if (isSupabaseConfigured) {
        const { allowGuest: _guest, ...otherPatch } = patch;
        if (Object.keys(otherPatch).length > 0) {
          void examService.updateFolderRemote(folderId, otherPatch);
        }
        if (isCascadingGuest) {
          void examService.setFolderTreeGuestAccessRemote(
            subtreeFolderIds,
            subtreeExamIds,
            Boolean(patch.allowGuest)
          );
        }
      }
    },
    [commitState]
  );

  const deleteFolder = useCallback(
    (folderId: string) => {
      const actor = stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId);
      if (actor?.role !== 'admin') return;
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
        void examService.deleteFolderRemote(folderId, actor.userId);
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
    async (
      res: Omit<FolderResource, 'id'>
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId)?.role !== 'admin') {
        return { ok: false, error: 'صلاحية الأدمن مطلوبة لإضافة الموارد.' };
      }
      // Enforce strict URL allowlist (Audit H5) on all non-file resource URLs
      let sanitizedUrl = res.url;
      if (!res.fileId && res.url.trim()) {
        const checked =
          res.resourceType === 'video' ? safeVideoEmbedUrl(res.url) : safeHttpsUrl(res.url);
        if (!checked) {
          return {
            ok: false,
            error:
              res.resourceType === 'video'
                ? 'رابط الفيديو غير صالح. الصق رابط فيديو من YouTube أو Google Drive (مثل https://drive.google.com/file/d/...).'
                : 'الرابط غير صالح. يرجى إدخال رابط يبدأ بـ https://.',
          };
        }
        sanitizedUrl = checked;
      }
      const existingInFolder = stateRef.current.resources.filter(
        (r) => r.folderId === res.folderId && !r.isArchived
      );
      const nextSortOrder =
        typeof res.sortOrder === 'number'
          ? res.sortOrder
          : existingInFolder.reduce(
              (max, r, idx) => Math.max(max, typeof r.sortOrder === 'number' ? r.sortOrder : idx),
              -1
            ) + 1;
      const id = generateUuid();
      const created: FolderResource = { ...res, url: sanitizedUrl, sortOrder: nextSortOrder, id };
      if (isSupabaseConfigured) {
        const remote = await examService.addFolderResourceRemote(created);
        if (!remote.ok) {
          const msg = remote.error ?? '';
          if (/rls|policy|forbidden|mfa|aal2|42501/i.test(msg)) {
            return {
              ok: false,
              error: 'يتطلب حفظ المورد صلاحية أدمن مفعّل بالتحقق بخطوتين (MFA). تأكد من جلستك وحاول مجدداً.',
            };
          }
          return { ok: false, error: 'تعذر حفظ المورد على الخادم. حاول مرة أخرى.' };
        }
      }
      commitState((prev) => ({
        ...prev,
        resources: [...prev.resources, created],
        auditLogs: appendAudit(prev, 'RESOURCE_ADDED', 'resource', id, `إضافة مورد (${res.resourceType}): ${res.title}`),
      }));
      return { ok: true };
    },
    [commitState]
  );

  const reorderFolderResources = useCallback(
    async (
      folderId: string,
      orderedIds: string[]
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId)?.role !== 'admin') {
        return { ok: false, error: 'صلاحية الأدمن مطلوبة لإعادة ترتيب الموارد.' };
      }
      if (orderedIds.length === 0) return { ok: true };

      const prevResources = stateRef.current.resources;
      const orderIndex = new Map<string, number>();
      orderedIds.forEach((id, idx) => orderIndex.set(id, idx));

      const applyOrder = (list: FolderResource[]): FolderResource[] => {
        const updated = list.map((r) => {
          if (r.folderId !== folderId) return r;
          const idx = orderIndex.get(r.id);
          return idx !== undefined ? { ...r, sortOrder: idx } : r;
        });
        // Keep resources of this folder in the exact chosen order in state
        const folderOrdered: FolderResource[] = [];
        const folderRemaining: FolderResource[] = [];
        const others: FolderResource[] = [];
        const byId = new Map(updated.map((r) => [r.id, r]));
        for (const id of orderedIds) {
          const hit = byId.get(id);
          if (hit && hit.folderId === folderId) folderOrdered.push(hit);
        }
        for (const r of updated) {
          if (r.folderId !== folderId) others.push(r);
          else if (!orderIndex.has(r.id)) folderRemaining.push(r);
        }
        return [...others, ...folderOrdered, ...folderRemaining];
      };

      commitState((prev) => ({
        ...prev,
        resources: applyOrder(prev.resources),
      }));

      if (isSupabaseConfigured) {
        const remote = await examService.reorderFolderResourcesRemote(folderId, orderedIds);
        if (!remote.ok) {
          // Roll back local state cleanly on failure
          commitState((prev) => ({ ...prev, resources: prevResources }));
          const msg = remote.error ?? '';
          if (/rls|policy|forbidden|mfa|aal2|42501/i.test(msg)) {
            return {
              ok: false,
              error: 'يتطلب حفظ الترتيب صلاحية أدمن مفعّل بالتحقق بخطوتين (MFA). تأكد من جلستك وحاول مجدداً.',
            };
          }
          return { ok: false, error: 'تعذر حفظ الترتيب الجديد على الخادم. حاول مرة أخرى.' };
        }
      }

      const folderTitle =
        stateRef.current.folders.find((f) => f.id === folderId)?.title ?? 'مجلد';
      commitState((prev) => ({
        ...prev,
        auditLogs: appendAudit(
          prev,
          'RESOURCE_REORDERED',
          'folder',
          folderId,
          `إعادة ترتيب موارد مجلد «${folderTitle}» (${orderedIds.length} عنصر)`
        ),
      }));
      return { ok: true };
    },
    [commitState]
  );

  const updateFolderResourceThumbnail = useCallback(
    (resourceId: string, thumbnailUrl: string | undefined) => {
      if (stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId)?.role !== 'admin') return;
      const cleanThumb = thumbnailUrl?.trim() || undefined;
      commitState((prev) => ({
        ...prev,
        resources: prev.resources.map((r) =>
          r.id === resourceId ? { ...r, thumbnailUrl: cleanThumb } : r
        ),
        auditLogs: appendAudit(
          prev,
          'RESOURCE_UPDATED',
          'resource',
          resourceId,
          cleanThumb ? 'تحديث صورة غلاف مورد تعليمي' : 'إزالة صورة غلاف مورد تعليمي'
        ),
      }));
      if (isSupabaseConfigured) {
        void examService.updateFolderResourceThumbnailRemote(resourceId, cleanThumb ?? null);
      }
    },
    [commitState]
  );

  const updateFolderResourceDuration = useCallback(
    (resourceId: string, durationOrSize: string | undefined) => {
      if (stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId)?.role !== 'admin') return;
      const cleanVal = durationOrSize?.trim() || undefined;
      commitState((prev) => ({
        ...prev,
        resources: prev.resources.map((r) =>
          r.id === resourceId ? { ...r, durationOrSize: cleanVal } : r
        ),
      }));
      if (isSupabaseConfigured) {
        void examService.updateFolderResourceDurationRemote(resourceId, cleanVal ?? null);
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
      const actor = stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId);
      if (actor?.role !== 'admin') return;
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
        void examService.deleteExamRemote(examId, actor.userId);
      }
    },
    [commitState]
  );

  const reorderExamUnitTag = useCallback(
    (examId: string, unitTag: string, direction: 'up' | 'down') => {
      const actor = stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId);
      if (actor?.role !== 'admin') return;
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
        void examService.syncQuestionOrderAndTagsRemote(
          examId,
          b.updated,
          b.versionId,
          b.orderedIds,
          actor.userId
        );
      }
    },
    [commitState]
  );

  const reorderQuestionInExam = useCallback(
    (examId: string, questionId: string, direction: 'up' | 'down') => {
      const actor = stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId);
      if (actor?.role !== 'admin') return;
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
        void examService.syncQuestionOrderAndTagsRemote(
          examId,
          b.updated,
          b.versionId,
          b.orderedIds,
          actor.userId
        );
      }
    },
    [commitState]
  );

  const assignQuestionsUnitTag = useCallback(
    (examId: string, questionIds: string[], newUnitTag: string) => {
      const actor = stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId);
      if (actor?.role !== 'admin') return;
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
        void examService.syncQuestionOrderAndTagsRemote(
          examId,
          b.updated,
          b.versionId,
          b.orderedIds,
          actor.userId
        );
      }
    },
    [commitState]
  );

  const renameExamUnitTag = useCallback(
    (examId: string, oldUnitTag: string, newUnitTag: string) => {
      const actor = stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId);
      if (actor?.role !== 'admin') return;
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
        void examService.syncQuestionOrderAndTagsRemote(
          examId,
          b.updated,
          b.versionId,
          b.orderedIds,
          actor.userId
        );
      }
    },
    [commitState]
  );

  const archiveQueueRef = useRef<Promise<void>>(Promise.resolve());

  const archiveQuestion = useCallback(
    (questionId: string) => {
      const actor = stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId);
      if (actor?.role !== 'admin') return;

      const runOne = async () => {
        const snap = stateRef.current;
        const target = snap.questions.find((q) => q.id === questionId && !q.archivedAt);
        if (!target) return;
        const targetExam = snap.exams.find((e) => e.id === target.examId);
        if (!targetExam) return;

        const now = new Date().toISOString();
        const baseVersionId = targetExam.currentVersionId;
        const activeIds = snap.questions
          .filter((q) => q.examId === target.examId && !q.archivedAt && q.id !== questionId)
          .map((q) => q.id);
        const examVersions = snap.versions.filter((v) => v.examId === target.examId);
        const nextVersionNum = examVersions.reduce((m, v) => Math.max(m, v.versionNumber), 0) + 1;
        const newVersionId = generateUuid();
        const newVersion: ExamVersion = {
          id: newVersionId,
          examId: target.examId,
          versionNumber: nextVersionNum,
          questionIds: activeIds,
          createdAt: now,
        };

        let confirmedTotalPoints: number | undefined;
        if (isSupabaseConfigured) {
          const remoteRes = await examService.archiveQuestionRemote(
            questionId,
            now,
            newVersion,
            actor.userId,
            baseVersionId
          );
          if (!remoteRes.ok) {
            return;
          }
          confirmedTotalPoints = remoteRes.totalPoints;
        }

        commitState((prev) => {
          const updatedQuestions = prev.questions.map((q) =>
            q.id === questionId ? { ...q, archivedAt: now } : q
          );
          const remainingForExam = updatedQuestions.filter(
            (q) => q.examId === target.examId && !q.archivedAt
          );
          const computedSum = Math.max(
            1,
            Math.round(
              remainingForExam.reduce((acc, q) => acc + (Number.isFinite(q.rawPoints) ? q.rawPoints : 1), 0) * 100
            ) / 100
          );
          return {
            ...prev,
            questions: updatedQuestions,
            versions: [newVersion, ...prev.versions],
            exams: prev.exams.map((e) =>
              e.id === target.examId
                ? {
                    ...e,
                    currentVersionId: newVersionId,
                    totalPoints:
                      typeof confirmedTotalPoints === 'number'
                        ? confirmedTotalPoints
                        : e.equalWeight
                          ? e.totalPoints
                          : computedSum,
                  }
                : e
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
      };

      archiveQueueRef.current = archiveQueueRef.current.then(runOne, runOne);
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
          status:
            attempt.status === 'terminated'
              ? 'terminated'
              : regraded.needsManualGrading
                ? 'submitted'
                : 'graded',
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
          if (res.ok) {
            void refreshAuditLogs();
            commitState((prev) => ({
              ...prev,
              attempts: prev.attempts.map((a) =>
                a.id === attemptId
                  ? {
                      ...a,
                      status: 'terminated',
                      submittedAt: res.submittedAt ?? a.submittedAt ?? now,
                      score: res.score ?? a.score ?? 0,
                      maxScore: res.maxScore ?? a.maxScore,
                      needsManualGrading: res.needsManualGrading ?? a.needsManualGrading,
                    }
                  : a
              ),
            }));
          }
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
                  maxScore: graded?.maxScore ?? a.maxScore,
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

  const toggleDarkMode = useCallback((explicitDark?: boolean) => {
    commitState((p) => {
      const nextDark = typeof explicitDark === 'boolean' ? explicitDark : !p.darkMode;
      const root = document.documentElement;
      root.classList.toggle('dark', nextDark);
      root.style.colorScheme = nextDark ? 'dark' : 'light';
      if (p.darkMode === nextDark) return p;
      return { ...p, darkMode: nextDark };
    });
  }, [commitState]);

  const saveStudyGuide = useCallback(
    async (
      guide: ChapterStudyGuide
    ): Promise<{ ok: true; guide: ChapterStudyGuide } | { ok: false; error: string }> => {
      const actor = stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId);
      if (!actor || actor.role !== 'admin') {
        return { ok: false, error: 'صلاحية الأدمن مطلوبة لحفظ ملخص الشابتر.' };
      }
      const res = await studyGuideService.upsertStudyGuideRemote(guide, actor.userId);
      if (!res.ok) return res;
      commitState((prev) => {
        const exists = prev.studyGuides.some((g) => g.examId === res.guide.examId);
        const nextGuides = exists
          ? prev.studyGuides.map((g) => (g.examId === res.guide.examId ? res.guide : g))
          : [...prev.studyGuides, res.guide];
        return {
          ...prev,
          studyGuides: nextGuides,
          auditLogs: appendAudit(
            prev,
            'STUDY_GUIDE_SAVED',
            'exam',
            res.guide.examId,
            `حفظ ملخص الامتحان «${res.guide.title}» (${res.guide.definitions.length} تعريف)`
          ),
        };
      });
      return res;
    },
    [commitState]
  );

  const deleteStudyGuide = useCallback(
    async (examId: string): Promise<{ ok: true } | { ok: false; error: string }> => {
      const actor = stateRef.current.users.find((u) => u.userId === stateRef.current.currentUserId);
      if (!actor || actor.role !== 'admin') {
        return { ok: false, error: 'صلاحية الأدمن مطلوبة لحذف ملخص الامتحان.' };
      }
      const res = await studyGuideService.deleteStudyGuideRemote(examId);
      if (!res.ok) return res;
      commitState((prev) => ({
        ...prev,
        studyGuides: prev.studyGuides.filter((g) => g.examId !== examId),
        auditLogs: appendAudit(
          prev,
          'STUDY_GUIDE_DELETED',
          'exam',
          examId,
          'حذف ملخص وتعريفات الامتحان'
        ),
      }));
      return res;
    },
    [commitState]
  );

  const userNotifications = useMemo(
    () => state.notifications.filter((n) => n.userId === currentUser?.userId),
    [state.notifications, currentUser?.userId]
  );

  const value: AppContextValue = useMemo(
    () => ({
      currentUser,
      authLoading,
      catalogLoading,
      darkMode: state.darkMode,
      searchQuery,
      setSearchQuery,
      toggleDarkMode,
      users: state.users,
      folders: state.folders,
      resources: state.resources,
      studyGuides: state.studyGuides,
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
      updateMyDisplayName,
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
      updateFolderResourceThumbnail,
      updateFolderResourceDuration,
      reorderFolderResources,
      archiveFolderResource,
      saveStudyGuide,
      deleteStudyGuide,
      createExam,
      updateExam,
      deleteExam,
      reorderExamUnitTag,
      reorderQuestionInExam,
      assignQuestionsUnitTag,
      renameExamUnitTag,
      addQuestionWithKey,
      updateQuestionWithKey,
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
      catalogLoading,
      state.darkMode,
      searchQuery,
      toggleDarkMode,
      state.users,
      state.folders,
      state.resources,
      state.studyGuides,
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
      updateMyDisplayName,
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
      updateFolderResourceThumbnail,
      updateFolderResourceDuration,
      reorderFolderResources,
      archiveFolderResource,
      saveStudyGuide,
      deleteStudyGuide,
      createExam,
      updateExam,
      deleteExam,
      reorderExamUnitTag,
      reorderQuestionInExam,
      assignQuestionsUnitTag,
      renameExamUnitTag,
      addQuestionWithKey,
      updateQuestionWithKey,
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
