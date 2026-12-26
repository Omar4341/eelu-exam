import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Lock,
  Mail,
  User,
} from 'lucide-react';
import { TurnstileWidget } from '../components/auth/TurnstileWidget';
import { EtqanMascotLogo, LoginKeyholeArt } from '../components/BassthalkArt';
import { useApp } from '../context/AppContext';
import { ACADEMIC_YEARS } from '../data/academicYears';
import { isSupabaseConfigured, turnstileSiteKey } from '../lib/supabase';
import { authService, MIN_PASSWORD_LENGTH } from '../services/authService';

export const LoginPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { currentUser, darkMode, signInWithEmail, updateAcademicYear, updateMyDisplayName } = useApp();

  const isRegisterRoute = location.pathname === '/register';
  const [view, setView] = useState<'login' | 'register' | 'forgot'>(
    isRegisterRoute ? 'register' : 'login'
  );
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [onboardingName, setOnboardingName] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [selectedYear, setSelectedYear] = useState<number>(2);
  const [savingOnboardingYear, setSavingOnboardingYear] = useState(false);
  const [onboardingError, setOnboardingError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Already signed in with an academic year: go straight to dashboard
  if (currentUser && currentUser.academicYearId) {
    return <Navigate to="/" replace />;
  }

  // First-time onboarding: confirm/edit display name & pick academic year
  if (currentUser && !currentUser.academicYearId) {
    const draftName = onboardingName ?? currentUser.fullName;
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F3F6FA] px-4 py-10 dark:bg-[#0B111E]">
        <div className="app-card w-full max-w-lg rounded-3xl p-8 text-center">
          <div className="mx-auto mb-4 flex justify-center">
            <EtqanMascotLogo theme="on-light" size="lg" />
          </div>
          <h1 className="font-heading text-2xl font-black">أهلاً بك يا {draftName.trim() || currentUser.fullName}!</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            تأكد من اسمك الظاهر على المنصة، ثم اختر فرقتك الدراسية لتظهر لك موادك واختباراتك مباشرة.
          </p>

          <div className="mt-5 text-right">
            <label
              htmlFor="onboarding-display-name"
              className="mb-1.5 block text-xs font-extrabold text-slate-600 dark:text-slate-300"
            >
              الاسم الظاهر على المنصة (يمكنك تغييره الآن أو لاحقاً من حسابي)
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[#0080FF] dark:text-sky-400" />
              <input
                id="onboarding-display-name"
                type="text"
                maxLength={80}
                value={draftName}
                onChange={(e) => setOnboardingName(e.target.value)}
                placeholder="اكتب اسمك كما تحب أن يظهر على المنصة"
                className="touch-target w-full rounded-2xl border border-slate-200 bg-white py-3 pr-10 pl-4 text-sm font-bold text-slate-900 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
          </div>

          {onboardingError && (
            <div className="mt-4 flex items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{onboardingError}</span>
            </div>
          )}
          <div className="mt-6 grid grid-cols-2 gap-3">
            {ACADEMIC_YEARS.map((y) => (
              <button
                key={y.id}
                type="button"
                disabled={savingOnboardingYear}
                onClick={async () => {
                  setOnboardingError(null);
                  const cleanedName = draftName.trim();
                  if (cleanedName.length < 2) {
                    setOnboardingError('يرجى كتابة اسم صالح (حرفين على الأقل).');
                    return;
                  }
                  setSavingOnboardingYear(true);
                  if (cleanedName !== currentUser.fullName) {
                    const nameRes = await updateMyDisplayName(cleanedName);
                    if (!nameRes.ok) {
                      setSavingOnboardingYear(false);
                      setOnboardingError(nameRes.error ?? 'تعذر حفظ الاسم.');
                      return;
                    }
                  }
                  const res = await updateAcademicYear(currentUser.userId, y.id);
                  setSavingOnboardingYear(false);
                  if (!res.ok) {
                    setOnboardingError(res.error ?? 'تعذر حفظ الفرقة الدراسية. حاول مرة أخرى.');
                    return;
                  }
                  navigate('/');
                }}
                className="touch-target cursor-pointer rounded-2xl border-2 border-slate-200 bg-white px-4 py-4 font-heading text-base font-extrabold text-slate-800 transition hover:border-[#0080FF] hover:bg-blue-50 hover:text-[#0080FF] disabled:cursor-not-allowed disabled:opacity-55 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {savingOnboardingYear ? 'جاري الحفظ...' : y.nameAr}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const switchView = (next: 'login' | 'register' | 'forgot') => {
    setView(next);
    setErrorMsg(null);
    setInfoMsg(null);
    setTurnstileReset((n) => n + 1);
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!isSupabaseConfigured) {
      setErrorMsg('تسجيل الدخول بحساب Google غير مفعّل بعد في هذه البيئة.');
      return;
    }
    setSubmitting(true);
    const res = await authService.signInWithGoogle();
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'تعذر بدء تسجيل الدخول بحساب Google.');
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (turnstileSiteKey && !turnstileToken) {
      setErrorMsg('يرجى إتمام التحقق الأمني أولاً.');
      return;
    }
    setSubmitting(true);
    const res = await authService.requestPasswordReset(email, turnstileToken || undefined);
    setSubmitting(false);
    setTurnstileReset((n) => n + 1);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'تعذر معالجة الطلب حالياً.');
      return;
    }
    // Always shows the exact same neutral Arabic message whether the email exists or not
    setInfoMsg(res.message ?? '');
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (!email.trim()) return;

    if (!isSupabaseConfigured) {
      if (!import.meta.env.DEV) {
        setErrorMsg('خدمة المصادقة غير مهيأة حالياً.');
        return;
      }
      signInWithEmail(email, fullName, view === 'register' ? selectedYear : undefined);
      navigate('/');
      return;
    }

    if (turnstileSiteKey && !turnstileToken) {
      setErrorMsg('يرجى إتمام التحقق الأمني أولاً.');
      return;
    }

    setSubmitting(true);
    if (view === 'register') {
      const res = await authService.signUpWithPassword({
        email,
        password,
        fullName,
        academicYearId: selectedYear,
        captchaToken: turnstileToken || undefined,
      });
      setSubmitting(false);
      setTurnstileReset((n) => n + 1);
      if (!res.ok) {
        setErrorMsg(res.error ?? 'تعذر إنشاء الحساب.');
        return;
      }
      setInfoMsg(res.message ?? 'تم إنشاء حسابك بنجاح.');
      return;
    }

    const res = await authService.signInWithPassword(email, password, turnstileToken || undefined);
    setSubmitting(false);
    setTurnstileReset((n) => n + 1);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'البريد الإلكتروني أو كلمة السر غير صحيحة.');
      return;
    }
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-white p-3 sm:p-6 dark:bg-[#0B111E]">
      <div className="mx-auto grid min-h-[calc(100vh-3rem)] max-w-7xl grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Right Column (in RTL): Form Card */}
        <div className="relative flex flex-col items-center justify-center rounded-3xl bg-[#F2F4F7] px-6 py-12 sm:px-12 lg:col-span-6 dark:bg-[#131C2E]">
          <Link
            to="/welcome"
            className="touch-target absolute top-5 left-5 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-extrabold text-slate-800 shadow-sm transition hover:bg-slate-50 dark:bg-slate-800 dark:text-white"
          >
            <span>الرجوع للرئيسية</span>
            <ArrowLeft className="h-3.5 w-3.5" />
          </Link>

          <div className="w-full max-w-md">
            <div className="flex flex-col items-center text-center">
              <EtqanMascotLogo theme="on-light" size="lg" />
              <h1 className="mt-6 font-heading text-2xl font-black text-slate-900 sm:text-3xl dark:text-white">
                {view === 'forgot'
                  ? 'استعادة كلمة السر'
                  : view === 'register'
                    ? 'أنشئ حسابك الدراسي الآن'
                    : 'أهلاً بك في منصة إتقان'}
              </h1>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                {view === 'forgot'
                  ? 'أدخل بريدك الإلكتروني وسنرسل لك رابطاً ورمزاً صالحين لمرة واحدة لإعادة تعيين كلمة السر.'
                  : view === 'register'
                    ? 'سجّل بحساب Google أو بريدك الإلكتروني واختر فرقتك الدراسية للوصول لكل المواد والامتحانات.'
                    : 'دخول Google هو الطريقة الأسرع والأكثر أماناً، أو استخدم البريد الإلكتروني وكلمة السر.'}
              </p>
            </div>

            {errorMsg && (
              <div className="mt-5 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {infoMsg && (
              <div className="mt-5 flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs leading-relaxed font-bold text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>{infoMsg}</span>
              </div>
            )}

            {view === 'forgot' ? (
              <form onSubmit={(e) => void handleForgotSubmit(e)} className="mt-6 space-y-3.5">
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 right-4 h-4 w-4 -translate-y-1/2 text-[#06B6D4]" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="البريد الإلكتروني المسجّل"
                    className="touch-target w-full rounded-2xl border border-slate-200 bg-white py-3.5 pr-11 pl-4 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>

                <TurnstileWidget
                  darkMode={darkMode}
                  onToken={setTurnstileToken}
                  resetSignal={turnstileReset}
                />

                <button
                  type="submit"
                  disabled={submitting}
                  className="touch-target w-full cursor-pointer rounded-2xl bg-[#0861C5] py-3.5 font-heading text-base font-extrabold text-white shadow-md shadow-blue-600/20 transition hover:bg-[#0080FF] disabled:opacity-50"
                >
                  {submitting ? 'جاري الإرسال...' : 'إرسال رابط إعادة تعيين كلمة السر'}
                </button>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => switchView('login')}
                    className="cursor-pointer text-[#0080FF] hover:underline"
                  >
                    العودة لتسجيل الدخول
                  </button>
                  <Link
                    to="/reset-password"
                    className="inline-flex items-center gap-1 text-slate-600 hover:text-[#0080FF] dark:text-slate-300"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>لدي رمز تحقق بالفعل</span>
                  </Link>
                </div>
              </form>
            ) : (
              <>
                {/* MAIN PRIMARY OPTION: Google Sign-In */}
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleGoogleLogin()}
                  className="touch-target mt-7 flex w-full cursor-pointer items-center justify-center gap-3 rounded-2xl bg-[#0861C5] py-3.5 font-heading text-base font-extrabold text-white shadow-md shadow-blue-600/25 transition hover:bg-[#0080FF] disabled:opacity-55"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white text-xs font-black text-[#0861C5]">
                    G
                  </span>
                  <span>المتابعة بحساب Google (الطريقة الرئيسية)</span>
                </button>

                <div className="my-5 flex items-center gap-3">
                  <div className="h-px flex-1 bg-slate-300/80 dark:bg-slate-700" />
                  <span className="text-xs font-bold text-slate-400">
                    أو بالبريد الإلكتروني وكلمة السر
                  </span>
                  <div className="h-px flex-1 bg-slate-300/80 dark:bg-slate-700" />
                </div>

                <form onSubmit={(e) => void handleAuthSubmit(e)} className="space-y-3.5">
                  {view === 'register' && (
                    <>
                      <div className="relative">
                        <User className="pointer-events-none absolute top-1/2 right-4 h-4 w-4 -translate-y-1/2 text-[#06B6D4]" />
                        <input
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="الاسم الثلاثي"
                          className="touch-target w-full rounded-2xl border border-slate-200 bg-white py-3.5 pr-11 pl-4 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        />
                      </div>

                      <div className="relative">
                        <GraduationCap className="pointer-events-none absolute top-1/2 right-4 h-4 w-4 -translate-y-1/2 text-[#06B6D4]" />
                        <select
                          value={selectedYear}
                          onChange={(e) => setSelectedYear(Number(e.target.value))}
                          className="touch-target w-full rounded-2xl border border-slate-200 bg-white py-3.5 pr-11 pl-4 text-sm font-bold text-slate-800 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                        >
                          {ACADEMIC_YEARS.map((y) => (
                            <option key={y.id} value={y.id}>
                              {y.nameAr}
                            </option>
                          ))}
                        </select>
                      </div>
                    </>
                  )}

                  <div className="relative">
                    <Mail className="pointer-events-none absolute top-1/2 right-4 h-4 w-4 -translate-y-1/2 text-[#06B6D4]" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="البريد الإلكتروني الجامعي أو الشخصي"
                      className="touch-target w-full rounded-2xl border border-slate-200 bg-white py-3.5 pr-11 pl-4 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 right-4 h-4 w-4 -translate-y-1/2 text-[#06B6D4]" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={view === 'register' ? MIN_PASSWORD_LENGTH : 1}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        view === 'register' ? 'كلمة السر (8 أحرف على الأقل)' : 'كلمة السر'
                      }
                      className="touch-target w-full rounded-2xl border border-slate-200 bg-white py-3.5 pr-11 pl-11 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label="إظهار أو إخفاء كلمة السر"
                      className="absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>

                  {view === 'login' && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => switchView('forgot')}
                        className="cursor-pointer text-xs font-extrabold text-[#0080FF] hover:underline dark:text-sky-400"
                      >
                        نسيت كلمة السر؟
                      </button>
                    </div>
                  )}

                  <TurnstileWidget
                    darkMode={darkMode}
                    onToken={setTurnstileToken}
                    resetSignal={turnstileReset}
                  />

                  <button
                    type="submit"
                    disabled={submitting}
                    className="touch-target w-full cursor-pointer rounded-2xl border border-slate-300 bg-white py-3 font-heading text-sm font-extrabold text-slate-800 shadow-xs transition hover:border-[#0080FF] hover:text-[#0080FF] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:border-sky-400 dark:hover:text-sky-300"
                  >
                    {submitting
                      ? 'جاري المعالجة...'
                      : view === 'register'
                        ? 'إنشاء الحساب بالبريد الإلكتروني'
                        : 'تسجيل الدخول بالبريد الإلكتروني'}
                  </button>
                </form>

                <div className="mt-4 text-center text-xs font-semibold text-slate-500">
                  {view === 'register' ? (
                    <>
                      لديك حساب بالفعل؟{' '}
                      <button
                        type="button"
                        onClick={() => switchView('login')}
                        className="cursor-pointer font-extrabold text-[#06B6D4] hover:underline"
                      >
                        سجّل دخولك الآن
                      </button>
                    </>
                  ) : (
                    <>
                      لا يوجد لديك حساب؟{' '}
                      <button
                        type="button"
                        onClick={() => switchView('register')}
                        className="cursor-pointer font-extrabold text-[#06B6D4] hover:underline"
                      >
                        أنشئ حسابك الآن!
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Left Column (in RTL): Electric Blue Keyhole Portal Illustration Card */}
        <div className="relative hidden flex-col items-center justify-between overflow-hidden rounded-3xl bg-[#0080FF] p-10 text-white lg:col-span-6 lg:flex">
          <div className="flex w-full flex-1 items-center justify-center">
            <LoginKeyholeArt />
          </div>

          <div className="w-full max-w-md space-y-3 text-right">
            <EtqanMascotLogo theme="on-blue" size="lg" />
            <p className="text-base leading-relaxed font-medium text-blue-50">
              منصة متكاملة بتساعدك تذاكر صح، تحل امتحاناتك الجامعية بثقة، وتوصل لأعلى درجاتك بكل
              سهولة وراحة.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
