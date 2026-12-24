import React, { useEffect, useState } from 'react';
import { AlertCircle, Image as ImageIcon, Paperclip, Send, Trash2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { validateTicketImageFile } from '../../lib/imageValidation';
import { TICKET_CATEGORIES, type TicketCategory } from '../../types/domain';

interface NewTicketDrawerProps {
  open: boolean;
  onClose: () => void;
  onCreated: (ticketId: string) => void;
}

export const NewTicketDrawer: React.FC<NewTicketDrawerProps> = ({
  open,
  onClose,
  onCreated,
}) => {
  const { createTicket } = useApp();
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<TicketCategory>('technical');
  const [body, setBody] = useState('');
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (!open) return null;

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    const check = await validateTicketImageFile(file);
    if (!check.ok) {
      setError(check.error ?? 'الملف غير صالح. يُسمح بصور PNG أو JPG بحد أقصى 2 ميجابايت.');
      return;
    }
    setError(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setAttachmentFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const clearAttachment = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setAttachmentFile(null);
    setPreviewUrl(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !body.trim()) {
      setError('يرجى إدخال عنوان التذكرة وتفاصيل المشكلة.');
      return;
    }
    setSubmitting(true);
    setError(null);
    const res = await createTicket({
      subject: subject.trim(),
      category,
      body: body.trim(),
      attachmentFile,
    });
    setSubmitting(false);

    if (!res.ok || !res.ticket) {
      // Preserve draft text & attachment on error so user never loses input
      setError(res.error ?? 'تعذر إرسال التذكرة. تم الاحتفاظ ببياناتك — حاول مرة أخرى.');
      return;
    }

    const createdId = res.ticket.id;
    setSubject('');
    setCategory('technical');
    setBody('');
    clearAttachment();
    setError(null);
    onCreated(createdId);
    onClose();
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-ticket-drawer-title"
    >
      {/* Backdrop click closes drawer */}
      <div className="flex-1" onClick={onClose} aria-hidden="true" />

      {/* Side Drawer Panel */}
      <div className="flex h-full w-full max-w-md flex-col border-r border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#0D1526]">
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-4 dark:border-slate-800">
          <div>
            <h2
              id="new-ticket-drawer-title"
              className="font-heading text-lg font-black text-slate-900 dark:text-white"
            >
              تذكرة دعم جديدة
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              اشرح مشكلتك بوضوح وسيرد عليك فريق الدعم داخل المنصة
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="touch-target flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Drawer Form Body */}
        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-1 flex-col overflow-hidden">
          <div className="tickets-scroll flex-1 space-y-4 overflow-y-auto p-5">
            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="ticket-subject"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                عنوان التذكرة *
              </label>
              <input
                id="ticket-subject"
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="مثال: مشكلة في رفع صورة سؤال مقالي"
                className="touch-target w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0080FF] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#131E33] dark:text-white dark:focus:bg-[#162238]"
              />
            </div>

            <div>
              <label
                htmlFor="ticket-category"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                التصنيف *
              </label>
              <select
                id="ticket-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as TicketCategory)}
                className="touch-target w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-[#0080FF] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#131E33] dark:text-white"
              >
                {TICKET_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.labelAr}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="ticket-body"
                className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300"
              >
                التفاصيل *
              </label>
              <textarea
                id="ticket-body"
                rows={5}
                required
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="اكتب كل التفاصيل التي تساعدنا على حل مشكلتك بسرعة..."
                className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm leading-relaxed text-slate-900 focus:border-[#0080FF] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#131E33] dark:text-white dark:focus:bg-[#162238]"
              />
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-bold text-slate-700 dark:text-slate-300">
                إرفاق لقطة شاشة (اختياري — PNG أو JPG حتى 2 ميجابايت)
              </span>

              {previewUrl && attachmentFile ? (
                <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-[#131E33]">
                  <img
                    src={previewUrl}
                    alt={attachmentFile.name}
                    className="max-h-40 w-full rounded-lg object-contain"
                  />
                  <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 truncate text-slate-600 dark:text-slate-300">
                      <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[#0080FF]" />
                      <span className="truncate">{attachmentFile.name}</span>
                    </span>
                    <button
                      type="button"
                      onClick={clearAttachment}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      حذف
                    </button>
                  </div>
                </div>
              ) : (
                <label className="touch-target flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-xs font-bold text-slate-600 transition hover:border-[#0080FF] hover:text-[#0080FF] dark:border-slate-700 dark:bg-[#131E33] dark:text-slate-300 dark:hover:border-sky-400">
                  <Paperclip className="h-4 w-4" />
                  <span>اختر صورة PNG أو JPG (ممنوع SVG)</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      void handleFileChange(f);
                    }}
                  />
                </label>
              )}
            </div>
          </div>

          {/* Drawer Sticky Footer */}
          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200/80 bg-slate-50/70 px-5 py-4 dark:border-slate-800 dark:bg-[#0B1220]">
            <button
              type="button"
              onClick={onClose}
              className="touch-target rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="touch-target inline-flex items-center gap-2 rounded-xl bg-[#0080FF] px-5 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#0861C5] disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{submitting ? 'جاري الإرسال...' : 'إرسال التذكرة'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
