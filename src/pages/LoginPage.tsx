import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, GraduationCap, Lock, Mail, ShieldCheck, User, UserCheck } from 'lucide-react';
import { EeluMascotLogo, LoginKeyholeArt } from '../components/BassthalkArt';
import { useApp } from '../context/AppContext';
import { ACADEMIC_YEARS } from '../data/seedData';

export const LoginPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { currentUser, signInAsDemo, signInWithEmail, updateAcademicYear } = useApp();

  const isRegisterRoute = location.pathname === '/register';
  const [isRegister, setIsRegister] = useState(isRegisterRoute);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [selectedYear, setSelectedYear] = useState<number>(2);
  const [showPassword, setShowPassword] = useState(false);

  // First-time onboarding: pick academic year if user signed in without one
  if (currentUser && !currentUser.academicYearId) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F3F6FA] px-4 py-10 dark:bg-[#0B111E]">
        <div className="app-card w-full max-w-lg rounded-3xl p-8 text-center">
          <div className="mx-auto mb-4 flex justify-center">
            <EeluMascotLogo theme="on-light" size="lg" />
          </div>
          <h1 className="font-heading text-2xl font-black">أهلاً بك يا {currentUser.fullName}!</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            اختر فرقتك الدراسية لتظهر لك موادك واختباراتك مباشرة. يتم تثبيت الفرقة بعد اختيارها ويمكن طلب تعديلها عبر الدعم عند الحاجة.
          </p>
          <div className="mt-6 grid grid-cols-2 gap-3">
            {ACADEMIC_YEARS.map((y) => (
              <button
                key={y.id}
                type="button"
                onClick={() => {
                  updateAcademicYear(currentUser.userId, y.id);
                  navigate('/');
                }}
                className="touch-target rounded-2xl border-2 border-slate-200 bg-white px-4 py-4 font-heading text-base font-extrabold text-slate-800 transition hover:border-[#0080FF] hover:bg-blue-50 hover:text-[#0080FF] dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {y.nameAr}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    signInWithEmail(email, fullName, isRegister ? selectedYear : undefined);
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-white p-3 sm:p-6 dark:bg-[#0B111E]">
      <div className="mx-auto grid min-h-[calc(100vh-3rem)] max-w-7xl grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Right Column (in RTL): Form Card (#F2F4F7 like Bassthalk /login) */}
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
              <EeluMascotLogo theme="on-light" size="lg" />
              <h1 className="mt-6 font-heading text-2xl font-black text-slate-900 sm:text-3xl dark:text-white">
                {isRegister ? 'أنشئ حسابك الدراسي الآن' : 'أهلاً تاني! جاهز للمذاكرة؟'}
              </h1>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                {isRegister
                  ? 'سجّل بياناتك واختر فرقتك الدراسية للوصول الفوري لكل المواد والامتحانات.'
                  : 'ادخل على حسابك بالبريد الجامعي أو باستخدام حساب Google.'}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-7 space-y-3.5">
              {isRegister && (
                <>
                  <div className="relative">
                    <User className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#06B6D4]" />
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
                    <GraduationCap className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#06B6D4]" />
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
                <Mail className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#06B6D4]" />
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
                <Lock className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#06B6D4]" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="كلمة السر"
                  className="touch-target w-full rounded-2xl border border-slate-200 bg-white py-3.5 pr-11 pl-11 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#0080FF] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label="إظهار أو إخفاء كلمة السر"
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>

              <button
                type="submit"
                className="touch-target w-full rounded-2xl bg-[#0861C5] py-3.5 font-heading text-base font-extrabold text-white shadow-md shadow-blue-600/20 transition hover:bg-[#0080FF]"
              >
                {isRegister ? 'إنشاء الحساب والدخول' : 'تسجيل الدخول'}
              </button>
            </form>

            {/* Google OAuth Button */}
            <button
              type="button"
              onClick={() => {
                signInAsDemo('stu-ahmed-1');
                navigate('/');
              }}
              className="touch-target mt-3 flex w-full items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-white py-3 text-sm font-bold text-slate-800 shadow-xs transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0080FF] text-xs font-black text-white">
                G
              </span>
              المتابعة السريعة بحساب Google
            </button>

            <div className="mt-4 text-center text-xs font-semibold text-slate-500">
              {isRegister ? (
                <>
                  لديك حساب بالفعل؟{' '}
                  <button
                    type="button"
                    onClick={() => setIsRegister(false)}
                    className="font-extrabold text-[#06B6D4] hover:underline"
                  >
                    سجّل دخولك الآن
                  </button>
                </>
              ) : (
                <>
                  لا يوجد لديك حساب؟{' '}
                  <button
                    type="button"
                    onClick={() => setIsRegister(true)}
                    className="font-extrabold text-[#06B6D4] hover:underline"
                  >
                    أنشئ حسابك الآن !
                  </button>
                </>
              )}
            </div>

            {/* Instant Demo Shortcuts */}
            <div className="mt-6 rounded-2xl border border-blue-200/70 bg-white/80 p-3.5 dark:border-slate-700 dark:bg-slate-900/70">
              <div className="mb-2 text-center text-[11px] font-extrabold text-slate-500">
                دخول فوري للتجربة بدون كتابة بيانات:
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    signInAsDemo('stu-ahmed-1');
                    navigate('/');
                  }}
                  className="touch-target flex items-center justify-center gap-1.5 rounded-xl bg-[#EEF6FF] px-3 py-2 text-xs font-extrabold text-[#0080FF] transition hover:bg-[#0080FF] hover:text-white dark:bg-blue-950/60 dark:text-blue-300"
                >
                  <UserCheck className="h-4 w-4" />
                  طالب (أحمد)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    signInAsDemo('admin-omar-1');
                    navigate('/admin');
                  }}
                  className="touch-target flex items-center justify-center gap-1.5 rounded-xl bg-[#ECFDF5] px-3 py-2 text-xs font-extrabold text-emerald-700 transition hover:bg-emerald-600 hover:text-white dark:bg-emerald-950/60 dark:text-emerald-300"
                >
                  <ShieldCheck className="h-4 w-4" />
                  أدمن (د. عمر)
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Left Column (in RTL): Electric Blue Keyhole Portal Illustration Card */}
        <div className="relative hidden flex-col items-center justify-between overflow-hidden rounded-3xl bg-[#0080FF] p-10 text-white lg:col-span-6 lg:flex">
          <div className="flex w-full flex-1 items-center justify-center">
            <LoginKeyholeArt />
          </div>

          <div className="w-full max-w-md space-y-3 text-right">
            <EeluMascotLogo theme="on-blue" size="lg" />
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
