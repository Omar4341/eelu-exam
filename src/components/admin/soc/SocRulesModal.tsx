import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Save, Settings, X } from 'lucide-react';
import { SOC_SEVERITY_LABELS, type SocRule, type SocRuleKey, type SocSeverity } from '../../../types/soc';

interface SocRulesModalProps {
  open: boolean;
  rules: SocRule[];
  onClose: () => void;
  onSaveRule: (
    ruleKey: SocRuleKey,
    patch: { threshold: number; window_minutes: number; enabled: boolean; severity: SocSeverity }
  ) => Promise<void>;
}

export const SocRulesModal: React.FC<SocRulesModalProps> = ({
  open,
  rules,
  onClose,
  onSaveRule,
}) => {
  const [drafts, setDrafts] = useState<
    Record<string, { threshold: number; window_minutes: number; enabled: boolean; severity: SocSeverity }>
  >({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const initial: typeof drafts = {};
    for (const r of rules) {
      initial[r.rule_key] = {
        threshold: r.threshold,
        window_minutes: r.window_minutes,
        enabled: r.enabled,
        severity: r.severity,
      };
    }
    setDrafts(initial);
    setSavedKey(null);
  }, [open, rules]);

  useEffect(() => {
    if (!open) return;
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
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const handleSave = async (ruleKey: SocRuleKey) => {
    const draft = drafts[ruleKey];
    if (!draft) return;
    setSavingKey(ruleKey);
    await onSaveRule(ruleKey, draft);
    setSavingKey(null);
    setSavedKey(ruleKey);
    window.setTimeout(() => setSavedKey((prev) => (prev === ruleKey ? null : prev)), 2500);
  };

  return createPortal(
    <div
      dir="rtl"
      onClick={onClose}
      className="qmap-backdrop fixed inset-0 z-[75] flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="soc-rules-modal-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="ticket-modal-panel flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl sm:max-w-2xl sm:rounded-3xl dark:border-slate-700 dark:bg-[#0D1526] dark:text-slate-100"
      >
        {/* Pinned Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200/80 px-5 py-4 sm:px-6 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 text-[#0080FF] dark:bg-sky-500/15 dark:text-sky-300">
              <Settings className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="soc-rules-modal-title"
                className="font-heading text-base font-black text-slate-900 sm:text-lg dark:text-white"
              >
                إعدادات قواعد الكشف ({rules.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                تحكّم في حدود وفترات كل قاعدة — سيتم تنفيذها تلقائياً على الخادم بعد ربط Supabase
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="touch-target flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Rules List */}
        <div className="tickets-scroll flex-1 space-y-3.5 overflow-y-auto overscroll-y-contain p-5 sm:p-6">
          {rules.map((rule) => {
            const draft = drafts[rule.rule_key] ?? {
              threshold: rule.threshold,
              window_minutes: rule.window_minutes,
              enabled: rule.enabled,
              severity: rule.severity,
            };

            return (
              <div
                key={rule.id}
                className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-[#111B2E]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-heading text-sm font-black text-slate-900 dark:text-white">
                      {rule.title_ar}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {rule.description_ar}
                    </p>
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-extrabold">
                    <input
                      type="checkbox"
                      checked={draft.enabled}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [rule.rule_key]: { ...draft, enabled: e.target.checked },
                        }))
                      }
                      className="h-4 w-4 accent-[#0080FF]"
                    />
                    <span className={draft.enabled ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'}>
                      {draft.enabled ? 'مفعّلة' : 'معطّلة'}
                    </span>
                  </label>
                </div>

                <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      الحد (عدد المرات / الأجهزة)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={draft.threshold}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [rule.rule_key]: {
                            ...draft,
                            threshold: Math.max(1, Number(e.target.value) || 1),
                          },
                        }))
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-bold text-slate-900 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      النافذة الزمنية (دقيقة)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      value={draft.window_minutes}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [rule.rule_key]: {
                            ...draft,
                            window_minutes: Math.max(1, Number(e.target.value) || 1),
                          },
                        }))
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-bold text-slate-900 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      درجة الخطورة
                    </label>
                    <select
                      value={draft.severity}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [rule.rule_key]: {
                            ...draft,
                            severity: e.target.value as SocSeverity,
                          },
                        }))
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    >
                      {(['critical', 'high', 'medium', 'low'] as SocSeverity[]).map((sev) => (
                        <option key={sev} value={sev}>
                          {SOC_SEVERITY_LABELS[sev]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-3 dark:border-slate-800">
                  <span className="text-[11px] font-semibold text-slate-400">
                    {savedKey === rule.rule_key ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        تم الحفظ بنجاح
                      </span>
                    ) : (
                      `آخر تعديل: ${new Date(rule.updated_at).toLocaleDateString('ar-EG')}`
                    )}
                  </span>
                  <button
                    type="button"
                    disabled={savingKey === rule.rule_key}
                    onClick={() => void handleSave(rule.rule_key)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0080FF] px-3.5 py-1.5 text-xs font-extrabold text-white transition hover:bg-[#0861C5] disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{savingKey === rule.rule_key ? 'جاري الحفظ...' : 'حفظ القاعدة'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Pinned Footer */}
        <div className="flex shrink-0 justify-end border-t border-slate-200/80 bg-slate-50/75 px-5 py-3.5 sm:px-6 dark:border-slate-800 dark:bg-[#0B1220]">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-xl border border-slate-200 bg-white px-5 py-2 text-xs font-extrabold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
