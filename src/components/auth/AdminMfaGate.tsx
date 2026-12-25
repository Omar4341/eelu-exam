import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { isSupabaseConfigured } from '../../lib/supabase';
import { authService, type MfaStatus, type TotpEnrollmentData } from '../../services/authService';

interface AdminMfaGateProps {
  children: React.ReactNode;
}

/**
 * Enforces TOTP MFA (aal2) before rendering Admin UI when Supabase Auth is active.
 * Note: Server RLS (`is_verified_admin()`) and Worker endpoints also enforce `aal2` independently.
 */
export const AdminMfaGate: React.FC<AdminMfaGateProps> = ({ children }) => {
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [selectedFactorId, setSelectedFactorId] = useState<string>('');
  const [enrollment, setEnrollment] = useState<TotpEnrollmentData | null>(null);
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshStatus = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const next = await authService.getMfaStatus();
    setStatus(next);
    if (next.verifiedTotpFactors.length > 0) {
      setSelectedFactorId((prev) =>
        next.verifiedTotpFactors.some((f) => f.id === prev) ? prev : next.verifiedTotpFactors[0].id
      );
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  if (!isSupabaseConfigured) {
    return <>{children}</>;
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center text-sm font-bold text-slate-500 dark:text-slate-400">
        جاري التحقق من حالة التحقق بخطوتين (MFA) للأدمن...
      </div>
    );
  }

  if (status?.currentLevel === 'aal2') {
    return <>{children}</>;
  }

  const verifiedFactors = status?.verifiedTotpFactors ?? [];
  const existingFactor =
    verifiedFactors.find((f) => f.id === selectedFactorId) ?? verifiedFactors[0] ?? null;

  const handleStartEnroll = async () => {
    setError(null);
    setSubmitting(true);
    const res = await authService.enrollAdminTotp('الجهاز الأساسي');
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setEnrollment(res.data);
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const factorId = existingFactor?.id ?? enrollment?.factorId;
    if (!factorId) return;
    setError(null);
    setSubmitting(true);
    const res = await authService.verifyAdminTotp(factorId, code);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error ?? 'الرمز غير صحيح.');
      return;
    }
    setCode('');
    setEnrollment(null);
    await refreshStatus();
  };

  return (
    <div dir="rtl" className="mx-auto max-w-lg px-4 py-12 sm:px-6">
      <div className="app-card space-y-5 rounded-3xl p-6 sm:p-8">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-heading text-xl font-black text-slate-900 dark:text-white">
              التحقق بخطوتين (MFA) مطلوب للأدمن
            </h1>
            <p className="mt-0.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
              لأمان المنصة، صلاحيات الأدمن مقفولة على السيرفر حتى تأكيد رمز تطبيق المصادقة (AAL2).
            </p>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {existingFactor ? (
          <form onSubmit={(e) => void handleVerify(e)} className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs leading-relaxed text-slate-700 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-200">
              افتح تطبيق المصادقة (Google Authenticator أو Authy) وأدخل الرمز المكوّن من 6 أرقام لتأكيد جلستك كأدمن:
            </div>

            {verifiedFactors.length > 1 && (
              <div className="space-y-1.5">
                <span className="block text-xs font-extrabold text-slate-600 dark:text-slate-300">
                  اختر جهاز / عامل المصادقة:
                </span>
                <div className="flex flex-wrap gap-2">
                  {verifiedFactors.map((f, idx) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setSelectedFactorId(f.id)}
                      className={`cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-extrabold transition ${
                        existingFactor.id === f.id
                          ? 'border-[#0080FF] bg-[#0080FF] text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      {f.friendlyName || `عامل المصادقة #${idx + 1}`}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div>
              <label className="mb-1.5 block text-xs font-extrabold text-slate-700 dark:text-slate-300">
                رمز التحقق (6 أرقام)
              </label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                dir="ltr"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                className="touch-target w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-center font-mono text-lg font-black tracking-[0.35em] text-slate-900 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <button
              type="submit"
              disabled={submitting || code.length !== 6}
              className="touch-target inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0080FF] px-5 py-3 font-heading text-sm font-extrabold text-white transition hover:bg-[#0861C5] disabled:opacity-50"
            >
              <Lock className="h-4 w-4" />
              <span>{submitting ? 'جاري التحقق...' : 'تأكيد الدخول للوحة الأدمن'}</span>
            </button>
          </form>
        ) : enrollment ? (
          <form onSubmit={(e) => void handleVerify(e)} className="space-y-4">
            <div className="space-y-3 rounded-2xl border border-blue-200/80 bg-blue-50/70 p-4 text-center dark:border-sky-500/25 dark:bg-sky-950/30">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                امسح رمز QR التالي بتطبيق Google Authenticator أو أدخل المفتاح يدوياً:
              </p>
              <div className="mx-auto inline-block rounded-2xl bg-white p-3 shadow-xs">
                <img src={enrollment.qrCode} alt="رمز QR للتحقق بخطوتين" className="h-44 w-44" />
              </div>
              <div
                dir="ltr"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-bold break-all text-slate-700 select-all dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                {enrollment.secret}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-extrabold text-slate-700 dark:text-slate-300">
                أدخل الرمز الظاهر في التطبيق لإتمام التفعيل
              </label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                dir="ltr"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                className="touch-target w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-center font-mono text-lg font-black tracking-[0.35em] text-slate-900 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || code.length !== 6}
              className="touch-target inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 font-heading text-sm font-extrabold text-white transition hover:bg-emerald-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{submitting ? 'جاري التفعيل...' : 'تفعيل MFA وفتح لوحة الأدمن'}</span>
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              لم تقم بعد بربط تطبيق مصادقة (TOTP) على حساب الأدمن الخاص بك. التفعيل يستغرق أقل من دقيقة ويحمي حسابات الطلاب والاختبارات.
            </p>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleStartEnroll()}
              className="touch-target inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0080FF] px-5 py-3 font-heading text-sm font-extrabold text-white transition hover:bg-[#0861C5] disabled:opacity-50"
            >
              <KeyRound className="h-4 w-4" />
              <span>{submitting ? 'جاري التجهيز...' : 'إعداد التحقق بخطوتين الآن'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
