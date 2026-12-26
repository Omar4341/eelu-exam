import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Globe,
  Info,
  LayoutDashboard,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  User,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  socService,
  type CreateSocBanInput,
  type ListSocEventsResult,
  type SocActor,
} from '../../services/socService';
import {
  SOC_ACTION_LABELS,
  SOC_ALERT_STATUS_LABELS,
  SOC_RESULT_LABELS,
  SOC_SEVERITY_LABELS,
  type SocAlert,
  type SocAlertStatus,
  type SocBan,
  type SocEvent,
  type SocEventAction,
  type SocEventResult,
  type SocOverviewStats,
  type SocRule,
  type SocRuleKey,
  type SocSeverity,
} from '../../types/soc';
import { ModalLayer } from '../ModalLayer';
import { SocAlertDrawer } from './soc/SocAlertDrawer';
import { SocAddBanModal, SocUnbanConfirmModal } from './soc/SocBanModals';
import { SocEventsChart } from './soc/SocEventsChart';
import { SocRulesModal } from './soc/SocRulesModal';

type SocTab = 'overview' | 'alerts' | 'log' | 'bans';

const SEVERITY_BORDER_ACCENT: Record<SocSeverity, string> = {
  critical: 'border-r-rose-500',
  high: 'border-r-amber-500',
  medium: 'border-r-[#0080FF]',
  low: 'border-r-slate-400',
};

