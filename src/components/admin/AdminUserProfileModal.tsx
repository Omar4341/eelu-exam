import React, { useState } from 'react';
import { ModalLayer } from '../ModalLayer';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  KeyRound,
  Lock,
  Mail,
  MessageSquareWarning,
  Save,
  Shield,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ACADEMIC_YEARS } from '../../data/academicYears';
import { authService } from '../../services/authService';
import type { UserProfile, UserRole } from '../../types/domain';

export const AdminUserProfileModal: React.FC<{
  user: UserProfile;
  onClose: () => void;
}> = ({ user, onClose }) => {
  const {
    currentUser,
    attempts,
    exams,
    tickets,
    updateUserProfile,
    terminateAttempt,
  } = useApp();

  const [fullName, setFullName] = useState(user.fullName);
  const [academicYearId, setAcademicYearId] = useState<number>(user.academicYearId ?? 0);
  const [role, setRole] = useState<UserRole>(user.role);
  const [savedNotice, setSavedNotice] = useState(false);
  const [resetSending, setResetSending] = useState(false);
  const [resetFeedback, setResetFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const userAttempts = attempts.filter((a) => a.userId === user.userId);
  const userTickets = tickets.filter((t) => t.userId === user.userId);
  const graded = userAttempts.filter((a) => a.score !== null && a.maxScore > 0);
  const avgPct =
    graded.length > 0
      ? Math.round(
          (graded.reduce((acc, a) => acc + (a.score ?? 0) / a.maxScore, 0) / graded.length) * 100
        )
      : 0;

  const isSelf = currentUser?.userId === user.userId;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateUserProfile(user.userId, {
      fullName,
      academicYearId: academicYearId > 0 ? academicYearId : null,
      role: isSelf ? user.role : role,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleSendPasswordReset = async () => {
    setResetSending(true);
    setResetFeedback(null);
    const res = await authService.adminSendPasswordReset(user.userId);
    setResetSending(false);
    setResetFeedback({
      ok: res.ok,
      text: res.ok
        ? (res.message ?? 'تم إرسال رابط إعادة تعيين كلمة السر إلى بريد المستخدم المسجّل.')
        : (res.error ?? 'تعذر إرسال رابط إعادة التعيين.'),
    });
  };

  return (
    <ModalLayer onDismiss={onClose}
      dir="rtl"
      onClick={onClose}
      className="z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="app-card flex w-full max-w-3xl flex-col overflow-hidden rounded-3xl text-slate-900 dark:text-slate-100"
      >
        {/* Pinned Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-[#0B172A] ring-2 ring-[#0080FF]/40 shadow-md dark:ring-sky-400/45">
              <img
                src={user.role === 'admin' ? '/admin-mascot.webp' : '/student-mascot.webp'}
                alt={user.role === 'admin' ? 'صورة الأدمن' : 'صورة الطالب'}
                width={48}
                height={48}
                className="h-full w-full object-cover"
              />
            </div>
            <div>
              <h2 className="font-heading text-lg font-black text-slate-900 sm:text-xl dark:text-white">
                بروفايل المستخدم: {user.fullName}
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <Mail className="h-3.5 w-3.5" />
                  {user.email}
                </span>
                <span>•</span>
                <span>انضم في {new Date(user.createdAt).toLocaleDateString('ar-EG')}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Strictly Contained Scrollable Body */}
        <div data-scroll-lock-allow className="modal-scroll tickets-scroll space-y-6 p-6">

        {/* 3 Quick KPI Tiles */}
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-2xl border border-blue-200/80 bg-blue-50/70 p-3.5 dark:border-blue-900/60 dark:bg-blue-950/40">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#0080FF] dark:text-blue-300">
              <Trophy className="h-4 w-4" />
              <span>متوسط الدرجات</span>
            </div>
            <div className="mt-1 font-heading text-2xl font-black text-slate-900 dark:text-white">
              {avgPct}%
            </div>
          </div>

          <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/40">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
              <ClipboardList className="h-4 w-4" />
              <span>إجمالي المحاولات</span>
            </div>
            <div className="mt-1 font-heading text-2xl font-black text-slate-900 dark:text-white">
              {userAttempts.length}
            </div>
          </div>

          <div className="rounded-2xl border border-amber-200/80 bg-amber-50/70 p-3.5 dark:border-amber-900/60 dark:bg-amber-950/40">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
              <MessageSquareWarning className="h-4 w-4" />
              <span>الشكاوى والتذاكر</span>
            </div>
            <div className="mt-1 font-heading text-2xl font-black text-slate-900 dark:text-white">
              {userTickets.length}
            </div>
          </div>
        </div>

        {/* Full Editable Profile Form */}
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-800/40"
        >
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-heading text-sm font-black text-slate-900 dark:text-white">
              <Shield className="h-4 w-4 text-[#0080FF]" />
              تعديل بيانات الحساب والصلاحيات
            </h3>
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                تم حفظ التعديلات
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                الاسم الكامل
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300">
                <span>البريد الإلكتروني المسجّل</span>
                <Lock className="h-3 w-3 text-slate-400" />
              </label>
              <input
                type="email"
                readOnly
                value={user.email}
                className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2 text-xs font-bold text-slate-500 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-400"
              />
              <p className="mt-1 text-[10px] font-semibold text-slate-400">
                لا يمكن تعديل بريد المستخدم من داخل التطبيق لأسباب أمنية.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                السنة الدراسية
              </label>
              <select
                value={academicYearId}
                onChange={(e) => setAcademicYearId(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value={0}>غير محدد</option>
                {ACADEMIC_YEARS.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.nameAr}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
                الدور والصلاحية
              </label>
              <select
                value={role}
                disabled={isSelf}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-900 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              >
                <option value="student">طالب (مستخدم عادي)</option>
                <option value="admin">أدمن المنصة</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200/80 pt-3 dark:border-slate-700">
            <button
              type="button"
              disabled={resetSending}
              onClick={() => void handleSendPasswordReset()}
              className="touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-extrabold text-amber-800 transition hover:bg-amber-600 hover:text-white disabled:opacity-50 dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-600 dark:hover:text-white"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>
                {resetSending ? 'جاري الإرسال...' : 'إرسال رابط إعادة تعيين كلمة السر'}
              </span>
            </button>

            <button
              type="submit"
              className="touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0080FF] px-5 py-2 text-xs font-extrabold text-white transition hover:bg-[#0861C5]"
            >
              <Save className="h-3.5 w-3.5" />
              حفظ تعديلات البروفايل
            </button>
          </div>

          {resetFeedback && (
            <div
              className={`flex items-start gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold ${
                resetFeedback.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200'
                  : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300'
              }`}
            >
              {resetFeedback.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <span>{resetFeedback.text}</span>
            </div>
          )}
        </form>

        {/* Student's Tickets / Complaints */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-heading text-sm font-black text-slate-900 dark:text-white">
              شكاوى الطالب ({userTickets.length})
            </h3>
            <Link
              to="/tickets"
              onClick={onClose}
              className="text-xs font-extrabold text-[#0080FF] hover:underline dark:text-[#48CFFF]"
            >
              فتح محادثات الشكاوى ←
            </Link>
          </div>

          {userTickets.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
              لم يرسل هذا الطالب أي شكاوى.
            </div>
          ) : (
            <div className="space-y-2">
              {userTickets.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-700 dark:bg-slate-900/70"
                >
                  <div>
                    <div className="font-extrabold text-slate-900 dark:text-white">{t.subject}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {t.messages[0]?.body}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                        t.status === 'open'
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                          : t.status === 'answered'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {t.status === 'open' ? 'مفتوحة' : t.status === 'answered' ? 'تم الرد' : 'مغلقة'}
                    </span>
                    <Link
                      to="/tickets"
                      onClick={onClose}
                      className="rounded-lg bg-blue-50 px-2.5 py-1 font-extrabold text-[#0080FF] hover:bg-[#0080FF] hover:text-white dark:bg-blue-950/60 dark:text-blue-300"
                    >
                      الرد في الشات
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Student's Exam Attempts */}
        <div className="space-y-3">
          <h3 className="font-heading text-sm font-black text-slate-900 dark:text-white">
            سجل اختبارات الطالب ({userAttempts.length})
          </h3>
          {userAttempts.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 p-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
              لا توجد محاولات اختبارات لهذا الطالب بعد.
            </div>
          ) : (
            <div className="space-y-2">
              {userAttempts.map((att) => {
                const exam = exams.find((e) => e.id === att.examId);
                return (
                  <div
                    key={att.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-700 dark:bg-slate-900/70"
                  >
                    <div>
                      <div className="font-extrabold text-slate-900 dark:text-white">
                        {exam?.title ?? 'اختبار'}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>المحاولة #{att.attemptNumber}</span>
                        <span>•</span>
                        <span>
                          {att.status === 'in_progress'
                            ? 'قيد الحل حالياً'
                            : `${att.score ?? 0} / ${att.maxScore}`}
                        </span>
                        {att.status === 'terminated' && (
                          <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-extrabold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
                            تم إنهاؤه إدارياً
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {att.status === 'in_progress' ? (
                        <button
                          type="button"
                          onClick={() => terminateAttempt(att.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1 font-extrabold text-rose-600 hover:bg-rose-600 hover:text-white dark:bg-rose-950/50 dark:text-rose-300"
                        >
                          <Zap className="h-3.5 w-3.5" />
                          إنهاء المحاولة
                        </button>
                      ) : (
                        <Link
                          to={`/results/${att.id}`}
                          onClick={onClose}
                          className="inline-flex items-center gap-1 font-extrabold text-[#0080FF] hover:underline dark:text-[#48CFFF]"
                        >
                          <span>عرض الإجابات</span>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        </div>
      </div>
    </ModalLayer>
  );
};
