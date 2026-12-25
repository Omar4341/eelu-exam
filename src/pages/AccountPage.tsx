import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeftRight,
  CheckCircle2,
  Database,
  GraduationCap,
  KeyRound,
  Lock,
  RotateCcw,
  Shield,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ACADEMIC_YEARS } from '../data/seedData';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  authService,
  MIN_PASSWORD_LENGTH,
  type MfaStatus,
  type TotpEnrollmentData,
} from '../services/authService';

export const AccountPage: React.FC = () => {
  const { currentUser, updateAcademicYear, resetDemoData } = useApp();
  const navigate = useNavigate();

  // Password Change state (logged-in identity confirmation)
  const [confirmMode, setConfirmMode] = useState<'current_password' | 'email_code'>('current_password');
  const [currentPassword, setCurrentPassword] = useState('');
  const [reauthNonce, setReauthNonce] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSubmitting, setPwSubmitting] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwMessage, setPwMessage] = useState<string | null>(null);

  // Admin MFA state
  const [mfaStatus, setMfaStatus] = useState<MfaStatus | null>(null);
  const [totpEnroll, setTotpEnroll] = useState<TotpEnrollmentData | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [mfaMsg, setMfaMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured || currentUser?.role !== 'admin') return;
    void authService.getMfaStatus().then(setMfaStatus);
  }, [currentUser?.role]);

  if (!currentUser) return null;

  const isAdmin = currentUser.role === 'admin';
  const currentYear = ACADEMIC_YEARS.find((y) => y.id === currentUser.academicYearId) ?? null;
  const isYearLockedForStudent = !isAdmin && currentUser.academicYearId !== null;

  const handleRequestEmailCode = async () => {
    setPwError(null);
    setPwMessage(null);
    setPwSubmitting(true);
    const res = await authService.requestReauthenticationCode();
    setPwSubmitting(false);
    if (!res.ok) {
      setPwError(res.error ?? 'تعذر إرسال رمز التأكيد.');
      return;
    }
    setPwMessage(res.message ?? 'تم إرسال رمز التأكيد لبريدك.');
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwMessage(null);
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setPwError(`كلمة السر الجديدة يجب أن تكون ${MIN_PASSWORD_LENGTH} أحرف على الأقل.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('كلمتا السر غير متطابقتين.');
      return;
    }
    setPwSubmitting(true);
    const res = await authService.changeOwnPassword({
      email: currentUser.email,
      currentPassword: confirmMode === 'current_password' ? currentPassword : undefined,
      reauthNonce: confirmMode === 'email_code' ? reauthNonce : undefined,
      newPassword,
    });
    setPwSubmitting(false);
    if (!res.ok) {
      setPwError(res.error ?? 'تعذر تغيير كلمة السر.');
      return;
    }
    setCurrentPassword('');
    setReauthNonce('');
    setNewPassword('');
    setConfirmPassword('');
    setPwMessage(res.message ?? 'تم تغيير كلمة السر بنجاح.');
  };

  const handleStartMfaEnroll = async () => {
    setMfaError(null);
    setMfaMsg(null);
    setMfaBusy(true);
    const res = await authService.enrollAdminTotp();
    setMfaBusy(false);
    if (!res.ok) {
      setMfaError(res.error);
      return;
    }
    setTotpEnroll(res.data);
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    const factorId = totpEnroll?.factorId ?? mfaStatus?.verifiedTotpFactors[0]?.id;
    if (!factorId) return;
    setMfaError(null);
    setMfaMsg(null);
    setMfaBusy(true);
    const res = await authService.verifyAdminTotp(factorId, mfaCode);
    setMfaBusy(false);
    if (!res.ok) {
      setMfaError(res.error ?? 'الرمز غير صحيح.');
      return;
    }
    setMfaCode('');
    setTotpEnroll(null);
    setMfaMsg(res.message ?? 'تم التحقق بنجاح.');
    const next = await authService.getMfaStatus();
    setMfaStatus(next);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 pt-8 pb-10 sm:px-6">
      <div className="app-card rounded-3xl p-6 sm:p-8">
        <div className="flex items-center gap-4">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full bg-[#0B172A] ring-2 ring-[#0080FF]/45 shadow-md dark:ring-sky-400/50">
            <img
              src={isAdmin ? '/admin-mascot.png' : '/student-mascot.jpg'}
              alt={isAdmin ? 'صورة الأدمن' : 'صورة الطالب'}
              className="h-full w-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <h1 className="truncate font-heading text-2xl font-extrabold text-slate-900 dark:text-white">
              {currentUser.fullName}
            </h1>
            <p className="truncate text-sm text-slate-500 dark:text-slate-400">
              {currentUser.email}
            </p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/60">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <Shield className="h-4 w-4 text-blue-600 dark:text-sky-400" />
              الصلاحية (من جدول user_roles)
            </div>
            <div className="mt-1 font-heading text-base font-bold text-slate-900 dark:text-white">
              {isAdmin ? 'أدمن / مدرّس' : 'طالب'}
            </div>
          </div>

          <div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/60">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <Database className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              وضع الاتصال بالبيانات
            </div>
            <div className="mt-1 font-heading text-base font-bold text-slate-900 dark:text-white">
              {isSupabaseConfigured ? 'متصل بـ Supabase' : 'وضع التجربة المحلي (Local Engine)'}
            </div>
          </div>
        </div>

        {/* Academic Year Section: Locked for students once chosen, freely switchable for admins */}
        <div className="mt-6">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <label className="text-sm font-bold text-slate-900 dark:text-white">
              الفرقة الدراسية
            </label>
            {isAdmin ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-extrabold text-[#0080FF] dark:bg-sky-500/15 dark:text-sky-300">
                وضع الأدمن — قابل للتبديل للمعاينة
              </span>
            ) : isYearLockedForStudent ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-extrabold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <Lock className="h-3 w-3" />
                مثبّتة على الحساب
              </span>
            ) : null}
          </div>

          {isYearLockedForStudent && currentYear ? (
            <div className="rounded-2xl border border-slate-200/90 bg-slate-50/85 p-4 sm:p-5 dark:border-slate-700/80 dark:bg-slate-800/50">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#0080FF]/12 text-[#0080FF] dark:bg-sky-400/15 dark:text-sky-300">
                    <GraduationCap className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-heading text-base font-black text-slate-900 dark:text-white">
                        {currentYear.nameAr}
                      </span>
                      <Lock className="h-3.5 w-3.5 text-slate-400" />
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      لا يمكن تعديل الفرقة مباشرة بعد اختيارها لحماية بياناتك وموادك.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    navigate('/tickets', {
                      state: { openSupportBot: 'change_year' },
                    })
                  }
                  className="touch-target inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0080FF] px-4 py-2.5 font-heading text-xs font-extrabold text-white shadow-sm shadow-blue-600/20 transition hover:bg-[#0861C5]"
                >
                  <ArrowLeftRight className="h-4 w-4" />
                  <span>إرسال طلب تغيير الفرقة</span>
                </button>
              </div>

              <div className="mt-3.5 flex items-start gap-2 rounded-xl border border-blue-200/70 bg-blue-50/70 px-3 py-2 text-[11px] font-semibold text-slate-700 dark:border-sky-500/20 dark:bg-sky-950/30 dark:text-slate-300">
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0080FF] dark:text-sky-400" />
                <span>
                  {currentUser.academicYearAutoChangedAt
                    ? 'تم استخدام ميزة التصحيح التلقائي للفرقة مسبقاً — سيتم إرسال أي طلب تعديل إضافي لمراجعة أدمن المنصة.'
                    : 'اخترت فرقتك بالغلط؟ المساعد الذكي يقدر يصححها لك تلقائياً في ثوانٍ (لمرة واحدة) أو يحوّل طلبك لأدمن المنصة.'}
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {!isAdmin && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  اختر فرقتك الدراسية بعناية — بعد الاختيار يتم تثبيتها تلقائياً على حسابك.
                </p>
              )}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {ACADEMIC_YEARS.map((y) => (
                  <button
                    key={y.id}
                    type="button"
                    onClick={() => updateAcademicYear(currentUser.userId, y.id)}
                    className={`touch-target cursor-pointer rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                      currentUser.academicYearId === y.id
                        ? 'border-[#1565C0] bg-[#1565C0] text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {y.shortLabel}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Security & Password Change (Supabase Auth built-in flow) */}
        {isSupabaseConfigured && (
          <div className="mt-8 space-y-4 border-t border-slate-100 pt-6 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4.5 w-4.5 text-[#0080FF] dark:text-sky-400" />
              <h2 className="font-heading text-base font-black text-slate-900 dark:text-white">
                تغيير كلمة السر
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              لتأكيد هويتك قبل تغيير كلمة السر، أدخل كلمة السر الحالية أو اطلب رمز تحقق لبريدك. بعد التغيير يتم تسجيل خروج جميع الأجهزة الأخرى وإرسال تنبيه لبريدك.
            </p>

            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-bold dark:border-slate-700 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setConfirmMode('current_password')}
                className={`cursor-pointer rounded-lg px-3 py-1.5 transition ${
                  confirmMode === 'current_password'
                    ? 'bg-[#0080FF] text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                بكلمة السر الحالية
              </button>
              <button
                type="button"
                onClick={() => setConfirmMode('email_code')}
                className={`cursor-pointer rounded-lg px-3 py-1.5 transition ${
                  confirmMode === 'email_code'
                    ? 'bg-[#0080FF] text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                برمز تأكيد عبر الإيميل (لحسابات Google)
              </button>
            </div>

            {pwError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{pwError}</span>
              </div>
            )}
            {pwMessage && (
              <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{pwMessage}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-3">
              {confirmMode === 'current_password' ? (
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="كلمة السر الحالية"
                  className="touch-target w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              ) : (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={reauthNonce}
                    onChange={(e) => setReauthNonce(e.target.value)}
                    placeholder="أدخل رمز التأكيد المرسل لبريدك"
                    className="touch-target flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-sm font-bold text-slate-900 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={pwSubmitting}
                    onClick={() => void handleRequestEmailCode()}
                    className="touch-target shrink-0 cursor-pointer rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-extrabold text-[#0080FF] hover:bg-[#0080FF] hover:text-white dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300"
                  >
                    إرسال رمز لبريدي
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="password"
                  required
                  minLength={MIN_PASSWORD_LENGTH}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="كلمة السر الجديدة (8 أحرف+)"
                  className="touch-target w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                <input
                  type="password"
                  required
                  minLength={MIN_PASSWORD_LENGTH}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="تأكيد كلمة السر الجديدة"
                  className="touch-target w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              <button
                type="submit"
                disabled={pwSubmitting}
                className="touch-target inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#0080FF] px-5 py-2.5 text-xs font-extrabold text-white transition hover:bg-[#0861C5] disabled:opacity-50"
              >
                <Lock className="h-4 w-4" />
                <span>{pwSubmitting ? 'جاري التحديث...' : 'حفظ كلمة السر الجديدة'}</span>
              </button>
            </form>
          </div>
        )}

        {/* Admin MFA (TOTP) Management Card */}
        {isSupabaseConfigured && isAdmin && (
          <div className="mt-8 space-y-3.5 border-t border-slate-100 pt-6 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4.5 w-4.5 text-amber-600 dark:text-amber-400" />
                <h2 className="font-heading text-base font-black text-slate-900 dark:text-white">
                  التحقق بخطوتين (MFA) لحساب الأدمن
                </h2>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-[11px] font-extrabold ${
                  mfaStatus?.currentLevel === 'aal2'
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                {mfaStatus?.currentLevel === 'aal2' ? 'مفعّل وموثّق (AAL2)' : 'مطلوب التفعيل / التأكيد'}
              </span>
            </div>

            {mfaError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                {mfaError}
              </div>
            )}
            {mfaMsg && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                {mfaMsg}
              </div>
            )}

            {mfaStatus?.currentLevel !== 'aal2' && (
              totpEnroll ? (
                <form onSubmit={(e) => void handleVerifyMfa(e)} className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/40">
                  <div className="text-center">
                    <img src={totpEnroll.qrCode} alt="QR Code" className="mx-auto h-40 w-40 rounded-xl bg-white p-2" />
                    <div dir="ltr" className="mt-2 font-mono text-xs font-bold break-all text-slate-600 select-all dark:text-slate-300">
                      {totpEnroll.secret}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      dir="ltr"
                      value={mfaCode}
                      onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      className="touch-target flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-center font-mono text-base font-black dark:border-slate-700 dark:bg-slate-900"
                    />
                    <button
                      type="submit"
                      disabled={mfaBusy || mfaCode.length !== 6}
                      className="touch-target cursor-pointer rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white disabled:opacity-50"
                    >
                      تأكيد التفعيل
                    </button>
                  </div>
                </form>
              ) : mfaStatus?.verifiedTotpFactors.length ? (
                <form onSubmit={(e) => void handleVerifyMfa(e)} className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    dir="ltr"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="أدخل رمز المصادقة (6 أرقام)"
                    className="touch-target flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-center font-mono text-sm font-black dark:border-slate-700 dark:bg-slate-900"
                  />
                  <button
                    type="submit"
                    disabled={mfaBusy || mfaCode.length !== 6}
                    className="touch-target cursor-pointer rounded-xl bg-[#0080FF] px-4 py-2 text-xs font-extrabold text-white disabled:opacity-50"
                  >
                    ترقية الجلسة (AAL2)
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  disabled={mfaBusy}
                  onClick={() => void handleStartMfaEnroll()}
                  className="touch-target inline-flex cursor-pointer items-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>تفعيل التحقق بخطوتين (TOTP)</span>
                </button>
              )
            )}
          </div>
        )}

        {!isSupabaseConfigured && (
          <div className="mt-8 border-t border-slate-100 pt-5 dark:border-slate-800">
            <button
              type="button"
              onClick={resetDemoData}
              className="touch-target inline-flex cursor-pointer items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
            >
              <RotateCcw className="h-4 w-4" />
              إعادة ضبط البيانات التجريبية
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
