import React, { useEffect, useState } from 'react';
import { MessageSquarePlus, Send, Upload } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { validateTicketImageFile } from '../lib/imageValidation';
import type { Ticket, TicketStatus } from '../types/domain';

const STATUS_BADGE: Record<TicketStatus, { label: string; cls: string }> = {
  open: { label: 'مفتوحة', cls: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300' },
  answered: {
    label: 'تم الرد',
    cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  closed: { label: 'مغلقة', cls: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300' },
};

export const TicketsPage: React.FC = () => {
  const { currentUser, tickets, createTicket, replyToTicket, getTicketAttachmentUrl } = useApp();
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<Ticket['category']>('general');
  const [body, setBody] = useState('');
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TicketStatus>('all');
  const [attachmentUrls, setAttachmentUrls] = useState<Record<string, string>>({});

  const isAdmin = currentUser?.role === 'admin';
  const baseTickets = isAdmin
    ? tickets
    : tickets.filter((t) => t.userId === currentUser?.userId);
  const visibleTickets = baseTickets.filter(
    (t) => statusFilter === 'all' || t.status === statusFilter
  );
  const openCount = baseTickets.filter((t) => t.status === 'open').length;

  const selectedTicket =
    visibleTickets.find((t) => t.id === selectedId) ?? visibleTickets[0] ?? null;

  useEffect(() => {
    let active = true;
    const ids = (selectedTicket?.messages ?? [])
      .map((m) => m.attachmentId)
      .filter((id): id is string => Boolean(id));
    if (ids.length === 0) return;

    Promise.all(
      ids.map(async (id) => {
        const url = await getTicketAttachmentUrl(id);
        return [id, url] as const;
      })
    ).then((pairs) => {
      if (!active) return;
      setAttachmentUrls((prev) => {
        const next = { ...prev };
        for (const [id, url] of pairs) {
          if (url) next[id] = url;
        }
        return next;
      });
    });

    return () => {
      active = false;
    };
  }, [selectedTicket, getTicketAttachmentUrl]);

  const handleFile = async (file: File) => {
    const check = await validateTicketImageFile(file);
    if (!check.ok) {
      setFormError(check.error ?? 'ملف غير مسموح.');
      return;
    }
    setFormError(null);
    setAttachmentFile(file);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !body.trim()) return;
    const res = await createTicket({
      subject: subject.trim(),
      category,
      body: body.trim(),
      attachmentFile,
    });
    if (!res.ok) {
      setFormError(res.error ?? 'تعذر إرسال الشكوى.');
      return;
    }
    setSubject('');
    setBody('');
    setAttachmentFile(null);
    setFormError(null);
  };

  const handleReply = async (e: React.FormEvent, closeAfterReply = false) => {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim()) return;
    const res = await replyToTicket({
      ticketId: selectedTicket.id,
      body: replyText.trim(),
      closeAfterReply,
    });
    if (!res.ok) {
      setReplyError(res.error ?? 'تعذر إرسال الرد.');
      return;
    }
    setReplyError(null);
    setReplyText('');
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 pt-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-black text-slate-900 sm:text-3xl dark:text-white">
            {isAdmin ? 'محادثات شكاوى الطلاب' : 'الشكاوى والدعم الفني'}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {isAdmin
              ? `تابع شكاوى الطلاب ورد عليهم مباشرة بنظام المحادثة — لديك ${openCount} شكوى مفتوحة بانتظار الرد.`
              : 'أرسل استفسارك أو شكواك وتابع رد الإدارة — سيصلك إشعار داخل المنصة وبريد إلكتروني بالرابط عند الرد.'}
          </p>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: `الكل (${baseTickets.length})` },
                { id: 'open', label: `مفتوحة (${openCount})` },
                {
                  id: 'answered',
                  label: `تم الرد (${baseTickets.filter((t) => t.status === 'answered').length})`,
                },
                {
                  id: 'closed',
                  label: `مغلقة (${baseTickets.filter((t) => t.status === 'closed').length})`,
                },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-extrabold transition ${
                  statusFilter === f.id
                    ? 'bg-[#0080FF] text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* New Ticket Form (Students Only) + Ticket List */}
        <div className="space-y-5 lg:col-span-5">
          {!isAdmin && (
            <form onSubmit={handleCreate} className="app-card space-y-3 rounded-3xl p-5">
              <div className="flex items-center gap-2 font-heading text-base font-bold">
                <MessageSquarePlus className="h-5 w-5 text-[#1565C0]" />
                تذكرة جديدة
              </div>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="عنوان الشكوى أو الاستفسار"
                className="touch-target w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as Ticket['category'])}
                className="touch-target w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="general">استفسار عام</option>
                <option value="exam_issue">مشكلة في اختبار</option>
                <option value="grade_review">مراجعة درجة</option>
                <option value="technical">مشكلة تقنية</option>
              </select>
              <textarea
                rows={3}
                required
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="اكتب التفاصيل بوضوح..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
              <div className="flex items-center justify-between gap-2">
                <label className="touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200">
                  <Upload className="h-4 w-4" />
                  {attachmentFile ? attachmentFile.name : 'إرفاق صورة (PNG/JPG)'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleFile(f);
                    }}
                  />
                </label>
                <button
                  type="submit"
                  className="touch-target rounded-xl bg-[#1565C0] px-5 py-2 text-xs font-bold text-white hover:bg-[#0F4EA0]"
                >
                  إرسال الشكوى
                </button>
              </div>
              {formError && <p className="text-xs font-semibold text-rose-600">{formError}</p>}
            </form>
          )}

          {/* Tickets List */}
          <div className="space-y-2.5">
            {visibleTickets.length === 0 ? (
              <div className="app-card rounded-2xl p-6 text-center text-sm text-slate-500">
                لا توجد تذاكر حالياً.
              </div>
            ) : (
              visibleTickets.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`app-card block w-full rounded-2xl p-4 text-right transition ${
                    selectedTicket?.id === t.id ? 'ring-2 ring-[#1565C0]' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-heading text-sm font-bold text-slate-900 dark:text-white">
                      {t.subject}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        STATUS_BADGE[t.status].cls
                      }`}
                    >
                      {STATUS_BADGE[t.status].label}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {t.studentName} • {new Date(t.updatedAt).toLocaleDateString('ar-EG')}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Conversation Panel */}
        <div className="lg:col-span-7">
          {selectedTicket ? (
            <div className="app-card flex h-full flex-col justify-between rounded-3xl p-6">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
                  <div>
                    <h2 className="font-heading text-lg font-bold">{selectedTicket.subject}</h2>
                    <div className="text-xs text-slate-500">الطالب: {selectedTicket.studentName}</div>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${
                      STATUS_BADGE[selectedTicket.status].cls
                    }`}
                  >
                    {STATUS_BADGE[selectedTicket.status].label}
                  </span>
                </div>

                <div className="my-5 space-y-3">
                  {selectedTicket.messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-2xl p-4 text-sm ${
                        m.senderRole === 'admin'
                          ? 'bg-blue-50 text-slate-900 dark:bg-blue-950/50 dark:text-slate-100'
                          : 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
                      }`}
                    >
                      <div className="mb-1 flex items-center justify-between text-xs font-bold">
                        <span>
                          {m.senderName} {m.senderRole === 'admin' ? '(الإدارة)' : ''}
                        </span>
                        <span className="font-normal text-slate-400">
                          {new Date(m.createdAt).toLocaleString('ar-EG')}
                        </span>
                      </div>
                      <p className="leading-relaxed">{m.body}</p>
                      {(m.attachmentId ? attachmentUrls[m.attachmentId] : m.attachmentDataUrl) && (
                        <img
                          src={m.attachmentId ? attachmentUrls[m.attachmentId] : m.attachmentDataUrl}
                          alt={m.attachmentName ?? 'مرفق'}
                          className="mt-2 max-h-48 rounded-xl object-contain"
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {selectedTicket.status !== 'closed' && (
                <form onSubmit={(e) => void handleReply(e)} className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                  {replyError && <p className="text-xs font-semibold text-rose-600">{replyError}</p>}
                  <textarea
                    rows={2}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="اكتب ردك هنا..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={(e) => void handleReply(e, true)}
                        className="touch-target rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        رد وإغلاق التذكرة
                      </button>
                    )}
                    <button
                      type="submit"
                      className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-[#1565C0] px-5 py-2 text-xs font-bold text-white hover:bg-[#0F4EA0]"
                    >
                      <Send className="h-3.5 w-3.5" />
                      إرسال الرد
                    </button>
                  </div>
                </form>
              )}
            </div>
          ) : (
            <div className="app-card rounded-3xl p-10 text-center text-sm text-slate-500">
              اختر تذكرة لعرض المحادثة.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
