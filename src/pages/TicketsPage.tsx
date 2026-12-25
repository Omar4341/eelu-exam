import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  ClipboardList,
  ExternalLink,
  GraduationCap,
  Headset,
  Image as ImageIcon,
  Lock,
  Maximize2,
  MessageSquare,
  Minimize2,
  Paperclip,
  Plus,
  RotateCcw,
  Search,
  Send,
  Tag,
  User,
  X,
} from 'lucide-react';
import { NewTicketDrawer, type TicketExamPrefill } from '../components/tickets/NewTicketDrawer';
import { SupportBotModal } from '../components/tickets/SupportBotModal';
import { useApp } from '../context/AppContext';
import { validateTicketImageFile } from '../lib/imageValidation';
import type { SupportBotMode, SupportTicketDraft } from '../services/supportBotService';
import type { TicketListItem } from '../services/ticketService';
import { TICKET_CATEGORIES, type TicketCategory, type TicketStatus } from '../types/domain';

const STATUS_META: Record<
  TicketStatus,
  { label: string; pillCls: string }
> = {
  open: {
    label: 'مفتوحة',
    pillCls:
      'border border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300',
  },
  answered: {
    label: 'تم الرد',
    pillCls:
      'border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
  closed: {
    label: 'مغلقة',
    pillCls:
      'border border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300',
  },
};

function getCategoryLabel(cat: TicketCategory): string {
  return TICKET_CATEGORIES.find((c) => c.id === cat)?.labelAr ?? 'استفسار عام';
}

function formatRelativeTimeAr(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  if (mins < 60) return `منذ ${mins} ${mins === 1 ? 'دقيقة' : mins <= 10 ? 'دقائق' : 'دقيقة'}`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `منذ ${hours} ${hours === 1 ? 'ساعة' : hours === 2 ? 'ساعتين' : hours <= 10 ? 'ساعات' : 'ساعة'}`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'منذ يوم';
  if (days === 2) return 'منذ يومين';
  if (days <= 10) return `منذ ${days} أيام`;
  return new Date(iso).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' });
}

function formatArabicDate(iso: string): string {
  return new Date(iso).toLocaleDateString('ar-EG', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function formatArabicTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('ar-EG', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatDateDivider(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const isSameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const formatted = formatArabicDate(iso);
  return isSameDay ? `اليوم — ${formatted}` : formatted;
}

export const TicketsPage: React.FC = () => {
  const {
    currentUser,
    exams,
    tickets,
    ticketMigrationWarning,
    refreshTickets,
    listTickets,
    replyToTicket,
    setTicketStatus,
    getTicketAttachmentUrl,
  } = useApp();

  const location = useLocation();
  const navigate = useNavigate();
  const isAdmin = currentUser?.role === 'admin';

  const [statusFilter, setStatusFilter] = useState<'all' | TicketStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | TicketCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [filteredList, setFilteredList] = useState<TicketListItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const [chatFullscreen, setChatFullscreen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [ticketPrefill, setTicketPrefill] = useState<TicketExamPrefill | null>(null);
  const [ticketDraft, setTicketDraft] = useState<SupportTicketDraft | null>(null);
  const [botModalOpen, setBotModalOpen] = useState(false);
  const [botMode, setBotMode] = useState<SupportBotMode>('general');
  const [togglingStatus, setTogglingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Auto-open NewTicketDrawer (from ResultsPage) OR SupportBotModal (from AccountPage "إرسال طلب تغيير الفرقة")
  useEffect(() => {
    const state = location.state as {
      newTicketPrefill?: TicketExamPrefill;
      openSupportBot?: SupportBotMode;
    } | null;
    if (state?.newTicketPrefill) {
      setTicketPrefill(state.newTicketPrefill);
      setTicketDraft(null);
      setDrawerOpen(true);
      navigate(location.pathname, { replace: true, state: null });
    } else if (state?.openSupportBot) {
      setBotMode(state.openSupportBot);
      setBotModalOpen(true);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.state, location.pathname, navigate]);

  // Reply box state
  const [replyText, setReplyText] = useState('');
  const [replyFile, setReplyFile] = useState<File | null>(null);
  const [replyPreviewUrl, setReplyPreviewUrl] = useState<string | null>(null);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [sendingReply, setSendingReply] = useState(false);

  // Attachment object URLs loaded from IndexedDB + Lightbox
  const [attachmentUrls, setAttachmentUrls] = useState<Record<string, string>>({});
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const replyTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const scrollMessagesToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = messagesContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  }, []);

  const handleMessagesScroll = useCallback(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 140);
  }, []);

  // Refresh latest tickets & notifications from Supabase whenever visiting TicketsPage
  useEffect(() => {
    if (!currentUser?.userId) return;
    void refreshTickets();
  }, [currentUser?.userId, refreshTickets]);

  // Query real tickets through async ticketService
  useEffect(() => {
    let active = true;
    void listTickets({
      status: statusFilter,
      category: isAdmin ? categoryFilter : 'all',
      search: searchQuery,
    }).then((items) => {
      if (!active) return;
      setFilteredList(items);
    });
    return () => {
      active = false;
    };
  }, [tickets, statusFilter, categoryFilter, searchQuery, isAdmin, listTickets]);

  const openTicketsTotal = useMemo(
    () =>
      tickets.filter((t) => (isAdmin || t.userId === currentUser?.userId) && t.status === 'open')
        .length,
    [tickets, isAdmin, currentUser?.userId]
  );

  const selectedTicket = useMemo(
    () => filteredList.find((t) => t.id === selectedId) ?? filteredList[0] ?? null,
    [filteredList, selectedId]
  );

  // Scroll ONLY the inner messages container to latest message when switching tickets
  useEffect(() => {
    if (!selectedTicket?.id) return;
    setShowScrollBottom(false);
    const raf = requestAnimationFrame(() => {
      scrollMessagesToBottom('auto');
    });
    return () => cancelAnimationFrame(raf);
  }, [selectedTicket?.id, mobileShowChat, scrollMessagesToBottom]);

  // Smoothly scroll inner messages pane when a new message arrives in the active ticket
  const activeMessageCount = selectedTicket?.messages.length ?? 0;
  const prevMsgCountRef = useRef<{ ticketId: string | null; count: number }>({
    ticketId: null,
    count: 0,
  });
  useEffect(() => {
    const ticketId = selectedTicket?.id ?? null;
    if (
      ticketId &&
      prevMsgCountRef.current.ticketId === ticketId &&
      activeMessageCount > prevMsgCountRef.current.count
    ) {
      requestAnimationFrame(() => scrollMessagesToBottom('smooth'));
    }
    prevMsgCountRef.current = { ticketId, count: activeMessageCount };
  }, [selectedTicket?.id, activeMessageCount, scrollMessagesToBottom]);

  // Lock page scroll & allow Esc to exit fullscreen chat mode
  useEffect(() => {
    if (!chatFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !lightboxUrl) {
        setChatFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [chatFullscreen, lightboxUrl]);

  // Auto-resize reply textarea cleanly up to 112px
  useEffect(() => {
    const ta = replyTextareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 112)}px`;
  }, [replyText]);

  // Resolve IndexedDB attachment URLs for the selected ticket's messages
  useEffect(() => {
    let active = true;
    const ids = (selectedTicket?.messages ?? [])
      .map((m) => m.attachmentId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0 && !attachmentUrls[id]);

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
  }, [selectedTicket, getTicketAttachmentUrl, attachmentUrls]);

  // Cleanup preview object URL on unmount
  useEffect(() => {
    return () => {
      if (replyPreviewUrl) URL.revokeObjectURL(replyPreviewUrl);
    };
  }, [replyPreviewUrl]);

  const clearReplyFile = () => {
    if (replyPreviewUrl) URL.revokeObjectURL(replyPreviewUrl);
    setReplyFile(null);
    setReplyPreviewUrl(null);
  };

  const handleReplyFileSelect = async (file: File | undefined) => {
    if (!file) return;
    const check = await validateTicketImageFile(file);
    if (!check.ok) {
      setReplyError(check.error ?? 'صيغة الصورة غير مدعومة (PNG أو JPG فقط حتى 2 ميجابايت).');
      return;
    }
    setReplyError(null);
    if (replyPreviewUrl) URL.revokeObjectURL(replyPreviewUrl);
    setReplyFile(file);
    setReplyPreviewUrl(URL.createObjectURL(file));
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket) return;
    if (!replyText.trim() && !replyFile) return;

    setSendingReply(true);
    setReplyError(null);
    const res = await replyToTicket({
      ticketId: selectedTicket.id,
      body: replyText.trim(),
      attachmentFile: replyFile,
    });
    setSendingReply(false);

    if (!res.ok) {
      // Preserve draft text & attachment on failure
      setReplyError(res.error ?? 'تعذر إرسال الرد. تم الاحتفاظ بنص رسالتك دون فقدانه.');
      return;
    }

    setReplyText('');
    clearReplyFile();
    setReplyError(null);
    requestAnimationFrame(() => {
      scrollMessagesToBottom('smooth');
    });
  };

  const handleSelectTicket = (id: string) => {
    setSelectedId(id);
    setReplyError(null);
    setStatusError(null);
    setMobileShowChat(true);
    if (window.innerWidth < 1024) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const handleToggleTicketStatus = async (nextStatus: 'open' | 'closed') => {
    if (!selectedTicket || !isAdmin) return;
    setTogglingStatus(true);
    setStatusError(null);
    const res = await setTicketStatus(selectedTicket.id, nextStatus);
    setTogglingStatus(false);
    if (!res.ok) {
      setStatusError(res.error ?? 'تعذر تحديث حالة التذكرة.');
    }
  };

  const statusTabs: Array<{ id: 'all' | TicketStatus; label: string }> = [
    { id: 'all', label: 'الكل' },
    { id: 'open', label: 'مفتوحة' },
    { id: 'answered', label: 'تم الرد' },
    { id: 'closed', label: 'مغلقة' },
  ];

  return (
    <div
      dir="rtl"
      className={`mx-auto w-full max-w-7xl overflow-x-hidden px-3 sm:px-6 ${
        mobileShowChat ? 'pt-3 pb-3 lg:pt-4 lg:pb-4' : 'pt-4 pb-6'
      }`}
    >
      {/* Migration Warning Banner (if backup failed due to full localStorage) */}
      {ticketMigrationWarning && (
        <div className="mb-4 flex items-center gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{ticketMigrationWarning}</span>
        </div>
      )}

      {/* Top Page Header (Hidden on Mobile while viewing an open chat so conversation fits 100% of screen) */}
      <div
        className={`mb-4 flex-wrap items-center justify-between gap-4 ${
          mobileShowChat ? 'hidden lg:flex' : 'flex'
        }`}
      >
        <div className="min-w-0">
          <h1 className="font-heading text-2xl font-black text-slate-900 sm:text-3xl dark:text-white">
            {isAdmin ? 'إدارة شكاوى الطلاب' : 'الشكاوى والدعم الفني'}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {isAdmin
              ? `راجع تذاكر جميع الطلاب، رد بالمرفقات، وأغلق أو أعد فتح التذاكر — ${openTicketsTotal} تذكرة مفتوحة حالياً`
              : 'أرسل استفسارك وتابع رد الإدارة من مكان واحد'}
          </p>
        </div>

        {!isAdmin && (
          <button
            type="button"
            onClick={() => {
              setBotMode('general');
              setBotModalOpen(true);
            }}
            className="touch-target inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl bg-[#0080FF] px-5 py-2.5 font-heading text-sm font-extrabold text-white shadow-md shadow-blue-600/20 transition hover:bg-[#0861C5]"
          >
            <Plus className="h-4 w-4" />
            <span>تذكرة جديدة</span>
          </button>
        )}
      </div>

      {/* Main Two-Pane Workspace (Right ~33% Ticket List | Left ~67% Conversation Card) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* RIGHT PANE (~33%): Search, Filter Tabs, Ticket List */}
        <aside
          className={`flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm lg:col-span-4 lg:h-[calc(100dvh-184px)] lg:min-h-[420px] lg:max-h-[780px] dark:border-slate-800 dark:bg-[#0E1627] ${
            mobileShowChat ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Search + Category Filter (Admin) + Status Filter Tabs */}
          <div className="space-y-3 border-b border-slate-200/80 p-4 dark:border-slate-800/90">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isAdmin
                    ? 'ابحث برقم التذكرة، العنوان، أو اسم الطالب...'
                    : 'ابحث في التذاكر...'
                }
                className="touch-target w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-10 pl-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0080FF] focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-[#131E33] dark:text-white dark:focus:border-[#0080FF]"
              />
            </div>

            {isAdmin && (
              <div className="relative">
                <Tag className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <select
                  aria-label="فلترة حسب التصنيف"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value as 'all' | TicketCategory)}
                  className="touch-target w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-10 pl-3 text-xs font-bold text-slate-800 focus:border-[#0080FF] focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-[#131E33] dark:text-slate-100"
                >
                  <option value="all">كل التصنيفات</option>
                  {TICKET_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.labelAr}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-4 gap-1.5">
              {statusTabs.map((tab) => {
                const active = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`rounded-xl px-2 py-2 text-xs font-extrabold transition ${
                      active
                        ? 'bg-[#0080FF] text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-[#162136] dark:text-slate-300 dark:hover:bg-[#1D2B45]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scrollable Tickets List (Natural scroll on mobile, contained thin scrollbar on desktop) */}
          <div className="tickets-scroll min-h-0 flex-1 space-y-2.5 p-3 lg:overflow-y-auto">
            {filteredList.length === 0 ? (
              <div className="flex h-52 flex-col items-center justify-center px-4 text-center">
                <MessageSquare className="h-9 w-9 text-slate-300 dark:text-slate-700" />
                <p className="mt-3 text-sm font-bold text-slate-600 dark:text-slate-300">
                  لا توجد تذاكر مطابقة
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  {searchQuery || statusFilter !== 'all'
                    ? 'جرّب تغيير البحث أو الفلتر'
                    : 'اضغط على «+ تذكرة جديدة» للتواصل مع الدعم'}
                </p>
              </div>
            ) : (
              filteredList.map((ticket) => {
                const isSelected = selectedTicket?.id === ticket.id;
                const st = STATUS_META[ticket.status];
                return (
                  <button
                    key={ticket.id}
                    type="button"
                    onClick={() => handleSelectTicket(ticket.id)}
                    className={`block w-full rounded-xl border p-3.5 text-right transition ${
                      isSelected
                        ? 'border-[#0080FF]/70 bg-blue-50/75 shadow-xs dark:border-[#1E6BFF]/75 dark:bg-[#102340]'
                        : 'border-slate-200/80 bg-slate-50/50 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#121C30]/80 dark:hover:border-slate-700 dark:hover:bg-[#162238]'
                    }`}
                  >
                    {/* Top Row: Subject + Status Pill */}
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="min-w-0 flex-1 truncate font-heading text-sm font-extrabold text-slate-900 dark:text-white">
                        {ticket.subject}
                      </h3>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${st.pillCls}`}
                      >
                        {st.label}
                      </span>
                    </div>

                    {/* Admin Student Info Row (Student Name + Academic Year + Ticket Number) */}
                    {isAdmin && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                        <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200">
                          <User className="h-3 w-3 text-[#0080FF] dark:text-sky-400" />
                          {ticket.studentName}
                        </span>
                        {ticket.studentAcademicYearLabel && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-1.5 py-0.5 text-[10px] font-extrabold text-[#0080FF] dark:bg-blue-500/15 dark:text-sky-300">
                            <GraduationCap className="h-3 w-3" />
                            {ticket.studentAcademicYearLabel}
                          </span>
                        )}
                        <span
                          dir="ltr"
                          className="mr-auto font-mono text-[10px] font-bold text-slate-400 dark:text-slate-500"
                        >
                          #{ticket.ticketNumber}
                        </span>
                      </div>
                    )}

                    {/* Preview Line */}
                    <p className="mt-1.5 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                      {ticket.lastMessagePreview || 'لا توجد رسائل بعد'}
                    </p>

                    {/* Footer Meta: Category + Relative Time */}
                    <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                      <span className="truncate">{getCategoryLabel(ticket.category)}</span>
                      <span className="shrink-0">{formatRelativeTimeAr(ticket.lastActivityAt)}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* LEFT PANE (~67%): Conversation Card (Portaled to document.body in Fullscreen so header & minimize button are ALWAYS above navbar) */}
        {(() => {
          const conversationSection = (
        <section
          dir="rtl"
          className={
            chatFullscreen
              ? 'fixed inset-0 z-[60] flex h-dvh w-screen flex-col overflow-hidden bg-white dark:bg-[#0B1220]'
              : `flex min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm lg:col-span-8 lg:h-[calc(100dvh-184px)] lg:min-h-[420px] lg:max-h-[780px] dark:border-slate-800 dark:bg-[#0E1627] ${
                  mobileShowChat ? 'flex h-[calc(100dvh-164px)] min-h-[420px]' : 'hidden lg:flex'
                }`
          }
        >
          {selectedTicket ? (
            <>
              {/* Conversation Header (Strictly contained inside rounded-2xl card via overflow-hidden) */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-slate-50/70 px-5 py-4 dark:border-slate-800 dark:bg-[#111B2E]">
                <div className="flex min-w-0 items-start gap-3">
                  {/* Mobile Back Button */}
                  <button
                    type="button"
                    onClick={() => {
                      setChatFullscreen(false);
                      setMobileShowChat(false);
                    }}
                    aria-label="العودة لقائمة التذاكر"
                    className={`touch-target flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 ${
                      chatFullscreen ? 'hidden' : 'lg:hidden'
                    }`}
                  >
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate font-heading text-base font-black text-slate-900 sm:text-lg dark:text-white">
                        {selectedTicket.subject}
                      </h2>
                      <span
                        dir="ltr"
                        className="shrink-0 rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-slate-600 dark:border-slate-700 dark:bg-[#19263F] dark:text-slate-300"
                      >
                        #{selectedTicket.ticketNumber}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      {isAdmin && (
                        <>
                          <span className="inline-flex items-center gap-1 font-bold text-slate-700 dark:text-slate-200">
                            <User className="h-3.5 w-3.5 text-[#0080FF] dark:text-sky-400" />
                            {selectedTicket.studentName}
                          </span>
                          {selectedTicket.studentAcademicYearLabel && (
                            <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-extrabold text-[#0080FF] dark:bg-blue-500/15 dark:text-sky-300">
                              {selectedTicket.studentAcademicYearLabel}
                            </span>
                          )}
                          <span>•</span>
                        </>
                      )}
                      <span>{getCategoryLabel(selectedTicket.category)}</span>
                      <span>•</span>
                      <span>{formatArabicDate(selectedTicket.createdAt)}</span>
                    </div>
                    {(selectedTicket.relatedExamTitle || selectedTicket.relatedExamId) && (() => {
                      const linkedExamTitle =
                        selectedTicket.relatedExamTitle ||
                        exams.find((e) => e.id === selectedTicket.relatedExamId)?.title ||
                        'اختبار مرتبط';
                      return (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200/80 bg-blue-50/80 px-2.5 py-1 text-[11px] font-extrabold text-[#0080FF] dark:border-blue-800/70 dark:bg-blue-950/50 dark:text-sky-300">
                            <ClipboardList className="h-3.5 w-3.5 shrink-0" />
                            <span>الامتحان: {linkedExamTitle}</span>
                          </span>
                          {selectedTicket.relatedAttemptId && (
                            <Link
                              to={`/results/${selectedTicket.relatedAttemptId}`}
                              onClick={() => setChatFullscreen(false)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-extrabold text-slate-700 transition hover:border-[#0080FF] hover:text-[#0080FF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-sky-400 dark:hover:text-sky-300"
                            >
                              <span>عرض المحاولة</span>
                              <ExternalLink className="h-3 w-3" />
                            </Link>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-extrabold ${
                      STATUS_META[selectedTicket.status].pillCls
                    }`}
                  >
                    {STATUS_META[selectedTicket.status].label}
                  </span>

                  <button
                    type="button"
                    onClick={() => setChatFullscreen((v) => !v)}
                    title={chatFullscreen ? 'تصغير الشات (Esc)' : 'تكبير الشات بملء الشاشة'}
                    aria-label={chatFullscreen ? 'تصغير الشات' : 'تكبير الشات'}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-extrabold transition ${
                      chatFullscreen
                        ? 'border-sky-300 bg-[#0080FF] text-white hover:bg-[#0861C5] dark:border-sky-500/40 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-[#0080FF] hover:text-[#0080FF] dark:border-slate-700 dark:bg-[#19263F] dark:text-slate-200 dark:hover:border-sky-400 dark:hover:text-sky-300'
                    }`}
                  >
                    {chatFullscreen ? (
                      <>
                        <Minimize2 className="h-3.5 w-3.5" />
                        <span>تصغير</span>
                      </>
                    ) : (
                      <>
                        <Maximize2 className="h-3.5 w-3.5" />
                        <span>تكبير الشات</span>
                      </>
                    )}
                  </button>

                  {isAdmin &&
                    (selectedTicket.status === 'closed' ? (
                      <button
                        type="button"
                        disabled={togglingStatus}
                        onClick={() => void handleToggleTicketStatus('open')}
                        className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-extrabold text-emerald-700 transition hover:bg-emerald-600 hover:text-white disabled:opacity-50 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-600 dark:hover:text-white"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>إعادة فتح</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={togglingStatus}
                        onClick={() => void handleToggleTicketStatus('closed')}
                        className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-extrabold text-slate-700 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 dark:border-slate-700 dark:bg-[#19263F] dark:text-slate-200 dark:hover:border-rose-500/40 dark:hover:bg-rose-950/50 dark:hover:text-rose-300"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        <span>إغلاق التذكرة</span>
                      </button>
                    ))}
                </div>
              </div>

              {statusError && (
                <div className="flex shrink-0 items-center gap-2 border-b border-rose-200 bg-rose-50 px-5 py-2.5 text-xs font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{statusError}</span>
                </div>
              )}

              {/* Scrollable Messages Body (Contained Scroll + Floating Jump-to-Latest Button) */}
              <div className="relative flex min-h-0 flex-1 flex-col">
                <div
                  ref={messagesContainerRef}
                  onScroll={handleMessagesScroll}
                  className="tickets-scroll min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-6"
                >
                {selectedTicket.messages.map((msg, idx) => {
                  const prevMsg = idx > 0 ? selectedTicket.messages[idx - 1] : null;
                  const showDateDivider =
                    !prevMsg ||
                    formatArabicDate(prevMsg.createdAt) !== formatArabicDate(msg.createdAt);

                  const isSupportMsg = msg.senderRole === 'admin';
                  const imgUrl = msg.attachmentId
                    ? attachmentUrls[msg.attachmentId]
                    : msg.attachmentDataUrl;

                  return (
                    <React.Fragment key={msg.id}>
                      {showDateDivider && (
                        <div className="flex justify-center">
                          <span className="rounded-full bg-slate-100 px-3.5 py-1 text-[11px] font-bold text-slate-500 dark:bg-[#141F35] dark:text-slate-400">
                            {formatDateDivider(msg.createdAt)}
                          </span>
                        </div>
                      )}

                      {isSupportMsg ? (
                        /* Admin / Support Message — Left aligned with Headset Avatar */
                        <div className="flex items-end justify-end gap-2.5">
                          <div className="max-w-[85%] space-y-1.5 sm:max-w-[76%]">
                            <div className="rounded-2xl rounded-bl-sm border border-slate-200 bg-slate-50 px-4 py-3.5 text-sm leading-relaxed text-slate-800 shadow-xs dark:border-slate-700/80 dark:bg-[#152036] dark:text-slate-100">
                              <div className="mb-1 text-xs font-extrabold text-[#0080FF] dark:text-sky-400">
                                الدعم الفني
                              </div>
                              {msg.body && <p className="whitespace-pre-wrap">{msg.body}</p>}
                              {imgUrl && (
                                <button
                                  type="button"
                                  onClick={() => setLightboxUrl(imgUrl)}
                                  className="mt-2.5 block overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700"
                                >
                                  <img
                                    src={imgUrl}
                                    alt={msg.attachmentName ?? 'مرفق'}
                                    className="max-h-56 w-auto object-contain"
                                  />
                                </button>
                              )}
                            </div>
                            <div className="px-1 text-left text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                              {formatArabicTime(msg.createdAt)}
                            </div>
                          </div>

                          {/* Support Avatar Circle with Headset Icon */}
                          <div
                            title="الدعم الفني"
                            className="mb-5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-blue-200 bg-blue-50 text-[#0080FF] dark:border-sky-500/30 dark:bg-[#152540] dark:text-sky-400"
                          >
                            <Headset className="h-4 w-4" />
                          </div>
                        </div>
                      ) : (
                        /* Student Message — Right aligned in Tinted Blue Bubble */
                        <div className="flex justify-start">
                          <div className="max-w-[85%] space-y-1.5 sm:max-w-[76%]">
                            <div className="rounded-2xl rounded-br-sm border border-blue-200/90 bg-blue-50/90 px-4 py-3.5 text-sm leading-relaxed text-slate-900 dark:border-[#1D3F6E] dark:bg-[#102542] dark:text-slate-100">
                              {msg.body && <p className="whitespace-pre-wrap">{msg.body}</p>}
                              {imgUrl && (
                                <button
                                  type="button"
                                  onClick={() => setLightboxUrl(imgUrl)}
                                  className="mt-2.5 block overflow-hidden rounded-xl border border-blue-200/80 dark:border-blue-800/70"
                                >
                                  <img
                                    src={imgUrl}
                                    alt={msg.attachmentName ?? 'مرفق'}
                                    className="max-h-56 w-auto object-contain"
                                  />
                                </button>
                              )}
                            </div>
                            <div className="px-1 text-right text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                              {msg.senderName} • {formatArabicTime(msg.createdAt)}
                            </div>
                          </div>
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}
                </div>

                {showScrollBottom && (
                  <button
                    type="button"
                    onClick={() => scrollMessagesToBottom('smooth')}
                    className="absolute bottom-3 left-4 z-10 inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/95 px-3.5 py-2 text-xs font-extrabold text-[#0080FF] shadow-lg backdrop-blur-md transition hover:scale-105 hover:bg-blue-50 dark:border-slate-700 dark:bg-[#131E33]/95 dark:text-sky-400 dark:hover:bg-[#1A2844]"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                    <span>آخر الرسائل</span>
                  </button>
                )}
              </div>

              {/* Sticky Reply Box (Strictly contained inside rounded-2xl card via overflow-hidden) */}
              <div className="shrink-0 border-t border-slate-200/80 bg-slate-50/80 p-3.5 sm:p-4 dark:border-slate-800 dark:bg-[#111B2E]">
                {selectedTicket.status === 'closed' ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs font-bold text-slate-500 dark:border-slate-800 dark:bg-[#0D1526] dark:text-slate-400">
                    <span className="inline-flex items-center gap-2">
                      <Lock className="h-4 w-4" />
                      <span>هذه التذكرة مغلقة — لا يمكن إرسال ردود جديدة.</span>
                    </span>
                    {isAdmin && (
                      <button
                        type="button"
                        disabled={togglingStatus}
                        onClick={() => void handleToggleTicketStatus('open')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-extrabold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        إعادة فتح التذكرة
                      </button>
                    )}
                  </div>
                ) : (
                  <form onSubmit={(e) => void handleSendReply(e)} className="space-y-2.5">
                    {replyError && (
                      <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        <span>{replyError}</span>
                      </div>
                    )}

                    {replyFile && replyPreviewUrl && (
                      <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-[#162238]">
                        <img
                          src={replyPreviewUrl}
                          alt={replyFile.name}
                          className="h-8 w-8 rounded-lg object-cover"
                        />
                        <span className="max-w-[180px] truncate font-semibold text-slate-700 dark:text-slate-200">
                          {replyFile.name}
                        </span>
                        <button
                          type="button"
                          onClick={clearReplyFile}
                          aria-label="إزالة الصورة"
                          className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}

                    <div className="flex items-end gap-2.5">
                      {/* Attachment Button + Input Container */}
                      <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 focus-within:border-[#0080FF] dark:border-slate-700/80 dark:bg-[#141F35]">
                        <label
                          title="إرفاق صورة (PNG أو JPG حتى 2 ميجابايت)"
                          className="touch-target flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-[#0080FF] dark:hover:bg-slate-800 dark:hover:text-sky-400"
                        >
                          <Paperclip className="h-4 w-4" />
                          <input
                            type="file"
                            accept="image/png,image/jpeg"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = '';
                              void handleReplyFileSelect(f);
                            }}
                          />
                        </label>

                        <textarea
                          ref={replyTextareaRef}
                          rows={1}
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              void handleSendReply(e);
                            }
                          }}
                          placeholder="اكتب ردك هنا..."
                          className="tickets-scroll max-h-28 min-h-[38px] w-full resize-none overflow-y-auto bg-transparent py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={sendingReply || (!replyText.trim() && !replyFile)}
                        className="touch-target inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#0080FF] px-5 py-3 font-heading text-xs font-extrabold text-white shadow-sm transition hover:bg-[#0861C5] disabled:opacity-50 sm:text-sm"
                      >
                        <Send className="h-4 w-4" />
                        <span>{sendingReply ? 'جاري...' : 'إرسال الرد'}</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-[#141F35]">
                <Headset className="h-7 w-7" />
              </div>
              <h3 className="mt-4 font-heading text-base font-extrabold text-slate-800 dark:text-white">
                اختر تذكرة لعرض المحادثة
              </h3>
              <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
                اختر أي تذكرة من القائمة أو افتح تذكرة دعم جديدة للتواصل معنا.
              </p>
            </div>
          )}
        </section>
          );

          return chatFullscreen && typeof document !== 'undefined'
            ? createPortal(conversationSection, document.body)
            : conversationSection;
        })()}
      </div>

      {/* Gemini-Ready Support Assistant Gate & RAG Chat (AI vs Human + Auto 1-Time Year Fix) */}
      <SupportBotModal
        open={botModalOpen}
        mode={botMode}
        onClose={() => setBotModalOpen(false)}
        onChooseHuman={(draft) => {
          setBotModalOpen(false);
          setTicketPrefill(null);
          setTicketDraft(draft ?? null);
          setDrawerOpen(true);
        }}
      />

      {/* Centered Modal / Bottom Sheet for Creating New Human Support Ticket */}
      <NewTicketDrawer
        open={drawerOpen}
        prefill={ticketPrefill}
        initialDraft={ticketDraft}
        onClose={() => {
          setDrawerOpen(false);
          setTicketPrefill(null);
          setTicketDraft(null);
        }}
        onCreated={(id) => {
          setStatusFilter('all');
          setSelectedId(id);
          setMobileShowChat(true);
        }}
      />

      {/* Image Lightbox Modal */}
      {lightboxUrl &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/85 p-4"
            onClick={() => setLightboxUrl(null)}
          >
            <div className="relative max-h-[90vh] max-w-4xl">
              <button
                type="button"
                onClick={() => setLightboxUrl(null)}
                aria-label="إغلاق المعاينة"
                className="absolute -top-3 -left-3 flex h-9 w-9 items-center justify-center rounded-full bg-white text-slate-900 shadow-lg"
              >
                <X className="h-5 w-5" />
              </button>
              <img
                src={lightboxUrl}
                alt="معاينة المرفق"
                className="max-h-[85vh] w-auto rounded-2xl object-contain"
                onClick={(e) => e.stopPropagation()}
              />
              <div className="mt-2 flex items-center justify-center gap-1.5 text-xs text-slate-300">
                <ImageIcon className="h-3.5 w-3.5" />
                <span>اضغط خارج الصورة للإغلاق</span>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
