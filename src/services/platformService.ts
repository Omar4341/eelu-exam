import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { AnnouncementType, AuditLogEntry, PlatformAnnouncement } from '../types/domain';

const VALID_TYPES = new Set<AnnouncementType>(['event', 'info', 'warning', 'critical']);

const ACTION_LABELS_AR: Record<string, string> = {
  ANNOUNCEMENT_PUBLISHED: 'نشر إعلان بالمنصة',
  ANNOUNCEMENT_CLEARED: 'إخفاء إعلان المنصة',
  ADMIN_SENT_PASSWORD_RESET: 'إرسال رابط إعادة تعيين كلمة السر',
  ADMIN_USER_PROFILE_UPDATED: 'تعديل بيانات أو فرقة مستخدم',
  USER_YEAR_AUTO_CORRECTED: 'تصحيح تلقائي للفرقة الدراسية',
  ATTEMPT_SUBMITTED: 'تسليم محاولة اختبار',
  ATTEMPT_TERMINATED: 'إنهاء محاولة جارية إدارياً',
  ESSAY_GRADED: 'تصحيح سؤال مقالي',
  TICKET_CREATED: 'إنشاء تذكرة دعم جديدة',
  TICKET_ANSWERED: 'رد الأدمن على تذكرة',
  TICKET_STUDENT_REPLIED: 'رد طالب على تذكرة',
  TICKET_CLOSED: 'إغلاق تذكرة دعم',
  TICKET_REOPENED: 'إعادة فتح تذكرة دعم',
};

function normalizeAnnouncementType(raw: unknown): AnnouncementType {
  if (typeof raw === 'string' && VALID_TYPES.has(raw as AnnouncementType)) {
    return raw as AnnouncementType;
  }
  return 'info';
}

function mapPlatformError(rawMsg: string | undefined): string {
  const msg = (rawMsg ?? '').toLowerCase();
  if (msg.includes('mfa') || msg.includes('aal2')) {
    return 'يتطلب هذا الإجراء تفعيل وتأكيد التحقق بخطوتين (MFA) لحساب الأدمن.';
  }
  if (msg.includes('forbidden')) {
    return 'غير مصرح لك بتنفيذ هذا الإجراء.';
  }
  if (msg.includes('title')) {
    return 'يرجى كتابة عنوان صالح للإعلان (حتى 200 حرف).';
  }
  return 'تعذر حفظ التغيير على الخادم. يرجى المحاولة مرة أخرى.';
}

function summarizeAuditRow(row: Record<string, unknown>): string {
  const meta = (row.metadata && typeof row.metadata === 'object'
    ? (row.metadata as Record<string, unknown>)
    : {}) as Record<string, unknown>;
  if (typeof meta.summary === 'string' && meta.summary.trim()) {
    return meta.summary.trim();
  }
  const action = String(row.action ?? '');
  const baseLabel = ACTION_LABELS_AR[action] ?? action;
  if (typeof meta.ticket_number === 'string') {
    return `${baseLabel} (#${meta.ticket_number})`;
  }
  if (typeof meta.title === 'string') {
    return `${baseLabel}: ${meta.title}`;
  }
  if (typeof meta.score === 'number') {
    return `${baseLabel} (الدرجة: ${meta.score})`;
  }
  if (meta.new_year !== undefined && meta.old_year !== undefined) {
    return `${baseLabel} (الفرقة ${meta.old_year ?? '—'} ← ${meta.new_year ?? '—'})`;
  }
  return baseLabel;
}

