import { csvCell } from '../lib/csv';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  SocAlert,
  SocAlertStatus,
  SocBan,
  SocBanStatus,
  SocBanTargetType,
  SocEvent,
  SocEventAction,
  SocEventResult,
  SocOverviewStats,
  SocRule,
  SocRuleKey,
  SocSeverity,
} from '../types/soc';

export const SOC_STORAGE_KEY = 'etqan_soc_v1';

interface SocStoreState {
  soc_events: SocEvent[];
  soc_alerts: SocAlert[];
  soc_bans: SocBan[];
  soc_rules: SocRule[];
}

export interface SocActor {
  userId: string;
  fullName: string;
  email?: string | null;
}

export interface RecordSocEventInput {
  user_id?: string | null;
  actor_name?: string | null;
  actor_email?: string | null;
  ip_address?: string | null;
  device_info?: string | null;
  action: SocEventAction;
  result: SocEventResult;
  severity?: SocSeverity;
  summary: string;
  metadata?: Record<string, unknown>;
}

export interface ListSocEventsFilter {
  search?: string;
  action?: 'all' | SocEventAction;
  severity?: 'all' | SocSeverity;
  result?: 'all' | SocEventResult;
  userId?: string;
  page?: number;
  pageSize?: number;
}

export interface ListSocEventsResult {
  items: SocEvent[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface CreateSocBanInput {
  target_type: SocBanTargetType;
  target_user_id?: string | null;
  target_user_name?: string | null;
  target_ip?: string | null;
  reason: string;
  is_permanent: boolean;
  duration_hours?: number;
}

export interface SocActionResult<T = undefined> {
  ok: boolean;
  data?: T;
  error?: string;
}

const FORBIDDEN_META_KEY_PATTERN = /(password|passwd|secret|token|cookie|authorization|jwt|apikey|api_key)/i;

/** Recursively strips sensitive keys so passwords or tokens are NEVER persisted in SOC logs. */
export function sanitizeSocMetadata(
  input?: Record<string, unknown>
): Record<string, unknown> {
  if (!input || typeof input !== 'object') return {};
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (FORBIDDEN_META_KEY_PATTERN.test(k)) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      clean[k] = sanitizeSocMetadata(v as Record<string, unknown>);
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

function detectBrowserDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'بيئة محلية';
  const ua = navigator.userAgent || '';
  const os = /Windows/i.test(ua)
    ? 'Windows'
    : /Android/i.test(ua)
      ? 'Android'
      : /iPhone|iPad|iOS/i.test(ua)
        ? 'iOS'
        : /Mac OS/i.test(ua)
          ? 'macOS'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'جهاز غير معروف';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua)
      ? 'Chrome'
      : /Firefox\//i.test(ua)
        ? 'Firefox'
        : /Safari\//i.test(ua)
          ? 'Safari'
          : 'متصفح';
  return `${browser} · ${os}`;
}

export function createDefaultSocRules(): SocRule[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'rule-failed-logins',
      rule_key: 'repeated_failed_logins',
      title_ar: 'تكرار فشل تسجيل الدخول',
      description_ar: 'رصد محاولات دخول فاشلة متكررة على نفس الحساب أو من نفس عنوان الـ IP.',
      severity: 'high',
      threshold: 5,
      window_minutes: 15,
      enabled: true,
      what_to_do_ar: [
        'تحقق من عنوان الـ IP في سجل الأحداث لمعرفة إذا كانت المحاولات من جهاز الطالب أم من مصدر خارجي.',
        'في حال استمرار المحاولات، قم بقفل الحساب مؤقتاً أو حظر عنوان الـ IP لمدة 24 ساعة.',
        'تواصل مع الطالب للتأكد من عدم محاولة اختراق حسابه وتنبيهه لتغيير كلمة المرور.',
      ],
      updated_at: now,
    },
    {
      id: 'rule-many-accounts-ip',
      rule_key: 'many_accounts_one_ip',
      title_ar: 'تعدد الحسابات من نفس الـ IP',
      description_ar: 'اكتشاف تسجيل دخول عدة حسابات مختلفة من عنوان IP واحد خلال فترة قصيرة.',
      severity: 'medium',
      threshold: 4,
      window_minutes: 30,
      enabled: true,
      what_to_do_ar: [
        'تأكد أولاً إذا كان الـ IP يعود لشبكة الجامعة أو معمل حاسب مشترك.',
        'راجع أوقات بدء الاختبارات لهذه الحسابات للتأكد من عدم وجود حل جماعي من نفس الجهاز.',
        'إذا كان النشاط مشبوهاً، علّم التنبيه «قيد التحقيق» أو احظر عنوان الـ IP مؤقتاً.',
      ],
      updated_at: now,
    },
    {
      id: 'rule-dual-device-exam',
      rule_key: 'dual_device_exam',
      title_ar: 'نفس الحساب على جهازين أثناء الاختبار',
      description_ar: 'رصد استخدام حساب طالب واحد من جهازين أو متصفحين مختلفين خلال محاولة اختبار جارية.',
      severity: 'critical',
      threshold: 2,
      window_minutes: 60,
      enabled: true,
      what_to_do_ar: [
        'راجع تفاصيل الجهازين والـ IP المرتبطين بالمحاولة الجارية فوراً.',
        'قم بإنهاء الجلسات النشطة للطالب وإخطاره لتجنب مشاركة الحساب.',
        'في حال تكرار الواقعة، علّق المحاولة الجارية واحفظ ملاحظة في سجل التنبيه.',
      ],
      updated_at: now,
    },
    {
      id: 'rule-unauthorized',
      rule_key: 'repeated_unauthorized',
      title_ar: 'تكرار محاولات الوصول غير المصرح به',
      description_ar: 'محاولات متكررة لفتح صفحات الأدمن أو قراءة بيانات طلاب آخرين أو مفاتيح الإجابة.',
      severity: 'critical',
      threshold: 3,
      window_minutes: 10,
      enabled: true,
      what_to_do_ar: [
        'تأكد من أن جميع المحاولات تم رفضها بالكامل (النتيجة: محظور/فشل).',
        'راجع جدول الأحداث للمستخدم لتحديد المسارات التي حاول الوصول إليها.',
        'نفّذ حظر مؤقت أو دائم للحساب وعنوان الـ IP وأنهِ جميع جلساته فوراً.',
      ],
      updated_at: now,
    },
    {
      id: 'rule-flooding',
      rule_key: 'request_flooding',
      title_ar: 'إغراق الطلبات (Request Flooding)',
      description_ar: 'معدل طلبات مرتفع بشكل غير طبيعي من مستخدم أو IP خلال دقيقة واحدة.',
      severity: 'high',
      threshold: 60,
      window_minutes: 1,
      enabled: true,
      what_to_do_ar: [
        'تحقق من نوع الطلبات المتكررة (تسجيل دخول، تصدير، أو حفظ إجابات متكرر بشكل آلي).',
        'نفّذ حظر مؤقت لعنوان الـ IP لحماية استقرار المنصة للطلاب الآخرين.',
        'راقب السجل لمدة 15 دقيقة بعد الحظر للتأكد من توقف الإغراق.',
      ],
      updated_at: now,
    },
  ];
}

