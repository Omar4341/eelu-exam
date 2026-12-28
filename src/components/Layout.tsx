import React, { startTransition, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  BookOpen,
  CheckCheck,
  ChevronDown,
  ClipboardCheck,
  Home,
  LogOut,
  MessageSquare,
  MessageSquareWarning,
  ShieldCheck,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { AcademicBackdrop } from './AcademicBackdrop';
import { EtqanMascotLogo } from './BassthalkArt';
import { ModalLayer } from './ModalLayer';
import { PlatformAnnouncementBar } from './PlatformAnnouncementBar';
import { useApp } from '../context/AppContext';
import { ACADEMIC_YEARS } from '../data/academicYears';
import { TEAM_MEMBERS, TEAM_NAME, TEAM_PORTFOLIO_URL } from '../data/teamData';

type LegalDocKey = 'privacy' | 'terms' | 'cookies';

const LEGAL_DOCS: Record<LegalDocKey, { title: string; updated: string; points: string[] }> = {
  privacy: {
    title: 'سياسة الخصوصية',
    updated: 'آخر تحديث: 2026',
    points: [
      'نجمع فقط البيانات اللازمة لتشغيل حسابك الدراسي: الاسم، البريد الإلكتروني، الفرقة الدراسية، وسجل محاولات الامتحانات والدرجات.',
      'جميع بياناتك محمية بسياسات عزل صارمة على مستوى قاعدة البيانات (RLS) ولا يمكن لأي طالب آخر الاطلاع على درجاتك أو إجاباتك أو تذاكر الدعم الخاصة بك.',
      'لا نبيع بياناتك لأي طرف ثالث ولا نعرض أي إعلانات تجارية داخل المنصة.',
      'تُستخدم الصور أو المرفقات التي ترفعها فقط داخل سياق الإجابة المقالية أو تذكرة الدعم، وتُخزَّن في مساحة تخزين خاصة ومحمية.',
    ],
  },
  terms: {
    title: 'شروط الاستخدام',
    updated: 'آخر تحديث: 2026',
    points: [
      'المنصة مخصصة لمساعدة الطلاب في المذاكرة والتدريب على الامتحانات والكويزات بشكل منظم وعادل.',
      'يُمنع مشاركة الحساب بين أكثر من شخص أثناء الامتحان أو محاولة التلاعب بالإجابات أو تجاوز صلاحيات النظام.',
      'تحتفظ إدارة المنصة بحق إيقاف أو حظر أي حساب يثبت إساءة استخدامه أو محاولته الإضرار باستقرار المنصة.',
      'يُسمح للطالب بتصحيح فرقته الدراسية تلقائياً لمرة واحدة في حال الاختيار بالخطأ، وبعدها يتم التعديل عبر تذكرة دعم ومراجعة الأدمن.',
    ],
  },
  cookies: {
    title: 'سياسة ملفات تعريف الارتباط',
    updated: 'آخر تحديث: 2026',
    points: [
      'نستخدم تخزين المتصفح الأساسي فقط للحفاظ على جلسة تسجيل الدخول، تفضيل الوضع الليلي/النهاري، وحفظ مسودة إجاباتك مؤقتاً لحمايتها من انقطاع الإنترنت.',
      'تستخدم المنصة خدمة Cloudflare Turnstile للتحقق الأمني وحماية صفحات الدخول من الروبوتات والهجمات الآلية.',
      'لا نستخدم أي ملفات تعريف تتبّع إعلانية أو تسويقية.',
    ],
  },
};

const UserCircleAvatar: React.FC<{
  role: 'student' | 'admin';
  active?: boolean;
}> = ({ role, active = false }) => {
  const isAdmin = role === 'admin';
  return (
    <span
      className={`relative inline-flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#0B172A] ring-2 transition-all duration-200 sm:h-10 sm:w-10 ${
        active
          ? 'ring-[#0080FF] shadow-[0_0_0_3px_rgba(0,128,255,0.2)] dark:ring-sky-400 dark:shadow-[0_0_0_3px_rgba(56,189,248,0.24)]'
          : 'ring-[#8EC5F6]/95 group-hover:ring-[#0080FF] dark:ring-sky-400/60 dark:group-hover:ring-sky-300'
      }`}
    >
      <img
        src={isAdmin ? '/admin-mascot.webp' : '/student-mascot.webp'}
        width={40}
        height={40}
        decoding="async"
        alt={isAdmin ? 'صورة الأدمن' : 'صورة الطالب'}
        className="h-full w-full object-cover"
      />
    </span>
  );
};

const ThemePillToggle: React.FC<{
  darkMode: boolean;
  onToggle: (e: React.MouseEvent<HTMLButtonElement>) => void;
}> = ({ darkMode, onToggle }) => (
  <button
    type="button"
    role="switch"
    aria-checked={darkMode}
    onClick={onToggle}
    title={darkMode ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي'}
    aria-label={darkMode ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي'}
    dir="ltr"
    className="relative inline-flex h-8 w-[58px] shrink-0 cursor-pointer items-center rounded-full border border-[#a9cde9] bg-sky-100/95 p-1 shadow-inner transition-[background-color,border-color,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#0080FF] hover:shadow-[0_0_0_3px_rgba(0,128,255,0.12)] focus:outline-none focus:ring-2 focus:ring-[#0080FF]/40 active:scale-[0.97] sm:h-10 sm:w-[76px] dark:border-sky-500/35 dark:bg-[#131F38] dark:hover:border-sky-400/70"
  >
    {/* Background Track Icons (Sun left, Moon+Star right) */}
    <span className="pointer-events-none flex w-full items-center justify-between px-0.5 sm:px-1.5">
      {/* Sun Icon */}
      <svg
        viewBox="0 0 24 24"
        className="h-3.5 w-3.5 scale-75 opacity-0 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] sm:h-[18px] sm:w-[18px] dark:scale-100 dark:text-slate-400 dark:opacity-85"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="4" fill="currentColor" />
        <path
          d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>

      {/* Crescent Moon + 4-Point Sparkle Star */}
      <svg
        viewBox="0 0 24 24"
        className="h-3.5 w-3.5 scale-100 text-sky-700/65 opacity-90 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] sm:h-[18px] sm:w-[18px] dark:scale-75 dark:opacity-0"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M19.5 14.2A7.2 7.2 0 0 1 9.8 4.5a7.2 7.2 0 1 0 9.7 9.7Z"
          fill="currentColor"
        />
        <path
          d="M17.5 4.2l.65 1.85 1.85.65-1.85.65-.65 1.85-.65-1.85L15 6.7l1.85-.65.65-1.85Z"
          fill="currentColor"
        />
      </svg>
    </span>

    {/* Larger Sliding Circular Thumb with Crossfading & Rotating Sun/Moon */}
    <span
      className="pointer-events-none absolute top-1 left-1 flex h-6 w-6 translate-x-0 items-center justify-center rounded-full bg-white shadow-[0_4px_12px_rgba(14,51,93,0.22)] transition-transform duration-350 ease-[cubic-bezier(0.34,1.28,0.64,1)] sm:h-8 sm:w-8 dark:translate-x-[26px] dark:shadow-[0_4px_14px_rgba(0,0,0,0.45)] sm:dark:translate-x-[36px]"
    >
      {/* Moon inside thumb */}
      <svg
        viewBox="0 0 24 24"
        className="absolute h-3.5 w-3.5 scale-50 -rotate-90 text-[#0E335D] opacity-0 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] sm:h-[18px] sm:w-[18px] dark:scale-100 dark:rotate-0 dark:opacity-100"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M19.5 14.2A7.2 7.2 0 0 1 9.8 4.5a7.2 7.2 0 1 0 9.7 9.7Z"
          fill="currentColor"
        />
        <path
          d="M17.5 4.2l.65 1.85 1.85.65-1.85.65-.65 1.85-.65-1.85L15 6.7l1.85-.65.65-1.85Z"
          fill="currentColor"
        />
      </svg>

      {/* Sun inside thumb */}
      <svg
        viewBox="0 0 24 24"
        className="absolute h-3.5 w-3.5 scale-100 rotate-0 text-[#F59E0B] opacity-100 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] sm:h-[18px] sm:w-[18px] dark:scale-50 dark:rotate-90 dark:opacity-0"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="4.2" fill="currentColor" />
        <path
          d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      </svg>
    </span>
  </button>
);

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    currentUser,
    darkMode,
    toggleDarkMode,
    announcement,
    tickets,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    signOut,
  } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocKey | null>(null);
  const [isScrolled, setIsScrolled] = useState(false);
  const [dismissedAt, setDismissedAt] = useState<string | null>(null);
  const notifContainerRef = useRef<HTMLDivElement | null>(null);
  const profileContainerRef = useRef<HTMLDivElement | null>(null);
  const desktopNavRef = useRef<HTMLElement | null>(null);
  const topChromeRef = useRef<HTMLDivElement | null>(null);
  const [topChromeHeight, setTopChromeHeight] = useState(75);
  const menuHeight = `calc(100dvh - ${topChromeHeight + 24}px)`;
  const [navIndicator, setNavIndicator] = useState<{
    left: number;
    width: number;
    visible: boolean;
    animated: boolean;
  }>({ left: 0, width: 0, visible: false, animated: false });

  const isExamScreen = location.pathname.startsWith('/exam/');
  const isAuthScreen = location.pathname === '/login' || location.pathname === '/register';
  const isTicketsScreen =
    location.pathname === '/tickets' || location.pathname.startsWith('/tickets/');
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const openTicketsCount =
    currentUser?.role === 'admin' ? tickets.filter((t) => t.status === 'open').length : 0;
  const yearLabel =
    ACADEMIC_YEARS.find((y) => y.id === currentUser?.academicYearId)?.shortLabel ?? 'الفرقة 2';

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setIsScrolled((prev) => {
        if (!prev && y > 56) return true;
        if (prev && y < 16) return false;
        return prev;
      });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!notifOpen && !profileMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (notifOpen && notifContainerRef.current && !notifContainerRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (
        profileMenuOpen &&
        profileContainerRef.current &&
        !profileContainerRef.current.contains(target)
      ) {
        setProfileMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotifOpen(false);
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [notifOpen, profileMenuOpen]);

  // Smoothly slide active navbar indicator pill & underline between links
  useLayoutEffect(() => {
    const navEl = desktopNavRef.current;
    if (!navEl) return;

    const updateIndicator = (shouldAnimate: boolean) => {
      const activeLink = navEl.querySelector<HTMLElement>('a[data-nav-tab="true"][aria-current="page"]');
      if (!activeLink) {
        setNavIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev));
        return;
      }
      const navRect = navEl.getBoundingClientRect();
      const linkRect = activeLink.getBoundingClientRect();
      setNavIndicator((prev) => ({
        left: linkRect.left - navRect.left,
        width: linkRect.width,
        visible: true,
        animated: shouldAnimate && prev.visible,
      }));
    };

    updateIndicator(true);
    const onResize = () => updateIndicator(false);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [location.pathname, currentUser?.userId, openTicketsCount]);

  const navItems: Array<{
    to: string;
    label: string;
    icon: React.FC<{ className?: string }>;
    end?: boolean;
    badge?: number;
  }> = currentUser
    ? [
        { to: '/', label: 'الرئيسية', icon: Home, end: true },
        { to: '/subjects', label: 'المواد', icon: BookOpen },
        { to: '/results', label: 'نتائجي', icon: ClipboardCheck },
        {
          to: '/tickets',
          label: 'الشكاوى',
          icon: MessageSquareWarning,
          badge: openTicketsCount,
        },
      ]
    : [
        { to: '/', label: 'الرئيسية', icon: Home, end: true },
        { to: '/subjects', label: 'المواد والامتحانات', icon: BookOpen },
        { to: '/welcome', label: 'عن المنصة', icon: Sparkles },
      ];

  const handleThemeToggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const root = document.documentElement;
    const nextDark = !root.classList.contains('dark');
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> };
    };

    if (prefersReduced || typeof doc.startViewTransition !== 'function') {
      root.classList.add('theme-switching');
      root.classList.toggle('dark', nextDark);
      root.style.colorScheme = nextDark ? 'dark' : 'light';
      startTransition(() => toggleDarkMode(nextDark));
      window.setTimeout(() => root.classList.remove('theme-switching'), 220);
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(rect.left + rect.width / 2);
    const y = Math.round(rect.top + rect.height / 2);
    const maxRadius = Math.ceil(
      Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
    );

    // Pause inner transitions & ambient backdrop during the GPU circular wave capture so it runs at smooth 60fps
    // WITHOUT calling flushSync() on the entire React tree!
    root.classList.add('theme-wave-active');
    const transition = doc.startViewTransition(() => {
      root.classList.toggle('dark', nextDark);
      root.style.colorScheme = nextDark ? 'dark' : 'light';
    });

    void transition.ready
      .then(() => {
        root.animate(
          {
            clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${maxRadius}px at ${x}px ${y}px)`],
          },
          {
            duration: 360,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)',
          }
        );
      })
      .catch(() => undefined);

    void transition.finished
      .catch(() => undefined)
      .finally(() => {
        root.classList.remove('theme-wave-active');
        startTransition(() => toggleDarkMode(root.classList.contains('dark')));
      });
  };

  const hasActiveAnnouncement =
    Boolean(announcement) && dismissedAt !== announcement?.updatedAt;
  const hasActiveUrgent =
    hasActiveAnnouncement && announcement?.type === 'critical';

  // Measure combined fixed top chrome (announcement bar + navbar) so page content is pushed down cleanly without overlap
  useLayoutEffect(() => {
    if (isExamScreen || isAuthScreen) return;
    const el = topChromeRef.current;
    if (!el) return;

    const updateHeight = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h > 0) setTopChromeHeight(h);
    };

    updateHeight();

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateHeight);
      observer.observe(el);
    }
    window.addEventListener('resize', updateHeight);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateHeight);
    };
  }, [
    hasActiveAnnouncement,
    announcement?.type,
    announcement?.title,
    announcement?.message,
    isExamScreen,
    isAuthScreen,
  ]);

  if (isExamScreen) {
    return (
      <div className="min-h-screen">
        {hasActiveUrgent && announcement && (
          <PlatformAnnouncementBar
            announcement={announcement}
            onDismiss={() => setDismissedAt(announcement.updatedAt)}
            sticky
          />
        )}
        <main className="min-h-screen">{children}</main>
      </div>
    );
  }

  if (isAuthScreen) {
    return <main className="min-h-screen">{children}</main>;
  }

  return (
    <div className="relative flex min-h-screen flex-col">
      {/* Subtle Animated Academic Knowledge Background */}
      <div className="print:hidden">
        <AcademicBackdrop />
      </div>

      {/* Fixed Top Chrome Stack: Platform Announcement Top Bar (all 4 types) + Frosted Glass Navbar below it */}
      <div ref={topChromeRef} className="fixed top-0 right-0 left-0 z-40 flex flex-col print:hidden">
        {hasActiveAnnouncement && announcement && (
          <PlatformAnnouncementBar
            announcement={announcement}
            onDismiss={() => setDismissedAt(announcement.updatedAt)}
          />
        )}

        {/* Full-Width Frosted Glass Navbar (Always sits cleanly below any active announcement bar) */}
        <header
          className={`w-full border-b backdrop-blur-md transition-shadow duration-300 ${
            isScrolled
              ? 'border-[#b9d7ee]/90 bg-[#e6f3fc]/92 shadow-[0_14px_34px_-16px_rgba(14,51,93,0.18)] dark:border-slate-800/90 dark:bg-[#0B1324]/90 dark:shadow-[0_16px_38px_-14px_rgba(0,0,0,0.6)]'
              : 'border-[#b9d7ee]/70 bg-[#e6f3fc]/86 shadow-[0_4px_20px_-14px_rgba(14,51,93,0.09)] dark:border-slate-800/60 dark:bg-[#0B1324]/84'
          }`}
        >
        <div className="mx-auto flex min-h-[74px] max-w-7xl items-center justify-between gap-2 px-3 py-2 sm:gap-3 sm:px-6 lg:px-8 xl:grid xl:grid-cols-[1fr_auto_1fr]">
          {/* Right (RTL Start): Official Mascot Brand Lockup */}
          <div className="flex shrink-0 items-center gap-2 sm:gap-3 xl:justify-self-start">
            <Link to="/" className="transition-opacity hover:opacity-85">
              <span className="sm:hidden">
                <EtqanMascotLogo layout="horizontal" size="sm" />
              </span>
              <span className="hidden sm:inline-flex">
                <EtqanMascotLogo layout="horizontal" size="md" />
              </span>
            </Link>
          </div>

          {/* Center Nav Links (Desktop lg+ — Gliding Active Pill & Underline) */}
          <nav
            ref={desktopNavRef}
            className="relative hidden items-center gap-1 lg:flex xl:justify-self-center"
            aria-label="التنقل الرئيسي"
          >
            {/* Gliding Active Highlight Pill + Bottom Bar */}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-0 bottom-0 left-0 rounded-xl bg-[#0080FF]/10 dark:bg-sky-400/12 ${
                navIndicator.animated
                  ? 'transition-[transform,width,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'
                  : 'transition-opacity duration-200'
              } ${navIndicator.visible ? 'opacity-100' : 'opacity-0'}`}
              style={{
                width: `${navIndicator.width}px`,
                transform: `translate3d(${navIndicator.left}px, 0, 0)`,
              }}
            >
              <span className="absolute inset-x-3 bottom-0.5 h-[2.5px] rounded-full bg-[#0080FF] shadow-[0_0_10px_rgba(0,128,255,0.45)] dark:bg-sky-400 dark:shadow-[0_0_10px_rgba(56,189,248,0.5)]" />
            </span>

            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                data-nav-tab="true"
                className={({ isActive }) =>
                  `relative z-10 inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-bold transition-colors duration-200 active:scale-[0.97] ${
                    isActive
                      ? 'text-[#0080FF] dark:text-sky-400'
                      : 'text-slate-700 hover:text-[#0080FF] dark:text-slate-200 dark:hover:text-sky-400'
                  }`
                }
              >
                <span>{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-500 px-1.5 text-[11px] font-black text-white shadow-xs">
                    {item.badge}
                  </span>
                )}
              </NavLink>
            ))}
            {currentUser && (
              <NavLink
                to="/welcome"
                data-nav-tab="true"
                className={({ isActive }) =>
                  `relative z-10 inline-flex shrink-0 items-center whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-bold transition-colors duration-200 active:scale-[0.97] ${
                    isActive
                      ? 'text-[#0080FF] dark:text-sky-400'
                      : 'text-slate-600 hover:text-[#0080FF] dark:text-slate-300 dark:hover:text-sky-400'
                  }`
                }
              >
                عن المنصة
              </NavLink>
            )}
            {currentUser?.role === 'admin' && (
              <NavLink
                to="/admin"
                className={({ isActive }) =>
                  `mr-1 flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-extrabold transition-all duration-200 ${
                    isActive
                      ? 'bg-[#0080FF] text-white shadow-sm'
                      : 'bg-blue-50/90 text-[#0066CC] ring-1 ring-blue-200/80 hover:bg-blue-100/80 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-400/25 dark:hover:bg-sky-500/25'
                  }`
                }
              >
                <ShieldCheck className="h-4 w-4" />
                لوحة الأدمن
              </NavLink>
            )}
          </nav>

          {/* Left (RTL End): Theme Toggle + Auth Buttons OR Clean Notifications Bell + Profile Avatar & Name */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5 xl:justify-self-end">
            <ThemePillToggle darkMode={darkMode} onToggle={handleThemeToggle} />

            {!currentUser ? (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <Link
                  to="/login"
                  className="touch-target inline-flex items-center justify-center whitespace-nowrap rounded-xl border border-slate-200/90 bg-white/80 px-2.5 py-2 text-xs font-bold text-[#0066CC] shadow-xs backdrop-blur-md transition hover:scale-[1.03] hover:border-blue-300 hover:bg-blue-50/60 sm:px-4 sm:text-sm dark:border-slate-700 dark:bg-slate-800/80 dark:text-sky-300 dark:hover:bg-slate-800"
                >
                  <span className="sm:hidden">دخول</span>
                  <span className="hidden sm:inline">تسجيل الدخول</span>
                </Link>
                <Link
                  to="/register"
                  className="touch-target inline-flex items-center justify-center whitespace-nowrap rounded-xl bg-gradient-to-l from-[#0080FF] to-[#0061CC] px-2.5 py-2 text-xs font-extrabold text-white shadow-sm transition hover:scale-[1.03] hover:brightness-110 sm:px-4 sm:text-sm"
                >
                  إنشاء حساب
                </Link>
              </div>
            ) : (
              <div className="relative flex items-center gap-1 sm:gap-2">
                {/* Clean Outlined Notification Bell (No heavy box, No search icon) */}
                <div className="sm:relative" ref={notifContainerRef}>
                  <button
                    type="button"
                    onClick={() => {
                      setNotifOpen((v) => !v);
                      setProfileMenuOpen(false);
                    }}
                    aria-expanded={notifOpen}
                    aria-haspopup="menu"
                    aria-label="الإشعارات"
                    title="الإشعارات"
                    className={`touch-target relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full transition-all duration-200 active:scale-[0.95] ${
                      notifOpen
                        ? 'bg-[#0080FF]/12 text-[#0080FF] dark:bg-sky-400/15 dark:text-sky-300'
                        : 'text-[#0E335D] hover:bg-[#0080FF]/10 hover:text-[#0080FF] dark:text-slate-100 dark:hover:bg-white/10 dark:hover:text-sky-300'
                    }`}
                  >
                    <Bell className="h-[22px] w-[22px]" strokeWidth={2.05} />
                    {unreadCount > 0 && (
                      <span className="absolute top-1 right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-black text-white shadow-xs ring-2 ring-[#e6f3fc] dark:ring-[#0B1324]">
                        {unreadCount > 9 ? '+9' : unreadCount}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <div style={{ maxHeight: menuHeight }} className="nav-dropdown-enter min-h-0 overscroll-contain flex flex-col overflow-hidden absolute top-full left-0 mt-3 w-[320px] max-w-[calc(100vw-24px)] origin-top-left rounded-2xl border border-[#c8dff2] bg-white/98 p-3 text-slate-800 shadow-[0_24px_48px_-14px_rgba(14,51,93,0.24)] backdrop-blur-xl dark:border-slate-700/80 dark:bg-[#0D1526]/98 dark:text-slate-100 dark:shadow-[0_24px_54px_-12px_rgba(0,0,0,0.75)]">
                      <div className="mb-2.5 flex shrink-0 items-center justify-between border-b border-slate-200/80 pb-2.5 dark:border-slate-700/70">
                        <div className="flex items-center gap-2">
                          <Bell className="h-4 w-4 text-[#0080FF] dark:text-sky-400" />
                          <span className="font-heading text-sm font-extrabold text-slate-900 dark:text-white">
                            الإشعارات{unreadCount > 0 ? ` (${unreadCount})` : ''}
                          </span>
                        </div>
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={markAllNotificationsRead}
                            className="cursor-pointer rounded-lg px-2 py-1 text-xs font-bold text-[#0080FF] transition hover:bg-blue-50 dark:text-sky-400 dark:hover:bg-sky-500/10"
                          >
                            تحديد الكل كمقروء
                          </button>
                        )}
                      </div>
                      {notifications.length === 0 ? (
                        <div className="py-8 text-center">
                          <Bell className="mx-auto mb-2 h-7 w-7 text-slate-300 dark:text-slate-600" />
                          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                            لا توجد إشعارات جديدة حالياً
                          </p>
                        </div>
                      ) : (
                        <div className="tickets-scroll min-h-0 max-h-72 overscroll-contain space-y-2 overflow-y-auto pl-0.5">
                          {notifications.map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => {
                                if (!n.isRead) {
                                  markNotificationRead(n.id);
                                }
                                setNotifOpen(false);
                                if (n.link) navigate(n.link);
                              }}
                              className={`block w-full cursor-pointer rounded-xl border p-2.5 text-right text-xs transition ${
                                n.isRead
                                  ? 'border-slate-200/70 bg-slate-50/75 opacity-80 hover:opacity-100 dark:border-slate-800 dark:bg-slate-800/45'
                                  : 'border-blue-200/90 bg-blue-50/85 font-semibold hover:bg-blue-100/70 dark:border-sky-500/35 dark:bg-sky-500/12 dark:hover:bg-sky-500/20'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                                  {!n.isRead && (
                                    <span className="h-2 w-2 shrink-0 rounded-full bg-[#0080FF] dark:bg-sky-400" />
                                  )}
                                  <span>{n.title}</span>
                                </div>
                                {n.isRead ? (
                                  <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                    <CheckCheck className="h-3.5 w-3.5" />
                                    مقروء
                                  </span>
                                ) : (
                                  <span className="shrink-0 rounded-full bg-[#0080FF]/12 px-1.5 py-0.5 text-[10px] font-extrabold text-[#0080FF] dark:bg-sky-400/20 dark:text-sky-300">
                                    جديد
                                  </span>
                                )}
                              </div>
                              <div className="mt-1 leading-relaxed text-slate-600 dark:text-slate-300">
                                {n.body}
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Circular Profile Avatar + Visible Name Trigger & Clean RTL Dropdown */}
                <div className="relative" ref={profileContainerRef}>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen((v) => !v);
                      setNotifOpen(false);
                    }}
                    aria-expanded={profileMenuOpen}
                    aria-haspopup="menu"
                    className={`group touch-target flex cursor-pointer items-center gap-2 rounded-full py-1 pr-1 pl-2 transition-all duration-200 sm:gap-2.5 sm:pl-3 ${
                      profileMenuOpen
                        ? 'bg-[#0080FF]/12 dark:bg-white/10'
                        : 'hover:bg-[#0080FF]/8 dark:hover:bg-white/7'
                    }`}
                  >
                    <div className="relative">
                      <UserCircleAvatar role={currentUser.role} active={profileMenuOpen} />
                      <span
                        aria-hidden="true"
                        className="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-[#e6f3fc] dark:ring-[#0B1324]"
                      />
                    </div>

                    <div className="flex flex-col text-right leading-tight">
                      <span
                        dir="auto"
                        className="max-w-[78px] truncate text-[13px] font-extrabold text-[#0E335D] sm:hidden dark:text-white"
                      >
                        {currentUser.fullName.trim().split(/\s+/)[0]}
                      </span>
                      <span
                        dir="auto"
                        className="hidden max-w-[140px] truncate text-[13px] font-extrabold text-[#0E335D] sm:block dark:text-white"
                      >
                        {currentUser.role === 'admin'
                          ? currentUser.fullName
                          : currentUser.fullName.split(' ').slice(0, 2).join(' ')}
                      </span>
                      <span className="hidden text-[11px] font-semibold text-slate-500 sm:block dark:text-slate-400">
                        {currentUser.role === 'admin' ? 'أدمن المنصة' : yearLabel}
                      </span>
                    </div>

                    <ChevronDown
                      className={`hidden h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200 sm:block dark:text-slate-400 ${
                        profileMenuOpen ? 'rotate-180 text-[#0080FF] dark:text-sky-400' : ''
                      }`}
                    />
                  </button>

                  {profileMenuOpen && (
                    <div
                      role="menu"
                      style={{ maxHeight: menuHeight }} className="nav-dropdown-enter min-h-0 overscroll-contain overflow-y-auto absolute left-0 mt-3 w-[272px] max-w-[calc(100vw-24px)] origin-top-left rounded-2xl border border-[#c8dff2] bg-white/98 p-2.5 text-slate-800 shadow-[0_24px_48px_-14px_rgba(14,51,93,0.24)] backdrop-blur-xl dark:border-slate-700/80 dark:bg-[#0D1526]/98 dark:text-slate-100 dark:shadow-[0_24px_54px_-12px_rgba(0,0,0,0.78)]"
                    >
                      {/* Top Primary Link: الرئيسية */}
                      <Link
                        to="/"
                        role="menuitem"
                        onClick={() => setProfileMenuOpen(false)}
                        className={`touch-target flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[15px] font-bold transition ${
                          location.pathname === '/'
                            ? 'bg-[#0080FF]/10 text-[#0066CC] dark:bg-sky-400/12 dark:text-white'
                            : 'text-slate-800 hover:bg-slate-100/90 dark:text-slate-100 dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        <Home className="h-[19px] w-[19px] shrink-0 text-[#0080FF] dark:text-sky-400" />
                        <span>الصفحة الرئيسية</span>
                      </Link>

                      {/* Crisp Rounded Divider */}
                      <div className="mx-3 my-2 h-[1.5px] rounded-full bg-slate-200/85 dark:bg-slate-700/70" />

                      {/* Full Name Greeting */}
                      <div className="px-3.5 pt-1 pb-2.5 text-right">
                        <div className="font-heading text-[15px] leading-snug font-black text-slate-900 dark:text-white">
                          أهلاً {currentUser.fullName}
                        </div>
                        <div className="mt-0.5 truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {currentUser.role === 'admin' ? 'مدير المنصة' : yearLabel} ·{' '}
                          {currentUser.email}
                        </div>
                      </div>

                      {/* Main Menu Links */}
                      <div className="space-y-0.5">
                        <Link
                          to="/account"
                          role="menuitem"
                          onClick={() => setProfileMenuOpen(false)}
                          className={`touch-target flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[15px] font-bold transition ${
                            location.pathname === '/account'
                              ? 'bg-[#0080FF]/10 text-[#0066CC] dark:bg-sky-400/12 dark:text-white'
                              : 'text-slate-800 hover:bg-slate-100/90 dark:text-slate-100 dark:hover:bg-white/[0.06]'
                          }`}
                        >
                          <User className="h-[19px] w-[19px] shrink-0 text-[#0080FF] dark:text-sky-400" />
                          <span>حسابي</span>
                        </Link>

                        <Link
                          to="/subjects"
                          role="menuitem"
                          onClick={() => setProfileMenuOpen(false)}
                          className={`touch-target flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[15px] font-bold transition ${
                            location.pathname.startsWith('/subjects')
                              ? 'bg-[#0080FF]/10 text-[#0066CC] dark:bg-sky-400/12 dark:text-white'
                              : 'text-slate-800 hover:bg-slate-100/90 dark:text-slate-100 dark:hover:bg-white/[0.06]'
                          }`}
                        >
                          <BookOpen className="h-[19px] w-[19px] shrink-0 text-[#0080FF] dark:text-sky-400" />
                          <span>موادي</span>
                        </Link>

                        <Link
                          to="/results"
                          role="menuitem"
                          onClick={() => setProfileMenuOpen(false)}
                          className={`touch-target flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[15px] font-bold transition ${
                            location.pathname.startsWith('/results')
                              ? 'bg-[#0080FF]/10 text-[#0066CC] dark:bg-sky-400/12 dark:text-white'
                              : 'text-slate-800 hover:bg-slate-100/90 dark:text-slate-100 dark:hover:bg-white/[0.06]'
                          }`}
                        >
                          <ClipboardCheck className="h-[19px] w-[19px] shrink-0 text-[#0080FF] dark:text-sky-400" />
                          <span>نتائجي</span>
                        </Link>

                        <Link
                          to="/tickets"
                          role="menuitem"
                          onClick={() => setProfileMenuOpen(false)}
                          className={`touch-target flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-[15px] font-bold transition ${
                            isTicketsScreen
                              ? 'bg-[#0080FF]/10 text-[#0066CC] dark:bg-sky-400/12 dark:text-white'
                              : 'text-slate-800 hover:bg-slate-100/90 dark:text-slate-100 dark:hover:bg-white/[0.06]'
                          }`}
                        >
                          <span className="flex items-center gap-3">
                            <MessageSquareWarning className="h-[19px] w-[19px] shrink-0 text-[#0080FF] dark:text-sky-400" />
                            <span>الشكاوى والدعم</span>
                          </span>
                          {openTicketsCount > 0 && (
                            <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-500 px-1.5 text-[11px] font-black text-white">
                              {openTicketsCount}
                            </span>
                          )}
                        </Link>

                        <Link
                          to="/welcome"
                          role="menuitem"
                          onClick={() => setProfileMenuOpen(false)}
                          className={`touch-target flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[15px] font-bold transition ${
                            location.pathname === '/welcome'
                              ? 'bg-[#0080FF]/10 text-[#0066CC] dark:bg-sky-400/12 dark:text-white'
                              : 'text-slate-800 hover:bg-slate-100/90 dark:text-slate-100 dark:hover:bg-white/[0.06]'
                          }`}
                        >
                          <Sparkles className="h-[19px] w-[19px] shrink-0 text-[#0080FF] dark:text-sky-400" />
                          <span>عن المنصة</span>
                        </Link>

                        {currentUser.role === 'admin' && (
                          <Link
                            to="/admin"
                            role="menuitem"
                            onClick={() => setProfileMenuOpen(false)}
                            className={`touch-target flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[15px] font-bold transition ${
                              location.pathname.startsWith('/admin')
                                ? 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300'
                                : 'text-slate-800 hover:bg-slate-100/90 dark:text-slate-100 dark:hover:bg-white/[0.06]'
                            }`}
                          >
                            <ShieldCheck className="h-[19px] w-[19px] shrink-0 text-emerald-600 dark:text-emerald-400" />
                            <span>لوحة تحكم الأدمن</span>
                          </Link>
                        )}
                      </div>

                      {/* Bottom Sign Out */}
                      <div className="mx-3 my-2 h-px bg-slate-200/80 dark:bg-slate-800" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          signOut();
                          navigate('/');
                        }}
                        className="touch-target mt-1 flex w-full cursor-pointer items-center gap-3 rounded-xl px-3.5 py-2.5 text-[15px] font-bold text-rose-600 transition hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/12"
                      >
                        <LogOut className="h-[19px] w-[19px] shrink-0" />
                        <span>تسجيل خروج</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
        </header>
      </div>

      {/* Dynamic spacer matching exact fixed top chrome height (announcement bar + navbar) */}
      <div style={{ height: `${topChromeHeight}px` }} aria-hidden="true" className="print:hidden" />

      {/* Main Content (Smooth Route Entrance — no z-index trap so z-50 modals/fullscreen sit cleanly above navbar) */}
      <main className="relative flex-1">
        <div key={location.pathname} className="page-route-enter">
          {children}
        </div>
      </main>

      {/* Clean Footer */}
      <footer className="relative z-10 mt-16 border-t border-[#b2d2ec] bg-[#cde5f7] px-6 pt-12 pb-[132px] md:px-14 lg:pb-12 print:hidden dark:border-slate-800 dark:bg-[#0D1526]">
        <div className="mx-auto max-w-6xl">
          <div className="flex flex-col items-start justify-between gap-10 md:flex-row md:items-center">
            <div className="space-y-4 md:w-1/2">
              <EtqanMascotLogo theme="on-light" size="lg" />
              <p className="max-w-md text-sm leading-relaxed font-medium text-[#013399] dark:text-[#B5ECFF]">
                تم صنع هذه المنصة بهدف تهيئة الطلاب للمذاكرة المنظمة والامتحانات التفاعلية
                مع حفظ تلقائي للإجابات وتصحيح فوري عادل.
              </p>
              <div className="text-xs font-extrabold text-slate-900 dark:text-slate-200">
                جميع الحقوق محفوظة © 2026 — إتقان (ETQAN)
              </div>
            </div>

            <div className="grid w-full grid-cols-2 gap-8 sm:grid-cols-3 md:w-1/2">
              <div className="space-y-2.5 text-sm">
                <div className="font-heading font-extrabold text-[#013399] dark:text-[#83E2FF]">
                  الصفحات
                </div>
                <div className="flex flex-col space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <Link to="/" className="hover:text-[#005CC8] dark:hover:text-sky-300">
                    الرئيسية
                  </Link>
                  <Link to="/subjects" className="hover:text-[#005CC8] dark:hover:text-sky-300">
                    {currentUser ? 'المواد الدراسية' : 'المواد والامتحانات'}
                  </Link>
                  {currentUser && (
                    <Link to="/results" className="hover:text-[#005CC8] dark:hover:text-sky-300">
                      نتائجي ومراجعاتي
                    </Link>
                  )}
                  <Link to="/welcome" className="hover:text-[#005CC8] dark:hover:text-sky-300">
                    عن المنصة وفريق العمل
                  </Link>
                </div>
              </div>

              <div className="space-y-2.5 text-sm">
                <div className="font-heading font-extrabold text-[#013399] dark:text-[#83E2FF]">
                  {currentUser ? 'الدعم والحساب' : 'ابدأ الآن'}
                </div>
                <div className="flex flex-col space-y-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {currentUser ? (
                    <>
                      <Link to="/account" className="hover:text-[#005CC8] dark:hover:text-sky-300">
                        ملفي وحسابي
                      </Link>
                      <Link to="/tickets" className="hover:text-[#005CC8] dark:hover:text-sky-300">
                        الشكاوى والدعم الفني
                      </Link>
                      {currentUser.role === 'admin' && (
                        <Link to="/admin" className="hover:text-[#005CC8] dark:hover:text-sky-300">
                          لوحة تحكم الأدمن
                        </Link>
                      )}
                    </>
                  ) : (
                    <>
                      <Link to="/login" className="hover:text-[#005CC8] dark:hover:text-sky-300">
                        تسجيل الدخول
                      </Link>
                      <Link to="/register" className="hover:text-[#005CC8] dark:hover:text-sky-300">
                        إنشاء حساب جديد
                      </Link>
                      <Link to="/welcome#team-ao-nexus" className="hover:text-[#005CC8] dark:hover:text-sky-300">
                        فريق التطوير
                      </Link>
                    </>
                  )}
                </div>
              </div>

              <div className="col-span-2 space-y-2.5 text-sm sm:col-span-1">
                <div className="font-heading font-extrabold text-[#013399] dark:text-[#83E2FF]">
                  مميزات المنصة
                </div>
                <ul className="space-y-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <li className="flex items-start gap-2 leading-relaxed">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0080FF] dark:bg-sky-400" />
                    <span>حفظ تلقائي لإجاباتك حتى عند انقطاع الإنترنت</span>
                  </li>
                  <li className="flex items-start gap-2 leading-relaxed">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0080FF] dark:bg-sky-400" />
                    <span>تصحيح فوري وشرح واضح لكل سؤال</span>
                  </li>
                  <li className="flex items-start gap-2 leading-relaxed">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0080FF] dark:bg-sky-400" />
                    <span>محاضرات وملخصات منظمة حسب فرقتك</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          {/* Quiet Team Ao Nexus Credit & Legal Bar */}
          <div className="mt-9 flex flex-col items-start justify-between gap-4 border-t border-[#b2d2ec]/90 pt-5 sm:flex-row sm:flex-wrap sm:items-center lg:pl-48 dark:border-slate-800/90">
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                to="/welcome#team-ao-nexus"
                className="group inline-flex items-center gap-3 rounded-2xl px-1.5 py-1 transition hover:bg-white/45 dark:hover:bg-slate-800/50"
              >
                <span className="flex -space-x-2 space-x-reverse">
                  {TEAM_MEMBERS.map((member) => (
                    <img
                      key={member.id}
                      src={member.smallAvatarUrl}
                      width={28}
                      height={28}
                      decoding="async"
                      alt={member.name}
                      loading="lazy"
                      className="h-7 w-7 rounded-full object-cover ring-2 ring-[#cde5f7] transition-transform duration-200 group-hover:scale-105 dark:ring-[#0D1526]"
                    />
                  ))}
                </span>
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  تم تطوير المنصة بواسطة{' '}
                  <span
                    dir="ltr"
                    className="inline-block font-brand text-sm font-black text-[#013399] transition group-hover:text-[#0080FF] dark:text-[#83E2FF] dark:group-hover:text-sky-300"
                  >
                    {TEAM_NAME}
                  </span>
                </span>
              </Link>
              <a
                href={TEAM_PORTFOLIO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full border border-[#013399]/20 bg-white/65 px-3 py-1 text-[11px] font-extrabold text-[#013399] transition hover:bg-[#013399] hover:text-white dark:border-sky-400/25 dark:bg-slate-800/80 dark:text-sky-300 dark:hover:bg-sky-500 dark:hover:text-slate-950"
              >
                <span>بورتفوليو الفريق</span>
                <span aria-hidden="true">↗</span>
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-bold text-slate-600 dark:text-slate-400">
              <button
                type="button"
                onClick={() => setLegalDoc('privacy')}
                className="cursor-pointer transition hover:text-[#005CC8] dark:hover:text-sky-300"
              >
                سياسة الخصوصية
              </button>
              <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
              <button
                type="button"
                onClick={() => setLegalDoc('terms')}
                className="cursor-pointer transition hover:text-[#005CC8] dark:hover:text-sky-300"
              >
                شروط الاستخدام
              </button>
              <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
              <button
                type="button"
                onClick={() => setLegalDoc('cookies')}
                className="cursor-pointer transition hover:text-[#005CC8] dark:hover:text-sky-300"
              >
                ملفات تعريف الارتباط
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* Compact Legal Policy Modal */}
      {legalDoc && (
        <ModalLayer
          onDismiss={() => setLegalDoc(null)}
          onClick={() => setLegalDoc(null)}
          className="z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
        >
          <div
            dir="rtl"
            onClick={(e) => e.stopPropagation()}
            className="app-card w-full max-w-lg overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#0D1526]"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
              <div>
                <h2 className="font-heading text-base font-black text-slate-900 dark:text-white">
                  {LEGAL_DOCS[legalDoc].title}
                </h2>
                <p className="mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  منصة إتقان (ETQAN) — {LEGAL_DOCS[legalDoc].updated}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLegalDoc(null)}
                aria-label="إغلاق"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ul className="space-y-3 p-5 text-sm leading-relaxed font-medium text-slate-700 dark:text-slate-200">
              {LEGAL_DOCS[legalDoc].points.map((point, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0080FF] dark:bg-sky-400" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
            <div className="flex justify-end border-t border-slate-100 px-5 py-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setLegalDoc(null)}
                className="cursor-pointer rounded-xl bg-[#0080FF] px-5 py-2 text-xs font-extrabold text-white transition hover:bg-[#0861C5]"
              >
                حسناً، فهمت
              </button>
            </div>
          </div>
        </ModalLayer>
      )}

      {/* Floating Support Pill Button (Hidden on /tickets and for Admin) */}
      {!isTicketsScreen && currentUser?.role !== 'admin' && (
        <Link
          to={currentUser ? '/tickets' : '/login'}
          className="touch-target fixed bottom-20 left-4 z-30 flex items-center gap-2.5 rounded-full bg-[#0E64D2] px-5 py-3 text-sm font-bold text-white shadow-[0_10px_25px_rgba(0,100,210,0.42)] transition hover:scale-105 hover:bg-[#0080FF] lg:bottom-6 lg:left-6 print:hidden"
        >
          <span>تواصل مع الدعم</span>
          <MessageSquare className="h-4 w-4" />
        </Link>
      )}

      {/* Mobile & Tablet Bottom Navigation Bar (Students, Admins & Guests) */}
      <nav
        aria-label="التنقل السفلي للموبايل"
        className="fixed right-0 bottom-0 left-0 z-40 flex items-center justify-around border-t border-[#b9d7ee] bg-[#e6f3fc]/95 px-2 py-1.5 backdrop-blur lg:hidden print:hidden dark:border-slate-800 dark:bg-slate-900/95"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `touch-target flex flex-col items-center justify-center rounded-xl px-2.5 py-1 text-[11px] font-medium transition ${
                  isActive
                    ? 'font-extrabold text-[#0080FF] dark:text-[#48CFFF]'
                    : 'text-slate-500 dark:text-slate-400'
                }`
              }
            >
              <Icon className="mb-0.5 h-5 w-5" />
              {item.to === '/subjects' && !currentUser ? 'المواد' : item.label}
            </NavLink>
          );
        })}
        {currentUser ? (
          currentUser.role === 'admin' ? (
            <NavLink
              to="/admin"
              className={({ isActive }) =>
                `touch-target flex flex-col items-center justify-center rounded-xl px-3 py-1 text-[11px] font-medium transition ${
                  isActive ? 'font-extrabold text-emerald-600' : 'text-slate-500'
                }`
              }
            >
              <ShieldCheck className="mb-0.5 h-5 w-5" />
              الأدمن
            </NavLink>
          ) : (
            <NavLink
              to="/account"
              className={({ isActive }) =>
                `touch-target flex flex-col items-center justify-center rounded-xl px-3 py-1 text-[11px] font-medium transition ${
                  isActive ? 'font-extrabold text-[#0080FF]' : 'text-slate-500'
                }`
              }
            >
              <User className="mb-0.5 h-5 w-5" />
              حسابي
            </NavLink>
          )
        ) : (
          <NavLink
            to="/login"
            className={({ isActive }) =>
              `touch-target flex flex-col items-center justify-center rounded-xl px-3 py-1 text-[11px] font-medium transition ${
                isActive ? 'font-extrabold text-[#0080FF]' : 'text-slate-500 dark:text-slate-400'
              }`
            }
          >
            <User className="mb-0.5 h-5 w-5" />
            دخول
          </NavLink>
        )}
      </nav>
    </div>
  );
};
