// Schema-aligned SOC types matching planned Supabase tables:
// soc_events, soc_alerts, soc_bans, soc_rules

export type SocSeverity = 'critical' | 'high' | 'medium' | 'low';

export type SocAlertStatus = 'new' | 'investigating' | 'resolved' | 'false_positive';

export type SocEventResult = 'success' | 'failure' | 'blocked';

export type SocEventAction =
  | 'login_success'
  | 'login_failure'
  | 'account_lockout'
  | 'password_changed'
  | 'permission_denied'
  | 'session_anomaly'
  | 'upload_rejected'
  | 'admin_action'
  | 'data_export'
  | 'exam_start'
  | 'exam_submit';

export type SocRuleKey =
  | 'repeated_failed_logins'
  | 'many_accounts_one_ip'
  | 'dual_device_exam'
  | 'repeated_unauthorized'
  | 'request_flooding';

export type SocBanTargetType = 'user' | 'ip';

export type SocBanStatus = 'active' | 'revoked' | 'expired';

/** Mirrors planned `public.soc_events` table */
export interface SocEvent {
  id: string;
  created_at: string;
  user_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  ip_address: string | null;
  device_info: string | null;
  action: SocEventAction;
  result: SocEventResult;
  severity: SocSeverity;
  summary: string;
  metadata: Record<string, unknown>;
  is_demo?: boolean;
}

/** Mirrors planned `public.soc_rules` table */
export interface SocRule {
  id: string;
  rule_key: SocRuleKey;
  title_ar: string;
  description_ar: string;
  severity: SocSeverity;
  threshold: number;
  window_minutes: number;
  enabled: boolean;
  what_to_do_ar: string[];
  updated_at: string;
}

/** Mirrors planned `public.soc_alerts` table */
export interface SocAlert {
  id: string;
  rule_key: SocRuleKey;
  title_ar: string;
  summary_ar: string;
  severity: SocSeverity;
  status: SocAlertStatus;
  target_user_id: string | null;
  target_user_name: string | null;
  target_ip: string | null;
  event_count: number;
  related_event_ids: string[];
  notes: string;
  what_to_do_ar: string[];
  created_at: string;
  updated_at: string;
  resolved_by: string | null;
  is_demo?: boolean;
}

/** Mirrors planned `public.soc_bans` table */
export interface SocBan {
  id: string;
  target_type: SocBanTargetType;
  target_user_id: string | null;
  target_user_name: string | null;
  target_ip: string | null;
  reason: string;
  is_permanent: boolean;
  expires_at: string | null;
  status: SocBanStatus;
  created_by: string;
  created_by_name: string;
  created_at: string;
  revoked_by: string | null;
  revoked_by_name: string | null;
  revoked_at: string | null;
  revoke_reason: string | null;
  is_demo?: boolean;
}

export interface SocOverviewStats {
  critical_open_alerts: number;
  open_alerts: number;
  open_by_severity: Record<SocSeverity, number>;
  failed_logins_today: number;
  active_bans: number;
  total_events: number;
}

export const SOC_SEVERITY_LABELS: Record<SocSeverity, string> = {
  critical: 'حرج',
  high: 'عالي',
  medium: 'متوسط',
  low: 'منخفض',
};

export const SOC_ALERT_STATUS_LABELS: Record<SocAlertStatus, string> = {
  new: 'جديد',
  investigating: 'قيد التحقيق',
  resolved: 'تم الحل',
  false_positive: 'إنذار كاذب',
};

export const SOC_RESULT_LABELS: Record<SocEventResult, string> = {
  success: 'نجاح',
  failure: 'فشل',
  blocked: 'محظور',
};

export const SOC_ACTION_LABELS: Record<SocEventAction, string> = {
  login_success: 'تسجيل دخول ناجح',
  login_failure: 'فشل تسجيل الدخول',
  account_lockout: 'قفل حساب',
  password_changed: 'تغيير كلمة المرور',
  permission_denied: 'رفض صلاحية',
  session_anomaly: 'مشكلة في الجلسة',
  upload_rejected: 'رفض ملف مرفوع',
  admin_action: 'إجراء إداري',
  data_export: 'تصدير بيانات',
  exam_start: 'بدء اختبار',
  exam_submit: 'تسليم اختبار',
};