function createEmptyStore(): SocStoreState {
  return {
    soc_events: [],
    soc_alerts: [],
    soc_bans: [],
    soc_rules: createDefaultSocRules(),
  };
}

function readStore(): SocStoreState {
  try {
    const raw = localStorage.getItem(SOC_STORAGE_KEY);
    if (!raw) return createEmptyStore();
    const parsed = JSON.parse(raw) as Partial<SocStoreState>;
    return {
      soc_events: Array.isArray(parsed.soc_events) ? parsed.soc_events : [],
      soc_alerts: Array.isArray(parsed.soc_alerts) ? parsed.soc_alerts : [],
      soc_bans: Array.isArray(parsed.soc_bans) ? parsed.soc_bans : [],
      soc_rules:
        Array.isArray(parsed.soc_rules) && parsed.soc_rules.length > 0
          ? parsed.soc_rules
          : createDefaultSocRules(),
    };
  } catch {
    return createEmptyStore();
  }
}

function writeStore(state: SocStoreState): { ok: boolean; error?: string } {
  try {
    localStorage.setItem(SOC_STORAGE_KEY, JSON.stringify(state));
    return { ok: true };
  } catch {
    return { ok: false, error: 'تعذر حفظ بيانات مركز العمليات محلياً (المساحة ممتلئة).' };
  }
}

function normalizeBans(bans: SocBan[]): SocBan[] {
  const nowMs = Date.now();
  return bans.map((b) => {
    if (b.status === 'active' && !b.is_permanent && b.expires_at) {
      if (new Date(b.expires_at).getTime() <= nowMs) {
        return { ...b, status: 'expired' as SocBanStatus };
      }
    }
    return b;
  });
}

