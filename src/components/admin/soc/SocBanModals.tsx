import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, Ban, Globe, ShieldCheck, User, X } from 'lucide-react';
import type { CreateSocBanInput } from '../../../services/socService';
import type { UserProfile } from '../../../types/domain';
import type { SocBan, SocBanTargetType } from '../../../types/soc';

interface SocAddBanModalProps {
  open: boolean;
  users: UserProfile[];
  currentAdminId: string;
  onClose: () => void;
  onSubmit: (input: CreateSocBanInput) => Promise<string | null>;
}

export const SocAddBanModal: React.FC<SocAddBanModalProps> = ({
  open,
  users,
  currentAdminId,
  onClose,
  onSubmit,
}) => {
  const [targetType, setTargetType] = useState<SocBanTargetType>('user');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [ipValue, setIpValue] = useState('');
  const [isPermanent, setIsPermanent] = useState(false);
  const [durationHours, setDurationHours] = useState(24);
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectableUsers = users.filter((u) => u.userId !== currentAdminId);

  useEffect(() => {
    if (!open) return;
    setTargetType('user');
    setSelectedUserId(selectableUsers[0]?.userId ?? '');
    setIpValue('');
    setIsPermanent(false);
    setDurationHours(24);
    setReason('');
    setConfirmed(false);
    setError(null);
  }, [open]);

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmed) {
      setError('يرجى تأكيد تنفيذ الحظر قبل المتابعة.');
      return;
    }
    setSubmitting(true);
    setError(null);

    const targetUser = users.find((u) => u.userId === selectedUserId);
    const err = await onSubmit({
      target_type: targetType,
      target_user_id: targetType === 'user' ? selectedUserId : null,
      target_user_name: targetType === 'user' ? (targetUser?.fullName ?? null) : null,
      target_ip: targetType === 'ip' ? ipValue.trim() : null,
      reason: reason.trim(),
      is_permanent: isPermanent,
      duration_hours: isPermanent ? undefined : durationHours,
    });

    setSubmitting(false);
    if (err) {
      setError(err);
      return;
    }
    onClose();
  };

  return createPortal(
    <div
      dir="rtl"
      onClick={onClose}
      className="qmap-backdrop fixed inset-0 z-[75] flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="soc-add-ban-title"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="ticket-modal-panel flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl sm:max-w-md sm:rounded-3xl dark:border-slate-700 dark:bg-[#0D1526] dark:text-slate-100"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200/80 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
              <Ban className="h-4.5 w-4.5" />
            </div>
            <h2
              id="soc-add-ban-title"
              className="font-heading text-base font-black text-slate-900 dark:text-white"
            >
              إضافة حظر جديد
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="tickets-scroll flex-1 space-y-4 overflow-y-auto overscroll-y-contain p-5">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Target Type Switch */}
          <div>
            <span className="mb-1.5 block text-xs font-extrabold text-slate-700 dark:text-slate-300">
              نوع الحظر
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTargetType('user')}
                className={`touch-target inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                  targetType === 'user'
                    ? 'border-[#0080FF] bg-blue-50 text-[#0066CC] dark:border-sky-400 dark:bg-sky-500/15 dark:text-sky-200'
                    : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                <User className="h-3.5 w-3.5" />
                حظر مستخدم
              </button>
              <button
                type="button"
                onClick={() => setTargetType('ip')}
                className={`touch-target inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                  targetType === 'ip'
                    ? 'border-[#0080FF] bg-blue-50 text-[#0066CC] dark:border-sky-400 dark:bg-sky-500/15 dark:text-sky-200'
                    : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                حظر عنوان IP
              </button>
            </div>
          </div>

          {targetType === 'user' ? (
            <div>
              <label className="mb-1.5 block text-xs font-extrabold text-slate-700 dark:text-slate-300">
                المستخدم المستهدف *
              </label>
              <select
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="touch-target w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#0080FF] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#131E33] dark:text-white"
              >
                {selectableUsers.length === 0 && <option value="">لا يوجد مستخدمون متاحون</option>}
                {selectableUsers.map((u) => (
                  <option key={u.userId} value={u.userId}>
                    {u.fullName} ({u.email})
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-slate-400">
                تم استبعاد حسابك الشخصي تلقائياً لمنع حظر الأدمن لنفسه.
              </p>
            </div>
          ) : (
            <div>
              <label className="mb-1.5 block text-xs font-extrabold text-slate-700 dark:text-slate-300">
                عنوان IP *
              </label>
              <input
                type="text"
                dir="ltr"
                required
                value={ipValue}
                onChange={(e) => setIpValue(e.target.value)}
                placeholder="197.60.211.45"
                className="touch-target w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-xs font-bold text-slate-900 focus:border-[#0080FF] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#131E33] dark:text-white"
              />
            </div>
          )}

          {/* Duration */}
          <div>
            <span className="mb-1.5 block text-xs font-extrabold text-slate-700 dark:text-slate-300">
              مدة الحظر
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsPermanent(false)}
                className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                  !isPermanent
                    ? 'border-[#0080FF] bg-blue-50 text-[#0066CC] dark:border-sky-400 dark:bg-sky-500/15 dark:text-sky-200'
                    : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                حظر مؤقت
              </button>
              <button
                type="button"
                onClick={() => setIsPermanent(true)}
                className={`cursor-pointer rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                  isPermanent
                    ? 'border-rose-400 bg-rose-50 text-rose-700 dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                    : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                حظر دائم
              </button>
            </div>

            {!isPermanent && (
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {[
                  { h: 1, lbl: '1 ساعة' },
                  { h: 24, lbl: '24 ساعة' },
                  { h: 168, lbl: '7 أيام' },
                  { h: 720, lbl: '30 يوم' },
                ].map((opt) => (
                  <button
                    key={opt.h}
                    type="button"
                    onClick={() => setDurationHours(opt.h)}
                    className={`cursor-pointer rounded-lg border py-1.5 text-[11px] font-extrabold transition ${
                      durationHours === opt.h
                        ? 'border-[#0080FF] bg-[#0080FF] text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {opt.lbl}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Reason */}
          <div>
            <label className="mb-1.5 block text-xs font-extrabold text-slate-700 dark:text-slate-300">
              سبب الحظر *
            </label>
            <textarea
              required
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="مثال: تكرار محاولات دخول غير مصرح بها..."
              className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-900 focus:border-[#0080FF] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#131E33] dark:text-white"
            />
          </div>

          {/* Explicit Confirmation */}
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-rose-200/80 bg-rose-50/60 p-3 text-xs font-bold text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/25 dark:text-rose-200">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-rose-600"
            />
            <span>أؤكد تنفيذ هذا الحظر وتسجيله في سجل مركز العمليات.</span>
          </label>
        </div>

        <div className="flex shrink-0 justify-end gap-2 border-t border-slate-200/80 bg-slate-50/75 px-5 py-3.5 dark:border-slate-800 dark:bg-[#0B1220]">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={submitting || !confirmed}
            className="cursor-pointer rounded-xl bg-rose-600 px-5 py-2 text-xs font-extrabold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {submitting ? 'جاري التنفيذ...' : 'تأكيد الحظر'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
};

interface SocUnbanConfirmModalProps {
  ban: SocBan | null;
  onClose: () => void;
  onConfirm: (banId: string, reason: string) => Promise<void>;
}

export const SocUnbanConfirmModal: React.FC<SocUnbanConfirmModalProps> = ({
  ban,
  onClose,
  onConfirm,
}) => {
  const [revokeReason, setRevokeReason] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ban) return;
    setRevokeReason('');
  }, [ban]);

  useEffect(() => {
    if (!ban) return;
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
  }, [ban, onClose]);

  if (!ban || typeof document === 'undefined') return null;

  const targetDisplay =
    ban.target_type === 'user'
      ? (ban.target_user_name ?? ban.target_user_id ?? 'مستخدم')
      : (ban.target_ip ?? 'IP');

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    await onConfirm(ban.id, revokeReason);
    setBusy(false);
    onClose();
  };

  return createPortal(
    <div
      dir="rtl"
      onClick={onClose}
      className="qmap-backdrop fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={(e) => void handleConfirm(e)}
        onClick={(e) => e.stopPropagation()}
        className="ticket-modal-panel w-full max-w-md space-y-4 rounded-3xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-[#0D1526] dark:text-slate-100"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-heading text-base font-black text-slate-900 dark:text-white">
                تأكيد رفع الحظر
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                المستهدف: <strong className="text-slate-800 dark:text-white">{targetDisplay}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-900 dark:text-slate-300">
          <span className="font-bold">سبب الحظر الأصلي: </span>
          {ban.reason}
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">
            سبب رفع الحظر (اختياري)
          </label>
          <input
            type="text"
            value={revokeReason}
            onChange={(e) => setRevokeReason(e.target.value)}
            placeholder="مثال: تم التحقق مع الطالب وحل المشكلة"
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-900 focus:border-[#0080FF] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#131E33] dark:text-white"
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={busy}
            className="cursor-pointer rounded-xl bg-emerald-600 px-5 py-2 text-xs font-extrabold text-white transition hover:bg-emerald-700 disabled:opacity-50"
          >
            {busy ? 'جاري التنفيذ...' : 'تأكيد رفع الحظر'}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
};
