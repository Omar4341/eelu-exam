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

export const SOC_STORAGE_KEY = 'eelu_exams_soc_v1';

interface SocStoreState {
  soc_events: SocEvent[];
  soc_alerts: SocAlert[];
  soc_bans: SocBan[];
  soc_rules: SocRule[];
  has_demo_data: boolean;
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
    has_demo_data: false,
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
      has_demo_data: Boolean(parsed.has_demo_data),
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

function buildDemoDataset(rules: SocRule[]): {
  events: SocEvent[];
  alerts: SocAlert[];
  bans: SocBan[];
} {
  const now = Date.now();
  const minsAgo = (m: number) => new Date(now - m * 60 * 1000).toISOString();
  const hoursAgo = (h: number) => new Date(now - h * 60 * 60 * 1000).toISOString();
  const hoursFromNow = (h: number) => new Date(now + h * 60 * 60 * 1000).toISOString();

  const ruleGuide = (key: SocRuleKey) =>
    rules.find((r) => r.rule_key === key)?.what_to_do_ar ?? [];

  const events: SocEvent[] = [
    {
      id: 'demo-ev-1',
      created_at: minsAgo(6),
      user_id: 'stu-sara-2',
      actor_name: 'سارة علي',
      actor_email: 'sara.student@eelu.edu.eg',
      ip_address: '41.44.118.204',
      device_info: 'Chrome · Android',
      action: 'session_anomaly',
      result: 'blocked',
      severity: 'critical',
      summary: 'رصد دخول من جهاز ثانٍ أثناء محاولة اختبار جارية (اختبار الميدتيرم — Java)',
      metadata: { exam_id: 'exam-java-mid', second_device: 'Safari · iOS' },
      is_demo: true,
    },
    {
      id: 'demo-ev-2',
      created_at: minsAgo(11),
      user_id: 'stu-ahmed-1',
      actor_name: 'أحمد محمود',
      actor_email: 'ahmed.student@eelu.edu.eg',
      ip_address: '156.204.88.19',
      device_info: 'Chrome · Windows',
      action: 'permission_denied',
      result: 'blocked',
      severity: 'critical',
      summary: 'محاولة وصول غير مصرح بها إلى مسار لوحة الأدمن (/admin)',
      metadata: { path: '/admin', required_role: 'admin' },
      is_demo: true,
    },
    {
      id: 'demo-ev-3',
      created_at: minsAgo(14),
      user_id: 'stu-ahmed-1',
      actor_name: 'أحمد محمود',
      actor_email: 'ahmed.student@eelu.edu.eg',
      ip_address: '156.204.88.19',
      device_info: 'Chrome · Windows',
      action: 'permission_denied',
      result: 'blocked',
      severity: 'high',
      summary: 'محاولة قراءة مفاتيح الإجابة قبل التسليم (مرفوضة)',
      metadata: { resource: 'question_keys' },
      is_demo: true,
    },
    {
      id: 'demo-ev-4',
      created_at: minsAgo(22),
      user_id: null,
      actor_name: 'حساب غير معروف',
      actor_email: 'unknown.user@eelu.edu.eg',
      ip_address: '197.60.211.45',
      device_info: 'Firefox · Linux',
      action: 'login_failure',
      result: 'failure',
      severity: 'high',
      summary: 'فشل تسجيل الدخول للمرة السادسة خلال 10 دقائق',
      metadata: { attempts_in_window: 6 },
      is_demo: true,
    },
    {
      id: 'demo-ev-5',
      created_at: minsAgo(26),
      user_id: null,
      actor_name: 'حساب غير معروف',
      actor_email: 'unknown.user@eelu.edu.eg',
      ip_address: '197.60.211.45',
      device_info: 'Firefox · Linux',
      action: 'login_failure',
      result: 'failure',
      severity: 'medium',
      summary: 'محاولة تسجيل دخول فاشلة — بيانات اعتماد غير صحيحة',
      metadata: { attempts_in_window: 5 },
      is_demo: true,
    },
    {
      id: 'demo-ev-6',
      created_at: minsAgo(34),
      user_id: null,
      actor_name: 'حساب غير معروف',
      actor_email: 'unknown.user@eelu.edu.eg',
      ip_address: '197.60.211.45',
      device_info: 'Firefox · Linux',
      action: 'account_lockout',
      result: 'blocked',
      severity: 'high',
      summary: 'قفل مؤقت لمحاولات الدخول من عنوان الـ IP بعد تجاوز الحد المسموح',
      metadata: { lockout_minutes: 15 },
      is_demo: true,
    },
    {
      id: 'demo-ev-7',
      created_at: minsAgo(48),
      user_id: 'stu-sara-2',
      actor_name: 'سارة علي',
      actor_email: 'sara.student@eelu.edu.eg',
      ip_address: '41.44.118.204',
      device_info: 'Chrome · Android',
      action: 'upload_rejected',
      result: 'blocked',
      severity: 'medium',
      summary: 'رفض رفع ملف بصيغة SVG غير مسموح بها في مرفقات التذاكر',
      metadata: { mime: 'image/svg+xml', target: 'ticket_attachment' },
      is_demo: true,
    },
    {
      id: 'demo-ev-8',
      created_at: hoursAgo(2),
      user_id: 'stu-ahmed-1',
      actor_name: 'أحمد محمود',
      actor_email: 'ahmed.student@eelu.edu.eg',
      ip_address: '156.204.88.19',
      device_info: 'Chrome · Windows',
      action: 'exam_start',
      result: 'success',
      severity: 'low',
      summary: 'بدء محاولة اختبار الميدتيرم — البرمجة الكائنية (Java)',
      metadata: { exam_id: 'exam-java-mid' },
      is_demo: true,
    },
    {
      id: 'demo-ev-9',
      created_at: hoursAgo(3),
      user_id: 'stu-sara-2',
      actor_name: 'سارة علي',
      actor_email: 'sara.student@eelu.edu.eg',
      ip_address: '41.234.12.90',
      device_info: 'Chrome · Windows',
      action: 'login_success',
      result: 'success',
      severity: 'low',
      summary: 'تسجيل دخول ناجح — حساب طالب (الفرقة 2)',
      metadata: {},
      is_demo: true,
    },
    {
      id: 'demo-ev-10',
      created_at: hoursAgo(4),
      user_id: 'stu-ahmed-1',
      actor_name: 'أحمد محمود',
      actor_email: 'ahmed.student@eelu.edu.eg',
      ip_address: '41.234.12.90',
      device_info: 'Edge · Windows',
      action: 'login_success',
      result: 'success',
      severity: 'medium',
      summary: 'تسجيل دخول حساب خامس من نفس عنوان الـ IP خلال 30 دقيقة',
      metadata: { distinct_accounts: 5 },
      is_demo: true,
    },
    {
      id: 'demo-ev-11',
      created_at: hoursAgo(5),
      user_id: 'admin-omar-1',
      actor_name: 'د. عمر حسن',
      actor_email: 'omar.admin@eelu.edu.eg',
      ip_address: '196.150.22.14',
      device_info: 'Chrome · Windows',
      action: 'data_export',
      result: 'success',
      severity: 'low',
      summary: 'تصدير تقرير نتائج الاختبارات بصيغة CSV',
      metadata: { format: 'csv', rows: 42 },
      is_demo: true,
    },
    {
      id: 'demo-ev-12',
      created_at: hoursAgo(7),
      user_id: 'stu-sara-2',
      actor_name: 'سارة علي',
      actor_email: 'sara.student@eelu.edu.eg',
      ip_address: '41.44.118.204',
      device_info: 'Chrome · Android',
      action: 'exam_submit',
      result: 'success',
      severity: 'low',
      summary: 'تسليم اختبار حقوق الإنسان بنجاح',
      metadata: { exam_id: 'exam-hr-1' },
      is_demo: true,
    },
    {
      id: 'demo-ev-13',
      created_at: hoursAgo(10),
      user_id: 'stu-ahmed-1',
      actor_name: 'أحمد محمود',
      actor_email: 'ahmed.student@eelu.edu.eg',
      ip_address: '156.204.88.19',
      device_info: 'Chrome · Windows',
      action: 'password_changed',
      result: 'success',
      severity: 'low',
      summary: 'تغيير كلمة المرور لحساب الطالب بنجاح',
      metadata: {},
      is_demo: true,
    },
    {
      id: 'demo-ev-14',
      created_at: hoursAgo(14),
      user_id: null,
      actor_name: 'طلب آلي مجهول',
      actor_email: null,
      ip_address: '185.220.101.8',
      device_info: 'Automated Client',
      action: 'login_failure',
      result: 'blocked',
      severity: 'high',
      summary: 'إغراق طلبات: 84 طلباً خلال دقيقة واحدة من نفس الـ IP',
      metadata: { requests_per_minute: 84 },
      is_demo: true,
    },
    {
      id: 'demo-ev-15',
      created_at: hoursAgo(19),
      user_id: 'admin-omar-1',
      actor_name: 'د. عمر حسن',
      actor_email: 'omar.admin@eelu.edu.eg',
      ip_address: '196.150.22.14',
      device_info: 'Chrome · Windows',
      action: 'admin_action',
      result: 'success',
      severity: 'low',
      summary: 'تحديث إعدادات اختبار الميدتيرم — البرمجة الكائنية (Java)',
      metadata: { target_type: 'exam' },
      is_demo: true,
    },
  ];

  const alerts: SocAlert[] = [
    {
      id: 'demo-al-1',
      rule_key: 'dual_device_exam',
      title_ar: 'نفس الحساب على جهازين أثناء الاختبار',
      summary_ar:
        'حساب «سارة علي» ظهر من جهازين مختلفين (Android و iOS) أثناء محاولة جارية في اختبار Java.',
      severity: 'critical',
      status: 'new',
      target_user_id: 'stu-sara-2',
      target_user_name: 'سارة علي',
      target_ip: '41.44.118.204',
      event_count: 2,
      related_event_ids: ['demo-ev-1'],
      notes: '',
      what_to_do_ar: ruleGuide('dual_device_exam'),
      created_at: minsAgo(6),
      updated_at: minsAgo(6),
      resolved_by: null,
      is_demo: true,
    },
    {
      id: 'demo-al-2',
      rule_key: 'repeated_unauthorized',
      title_ar: 'تكرار محاولات الوصول غير المصرح به',
      summary_ar:
        'رصد 3 محاولات متتالية من حساب «أحمد محمود» للوصول لمسارات محظورة (/admin ومفاتيح الإجابة).',
      severity: 'critical',
      status: 'investigating',
      target_user_id: 'stu-ahmed-1',
      target_user_name: 'أحمد محمود',
      target_ip: '156.204.88.19',
      event_count: 3,
      related_event_ids: ['demo-ev-2', 'demo-ev-3'],
      notes: 'جاري مراجعة سجل المحاولات قبل اتخاذ إجراء حظر مؤقت.',
      what_to_do_ar: ruleGuide('repeated_unauthorized'),
      created_at: minsAgo(11),
      updated_at: minsAgo(8),
      resolved_by: null,
      is_demo: true,
    },
    {
      id: 'demo-al-3',
      rule_key: 'repeated_failed_logins',
      title_ar: 'تكرار فشل تسجيل الدخول',
      summary_ar: '6 محاولات دخول فاشلة متتالية من عنوان الـ IP 197.60.211.45 خلال 15 دقيقة.',
      severity: 'high',
      status: 'new',
      target_user_id: null,
      target_user_name: 'unknown.user@eelu.edu.eg',
      target_ip: '197.60.211.45',
      event_count: 6,
      related_event_ids: ['demo-ev-4', 'demo-ev-5', 'demo-ev-6'],
      notes: '',
      what_to_do_ar: ruleGuide('repeated_failed_logins'),
      created_at: minsAgo(22),
      updated_at: minsAgo(22),
      resolved_by: null,
      is_demo: true,
    },
    {
      id: 'demo-al-4',
      rule_key: 'many_accounts_one_ip',
      title_ar: 'تعدد الحسابات من نفس الـ IP',
      summary_ar: 'تم رصد دخول 5 حسابات طلاب مختلفة من العنوان 41.234.12.90 خلال 30 دقيقة.',
      severity: 'medium',
      status: 'new',
      target_user_id: null,
      target_user_name: null,
      target_ip: '41.234.12.90',
      event_count: 5,
      related_event_ids: ['demo-ev-9', 'demo-ev-10'],
      notes: '',
      what_to_do_ar: ruleGuide('many_accounts_one_ip'),
      created_at: hoursAgo(4),
      updated_at: hoursAgo(4),
      resolved_by: null,
      is_demo: true,
    },
    {
      id: 'demo-al-5',
      rule_key: 'request_flooding',
      title_ar: 'إغراق الطلبات (Request Flooding)',
      summary_ar: '84 طلباً خلال دقيقة واحدة من عنوان الـ IP 185.220.101.8 — تم الحظر التلقائي.',
      severity: 'high',
      status: 'resolved',
      target_user_id: null,
      target_user_name: null,
      target_ip: '185.220.101.8',
      event_count: 84,
      related_event_ids: ['demo-ev-14'],
      notes: 'تم إضافة عنوان الـ IP لقائمة الحظر الدائم وتوقفت الطلبات.',
      what_to_do_ar: ruleGuide('request_flooding'),
      created_at: hoursAgo(14),
      updated_at: hoursAgo(13),
      resolved_by: 'د. عمر حسن',
      is_demo: true,
    },
  ];

  const bans: SocBan[] = [
    {
      id: 'demo-ban-1',
      target_type: 'ip',
      target_user_id: null,
      target_user_name: null,
      target_ip: '185.220.101.8',
      reason: 'إغراق طلبات آلي على نقطة تسجيل الدخول (84 طلب/دقيقة)',
      is_permanent: true,
      expires_at: null,
      status: 'active',
      created_by: 'admin-omar-1',
      created_by_name: 'د. عمر حسن',
      created_at: hoursAgo(13),
      revoked_by: null,
      revoked_by_name: null,
      revoked_at: null,
      revoke_reason: null,
      is_demo: true,
    },
    {
      id: 'demo-ban-2',
      target_type: 'ip',
      target_user_id: null,
      target_user_name: null,
      target_ip: '197.60.211.45',
      reason: 'حظر مؤقت لمدة 24 ساعة بسبب محاولات دخول فاشلة متكررة',
      is_permanent: false,
      expires_at: hoursFromNow(22),
      status: 'active',
      created_by: 'admin-omar-1',
      created_by_name: 'د. عمر حسن',
      created_at: minsAgo(20),
      revoked_by: null,
      revoked_by_name: null,
      revoked_at: null,
      revoke_reason: null,
      is_demo: true,
    },
  ];

  return { events, alerts, bans };
}

/**
 * Single async SOC Data Layer (Local Implementation).
 * The UI ONLY communicates through this service so swapping to Supabase later
 * requires zero UI rewrites.
 */
export const socService = {
  async getDemoStatus(): Promise<boolean> {
    const store = readStore();
    return store.has_demo_data;
  },

  async loadDemoData(): Promise<SocActionResult> {
    const store = readStore();
    const withoutOldDemoEvents = store.soc_events.filter((e) => !e.is_demo);
    const withoutOldDemoAlerts = store.soc_alerts.filter((a) => !a.is_demo);
    const withoutOldDemoBans = store.soc_bans.filter((b) => !b.is_demo);
    const demo = buildDemoDataset(store.soc_rules);

    const next: SocStoreState = {
      ...store,
      soc_events: [...demo.events, ...withoutOldDemoEvents].sort((a, b) =>
        b.created_at.localeCompare(a.created_at)
      ),
      soc_alerts: [...demo.alerts, ...withoutOldDemoAlerts].sort((a, b) =>
        b.created_at.localeCompare(a.created_at)
      ),
      soc_bans: [...demo.bans, ...withoutOldDemoBans].sort((a, b) =>
        b.created_at.localeCompare(a.created_at)
      ),
      has_demo_data: true,
    };
    const saved = writeStore(next);
    return saved.ok ? { ok: true } : { ok: false, error: saved.error };
  },

  async clearDemoData(): Promise<SocActionResult> {
    const store = readStore();
    const next: SocStoreState = {
      ...store,
      soc_events: store.soc_events.filter((e) => !e.is_demo),
      soc_alerts: store.soc_alerts.filter((a) => !a.is_demo),
      soc_bans: store.soc_bans.filter((b) => !b.is_demo),
      has_demo_data: false,
    };
    const saved = writeStore(next);
    return saved.ok ? { ok: true } : { ok: false, error: saved.error };
  },

  async recordEvent(input: RecordSocEventInput): Promise<SocActionResult<SocEvent>> {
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
      is_demo: false,
    };

    const next: SocStoreState = {
      ...store,
      soc_events: [event, ...store.soc_events].slice(0, 1000),
    };
    const saved = writeStore(next);
    return saved.ok ? { ok: true, data: event } : { ok: false, error: saved.error };
  },

  async getOverviewStats(): Promise<SocOverviewStats> {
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
    const store = readStore();
    return [...store.soc_events];
  },

  async listAlerts(filter?: {
    status?: 'all' | SocAlertStatus;
    severity?: 'all' | SocSeverity;
    search?: string;
  }): Promise<SocAlert[]> {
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
      is_demo: false,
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
      is_demo: false,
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
      is_demo: false,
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
      is_demo: false,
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
    const store = readStore();
    return [...store.soc_rules];
  },

  async updateRule(
    ruleKey: SocRuleKey,
    patch: { threshold?: number; window_minutes?: number; enabled?: boolean; severity?: SocSeverity },
    actor: SocActor
  ): Promise<SocActionResult<SocRule>> {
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
      is_demo: false,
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
    const escapeCell = (val: unknown) => {
      const str = String(val ?? '');
      return `"${str.replace(/"/g, '""')}"`;
    };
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
          .map(escapeCell)
          .join(',')
      ),
    ];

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

    return '\uFEFF' + lines.join('\n');
  },
};