export const platformService = {
  async fetchActiveAnnouncement(): Promise<PlatformAnnouncement | null> {
    if (!isSupabaseConfigured || !supabase) return null;
    const { data, error } = await supabase
      .from('platform_announcements')
      .select('title, message, type, updated_at')
      .eq('is_active', true)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error || !data) return null;
    return {
      title: String(data.title ?? ''),
      message: String(data.message ?? ''),
      type: normalizeAnnouncementType(data.type),
      updatedAt: String(data.updated_at ?? new Date().toISOString()),
    };
  },

  async saveAnnouncement(
    ann: Pick<PlatformAnnouncement, 'title' | 'message' | 'type'> | null
  ): Promise<{ ok: boolean; announcement: PlatformAnnouncement | null; error?: string }> {
    if (!isSupabaseConfigured || !supabase) {
      return {
        ok: true,
        announcement: ann
          ? { ...ann, updatedAt: new Date().toISOString() }
          : null,
      };
    }

    const rpcParams = ann
      ? {
          p_title: ann.title.trim(),
          p_message: ann.message.trim(),
          p_type: ann.type,
          p_clear: false,
        }
      : {
          p_title: null,
          p_message: '',
          p_type: 'info',
          p_clear: true,
        };

    const { data, error } = await supabase.rpc('set_platform_announcement', rpcParams);
    if (error) {
      return {
        ok: false,
        announcement: null,
        error: mapPlatformError(error.message),
      };
    }

    const payload = (data ?? {}) as {
      announcement?: {
        title?: string;
        message?: string;
        type?: string;
        updated_at?: string;
      } | null;
    };

    if (!payload.announcement) {
      return { ok: true, announcement: null };
    }

    return {
      ok: true,
      announcement: {
        title: String(payload.announcement.title ?? ann?.title ?? ''),
        message: String(payload.announcement.message ?? ann?.message ?? ''),
        type: normalizeAnnouncementType(payload.announcement.type ?? ann?.type),
        updatedAt: String(payload.announcement.updated_at ?? new Date().toISOString()),
      },
    };
  },

  async fetchAdminAuditLogs(limit = 100): Promise<AuditLogEntry[] | null> {
    if (!isSupabaseConfigured || !supabase) return null;
    const { data, error } = await supabase.rpc('admin_list_audit_logs', {
      p_limit: limit,
    });
    if (error || !Array.isArray(data)) return null;
    return data.map((raw) => {
      const row = raw as Record<string, unknown>;
      return {
        id: String(row.id),
        actorId: String(row.actor_id ?? 'system'),
        actorName: String(row.actor_name ?? 'النظام'),
        action: String(row.action ?? ''),
        targetType: String(row.target_type ?? ''),
        targetId: String(row.target_id ?? ''),
        summary: summarizeAuditRow(row),
        createdAt: String(row.created_at ?? new Date().toISOString()),
      };
    });
  },

  async gradeEssayAnswer(params: {
    attemptId: string;
    questionId: string;
    manualRawScore: number;
    feedback: string;
    reason: string;
  }): Promise<{ ok: boolean; error?: string }> {
    if (!isSupabaseConfigured || !supabase) return { ok: true };
    const { error } = await supabase.rpc('grade_essay_answer', {
      p_attempt_id: params.attemptId,
      p_question_id: params.questionId,
      p_manual_score: params.manualRawScore,
      p_feedback: params.feedback,
      p_reason: params.reason,
    });
    if (error) {
      return { ok: false, error: mapPlatformError(error.message) };
    }
    return { ok: true };
  },

  async terminateAttempt(attemptId: string): Promise<{
    ok: boolean;
    error?: string;
    score?: number;
    maxScore?: number;
    needsManualGrading?: boolean;
    submittedAt?: string;
  }> {
    if (!isSupabaseConfigured || !supabase) return { ok: true };
    const { data, error } = await supabase.rpc('terminate_attempt', {
      p_attempt_id: attemptId,
    });
    if (error) {
      return { ok: false, error: mapPlatformError(error.message) };
    }
    const row = (data ?? {}) as Record<string, unknown>;
    return {
      ok: true,
      score: typeof row.score === 'number' ? row.score : row.score != null ? Number(row.score) : undefined,
      maxScore:
        typeof row.max_score === 'number'
          ? row.max_score
          : row.max_score != null
            ? Number(row.max_score)
            : undefined,
      needsManualGrading:
        typeof row.needs_manual_grading === 'boolean' ? row.needs_manual_grading : undefined,
      submittedAt: typeof row.submitted_at === 'string' ? row.submitted_at : undefined,
    };
  },
};