function isValidIpAddress(ip: string): boolean {
  const trimmed = ip.trim();
  const ipv4 =
    /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
  const ipv6 = /^[0-9a-fA-F:]{2,39}$/;
  return ipv4.test(trimmed) || (trimmed.includes(':') && ipv6.test(trimmed));
}

const CLIENT_TELEMETRY_ACTIONS = new Set<SocEventAction>([
  'login_success',
  'login_failure',
  'password_changed',
  'permission_denied',
  'session_anomaly',
  'upload_rejected',
  'exam_start',
  'exam_submit',
]);

function mapSocRpcError(rawMsg: string | undefined): string {
  const msg = (rawMsg ?? '').toLowerCase();
  if (msg.includes('mfa') || msg.includes('aal2')) {
    return 'يتطلب هذا الإجراء تفعيل وتأكيد التحقق بخطوتين (MFA) لحساب الأدمن.';
  }
  if (msg.includes('cannot ban themselves')) {
    return 'لا يمكنك حظر حسابك الشخصي.';
  }
  if (msg.includes('cannot end their own session')) {
    return 'لا يمكنك إنهاء جلستك النشطة الحالية من هنا.';
  }
  if (msg.includes('valid ip')) {
    return 'يرجى إدخال عنوان IP صالح.';
  }
  if (msg.includes('forbidden')) {
    return 'غير مصرح لك بتنفيذ هذا الإجراء.';
  }
  return 'تعذر تنفيذ الإجراء على الخادم. يرجى المحاولة مرة أخرى.';
}

async function getAccessToken(): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

async function syncAuthBanWithWorker(
  userId: string,
  banDuration: string
): Promise<void> {
  try {
    const token = await getAccessToken();
    if (!token) return;
    await fetch(`/api/soc/users/${encodeURIComponent(userId)}/auth-ban`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ banDuration }),
    });
  } catch {
    // Best-effort auth sync; Postgres soc_bans + triggers already enforce immediately
  }
}

/**
 * Single async SOC Data Layer — routes to Supabase SOC tables + Worker CF-Connecting-IP ingest
 * when Supabase is configured, with local fallback for unit tests only.
 */
