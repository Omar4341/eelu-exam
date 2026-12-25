import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
} from 'lucide-react';
import { EtqanMascotLogo } from '../components/BassthalkArt';
import { authService, MIN_PASSWORD_LENGTH } from '../services/authService';

/**
 * Scanner-Safe Password Reset Page:
 * - Reads `token_hash` from query string into React state and clears URL immediately.
 * - NEVER auto-consumes the token on page load, so email link scanners cannot invalidate it.
 * - Also supports manual 6-digit recovery code entry.
 */
export const ResetPasswordPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [tokenHash, setTokenHash] = useState<string>('');
  const [mode, setMode] = useState<'token_hash' | 'otp_code'>('otp_code');
  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    const hashParam = searchParams.get('token_hash')?.trim() ?? '';
    const typeParam = searchParams.get('type')?.trim() ?? '';
    if (hashParam && (!typeParam || typeParam === 'recovery')) {
      setTokenHash(hashParam);
      setMode('token_hash');
      // Remove token_hash from the visible URL bar so it isn't leaked via Referer
      window.history.replaceState({}, document.title, '/reset-password');
    }
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError(`كلمة السر الجديدة يجب أن تكون ${MIN_PASSWORD_LENGTH} أحرف على الأقل.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('كلمتا السر غير متطابقتين.');
      return;
    }

    setSubmitting(true);
    const res =
      mode === 'token_hash'
        ? await authService.completePasswordReset({
            mode: 'token_hash',
            tokenHash,
            newPassword,
          })
        : await authService.completePasswordReset({
            mode: 'otp_code',
            email,
            otpCode,
            newPassword,
          });
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error ?? 'تعذر إعادة تعيين كلمة السر.');
      return;
    }

    setSuccessMsg(res.message ?? 'تم تغيير كلمة السر بنجاح.');
    setTimeout(() => navigate('/login', { replace: true }), 2200);
  };

  return (
    <div dir="rtl" className="flex min-h-screen items-center justify-center bg-[#F3F6FA] px-4 py-10 dark:bg-[#0B111E]">
      <div className="app-card w-full max-w-md space-y-5 rounded-3xl p-6 sm:p-8">
        <div className="flex flex-col items-center text-center">
          <EtqanMascotLogo theme="on-light" size="md" />
          <h1 className="mt-4 font-heading text-2xl font-black text-slate-900 dark:text-white">
            تعيين كلمة سر جديدة
          </h1>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {mode === 'token_hash'
              ? 'رابط إعادة التعيين جاهز للتأكيد. أدخل كلمة السر الجديدة واضغط تأكيد (صالح لمرة واحدة).'
              : 'أدخل بريدك الإلكتروني والرمز المكوّن من 6 أرقام المرسل إليك، ثم اختر كلمة سر جديدة.'}
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg ? (
          <div className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center dark:border-emerald-800/60 dark:bg-emerald-950/40">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600 dark:text-emerald-400" />
            <p className="text-sm font-extrabold text-emerald-800 dark:text-emerald-200">
              {successMsg}
            </p>
            <Link
              to="/login"
              className="touch-target inline-flex items-center justify-center rounded-xl bg-[#0080FF] px-5 py-2.5 text-xs font-extrabold text-white"
            >
              الانتقال لتسجيل الدخول
            </Link>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
            {mode === 'otp_code' && (
              <>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="البريد الإلكتروني المسجّل"
                    className="touch-target w-full rounded-xl border border-slate-200 bg-white py-3 pr-10 pl-3.5 text-sm font-medium text-slate-900 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    dir="ltr"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\s+/g, ''))}
                    placeholder="رمز التحقق المرسل على الإيميل"
                    className="touch-target w-full rounded-xl border border-slate-200 bg-white py-3 pr-10 pl-3.5 text-center font-mono text-sm font-bold text-slate-900 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              </>
            )}

            <div className="relative">
              <Lock className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type={showPass ? 'text' : 'password'}
                required
                minLength={MIN_PASSWORD_LENGTH}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="كلمة السر الجديدة (8 أحرف على الأقل)"
                className="touch-target w-full rounded-xl border border-slate-200 bg-white py-3 pr-10 pl-10 text-sm font-medium text-slate-900 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                aria-label="إظهار أو إخفاء كلمة السر"
                className="absolute top-1/2 left-3 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            <div className="relative">
              <Lock className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type={showPass ? 'text' : 'password'}
                required
                minLength={MIN_PASSWORD_LENGTH}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="تأكيد كلمة السر الجديدة"
                className="touch-target w-full rounded-xl border border-slate-200 bg-white py-3 pr-10 pl-3.5 text-sm font-medium text-slate-900 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="touch-target w-full cursor-pointer rounded-xl bg-[#0861C5] py-3 font-heading text-sm font-extrabold text-white transition hover:bg-[#0080FF] disabled:opacity-50"
            >
              {submitting ? 'جاري التحديث...' : 'تأكيد وتعيين كلمة السر الجديدة'}
            </button>

            {mode === 'token_hash' && (
              <button
                type="button"
                onClick={() => setMode('otp_code')}
                className="w-full cursor-pointer text-center text-xs font-bold text-slate-500 hover:text-[#0080FF]"
              >
                استخدام الرمز المكوّن من 6 أرقام بدلاً من الرابط
              </button>
            )}
          </form>
        )}

        <div className="border-t border-slate-100 pt-4 text-center dark:border-slate-800">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0080FF] hover:underline"
          >
            <ArrowRight className="h-3.5 w-3.5" />
            <span>العودة لتسجيل الدخول</span>
          </Link>
        </div>
      </div>
    </div>
  );
};