const SEVERITY_PILL: Record<SocSeverity, string> = {
  critical: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
  high: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  medium: 'bg-blue-100 text-[#0066CC] dark:bg-sky-950/60 dark:text-sky-300',
  low: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const ALERT_STATUS_PILL: Record<SocAlertStatus, string> = {
  new: 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-900',
  investigating:
    'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900',
  resolved:
    'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900',
  false_positive:
    'bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

const RESULT_PILL: Record<SocEventResult, string> = {
  success: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  failure: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
  blocked: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
};

const EMPTY_STATS: SocOverviewStats = {
  critical_open_alerts: 0,
  open_alerts: 0,
  open_by_severity: { critical: 0, high: 0, medium: 0, low: 0 },
  failed_logins_today: 0,
  active_bans: 0,
  total_events: 0,
};

const LOG_PAGE_SIZE = 10;

export const AdminSocTab: React.FC = () => {
  const { currentUser, users } = useApp();
  const [activeTab, setActiveTab] = useState<SocTab>('overview');
  const [loading, setLoading] = useState(true);

  // Core state fetched strictly through async socService
  const [stats, setStats] = useState<SocOverviewStats>(EMPTY_STATS);
  const [allEvents, setAllEvents] = useState<SocEvent[]>([]);
  const [alerts, setAlerts] = useState<SocAlert[]>([]);
  const [bans, setBans] = useState<SocBan[]>([]);
  const [rules, setRules] = useState<SocRule[]>([]);

  // Alerts filters + drawer
  const [alertStatusFilter, setAlertStatusFilter] = useState<'all' | SocAlertStatus>('all');
  const [alertSeverityFilter, setAlertSeverityFilter] = useState<'all' | SocSeverity>('all');
  const [alertSearch, setAlertSearch] = useState('');
  const [activeAlertId, setActiveAlertId] = useState<string | null>(null);

  // Log filters + pagination
  const [logSearch, setLogSearch] = useState('');
  const [logActionFilter, setLogActionFilter] = useState<'all' | SocEventAction>('all');
  const [logSeverityFilter, setLogSeverityFilter] = useState<'all' | SocSeverity>('all');
  const [logResultFilter, setLogResultFilter] = useState<'all' | SocEventResult>('all');
  const [logPage, setLogPage] = useState(1);
  const [logResult, setLogResult] = useState<ListSocEventsResult>({
    items: [],
    total: 0,
    page: 1,
    pageSize: LOG_PAGE_SIZE,
    totalPages: 1,
  });

  // Bans filters + modals
  const [banFilter, setBanFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [addBanOpen, setAddBanOpen] = useState(false);
  const [unbanTarget, setUnbanTarget] = useState<SocBan | null>(null);

  // Rules gear modal, clear-SOC modal & toast notice
  const [rulesModalOpen, setRulesModalOpen] = useState(false);
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearScope, setClearScope] = useState<'events_and_alerts' | 'all'>('events_and_alerts');
  const [clearingSoc, setClearingSoc] = useState(false);
  const [clearError, setClearError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const actor: SocActor = useMemo(
    () => ({
      userId: currentUser?.userId ?? 'admin',
      fullName: currentUser?.fullName ?? 'الأدمن',
      email: currentUser?.email ?? null,
    }),
    [currentUser]
  );

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((prev) => (prev === msg ? null : prev)), 3500);
  }, []);

  const refreshCoreData = useCallback(async () => {
    const [nextStats, nextAllEvents, nextAlerts, nextBans, nextRules] =
      await Promise.all([
        socService.getOverviewStats(),
        socService.listAllEventsRaw(),
        socService.listAlerts(),
        socService.listBans(),
        socService.listRules(),
      ]);
    setStats(nextStats);
    setAllEvents(nextAllEvents);
    setAlerts(nextAlerts);
    setBans(nextBans);
    setRules(nextRules);
  }, []);

  const refreshLogPage = useCallback(async () => {
    const res = await socService.listEvents({
      search: logSearch,
      action: logActionFilter,
      severity: logSeverityFilter,
      result: logResultFilter,
      page: logPage,
      pageSize: LOG_PAGE_SIZE,
    });
    setLogResult(res);
  }, [logSearch, logActionFilter, logSeverityFilter, logResultFilter, logPage]);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    await Promise.all([refreshCoreData(), refreshLogPage()]);
    setLoading(false);
  }, [refreshCoreData, refreshLogPage]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  // Reset pagination to page 1 when log filters change
  useEffect(() => {
    setLogPage(1);
  }, [logSearch, logActionFilter, logSeverityFilter, logResultFilter]);

  useEffect(() => {
    void refreshLogPage();
  }, [refreshLogPage]);

  // Filtered alerts list
  const filteredAlerts = useMemo(() => {
    const q = alertSearch.trim().toLowerCase();
    return alerts.filter((a) => {
      if (alertStatusFilter !== 'all' && a.status !== alertStatusFilter) return false;
      if (alertSeverityFilter !== 'all' && a.severity !== alertSeverityFilter) return false;
      if (q) {
        const hay = `${a.title_ar} ${a.summary_ar} ${a.target_user_name ?? ''} ${a.target_ip ?? ''} ${a.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [alerts, alertStatusFilter, alertSeverityFilter, alertSearch]);

  const filteredBans = useMemo(() => {
    if (banFilter === 'active') return bans.filter((b) => b.status === 'active');
    if (banFilter === 'inactive') return bans.filter((b) => b.status !== 'active');
    return bans;
  }, [bans, banFilter]);

  const activeAlert = useMemo(
    () => (activeAlertId ? (alerts.find((a) => a.id === activeAlertId) ?? null) : null),
    [alerts, activeAlertId]
  );

  const activeAlertEvents = useMemo(() => {
    if (!activeAlert) return [];
    const idSet = new Set(activeAlert.related_event_ids);
    return allEvents.filter(
      (ev) =>
        idSet.has(ev.id) ||
        (activeAlert.target_user_id && ev.user_id === activeAlert.target_user_id) ||
        (activeAlert.target_ip && ev.ip_address === activeAlert.target_ip)
    ).slice(0, 8);
  }, [activeAlert, allEvents]);

  const handleExportCsv = async () => {
    const csv = await socService.buildEventsCsv(
      {
        search: logSearch,
        action: logActionFilter,
        severity: logSeverityFilter,
        result: logResultFilter,
      },
      actor
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `etqan-soc-events-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    await refreshAll();
    showNotice('تم تصدير سجل الأحداث بصيغة CSV وتسجيل عملية التصدير.');
  };

  const handleUpdateAlert = async (
    alertId: string,
    patch: { status?: SocAlertStatus; notes?: string }
  ) => {
    await socService.updateAlert(alertId, patch, actor);
    await refreshAll();
  };

  const handleCreateBan = async (input: CreateSocBanInput): Promise<string | null> => {
    const res = await socService.createBan(input, actor);
    if (!res.ok) return res.error ?? 'تعذر تطبيق الحظر.';
    await refreshAll();
    showNotice('تمت إضافة الحظر وتسجيله في السجل.');
    return null;
  };

  const handleRevokeBan = async (banId: string, reason: string) => {
    const res = await socService.revokeBan(banId, reason, actor);
    if (res.ok) {
      await refreshAll();
      showNotice('تم رفع الحظر بنجاح.');
    }
  };

  const handleSaveRule = async (
    ruleKey: SocRuleKey,
    patch: { threshold: number; window_minutes: number; enabled: boolean; severity: SocSeverity }
  ) => {
    await socService.updateRule(ruleKey, patch, actor);
    await refreshAll();
  };

  const handleConfirmClearSoc = async () => {
    setClearingSoc(true);
    setClearError(null);
    const res = await socService.clearRecords(clearScope);
    setClearingSoc(false);
    if (!res.ok) {
      setClearError(res.error ?? 'تعذر مسح سجلات مركز العمليات.');
      return;
    }
    setActiveAlertId(null);
    setClearModalOpen(false);
    await refreshAll();
    const d = res.data;
    showNotice(
      clearScope === 'all'
        ? `تم مسح بيانات SOC بالكامل (${d?.deleted_events ?? 0} حدث، ${d?.deleted_alerts ?? 0} تنبيه، ${d?.deleted_bans ?? 0} حظر).`
        : `تم مسح السجل والتنبيهات (${d?.deleted_events ?? 0} حدث و${d?.deleted_alerts ?? 0} تنبيه) مع الإبقاء على الحظر النشط.`
    );
  };

  const tabs: Array<{
    id: SocTab;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'overview', label: 'نظرة عامة', icon: LayoutDashboard },
    { id: 'alerts', label: 'التنبيهات', icon: ShieldAlert, badge: stats.open_alerts },
    { id: 'log', label: 'السجل', icon: FileText },
    { id: 'bans', label: 'الحظر', icon: Ban, badge: stats.active_bans },
  ];

  return (
    <div dir="rtl" className="space-y-5">
      {/* 1. SOC Header Card: Title, 4 Tabs & Rules Gear */}
      <div className="app-card space-y-4 rounded-3xl p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-[#0080FF] dark:bg-sky-500/15 dark:text-sky-300">
              <Shield className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-heading text-lg font-black text-slate-900 sm:text-xl dark:text-white">
                  مركز العمليات الأمنية (SOC)
                </h2>
              </div>
              <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <Info className="h-3.5 w-3.5 shrink-0 text-[#0080FF] dark:text-sky-400" />
                <span>تُعرض هنا الأحداث والتنبيهات الأمنية الفعلية فقط</span>
              </p>
            </div>
          </div>

          {/* Right Controls: Refresh + Clear SOC + Gear Rules Button */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshAll()}
              title="تحديث البيانات"
              aria-label="تحديث البيانات"
              className="touch-target flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              disabled={stats.total_events === 0 && alerts.length === 0 && bans.length === 0}
              onClick={() => {
                setClearScope('events_and_alerts');
                setClearError(null);
                setClearModalOpen(true);
              }}
              title="مسح سجلات وتنبيهات SOC"
              aria-label="مسح سجلات وتنبيهات SOC"
              className="touch-target inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/70 px-3 text-xs font-extrabold text-rose-700 transition hover:bg-rose-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-45 dark:border-rose-900/60 dark:bg-rose-950/35 dark:text-rose-300 dark:hover:bg-rose-600 dark:hover:text-white"
            >
              <Trash2 className="h-4 w-4" />
              <span className="hidden sm:inline">مسح السجل</span>
            </button>

            <button
              type="button"
              onClick={() => setRulesModalOpen(true)}
              title="إعدادات قواعد الكشف"
              aria-label="إعدادات قواعد الكشف"
              className="touch-target inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-extrabold text-slate-700 transition hover:border-[#0080FF] hover:text-[#0080FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-sky-400 dark:hover:text-sky-300"
            >
              <Settings className="h-4 w-4" />
              <span className="hidden sm:inline">القواعد</span>
            </button>
          </div>
        </div>

        {/* 4 Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-4 dark:border-slate-800">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`touch-target inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition sm:text-sm ${
                  active
                    ? 'bg-[#0080FF] text-white shadow-xs'
                    : 'border border-slate-200/90 bg-slate-50/70 text-slate-700 hover:bg-slate-100 dark:border-slate-700/80 dark:bg-slate-900/70 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{t.label}</span>
                {t.badge !== undefined && t.badge > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-black ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Transient Feedback Notice */}
      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-extrabold text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/40 dark:text-emerald-200">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{notice}</span>
          </span>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 1: نظرة عامة (Overview)                                           */}
      {/* ===================================================================== */}
      {activeTab === 'overview' && (
        <div className="space-y-5">
          {/* 4 Colored KPI Cards (No Neon / No Glow) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* Critical Open Alerts */}
            <div className="rounded-3xl border border-rose-200/90 bg-rose-50/75 p-5 dark:border-rose-900/60 dark:bg-rose-950/25">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-rose-800 dark:text-rose-300">
                  تنبيهات حرجة
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-100 text-rose-600 dark:bg-rose-900/50 dark:text-rose-300">
                  <ShieldAlert className="h-4.5 w-4.5" />
                </span>
              </div>
              <div className="mt-3 font-heading text-3xl font-black text-rose-950 dark:text-white">
                {stats.critical_open_alerts}
              </div>
              <p className="mt-1 text-[11px] font-semibold text-rose-700/80 dark:text-rose-300/80">
                تتطلب مراجعة فورية
              </p>
            </div>

            {/* All Open Alerts */}
            <div className="rounded-3xl border border-amber-200/90 bg-amber-50/75 p-5 dark:border-amber-900/60 dark:bg-amber-950/25">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-amber-800 dark:text-amber-300">
                  تنبيهات مفتوحة
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300">
                  <AlertTriangle className="h-4.5 w-4.5" />
                </span>
              </div>
              <div className="mt-3 font-heading text-3xl font-black text-amber-950 dark:text-white">
                {stats.open_alerts}
              </div>
              <p className="mt-1 text-[11px] font-semibold text-amber-800/80 dark:text-amber-300/80">
                حرج {stats.open_by_severity.critical} · عالي {stats.open_by_severity.high} · متوسط{' '}
                {stats.open_by_severity.medium}
              </p>
            </div>

            {/* Failed Logins Today */}
            <div className="rounded-3xl border border-blue-200/90 bg-blue-50/75 p-5 dark:border-sky-900/60 dark:bg-sky-950/25">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-[#0E335D] dark:text-sky-300">
                  فشل الدخول اليوم
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-100 text-[#0080FF] dark:bg-sky-900/50 dark:text-sky-300">
                  <Lock className="h-4.5 w-4.5" />
                </span>
              </div>
              <div className="mt-3 font-heading text-3xl font-black text-slate-900 dark:text-white">
                {stats.failed_logins_today}
              </div>
              <p className="mt-1 text-[11px] font-semibold text-slate-600 dark:text-sky-300/80">
                إجمالي الأحداث المسجلة: {stats.total_events}
              </p>
            </div>

            {/* Active Bans */}
            <div className="rounded-3xl border border-emerald-200/90 bg-emerald-50/75 p-5 dark:border-emerald-900/60 dark:bg-emerald-950/25">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
                  حظر نشط
                </span>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">
                  <Ban className="h-4.5 w-4.5" />
                </span>
              </div>
              <div className="mt-3 font-heading text-3xl font-black text-emerald-950 dark:text-white">
                {stats.active_bans}
              </div>
              <p className="mt-1 text-[11px] font-semibold text-emerald-800/80 dark:text-emerald-300/80">
                مستخدمون وعناوين IP محظورة
              </p>
            </div>
          </div>

          {/* One Real Events Chart */}
          <SocEventsChart events={allEvents} />

          {/* Latest 5 Alerts */}
          <div className="app-card rounded-3xl p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5 dark:border-slate-800">
              <div>
                <h3 className="font-heading text-base font-black text-slate-900 dark:text-white">
                  أحدث 5 تنبيهات
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  اضغط على أي تنبيه لفتح التفاصيل والملاحظات ودليل الاستجابة
                </p>
              </div>
              {alerts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('alerts')}
                  className="cursor-pointer text-xs font-extrabold text-[#0080FF] hover:underline dark:text-sky-400"
                >
                  عرض كل التنبيهات ({alerts.length}) ←
                </button>
              )}
            </div>

            {alerts.length === 0 ? (
              <div className="mt-4 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-10 text-center dark:border-slate-800 dark:bg-slate-900/40">
                <ShieldCheck className="h-8 w-8 text-emerald-500" />
                <p className="mt-2 text-sm font-bold text-slate-700 dark:text-slate-200">
                  لا توجد تنبيهات أمنية حالياً
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  ستظهر التنبيهات الأمنية هنا تلقائياً عند رصد أي نشاط مشبوه.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-2.5">
                {alerts.slice(0, 5).map((alert) => (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => setActiveAlertId(alert.id)}
                    className={`flex w-full cursor-pointer flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/85 border-r-4 bg-slate-50/60 p-3.5 text-right transition hover:border-blue-300 hover:bg-blue-50/35 dark:border-slate-800 dark:bg-[#111B2E] dark:hover:border-sky-500/50 dark:hover:bg-slate-800/80 ${SEVERITY_BORDER_ACCENT[alert.severity]}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${SEVERITY_PILL[alert.severity]}`}
                        >
                          {SOC_SEVERITY_LABELS[alert.severity]}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${ALERT_STATUS_PILL[alert.status]}`}
                        >
                          {SOC_ALERT_STATUS_LABELS[alert.status]}
                        </span>
                        <span className="font-heading text-sm font-black text-slate-900 dark:text-white">
                          {alert.title_ar}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-1 text-xs text-slate-600 dark:text-slate-300">
                        {alert.summary_ar}
                      </p>
                    </div>
                    <div className="shrink-0 text-left text-[11px] font-semibold text-slate-400">
                      {new Date(alert.created_at).toLocaleString('ar-EG', {
                        hour: '2-digit',
                        minute: '2-digit',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: التنبيهات (Alerts)                                             */}
      {/* ===================================================================== */}
      {activeTab === 'alerts' && (
        <div className="space-y-4">
          {/* Filters Card */}
          <div className="app-card flex flex-col gap-3 rounded-3xl p-4 sm:flex-row sm:items-center sm:p-5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={alertSearch}
                onChange={(e) => setAlertSearch(e.target.value)}
                placeholder="ابحث في التنبيهات بالمستخدم أو الـ IP أو التفاصيل..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-9 pl-3 text-xs font-bold text-slate-900 focus:border-[#0080FF] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#131E33] dark:text-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={alertStatusFilter}
                onChange={(e) => setAlertStatusFilter(e.target.value as 'all' | SocAlertStatus)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-[#131E33] dark:text-slate-100"
              >
                <option value="all">كل الحالات</option>
                {(['new', 'investigating', 'resolved', 'false_positive'] as SocAlertStatus[]).map(
                  (st) => (
                    <option key={st} value={st}>
                      {SOC_ALERT_STATUS_LABELS[st]}
                    </option>
                  )
                )}
              </select>

              <select
                value={alertSeverityFilter}
                onChange={(e) => setAlertSeverityFilter(e.target.value as 'all' | SocSeverity)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-[#131E33] dark:text-slate-100"
              >
                <option value="all">كل درجات الخطورة</option>
                {(['critical', 'high', 'medium', 'low'] as SocSeverity[]).map((sev) => (
                  <option key={sev} value={sev}>
                    {SOC_SEVERITY_LABELS[sev]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Alerts List */}
          {filteredAlerts.length === 0 ? (
            <div className="app-card flex flex-col items-center justify-center rounded-3xl px-4 py-14 text-center">
              <ShieldCheck className="h-9 w-9 text-emerald-500" />
              <p className="mt-3 font-heading text-base font-black text-slate-900 dark:text-white">
                {alerts.length === 0 ? 'لا توجد تنبيهات مسجلة' : 'لا توجد تنبيهات مطابقة للفلاتر'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {alerts.length === 0
                  ? 'لم يتم رصد أي تنبيهات أمنية حتى الآن.'
                  : 'جرّب تغيير حالة الفلتر أو مسح نص البحث.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredAlerts.map((alert) => (
                <button
                  key={alert.id}
                  type="button"
                  onClick={() => setActiveAlertId(alert.id)}
                  className={`app-card flex w-full cursor-pointer flex-col gap-3 rounded-2xl border-r-4 p-4 text-right transition hover:border-blue-300 sm:flex-row sm:items-center sm:justify-between sm:p-5 dark:hover:border-sky-500/50 ${SEVERITY_BORDER_ACCENT[alert.severity]}`}
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-lg px-2.5 py-0.5 text-[11px] font-extrabold ${SEVERITY_PILL[alert.severity]}`}
                      >
                        {SOC_SEVERITY_LABELS[alert.severity]}
                      </span>
                      <span
                        className={`rounded-lg px-2.5 py-0.5 text-[11px] font-extrabold ${ALERT_STATUS_PILL[alert.status]}`}
                      >
                        {SOC_ALERT_STATUS_LABELS[alert.status]}
                      </span>
                      <h3 className="font-heading text-sm font-black text-slate-900 sm:text-base dark:text-white">
                        {alert.title_ar}
                      </h3>
                    </div>

                    <p className="text-xs leading-relaxed font-medium text-slate-600 dark:text-slate-300">
                      {alert.summary_ar}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      {alert.target_user_name && (
                        <span className="inline-flex items-center gap-1">
                          <User className="h-3.5 w-3.5" />
                          {alert.target_user_name}
                        </span>
                      )}
                      {alert.target_ip && (
                        <span dir="ltr" className="inline-flex items-center gap-1 font-mono">
                          <Globe className="h-3.5 w-3.5" />
                          {alert.target_ip}
                        </span>
                      )}
                      <span>{alert.event_count} حدث</span>
                      <span>{new Date(alert.created_at).toLocaleString('ar-EG')}</span>
                    </div>
                  </div>

                  <span className="inline-flex shrink-0 items-center gap-1 self-end rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-extrabold text-[#0080FF] sm:self-center dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300">
                    <span>التفاصيل</span>
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: السجل (Events Log with Search, Filters, Pagination & CSV)      */}
      {/* ===================================================================== */}
      {activeTab === 'log' && (
        <div className="space-y-4">
          {/* Search + Multi-Filter + Export Bar */}
          <div className="app-card space-y-3 rounded-3xl p-4 sm:p-5">
            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="ابحث بالمستخدم أو البريد أو الـ IP أو الجهاز أو وصف الحدث..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-9 pl-3 text-xs font-bold text-slate-900 focus:border-[#0080FF] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#131E33] dark:text-white"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={logActionFilter}
                  onChange={(e) => setLogActionFilter(e.target.value as 'all' | SocEventAction)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-[#131E33] dark:text-slate-100"
                >
                  <option value="all">كل أنواع الأحداث</option>
                  {(Object.keys(SOC_ACTION_LABELS) as SocEventAction[]).map((act) => (
                    <option key={act} value={act}>
                      {SOC_ACTION_LABELS[act]}
                    </option>
                  ))}
                </select>

                <select
                  value={logSeverityFilter}
                  onChange={(e) => setLogSeverityFilter(e.target.value as 'all' | SocSeverity)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-[#131E33] dark:text-slate-100"
                >
                  <option value="all">كل الخطورات</option>
                  {(['critical', 'high', 'medium', 'low'] as SocSeverity[]).map((sev) => (
                    <option key={sev} value={sev}>
                      {SOC_SEVERITY_LABELS[sev]}
                    </option>
                  ))}
                </select>

                <select
                  value={logResultFilter}
                  onChange={(e) => setLogResultFilter(e.target.value as 'all' | SocEventResult)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-[#131E33] dark:text-slate-100"
                >
                  <option value="all">كل النتائج</option>
                  {(['success', 'failure', 'blocked'] as SocEventResult[]).map((res) => (
                    <option key={res} value={res}>
                      {SOC_RESULT_LABELS[res]}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={logResult.total === 0}
                  onClick={() => void handleExportCsv()}
                  className="touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0080FF] px-4 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#0861C5] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>تصدير CSV</span>
                </button>
              </div>
            </div>
          </div>

          {/* Events Table */}
          <div className="app-card overflow-hidden rounded-3xl">
            {logResult.items.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-4 py-14 text-center">
                <FileText className="h-9 w-9 text-slate-300 dark:text-slate-600" />
                <p className="mt-3 font-heading text-base font-black text-slate-900 dark:text-white">
                  لا توجد أحداث في السجل
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  تظهر هنا الأحداث الأمنية الحقيقية فور تنفيذ أي عملية على المنصة.
                </p>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-right text-xs">
                    <thead>
                      <tr className="border-b border-slate-200/85 bg-slate-50/90 text-[11px] font-extrabold text-slate-500 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400">
                        <th className="px-4 py-3">الوقت</th>
                        <th className="px-4 py-3">المستخدم</th>
                        <th className="px-4 py-3">الحدث والتفاصيل</th>
                        <th className="px-4 py-3">النتيجة</th>
                        <th className="px-4 py-3">الخطورة</th>
                        <th className="px-4 py-3">IP / الجهاز</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {logResult.items.map((ev) => (
                        <tr
                          key={ev.id}
                          className="transition hover:bg-slate-50/75 dark:hover:bg-slate-800/40"
                        >
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {new Date(ev.created_at).toLocaleString('ar-EG', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {ev.actor_name ?? 'غير محدد'}
                            </div>
                            {ev.actor_email && (
                              <div className="text-[10px] text-slate-400">{ev.actor_email}</div>
                            )}
                          </td>
                          <td className="max-w-xs px-4 py-3">
                            <div className="font-extrabold text-slate-800 dark:text-slate-100">
                              {SOC_ACTION_LABELS[ev.action]}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              {ev.summary}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <span
                              className={`rounded-lg px-2 py-0.5 text-[11px] font-extrabold ${RESULT_PILL[ev.result]}`}
                            >
                              {SOC_RESULT_LABELS[ev.result]}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <span
                              className={`rounded-lg px-2 py-0.5 text-[11px] font-extrabold ${SEVERITY_PILL[ev.severity]}`}
                            >
                              {SOC_SEVERITY_LABELS[ev.severity]}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-[11px] text-slate-600 dark:text-slate-300">
                            <div dir="ltr" className="font-mono text-right">
                              {ev.ip_address ?? 'محلي'}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {ev.device_info ?? '—'}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Footer */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/50 px-5 py-3 text-xs dark:border-slate-800 dark:bg-slate-900/40">
                  <span className="font-bold text-slate-500 dark:text-slate-400">
                    إجمالي السجلات: <strong className="text-slate-800 dark:text-white">{logResult.total}</strong> · صفحة{' '}
                    {logResult.page} من {logResult.totalPages}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={logResult.page <= 1}
                      onClick={() => setLogPage((p) => Math.max(1, p - 1))}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-bold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                      السابق
                    </button>
                    <button
                      type="button"
                      disabled={logResult.page >= logResult.totalPages}
                      onClick={() => setLogPage((p) => Math.min(logResult.totalPages, p + 1))}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-bold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      التالي
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: الحظر (Bans Table + Add Ban + Unban with Confirmation)         */}
      {/* ===================================================================== */}
      {activeTab === 'bans' && (
        <div className="space-y-4">
          <div className="app-card flex flex-wrap items-center justify-between gap-3 rounded-3xl p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `الكل (${bans.length})` },
                  {
                    id: 'active',
                    label: `نشط (${bans.filter((b) => b.status === 'active').length})`,
                  },
                  {
                    id: 'inactive',
                    label: `مرفوع / منتهي (${bans.filter((b) => b.status !== 'active').length})`,
                  },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setBanFilter(f.id)}
                  className={`cursor-pointer rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                    banFilter === f.id
                      ? 'bg-[#0080FF] text-white'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setAddBanOpen(true)}
              className="touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-rose-700"
            >
              <Plus className="h-4 w-4" />
              <span>إضافة حظر</span>
            </button>
          </div>

          <div className="app-card overflow-hidden rounded-3xl">
            {filteredBans.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-4 py-14 text-center">
                <ShieldCheck className="h-9 w-9 text-emerald-500" />
                <p className="mt-3 font-heading text-base font-black text-slate-900 dark:text-white">
                  لا توجد سجلات حظر حالياً
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  يمكنك إضافة حظر لمستخدم أو عنوان IP من زر «إضافة حظر» بالأعلى.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[740px] text-right text-xs">
                  <thead>
                    <tr className="border-b border-slate-200/85 bg-slate-50/90 text-[11px] font-extrabold text-slate-500 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400">
                      <th className="px-4 py-3">النوع</th>
                      <th className="px-4 py-3">المستهدف</th>
                      <th className="px-4 py-3">السبب</th>
                      <th className="px-4 py-3">المدة / الانتهاء</th>
                      <th className="px-4 py-3">الحالة</th>
                      <th className="px-4 py-3">المنفّذ</th>
                      <th className="px-4 py-3">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {filteredBans.map((ban) => {
                      const isActive = ban.status === 'active';
                      return (
                        <tr
                          key={ban.id}
                          className="transition hover:bg-slate-50/75 dark:hover:bg-slate-800/40"
                        >
                          <td className="whitespace-nowrap px-4 py-3">
                            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-extrabold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                              {ban.target_type === 'user' ? (
                                <>
                                  <User className="h-3 w-3" />
                                  مستخدم
                                </>
                              ) : (
                                <>
                                  <Globe className="h-3 w-3" />
                                  IP
                                </>
                              )}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 font-bold text-slate-900 dark:text-white">
                            {ban.target_type === 'user' ? (
                              ban.target_user_name ?? ban.target_user_id
                            ) : (
                              <span dir="ltr" className="font-mono">
                                {ban.target_ip}
                              </span>
                            )}
                          </td>
                          <td className="max-w-xs px-4 py-3 text-slate-600 dark:text-slate-300">
                            <div>{ban.reason}</div>
                            {ban.revoke_reason && (
                              <div className="mt-0.5 text-[10px] text-emerald-700 dark:text-emerald-400">
                                سبب الرفع: {ban.revoke_reason}
                              </div>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            {ban.is_permanent ? (
                              <span className="font-extrabold text-rose-600 dark:text-rose-400">
                                دائم
                              </span>
                            ) : ban.expires_at ? (
                              new Date(ban.expires_at).toLocaleString('ar-EG', {
                                day: '2-digit',
                                month: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            ) : (
                              'مؤقت'
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <span
                              className={`rounded-lg px-2.5 py-0.5 text-[11px] font-extrabold ${
                                isActive
                                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                  : ban.status === 'revoked'
                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                              }`}
                            >
                              {isActive ? 'نشط' : ban.status === 'revoked' ? 'تم الرفع' : 'منتهي'}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-[11px] text-slate-500 dark:text-slate-400">
                            <div>{ban.created_by_name}</div>
                            <div className="text-[10px]">
                              {new Date(ban.created_at).toLocaleDateString('ar-EG')}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            {isActive ? (
                              <button
                                type="button"
                                onClick={() => setUnbanTarget(ban)}
                                className="cursor-pointer rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-extrabold text-emerald-700 transition hover:bg-emerald-600 hover:text-white dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-600 dark:hover:text-white"
                              >
                                رفع الحظر
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Side Drawer & Modals */}
      <SocAlertDrawer
        alert={activeAlert}
        relatedEvents={activeAlertEvents}
        currentAdminId={actor.userId}
        onClose={() => setActiveAlertId(null)}
        onUpdateAlert={handleUpdateAlert}
        onQuickBanUser={(userId, userName, reason, isPermanent) =>
          handleCreateBan({
            target_type: 'user',
            target_user_id: userId,
            target_user_name: userName,
            reason,
            is_permanent: isPermanent,
            duration_hours: isPermanent ? undefined : 24,
          })
        }
        onQuickBanIp={(ip, reason, isPermanent) =>
          handleCreateBan({
            target_type: 'ip',
            target_ip: ip,
            reason,
            is_permanent: isPermanent,
            duration_hours: isPermanent ? undefined : 24,
          })
        }
        onEndSessions={async (userId, userName) => {
          const res = await socService.endUserSessions(userId, userName, actor);
          await refreshAll();
          return res.ok ? null : (res.error ?? 'تعذر إنهاء الجلسات.');
        }}
      />

      <SocRulesModal
        open={rulesModalOpen}
        rules={rules}
        onClose={() => setRulesModalOpen(false)}
        onSaveRule={handleSaveRule}
      />

      <SocAddBanModal
        open={addBanOpen}
        users={users}
        currentAdminId={actor.userId}
        onClose={() => setAddBanOpen(false)}
        onSubmit={handleCreateBan}
      />

      <SocUnbanConfirmModal
        ban={unbanTarget}
        onClose={() => setUnbanTarget(null)}
        onConfirm={handleRevokeBan}
      />

      {clearModalOpen && typeof document !== 'undefined' && (
        <ModalLayer
          dir="rtl"
          onDismiss={() => !clearingSoc && setClearModalOpen(false)}
          className="z-50 flex items-center justify-center bg-slate-950/55 p-3 sm:p-4 backdrop-blur-xs"
          onClick={() => !clearingSoc && setClearModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-[#131C2E]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-heading text-lg font-black text-slate-900 dark:text-white">
                  مسح سجلات مركز العمليات (SOC)
                </h3>
                <p className="mt-1 text-xs leading-relaxed font-semibold text-slate-500 dark:text-slate-400">
                  هذا الإجراء نهائي ولا يمكن التراجع عنه، وسيتم توثيق عملية المسح في سجل التدقيق الإداري.
                </p>
              </div>
            </div>

            <div data-scroll-lock-allow className="modal-scroll py-4">
              <div className="grid grid-cols-3 gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-center dark:border-slate-700/80 dark:bg-slate-900/60">
                <div>
                  <div className="font-heading text-lg font-black text-slate-900 dark:text-white">
                    {stats.total_events}
                  </div>
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">الأحداث</div>
                </div>
                <div>
                  <div className="font-heading text-lg font-black text-slate-900 dark:text-white">
                    {alerts.length}
                  </div>
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">التنبيهات</div>
                </div>
                <div>
                  <div className="font-heading text-lg font-black text-slate-900 dark:text-white">
                    {bans.length}
                  </div>
                  <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">سجل الحظر</div>
                </div>
              </div>

              <div className="mt-4 space-y-2">
                <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-slate-200 p-3 transition hover:border-[#0080FF] dark:border-slate-700 dark:hover:border-sky-400">
                  <input
                    type="radio"
                    name="soc-clear-scope"
                    checked={clearScope === 'events_and_alerts'}
                    onChange={() => setClearScope('events_and_alerts')}
                    className="mt-1 accent-[#0080FF]"
                  />
                  <div>
                    <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                      مسح الأحداث والتنبيهات فقط (موصى به)
                    </div>
                    <div className="mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      يمسح السجل والتنبيهات بالكامل مع الإبقاء على الحظر النشط وقواعد الكشف.
                    </div>
                  </div>
                </label>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-2xl border border-rose-200/80 bg-rose-50/40 p-3 transition hover:border-rose-400 dark:border-rose-900/50 dark:bg-rose-950/20">
                  <input
                    type="radio"
                    name="soc-clear-scope"
                    checked={clearScope === 'all'}
                    onChange={() => setClearScope('all')}
                    className="mt-1 accent-rose-600"
                  />
                  <div>
                    <div className="text-xs font-extrabold text-rose-800 dark:text-rose-200">
                      مسح شامل (الأحداث + التنبيهات + سجل الحظر)
                    </div>
                    <div className="mt-0.5 text-[11px] font-semibold text-rose-700/80 dark:text-rose-300/80">
                      يمسح كل بيانات SOC بما فيها الحظر النشط مع الإبقاء على قواعد الكشف فقط.
                    </div>
                  </div>
                </label>
              </div>

              {clearError && (
                <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                  {clearError}
                </div>
              )}
            </div>

            <div className="modal-actions flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={clearingSoc}
                onClick={() => setClearModalOpen(false)}
                className="touch-target cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-extrabold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={clearingSoc}
                onClick={() => void handleConfirmClearSoc()}
                className="touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white transition hover:bg-rose-700 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{clearingSoc ? 'جاري المسح...' : 'تأكيد المسح النهائي'}</span>
              </button>
            </div>
          </div>
        </ModalLayer>
      )}
    </div>
  );
};