export const socService = {
  async recordEvent(input: RecordSocEventInput): Promise<SocActionResult<SocEvent>> {
    if (isSupabaseConfigured && supabase) {
      // Only the server can confirm administrative events and exports.
      if (!CLIENT_TELEMETRY_ACTIONS.has(input.action)) {
        return { ok: false, error: 'This action is server-only and cannot be recorded from the client.' };
      }
      try {
        const token = await getAccessToken();
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
        const res = await fetch('/api/soc/events', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            action: input.action,
            result: input.result,
            severity: input.severity,
            summary: input.summary,
            metadata: sanitizeSocMetadata(input.metadata),
          }),
        });
        return { ok: res.ok };
      } catch {
        return { ok: false };
      }
    }

    const store = readStore();
    const event: SocEvent = {
      id: `soc-ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      created_at: new Date().toISOString(),
      user_id: input.user_id ?? null,
      actor_name: input.actor_name ?? null,
      actor_email: input.actor_email ?? null,
      ip_address: input.ip_address ?? null,
      device_info: input.device_info ?? detectBrowserDeviceLabel(),
      action: input.action,
      result: input.result,
      severity: input.severity ?? (input.result === 'blocked' ? 'high' : input.result === 'failure' ? 'medium' : 'low'),
      summary: input.summary,
      metadata: sanitizeSocMetadata(input.metadata),
    };

    const next: SocStoreState = {
      ...store,
      soc_events: [event, ...store.soc_events].slice(0, 1000),
    };
    const saved = writeStore(next);
    return saved.ok ? { ok: true, data: event } : { ok: false, error: saved.error };
  },

  async getOverviewStats(): Promise<SocOverviewStats> {
    if (isSupabaseConfigured && supabase) {
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);

      const [openAlertsRes, failedTodayRes, activeBansRes, totalEventsRes] = await Promise.all([
        supabase
          .from('soc_alerts')
          .select('severity')
          .in('status', ['new', 'investigating']),
        supabase
          .from('soc_events')
          .select('id', { count: 'exact', head: true })
          .eq('action', 'login_failure')
          .gte('created_at', startOfToday.toISOString()),
        supabase
          .from('soc_bans')
          .select('id, is_permanent, expires_at')
          .eq('status', 'active'),
        supabase
          .from('soc_events')
          .select('id', { count: 'exact', head: true }),
      ]);

      const openBySeverity: Record<SocSeverity, number> = {
        critical: 0,
        high: 0,
        medium: 0,
        low: 0,
      };
      const openRows = Array.isArray(openAlertsRes.data) ? openAlertsRes.data : [];
      for (const row of openRows) {
        const sev = row.severity as SocSeverity;
        if (sev in openBySeverity) openBySeverity[sev] += 1;
      }

      const nowMs = Date.now();
      const activeBanRows = Array.isArray(activeBansRes.data) ? activeBansRes.data : [];
      const activeBans = activeBanRows.filter(
        (b) => b.is_permanent || !b.expires_at || new Date(String(b.expires_at)).getTime() > nowMs
      ).length;

      return {
        critical_open_alerts: openBySeverity.critical,
        open_alerts: openRows.length,
        open_by_severity: openBySeverity,
        failed_logins_today: failedTodayRes.count ?? 0,
        active_bans: activeBans,
        total_events: totalEventsRes.count ?? 0,
      };
    }

    const store = readStore();
    const normalizedBans = normalizeBans(store.soc_bans);
    const openAlerts = store.soc_alerts.filter(
      (a) => a.status === 'new' || a.status === 'investigating'
    );
    const openBySeverity: Record<SocSeverity, number> = {
      critical: 0,
      high: 0,
      medium: 0,
      low: 0,
    };
    for (const a of openAlerts) {
      openBySeverity[a.severity] += 1;
    }

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startOfTodayMs = startOfToday.getTime();

    const failedLoginsToday = store.soc_events.filter(
      (e) =>
        e.action === 'login_failure' &&
        new Date(e.created_at).getTime() >= startOfTodayMs
    ).length;

    const activeBans = normalizedBans.filter((b) => b.status === 'active').length;

    return {
      critical_open_alerts: openBySeverity.critical,
      open_alerts: openAlerts.length,
      open_by_severity: openBySeverity,
      failed_logins_today: failedLoginsToday,
      active_bans: activeBans,
      total_events: store.soc_events.length,
    };
  },

  async listEvents(filter: ListSocEventsFilter = {}): Promise<ListSocEventsResult> {
    if (isSupabaseConfigured && supabase) {
      const pageSize = Math.max(1, filter.pageSize ?? 10);
      const page = Math.max(1, filter.page ?? 1);
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;

      let query = supabase
        .from('soc_events')
        .select('*', { count: 'exact' })
        .order('created_at', { ascending: false });

      if (filter.action && filter.action !== 'all') query = query.eq('action', filter.action);
      if (filter.severity && filter.severity !== 'all') query = query.eq('severity', filter.severity);
      if (filter.result && filter.result !== 'all') query = query.eq('result', filter.result);
      if (filter.userId) query = query.eq('user_id', filter.userId);

      const q = (filter.search ?? '').trim().replace(/[%_,]/g, '');
      if (q) {
        query = query.or(
          `summary.ilike.%${q}%,actor_name.ilike.%${q}%,actor_email.ilike.%${q}%,ip_address.ilike.%${q}%,device_info.ilike.%${q}%`
        );
      }

      const { data, count, error } = await query.range(from, to);
      if (error || !Array.isArray(data)) {
        return { items: [], total: 0, page: 1, pageSize, totalPages: 1 };
      }

      const total = count ?? data.length;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      return {
        items: data as SocEvent[],
        total,
        page: Math.min(page, totalPages),
        pageSize,
        totalPages,
      };
    }

    const store = readStore();
    const q = (filter.search ?? '').trim().toLowerCase();

    const filtered = store.soc_events.filter((ev) => {
      if (filter.action && filter.action !== 'all' && ev.action !== filter.action) return false;
      if (filter.severity && filter.severity !== 'all' && ev.severity !== filter.severity)
        return false;
      if (filter.result && filter.result !== 'all' && ev.result !== filter.result) return false;
      if (filter.userId && ev.user_id !== filter.userId) return false;
      if (q) {
        const hay = [
          ev.summary,
          ev.action,
          ev.actor_name ?? '',
          ev.actor_email ?? '',
          ev.ip_address ?? '',
          ev.device_info ?? '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const pageSize = Math.max(1, filter.pageSize ?? 10);
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(Math.max(1, filter.page ?? 1), totalPages);
    const start = (page - 1) * pageSize;

    return {
      items: filtered.slice(start, start + pageSize),
      total,
      page,
      pageSize,
      totalPages,
    };
  },

  async listAllEventsRaw(): Promise<SocEvent[]> {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('soc_events')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);
      if (error || !Array.isArray(data)) return [];
      return data as SocEvent[];
    }
    const store = readStore();
    return [...store.soc_events];
  },

  async listAlerts(filter?: {
    status?: 'all' | SocAlertStatus;
    severity?: 'all' | SocSeverity;
    search?: string;
  }): Promise<SocAlert[]> {
    if (isSupabaseConfigured && supabase) {
      let query = supabase
        .from('soc_alerts')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (filter?.status && filter.status !== 'all') query = query.eq('status', filter.status);
      if (filter?.severity && filter.severity !== 'all') query = query.eq('severity', filter.severity);

      const { data, error } = await query;
      if (error || !Array.isArray(data)) return [];
      const rows = data as SocAlert[];
      const q = (filter?.search ?? '').trim().toLowerCase();
      if (!q) return rows;
      return rows.filter((a) =>
        [a.title_ar, a.summary_ar, a.target_user_name ?? '', a.target_ip ?? '', a.notes]
          .join(' ')
          .toLowerCase()
          .includes(q)
      );
    }

    const store = readStore();
    const q = (filter?.search ?? '').trim().toLowerCase();
    return store.soc_alerts.filter((a) => {
      if (filter?.status && filter.status !== 'all' && a.status !== filter.status) return false;
      if (filter?.severity && filter.severity !== 'all' && a.severity !== filter.severity)
        return false;
      if (q) {
        const hay = [
          a.title_ar,
          a.summary_ar,
          a.target_user_name ?? '',
          a.target_ip ?? '',
          a.notes,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  },

  async updateAlert(
    alertId: string,
    patch: { status?: SocAlertStatus; notes?: string },
    actor: SocActor
  ): Promise<SocActionResult<SocAlert>> {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('soc_update_alert', {
        p_alert_id: alertId,
        p_status: patch.status ?? null,
        p_notes: patch.notes !== undefined ? patch.notes : null,
      });
      if (error) {
        return { ok: false, error: mapSocRpcError(error.message) };
      }
      const alert = (data as { alert?: SocAlert } | null)?.alert;
      return { ok: true, data: alert };
    }

    const store = readStore();
    const existing = store.soc_alerts.find((a) => a.id === alertId);
    if (!existing) return { ok: false, error: 'التنبيه غير موجود.' };

    const now = new Date().toISOString();
    const updated: SocAlert = {
      ...existing,
      status: patch.status ?? existing.status,
      notes: patch.notes !== undefined ? patch.notes : existing.notes,
      updated_at: now,
      resolved_by:
        patch.status === 'resolved' || patch.status === 'false_positive'
          ? actor.fullName
          : existing.resolved_by,
    };

    const auditEvent: SocEvent = {
      id: `soc-ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      created_at: now,
      user_id: actor.userId,
      actor_name: actor.fullName,
      actor_email: actor.email ?? null,
      ip_address: null,
      device_info: detectBrowserDeviceLabel(),
      action: 'admin_action',
      result: 'success',
      severity: 'low',
      summary: `تحديث تنبيه SOC (${existing.title_ar}) إلى حالة: ${updated.status}`,
      metadata: { alert_id: alertId, status: updated.status },
    };

    const next: SocStoreState = {
      ...store,
      soc_alerts: store.soc_alerts.map((a) => (a.id === alertId ? updated : a)),
      soc_events: [auditEvent, ...store.soc_events].slice(0, 1000),
    };
    const saved = writeStore(next);
    return saved.ok ? { ok: true, data: updated } : { ok: false, error: saved.error };
  },

  async listBans(filter?: { status?: 'all' | 'active' | 'inactive' }): Promise<SocBan[]> {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('soc_bans')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error || !Array.isArray(data)) return [];
      const normalized = normalizeBans(data as SocBan[]);
      if (filter?.status === 'active') return normalized.filter((b) => b.status === 'active');
      if (filter?.status === 'inactive') return normalized.filter((b) => b.status !== 'active');
      return normalized;
    }

    const store = readStore();
    const normalized = normalizeBans(store.soc_bans);
    if (filter?.status === 'active') {
      return normalized.filter((b) => b.status === 'active');
    }
    if (filter?.status === 'inactive') {
      return normalized.filter((b) => b.status !== 'active');
    }
    return normalized;
  },

  async createBan(
    input: CreateSocBanInput,
    actor: SocActor
  ): Promise<SocActionResult<SocBan>> {
    const reason = input.reason.trim();
    if (!reason) {
      return { ok: false, error: 'يرجى إدخال سبب الحظر.' };
    }

    if (input.target_type === 'user') {
      if (!input.target_user_id) {
        return { ok: false, error: 'يرجى اختيار المستخدم المستهدف.' };
      }
      if (input.target_user_id === actor.userId) {
        return { ok: false, error: 'لا يمكنك حظر حسابك الشخصي.' };
      }
    } else {
      const ip = (input.target_ip ?? '').trim();
      if (!ip || !isValidIpAddress(ip)) {
        return { ok: false, error: 'يرجى إدخال عنوان IP صالح (مثال: 197.60.211.45).' };
      }
    }

    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('soc_create_ban', {
        p_target_type: input.target_type,
        p_target_user_id: input.target_type === 'user' ? (input.target_user_id ?? null) : null,
        p_target_ip: input.target_type === 'ip' ? (input.target_ip ?? '').trim() : null,
        p_reason: reason,
        p_is_permanent: input.is_permanent,
        p_duration_hours: input.duration_hours ?? 24,
      });
      if (error) {
        return { ok: false, error: mapSocRpcError(error.message) };
      }
      const createdBan = (data as { ban?: SocBan } | null)?.ban;
      if (input.target_type === 'user' && input.target_user_id) {
        const dur = input.is_permanent
          ? '876000h'
          : `${Math.max(1, Math.round(input.duration_hours ?? 24))}h`;
        void syncAuthBanWithWorker(input.target_user_id, dur);
      }
      return { ok: true, data: createdBan };
    }

    const store = readStore();
    const now = new Date();
    const expiresAt =
      !input.is_permanent && input.duration_hours && input.duration_hours > 0
        ? new Date(now.getTime() + input.duration_hours * 60 * 60 * 1000).toISOString()
        : null;

    const ban: SocBan = {
      id: `soc-ban-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      target_type: input.target_type,
      target_user_id: input.target_type === 'user' ? (input.target_user_id ?? null) : null,
      target_user_name: input.target_type === 'user' ? (input.target_user_name ?? null) : null,
      target_ip: input.target_type === 'ip' ? (input.target_ip ?? '').trim() : null,
      reason,
      is_permanent: input.is_permanent,
      expires_at: expiresAt,
      status: 'active',
      created_by: actor.userId,
      created_by_name: actor.fullName,
      created_at: now.toISOString(),
      revoked_by: null,
      revoked_by_name: null,
      revoked_at: null,
      revoke_reason: null,
    };

    const targetLabel =
      ban.target_type === 'user'
        ? `المستخدم ${ban.target_user_name ?? ban.target_user_id}`
        : `عنوان IP ${ban.target_ip}`;

    const auditEvent: SocEvent = {
      id: `soc-ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      created_at: now.toISOString(),
      user_id: actor.userId,
      actor_name: actor.fullName,
      actor_email: actor.email ?? null,
      ip_address: ban.target_ip,
      device_info: detectBrowserDeviceLabel(),
      action: 'admin_action',
      result: 'success',
      severity: 'high',
      summary: `تطبيق حظر ${ban.is_permanent ? 'دائم' : 'مؤقت'} على ${targetLabel} — السبب: ${reason}`,
      metadata: {
        ban_id: ban.id,
        target_type: ban.target_type,
        target_user_id: ban.target_user_id,
        target_ip: ban.target_ip,
        is_permanent: ban.is_permanent,
      },
    };

    const next: SocStoreState = {
      ...store,
      soc_bans: [ban, ...normalizeBans(store.soc_bans)],
      soc_events: [auditEvent, ...store.soc_events].slice(0, 1000),
    };
    const saved = writeStore(next);
    return saved.ok ? { ok: true, data: ban } : { ok: false, error: saved.error };
  },

  async revokeBan(
    banId: string,
    revokeReason: string,
    actor: SocActor
  ): Promise<SocActionResult<SocBan>> {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('soc_revoke_ban', {
        p_ban_id: banId,
        p_revoke_reason: revokeReason.trim(),
      });
      if (error) {
        return { ok: false, error: mapSocRpcError(error.message) };
      }
      const revokedBan = (data as { ban?: SocBan } | null)?.ban;
      if (revokedBan?.target_type === 'user' && revokedBan.target_user_id) {
        void syncAuthBanWithWorker(revokedBan.target_user_id, 'none');
      }
      return { ok: true, data: revokedBan };
    }

    const store = readStore();
    const existing = store.soc_bans.find((b) => b.id === banId);
    if (!existing) return { ok: false, error: 'سجل الحظر غير موجود.' };

    const now = new Date().toISOString();
    const updated: SocBan = {
      ...existing,
      status: 'revoked',
      revoked_by: actor.userId,
      revoked_by_name: actor.fullName,
      revoked_at: now,
      revoke_reason: revokeReason.trim() || 'تم رفع الحظر بواسطة الأدمن',
    };

    const targetLabel =
      updated.target_type === 'user'
        ? `المستخدم ${updated.target_user_name ?? updated.target_user_id}`
        : `عنوان IP ${updated.target_ip}`;

    const auditEvent: SocEvent = {
      id: `soc-ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      created_at: now,
      user_id: actor.userId,
      actor_name: actor.fullName,
      actor_email: actor.email ?? null,
      ip_address: updated.target_ip,
      device_info: detectBrowserDeviceLabel(),
      action: 'admin_action',
      result: 'success',
      severity: 'medium',
      summary: `رفع الحظر عن ${targetLabel}`,
      metadata: { ban_id: banId, revoke_reason: updated.revoke_reason },
    };

    const next: SocStoreState = {
      ...store,
      soc_bans: store.soc_bans.map((b) => (b.id === banId ? updated : b)),
      soc_events: [auditEvent, ...store.soc_events].slice(0, 1000),
    };
    const saved = writeStore(next);
    return saved.ok ? { ok: true, data: updated } : { ok: false, error: saved.error };
  },

  async endUserSessions(
    targetUserId: string,
    targetUserName: string,
    actor: SocActor
  ): Promise<SocActionResult> {
    if (targetUserId === actor.userId) {
      return { ok: false, error: 'لا يمكنك إنهاء جلستك النشطة الحالية من هنا.' };
    }
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.rpc('soc_end_user_sessions', {
        p_target_user_id: targetUserId,
      });
      if (error) {
        return { ok: false, error: mapSocRpcError(error.message) };
      }
      return { ok: true };
    }
    const res = await this.recordEvent({
      user_id: targetUserId,
      actor_name: targetUserName,
      action: 'admin_action',
      result: 'success',
      severity: 'medium',
      summary: `طلب إنهاء الجلسات النشطة للمستخدم ${targetUserName} بواسطة ${actor.fullName}`,
      metadata: { performed_by: actor.userId, local_mode: true },
    });
    return res.ok ? { ok: true } : { ok: false, error: res.error };
  },

  async listRules(): Promise<SocRule[]> {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase
        .from('soc_rules')
        .select('*')
        .order('rule_key', { ascending: true });
      if (error || !Array.isArray(data)) return createDefaultSocRules();
      return data as SocRule[];
    }
    const store = readStore();
    return [...store.soc_rules];
  },

  async updateRule(
    ruleKey: SocRuleKey,
    patch: { threshold?: number; window_minutes?: number; enabled?: boolean; severity?: SocSeverity },
    actor: SocActor
  ): Promise<SocActionResult<SocRule>> {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('soc_update_rule', {
        p_rule_key: ruleKey,
        p_threshold: patch.threshold !== undefined ? Math.max(1, Math.round(patch.threshold)) : null,
        p_window_minutes:
          patch.window_minutes !== undefined ? Math.max(1, Math.round(patch.window_minutes)) : null,
        p_enabled: patch.enabled !== undefined ? patch.enabled : null,
        p_severity: patch.severity ?? null,
      });
      if (error) {
        return { ok: false, error: mapSocRpcError(error.message) };
      }
      const updated = (data as { rule?: SocRule } | null)?.rule;
      return { ok: true, data: updated };
    }

    const store = readStore();
    const existing = store.soc_rules.find((r) => r.rule_key === ruleKey);
    if (!existing) return { ok: false, error: 'القاعدة غير موجودة.' };

    const now = new Date().toISOString();
    const updated: SocRule = {
      ...existing,
      threshold:
        patch.threshold !== undefined ? Math.max(1, Math.round(patch.threshold)) : existing.threshold,
      window_minutes:
        patch.window_minutes !== undefined
          ? Math.max(1, Math.round(patch.window_minutes))
          : existing.window_minutes,
      enabled: patch.enabled !== undefined ? patch.enabled : existing.enabled,
      severity: patch.severity ?? existing.severity,
      updated_at: now,
    };

    const auditEvent: SocEvent = {
      id: `soc-ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      created_at: now,
      user_id: actor.userId,
      actor_name: actor.fullName,
      actor_email: actor.email ?? null,
      ip_address: null,
      device_info: detectBrowserDeviceLabel(),
      action: 'admin_action',
      result: 'success',
      severity: 'low',
      summary: `تعديل قاعدة الكشف «${updated.title_ar}» (الحد: ${updated.threshold} خلال ${updated.window_minutes} دقيقة)`,
      metadata: {
        rule_key: ruleKey,
        threshold: updated.threshold,
        window_minutes: updated.window_minutes,
        enabled: updated.enabled,
      },
    };

    const next: SocStoreState = {
      ...store,
      soc_rules: store.soc_rules.map((r) => (r.rule_key === ruleKey ? updated : r)),
      soc_events: [auditEvent, ...store.soc_events].slice(0, 1000),
    };
    const saved = writeStore(next);
    return saved.ok ? { ok: true, data: updated } : { ok: false, error: saved.error };
  },

  async buildEventsCsv(
    filter: Omit<ListSocEventsFilter, 'page' | 'pageSize'>,
    actor: SocActor
  ): Promise<string> {
    const res = await this.listEvents({ ...filter, page: 1, pageSize: 10000 });
    const headers = [
      'id',
      'created_at',
      'user_id',
      'actor_name',
      'ip_address',
      'device_info',
      'action',
      'result',
      'severity',
      'summary',
    ];
    const lines = [
      headers.join(','),
      ...res.items.map((e) =>
        [
          e.id,
          e.created_at,
          e.user_id ?? '',
          e.actor_name ?? '',
          e.ip_address ?? '',
          e.device_info ?? '',
          e.action,
          e.result,
          e.severity,
          e.summary,
        ]
          .map(csvCell)
          .join(',')
      ),
    ];

    if (isSupabaseConfigured && supabase) {
      await supabase.rpc('soc_log_export', { p_row_count: res.items.length });
    } else {
      await this.recordEvent({
        user_id: actor.userId,
        actor_name: actor.fullName,
        actor_email: actor.email ?? null,
        action: 'data_export',
        result: 'success',
        severity: 'low',
        summary: `تصدير سجل أحداث SOC بصيغة CSV (${res.items.length} سجل)`,
        metadata: { exported_rows: res.items.length, format: 'csv' },
      });
    }

    return '\uFEFF' + lines.join('\n');
  },

  async clearRecords(
    scope: 'events_and_alerts' | 'all' = 'events_and_alerts'
  ): Promise<
    SocActionResult<{
      deleted_events: number;
      deleted_alerts: number;
      deleted_bans: number;
    }>
  > {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('soc_clear_records', {
        p_scope: scope,
      });
      if (error) {
        return { ok: false, error: mapSocRpcError(error.message) };
      }
      const res = (data ?? {}) as {
        deleted_events?: number;
        deleted_alerts?: number;
        deleted_bans?: number;
        unbanned_user_ids?: string[];
      };
      if (scope === 'all' && Array.isArray(res.unbanned_user_ids)) {
        for (const uid of res.unbanned_user_ids) {
          if (typeof uid === 'string' && uid) {
            void syncAuthBanWithWorker(uid, 'none');
          }
        }
      }
      return {
        ok: true,
        data: {
          deleted_events: Number(res.deleted_events ?? 0),
          deleted_alerts: Number(res.deleted_alerts ?? 0),
          deleted_bans: Number(res.deleted_bans ?? 0),
        },
      };
    }

    const store = readStore();
    const deleted_events = store.soc_events.length;
    const deleted_alerts = store.soc_alerts.length;
    const deleted_bans = scope === 'all' ? store.soc_bans.length : 0;

    const saved = writeStore({
      ...store,
      soc_events: [],
      soc_alerts: [],
      soc_bans: scope === 'all' ? [] : store.soc_bans,
    });
    if (!saved.ok) {
      return { ok: false, error: saved.error };
    }
    return {
      ok: true,
      data: { deleted_events, deleted_alerts, deleted_bans },
    };
  },
};
