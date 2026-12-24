import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  Database,
  GraduationCap,
  Lock,
  RotateCcw,
  Shield,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ACADEMIC_YEARS } from '../data/seedData';
import { isSupabaseConfigured } from '../lib/supabase';

export const AccountPage: React.FC = () => {
  const { currentUser, updateAcademicYear, resetDemoData } = useApp();
  const navigate = useNavigate();
  if (!currentUser) return null;

  const isAdmin = currentUser.role === 'admin';
  const currentYear = ACADEMIC_YEARS.find((y) => y.id === currentUser.academicYearId) ?? null;
  const isYearLockedForStudent = !isAdmin && currentUser.academicYearId !== null;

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
