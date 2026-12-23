import React, { useState } from 'react';
import { GraduationCap, Mail, ShieldCheck, UserCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ACADEMIC_YEARS } from '../data/seedData';
import { isSupabaseConfigured } from '../lib/supabase';

export const LoginPage: React.FC = () => {
  const { currentUser, signInAsDemo, signInWithEmail, updateAcademicYear } = useApp();
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');

  // First-time onboarding: pick academic year
  if (currentUser && !currentUser.academicYearId) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4 py-10">
        <div className="app-card w-full max-w-lg rounded-3xl p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-lg shadow-blue-600/30">
            <GraduationCap className="h-7 w-7" />
          </div>
          <h1 className="font-heading text-2xl font-bold">أهلاً بك يا {currentUser.fullName}!</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            اختر فرقتك الدراسية لتظهر لك موادك واختباراتك مباشرة (يمكن للأدمن تعديلها لاحقاً).
          </p>
          <div className="mt-6 grid grid-cols-2 gap-3">
            {ACADEMIC_YEARS.map((y) => (
              <button
                key={y.id}
                type="button"
                onClick={() => updateAcademicYear(currentUser.userId, y.id)}
                className="touch-target rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4 font-heading text-base font-bold text-slate-800 transition hover:border-blue-500 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                {y.nameAr}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const handleEmailSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    signInWithEmail(email, fullName);
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="app-card w-full max-w-md rounded-3xl p-8">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1565C0] to-[#1976D2] text-white shadow-lg shadow-blue-600/30">
            <GraduationCap className="h-8 w-8" />
          </div>
          <h1 className="font-heading text-2xl font-extrabold text-slate-900 dark:text-white">
            EELU Exams
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            منصة المذاكرة والامتحانات لطلاب الجامعة
          </p>
        </div>

        {/* Google Sign-In */}
        <button
          type="button"
          onClick={() => signInAsDemo('stu-ahmed-1')}
          className="touch-target mt-6 flex w-full items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
            G
          </span>
          المتابعة باستخدام حساب Google
        </button>

        <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
          <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
          <span>أو بالبريد الإلكتروني</span>
          <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
        </div>

        <form onSubmit={handleEmailSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              الاسم الكامل (للحسابات الجديدة)
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="مثال: أحمد محمود"
              className="touch-target w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              البريد الجامعي أو الشخصي
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="student@eelu.edu.eg"
              className="touch-target w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              كلمة المرور
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="touch-target w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <button
            type="submit"
            className="touch-target flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1565C0] py-3 text-sm font-bold text-white shadow-md shadow-blue-600/25 transition hover:bg-[#0F4EA0]"
          >
            <Mail className="h-4 w-4" />
            تسجيل الدخول
          </button>
        </form>

        {!isSupabaseConfigured && (
          <div className="mt-6 rounded-2xl bg-blue-50/80 p-3.5 dark:bg-blue-950/40">
            <div className="mb-2 text-xs font-bold text-blue-800 dark:text-blue-300">
              دخول سريع للتجربة الفورية:
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => signInAsDemo('stu-ahmed-1')}
                className="touch-target flex items-center justify-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-blue-700 shadow-sm hover:bg-blue-50 dark:bg-slate-800 dark:text-blue-300"
              >
                <UserCheck className="h-4 w-4" />
                حساب طالب
              </button>
              <button
                type="button"
                onClick={() => signInAsDemo('admin-omar-1')}
                className="touch-target flex items-center justify-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-amber-700 shadow-sm hover:bg-amber-50 dark:bg-slate-800 dark:text-amber-300"
              >
                <ShieldCheck className="h-4 w-4" />
                حساب أدمن
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
