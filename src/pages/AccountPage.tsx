import React from 'react';
import { Database, RotateCcw, Shield } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ACADEMIC_YEARS } from '../data/seedData';
import { isSupabaseConfigured } from '../lib/supabase';

export const AccountPage: React.FC = () => {
  const { currentUser, updateAcademicYear, resetDemoData } = useApp();
  if (!currentUser) return null;

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 pt-8 sm:px-6">
      <div className="app-card rounded-3xl p-6 sm:p-8">
        <div className="flex items-center gap-4">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full bg-[#0B172A] ring-2 ring-[#0080FF]/45 shadow-md dark:ring-sky-400/50">
            <img
              src={currentUser.role === 'admin' ? '/admin-mascot.png' : '/student-mascot.jpg'}
              alt={currentUser.role === 'admin' ? 'صورة الأدمن' : 'صورة الطالب'}
              className="h-full w-full object-cover"
            />
          </div>
          <div>
            <h1 className="font-heading text-2xl font-extrabold">{currentUser.fullName}</h1>
            <p className="text-sm text-slate-500">{currentUser.email}</p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/60">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <Shield className="h-4 w-4 text-blue-600" />
              الصلاحية (من جدول user_roles)
            </div>
            <div className="mt-1 font-heading text-base font-bold">
              {currentUser.role === 'admin' ? 'أدمن / مدرّس' : 'طالب'}
            </div>
          </div>

          <div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/60">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <Database className="h-4 w-4 text-emerald-600" />
              وضع الاتصال بالبيانات
            </div>
            <div className="mt-1 font-heading text-base font-bold">
              {isSupabaseConfigured ? 'متصل بـ Supabase' : 'وضع التجربة المحلي (Local Engine)'}
            </div>
          </div>
        </div>

        <div className="mt-6">
          <label className="mb-2 block text-sm font-bold">الفرقة الدراسية</label>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {ACADEMIC_YEARS.map((y) => (
              <button
                key={y.id}
                type="button"
                onClick={() => updateAcademicYear(currentUser.userId, y.id)}
                className={`touch-target rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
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

        {!isSupabaseConfigured && (
          <div className="mt-8 border-t border-slate-100 pt-5 dark:border-slate-800">
            <button
              type="button"
              onClick={resetDemoData}
              className="touch-target inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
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
