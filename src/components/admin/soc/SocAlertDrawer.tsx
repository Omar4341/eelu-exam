import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Globe,
  Lock,
  LogOut,
  Save,
  ShieldAlert,
  User,
  X,
} from 'lucide-react';
import {
  SOC_ACTION_LABELS,
  SOC_ALERT_STATUS_LABELS,
  SOC_RESULT_LABELS,
  SOC_SEVERITY_LABELS,
  type SocAlert,
  type SocAlertStatus,
  type SocEvent,
  type SocSeverity,
} from '../../../types/soc';

interface SocAlertDrawerProps {
  alert: SocAlert | null;
  relatedEvents: SocEvent[];
  currentAdminId: string;
  onClose: () => void;
  onUpdateAlert: (
    alertId: string,
    patch: { status?: SocAlertStatus; notes?: string }
  ) => Promise<void>;
  onQuickBanUser: (userId: string, userName: string, reason: string, isPermanent: boolean) => Promise<string | null>;
  onQuickBanIp: (ip: string, reason: string, isPermanent: boolean) => Promise<string | null>;
  onEndSessions: (userId: string, userName: string) => Promise<string | null>;
}

const SEVERITY_BADGE: Record<SocSeverity, string> = {
  critical: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-900',
  high: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-900',
  medium: 'bg-blue-100 text-[#0066CC] border-blue-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-900',
  low: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

const STATUS_STYLE: Record<SocAlertStatus, string> = {
  new: 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300',
  investigating: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
  resolved: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
  false_positive: 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

type PendingAction =
  | null
  | { type: 'ban_user'; isPermanent: boolean; label: string }
  | { type: 'ban_ip'; isPermanent: boolean; label: string }
  | { type: 'lock_account'; label: string }
  | { type: 'end_sessions'; label: string };

export const SocAlertDrawer: React.FC<SocAlertDrawerProps> = ({
  alert,
  relatedEvents,
  currentAdminId,
  onClose,
  onUpdateAlert,
  onQuickBanUser,
  onQuickBanIp,
  onEndSessions,
}) => {
  const [notesDraft, setNotesDraft] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!alert) return;
    setNotesDraft(alert.notes ?? '');
    setPendingAction(null);
    setFeedback(null);
  }, [alert]);

  useEffect(() => {
    if (!alert) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [alert, onClose]);

  if (!alert || typeof document === 'undefined') return null;

  const isTargetSelf = Boolean(alert.target_user_id && alert.target_user_id === currentAdminId);

  const handleSaveNotes = async () => {
    setSavingNotes(true);
    setFeedback(null);
    await onUpdateAlert(alert.id, { notes: notesDraft });
    setSavingNotes(false);
    setFeedback({ type: 'ok', text: 'تم حفظ ملاحظات التحقيق.' });
  };

  const handleStatusChange = async (nextStatus: SocAlertStatus) => {
    setStatusBusy(true);
    setFeedback(null);
    await onUpdateAlert(alert.id, { status: nextStatus });
    setStatusBusy(false);
    setFeedback({ type: 'ok', text: `تم تحديث حالة التنبيه إلى «${SOC_ALERT_STATUS_LABELS[nextStatus]}».` });
  };

  const executePendingAction = async () => {
    if (!pendingAction) return;
    setActionBusy(true);
    setFeedback(null);

    let err: string | null = null;
    if (pendingAction.type === 'ban_user' && alert.target_user_id) {
      err = await onQuickBanUser(
        alert.target_user_id,
        alert.target_user_name ?? alert.target_user_id,
        `استجابة لتنبيه SOC: ${alert.title_ar}`,
        pendingAction.isPermanent
      );
    } else if (pendingAction.type === 'lock_account' && alert.target_user_id) {
      err = await onQuickBanUser(
        alert.target_user_id,
        alert.target_user_name ?? alert.target_user_id,
        `قفل مؤقت للحساب (24 ساعة) بسبب تنبيه: ${alert.title_ar}`,
        false
      );
    } else if (pendingAction.type === 'ban_ip' && alert.target_ip) {
      err = await onQuickBanIp(
        alert.target_ip,
        `استجابة لتنبيه SOC: ${alert.title_ar}`,
        pendingAction.isPermanent
      );
    } else if (pendingAction.type === 'end_sessions' && alert.target_user_id) {
      err = await onEndSessions(
        alert.target_user_id,
        alert.target_user_name ?? alert.target_user_id
      );
    }

    setActionBusy(false);
    setPendingAction(null);
    if (err) {
      setFeedback({ type: 'err', text: err });
    } else {
      setFeedback({ type: 'ok', text: `تم تنفيذ الإجراء: ${pendingAction.label}` });
    }
  };

  return createPortal(
    <div
      dir="rtl"
      onClick={onClose}
      className="qmap-backdrop fixed inset-0 z-[75] flex justify-end bg-slate-950/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="soc-alert-drawer-title"
    >
      {/* Side Drawer Panel (Left side in RTL for natural reading flow) */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-lg flex-col border-r border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-800 dark:bg-[#0D1526] dark:text-slate-100"
      >
        {/* Pinned Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200/80 px-5 py-4 sm:px-6 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 text-[11px] font-extrabold ${SEVERITY_BADGE[alert.severity]}`}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                {SOC_SEVERITY_LABELS[alert.severity]}
              </span>
              <span
                className={`rounded-lg border px-2.5 py-0.5 text-[11px] font-extrabold ${STATUS_STYLE[alert.status]}`}
              >
                {SOC_ALERT_STATUS_LABELS[alert.status]}
              </span>
              {alert.is_demo && (
                <span className="rounded-lg bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                  بيانات تجريبية
                </span>
              )}
            </div>
            <h2
              id="soc-alert-drawer-title"
              className="mt-2 font-heading text-lg font-black text-slate-900 dark:text-white"
            >
              {alert.title_ar}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="touch-target flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="tickets-scroll flex-1 space-y-5 overflow-y-auto overscroll-y-contain p-5 sm:p-6">
          {feedback && (
            <div
              className={`flex items-center gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-bold ${
                feedback.type === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
              }`}
            >
              {feedback.type === 'ok' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Summary & Metadata */}
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50">
            <p className="text-sm leading-relaxed font-semibold text-slate-700 dark:text-slate-200">
              {alert.summary_ar}
            </p>
            <div className="mt-3.5 grid grid-cols-1 gap-2.5 border-t border-slate-200/75 pt-3 text-xs sm:grid-cols-2 dark:border-slate-800">
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <User className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="font-bold">المستخدم:</span>
                <span className="truncate">{alert.target_user_name ?? 'غير محدد'}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <Globe className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="font-bold">عنوان IP:</span>
                <span dir="ltr" className="font-mono">
                  {alert.target_ip ?? '—'}
                </span>
              </div>
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="font-bold">وقت الرصد:</span>
                <span>{new Date(alert.created_at).toLocaleString('ar-EG')}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <ClipboardCheck className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="font-bold">عدد الأحداث:</span>
                <span className="font-mono font-extrabold">{alert.event_count}</span>
              </div>
            </div>
          </div>

          {/* Status Selector */}
          <div className="space-y-2">
            <div className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
              تغيير حالة التنبيه
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(['new', 'investigating', 'resolved', 'false_positive'] as SocAlertStatus[]).map(
                (st) => {
                  const active = alert.status === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      disabled={statusBusy}
                      onClick={() => void handleStatusChange(st)}
                      className={`touch-target cursor-pointer rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                        active
                          ? STATUS_STYLE[st]
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      {SOC_ALERT_STATUS_LABELS[st]}
                    </button>
                  );
                }
              )}
            </div>
          </div>

          {/* "What to do" Guide */}
          {alert.what_to_do_ar.length > 0 && (
            <div className="rounded-2xl border border-blue-200/80 bg-blue-50/70 p-4 dark:border-sky-900/70 dark:bg-sky-950/30">
              <h3 className="font-heading text-sm font-black text-[#0E335D] dark:text-sky-200">
                ماذا تفعل؟ (دليل الاستجابة السريعة)
              </h3>
              <ol className="mt-2.5 space-y-2 text-xs leading-relaxed font-semibold text-slate-700 dark:text-slate-200">
                {alert.what_to_do_ar.map((step, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0080FF] font-mono text-[10px] font-black text-white">
                      {i + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* Investigation Notes */}
          <div className="space-y-2">
            <label
              htmlFor="soc-alert-notes"
              className="block text-xs font-extrabold text-slate-700 dark:text-slate-300"
            >
              ملاحظات التحقيق
            </label>
            <textarea
              id="soc-alert-notes"
              rows={3}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              placeholder="اكتب نتائج الفحص أو سبب الإغلاق أو أي متابعة مطلوبة..."
              className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed font-medium text-slate-900 focus:border-[#0080FF] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#131E33] dark:text-white"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingNotes}
                onClick={() => void handleSaveNotes()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0080FF] px-4 py-2 text-xs font-extrabold text-white transition hover:bg-[#0861C5] disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{savingNotes ? 'جاري الحفظ...' : 'حفظ الملاحظات'}</span>
              </button>
            </div>
          </div>

          {/* Response Actions (with inline confirmation!) */}
          <div className="space-y-2.5 border-t border-slate-200/80 pt-4 dark:border-slate-800">
            <div className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
              إجراءات فورية
            </div>

            {pendingAction ? (
              <div className="space-y-3 rounded-2xl border border-rose-300 bg-rose-50/80 p-4 dark:border-rose-800 dark:bg-rose-950/35">
                <p className="text-xs font-extrabold text-rose-800 dark:text-rose-200">
                  تأكيد الإجراء: {pendingAction.label}؟
                </p>
                <p className="text-[11px] font-medium text-rose-700/90 dark:text-rose-300/90">
                  في الوضع المحلي يتم تسجيل الإجراء في سجل SOC وقائمة الحظر للعرض والمراجعة، وسيُفرض
                  على الخادم تلقائياً بعد ربط Supabase.
                </p>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => setPendingAction(null)}
                    className="cursor-pointer rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    إلغاء
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void executePendingAction()}
                    className="cursor-pointer rounded-xl bg-rose-600 px-4 py-1.5 text-xs font-extrabold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    {actionBusy ? 'جاري التنفيذ...' : 'تأكيد التنفيذ'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {alert.target_user_id && (
                  <>
                    <button
                      type="button"
                      disabled={isTargetSelf}
                      title={isTargetSelf ? 'لا يمكن للأدمن حظر حسابه الشخصي' : undefined}
                      onClick={() =>
                        setPendingAction({
                          type: 'ban_user',
                          isPermanent: false,
                          label: `حظر مؤقت للمستخدم «${alert.target_user_name ?? alert.target_user_id}» (24 ساعة)`,
                        })
                      }
                      className="touch-target inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-extrabold text-rose-700 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-45 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      <span>حظر المستخدم (24س)</span>
                    </button>

                    <button
                      type="button"
                      disabled={isTargetSelf}
                      onClick={() =>
                        setPendingAction({
                          type: 'lock_account',
                          label: `قفل حساب «${alert.target_user_name ?? alert.target_user_id}» مؤقتاً`,
                        })
                      }
                      className="touch-target inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-extrabold text-amber-800 transition hover:bg-amber-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-45 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-600 dark:hover:text-white"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      <span>قفل الحساب</span>
                    </button>

                    <button
                      type="button"
                      disabled={isTargetSelf}
                      onClick={() =>
                        setPendingAction({
                          type: 'end_sessions',
                          label: `إنهاء الجلسات النشطة للمستخدم «${alert.target_user_name ?? alert.target_user_id}»`,
                        })
                      }
                      className="touch-target inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-extrabold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>إنهاء الجلسات</span>
                    </button>
                  </>
                )}

                {alert.target_ip && (
                  <button
                    type="button"
                    onClick={() =>
                      setPendingAction({
                        type: 'ban_ip',
                        isPermanent: false,
                        label: `حظر عنوان الـ IP (${alert.target_ip}) لمدة 24 ساعة`,
                      })
                    }
                    className="touch-target inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-extrabold text-rose-700 transition hover:bg-rose-600 hover:text-white dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    <span>حظر الـ IP ({alert.target_ip})</span>
                  </button>
                )}

                {!alert.target_user_id && !alert.target_ip && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    لا يوجد مستخدم أو عنوان IP محدد لتنفيذ حظر مباشر عليه.
                  </p>
                )}
              </div>
            )}

            {isTargetSelf && (
              <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
                حماية الأدمن: لا يمكنك حظر أو قفل حسابك الشخصي.
              </p>
            )}
          </div>

          {/* Linked Events */}
          {relatedEvents.length > 0 && (
            <div className="space-y-2 border-t border-slate-200/80 pt-4 dark:border-slate-800">
              <div className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                الأحداث المرتبطة ({relatedEvents.length})
              </div>
              <div className="space-y-2">
                {relatedEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-900/50"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-800 dark:text-slate-100">
                        {SOC_ACTION_LABELS[ev.action]}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">
                        {new Date(ev.created_at).toLocaleString('ar-EG')}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-600 dark:text-slate-300">{ev.summary}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] font-semibold text-slate-500">
                      <span>النتيجة: {SOC_RESULT_LABELS[ev.result]}</span>
                      {ev.ip_address && <span dir="ltr">IP: {ev.ip_address}</span>}
                      {ev.device_info && <span>{ev.device_info}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
