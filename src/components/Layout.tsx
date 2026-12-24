import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  CheckCheck,
  ClipboardCheck,
  GraduationCap,
  Home,
  Info,
  LogOut,
  Megaphone,
  MessageSquare,
  MessageSquareWarning,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { AcademicBackdrop } from './AcademicBackdrop';
import { EeluMascotLogo } from './BassthalkArt';
import { useApp } from '../context/AppContext';
import { ACADEMIC_YEARS } from '../data/seedData';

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
    className="relative inline-flex h-10 w-[76px] shrink-0 cursor-pointer items-center rounded-full border border-[#a9cde9] bg-sky-100/95 p-1 shadow-inner transition-[background-color,border-color,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#0080FF] hover:shadow-[0_0_0_3px_rgba(0,128,255,0.12)] focus:outline-none focus:ring-2 focus:ring-[#0080FF]/40 active:scale-[0.97] dark:border-sky-500/35 dark:bg-[#131F38] dark:hover:border-sky-400/70"
  >
    {/* Background Track Icons (Sun left, Moon+Star right) */}
    <span className="pointer-events-none flex w-full items-center justify-between px-1.5">
      {/* Sun Icon */}
      <svg
        viewBox="0 0 24 24"
        className={`h-[18px] w-[18px] transition-all duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          !darkMode ? 'scale-75 opacity-0' : 'scale-100 text-slate-400 opacity-85'
        }`}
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
        className={`h-[18px] w-[18px] transition-all duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          darkMode ? 'scale-75 opacity-0' : 'scale-100 text-sky-700/65 opacity-90'
        }`}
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
      className={`pointer-events-none absolute top-1 left-1 flex h-8 w-8 items-center justify-center rounded-full bg-white shadow-[0_4px_12px_rgba(14,51,93,0.22)] transition-transform duration-500 ease-[cubic-bezier(0.34,1.28,0.64,1)] dark:shadow-[0_4px_14px_rgba(0,0,0,0.45)] ${
        darkMode ? 'translate-x-[36px]' : 'translate-x-0'
      }`}
    >
      {/* Moon inside thumb */}
      <svg
        viewBox="0 0 24 24"
        className={`absolute h-[18px] w-[18px] text-[#0E335D] transition-all duration-450 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          darkMode ? 'scale-100 rotate-0 opacity-100' : 'scale-50 -rotate-90 opacity-0'
        }`}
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
        className={`absolute h-[18px] w-[18px] text-[#F59E0B] transition-all duration-450 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          darkMode ? 'scale-50 rotate-90 opacity-0' : 'scale-100 rotate-0 opacity-100'
        }`}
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
    signInAsDemo,
  } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [dismissedAt, setDismissedAt] = useState<string | null>(null);
  const notifContainerRef = useRef<HTMLDivElement | null>(null);
  const profileContainerRef = useRef<HTMLDivElement | null>(null);
  const desktopNavRef = useRef<HTMLElement | null>(null);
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
      ];

  const handleThemeToggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void> };
    };

    if (prefersReduced || typeof doc.startViewTransition !== 'function') {
      document.documentElement.classList.add('theme-switching');
      toggleDarkMode();
      window.setTimeout(() => document.documentElement.classList.remove('theme-switching'), 450);
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const maxRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    const transition = doc.startViewTransition(() => {
      flushSync(() => {
        toggleDarkMode();
      });
    });

    void transition.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${maxRadius}px at ${x}px ${y}px)`],
        },
        {
          duration: 540,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          pseudoElement: '::view-transition-new(root)',
        }
      );
    });
  };

  if (isExamScreen || isAuthScreen) {
    return <main className="min-h-screen">{children}</main>;
  }

  return (
    <div className="relative flex min-h-screen flex-col pb-20 md:pb-0">
      {/* Subtle Animated Academic Knowledge Background */}
      <AcademicBackdrop />

      {/* Fixed Full-Width Frosted Glass Navbar (Calm, Zero-Jitter, Light & Dark) */}
      <header
        className={`fixed top-0 right-0 left-0 z-40 border-b backdrop-blur-md transition-shadow duration-300 ${
          isScrolled
            ? 'border-[#b9d7ee]/90 bg-[#e6f3fc]/92 shadow-[0_14px_34px_-16px_rgba(14,51,93,0.18)] dark:border-slate-800/90 dark:bg-[#0B1324]/90 dark:shadow-[0_16px_38px_-14px_rgba(0,0,0,0.6)]'
            : 'border-[#b9d7ee]/70 bg-[#e6f3fc]/86 shadow-[0_4px_20px_-14px_rgba(14,51,93,0.09)] dark:border-slate-800/60 dark:bg-[#0B1324]/84'
        }`}
      >
        <div className="mx-auto flex min-h-[76px] max-w-7xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:px-8 md:grid md:grid-cols-[1fr_auto_1fr]">
          {/* Right (RTL Start): Official Mascot Brand Lockup */}
          <div className="flex items-center gap-3 md:justify-self-start">
            <Link to="/" className="transition-opacity hover:opacity-85">
              <EeluMascotLogo layout="horizontal" size="md" />
            </Link>
          </div>

          {/* Center Nav Links (Desktop — Gliding Active Pill & Underline) */}
          <nav
            ref={desktopNavRef}
            className="relative hidden items-center gap-1 md:flex md:justify-self-center"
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
                  `relative z-10 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-bold transition-colors duration-200 active:scale-[0.97] ${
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
                  `relative z-10 inline-flex items-center rounded-xl px-3.5 py-2 text-sm font-bold transition-colors duration-200 active:scale-[0.97] ${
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
                  `mr-1 flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-extrabold transition-all duration-200 ${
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

          {/* Left (RTL End): Theme Toggle + Auth Buttons OR Notifications + User Pill */}
          <div className="flex items-center gap-2 sm:gap-2.5 md:justify-self-end">
            <ThemePillToggle darkMode={darkMode} onToggle={handleThemeToggle} />

            {!currentUser ? (
              <div className="flex items-center gap-2">
                <Link
                  to="/login"
                  className="touch-target inline-flex items-center justify-center rounded-xl border border-slate-200/90 bg-white/80 px-3.5 py-2 text-xs font-bold text-[#0066CC] shadow-xs backdrop-blur-md transition hover:scale-[1.03] hover:border-blue-300 hover:bg-blue-50/60 sm:px-4 sm:text-sm dark:border-slate-700 dark:bg-slate-800/80 dark:text-sky-300 dark:hover:bg-slate-800"
                >
                  تسجيل الدخول
                </Link>
                <Link
                  to="/register"
                  className="touch-target inline-flex items-center justify-center rounded-xl bg-gradient-to-l from-[#0080FF] to-[#0061CC] px-3.5 py-2 text-xs font-extrabold text-white shadow-sm transition hover:scale-[1.03] hover:brightness-110 sm:px-4 sm:text-sm"
                >
                  إنشاء حساب
                </Link>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                {/* Notifications */}
                <div className="relative" ref={notifContainerRef}>
                  <button
                    type="button"
                    onClick={() => {
                      setNotifOpen((v) => !v);
                      setProfileMenuOpen(false);
                    }}
                    className="touch-target relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200/85 bg-white/80 text-slate-700 transition hover:border-blue-300 hover:text-[#0080FF] dark:border-slate-700/85 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-sky-500/50 dark:hover:text-sky-400"
                    aria-label="الإشعارات"
                  >
                    <Bell className="h-4 w-4" />
                    {unreadCount > 0 && (
                      <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white">
                        {unreadCount}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <div className="absolute left-0 mt-2.5 w-80 rounded-2xl border border-slate-200 bg-white p-3 text-slate-800 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                      <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                        <span className="font-heading text-sm font-bold">
                          الإشعارات{unreadCount > 0 ? ` (${unreadCount})` : ''}
                        </span>
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={markAllNotificationsRead}
                            className="text-xs font-bold text-[#0080FF] hover:underline dark:text-sky-400"
                          >
                            تحديد الكل كمقروء
                          </button>
                        )}
                      </div>
                      {notifications.length === 0 ? (
                        <p className="py-6 text-center text-xs text-slate-500">لا توجد إشعارات جديدة</p>
                      ) : (
                        <div className="max-h-64 space-y-2 overflow-y-auto">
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
                              className={`block w-full rounded-xl border p-2.5 text-right text-xs transition ${
                                n.isRead
                                  ? 'border-slate-200/70 bg-slate-50/75 opacity-80 hover:opacity-100 dark:border-slate-800 dark:bg-slate-800/45'
                                  : 'border-blue-200/90 bg-blue-50/90 font-semibold hover:bg-blue-100/70 dark:border-sky-500/35 dark:bg-sky-500/12 dark:hover:bg-sky-500/20'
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
                              <div className="mt-1 text-slate-600 dark:text-slate-300">{n.body}</div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* User Pill */}
                <div className="relative" ref={profileContainerRef}>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen((v) => !v);
                      setNotifOpen(false);
                    }}
                    className="touch-target flex items-center gap-2 rounded-xl border border-slate-200/90 bg-slate-50/90 px-3.5 py-2 text-xs font-bold text-slate-800 shadow-xs transition hover:border-blue-300 hover:bg-blue-50/50 sm:text-sm dark:border-slate-700/90 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:border-sky-500/50"
                  >
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    <span className="max-w-[125px] truncate">
                      {currentUser.fullName.split(' ')[0]} •{' '}
                      {currentUser.role === 'admin' ? 'أدمن' : yearLabel}
                    </span>
                  </button>

                  {profileMenuOpen && (
                    <div className="absolute left-0 mt-2.5 w-64 rounded-2xl border border-slate-200 bg-white p-2 text-slate-800 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                      <div className="border-b border-slate-100 px-3 py-2 dark:border-slate-800">
                        <div className="text-sm font-bold">{currentUser.fullName}</div>
                        <div className="text-xs text-slate-500">{currentUser.email}</div>
                      </div>
                      <Link
                        to="/account"
                        onClick={() => setProfileMenuOpen(false)}
                        className="mt-1 flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <User className="h-4 w-4 text-[#0080FF]" />
                        حسابي وإعدادات الفرقة
                      </Link>
                      <Link
                        to="/welcome"
                        onClick={() => setProfileMenuOpen(false)}
                        className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Sparkles className="h-4 w-4 text-emerald-500" />
                        الصفحة التعريفية للمنصة
                      </Link>

                      <div className="my-1 border-t border-slate-100 pt-1 dark:border-slate-800">
                        <div className="px-3 py-1 text-[11px] font-bold text-slate-400">
                          تبديل سريع (وضع التجربة)
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            signInAsDemo('stu-ahmed-1');
                            setProfileMenuOpen(false);
                            navigate('/');
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-right text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <GraduationCap className="h-4 w-4 text-[#0080FF]" />
                          طالب (أحمد • الفرقة 2)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            signInAsDemo('admin-omar-1');
                            setProfileMenuOpen(false);
                            navigate('/admin');
                          }}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-right text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <ShieldCheck className="h-4 w-4 text-amber-500" />
                          أدمن (د. عمر حسن)
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          signOut();
                          navigate('/');
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      >
                        <LogOut className="h-4 w-4" />
                        تسجيل الخروج
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Constant spacer matching fixed glass navbar height */}
      <div className="h-[77px]" aria-hidden="true" />

      {/* Editorial Refined Platform Announcement Banner (Visible to Users & Admin) */}
      {announcement && dismissedAt !== announcement.updatedAt && (() => {
        const themeMap = {
          event: {
            bar: 'bg-emerald-500',
            glow: 'bg-emerald-500/12',
            iconBox: 'bg-emerald-500/10 text-emerald-600 dark:bg-emerald-400/10 dark:text-emerald-400 ring-1 ring-emerald-500/20',
            badge: 'text-emerald-700 bg-emerald-50 border-emerald-200/80 dark:text-emerald-300 dark:bg-emerald-500/10 dark:border-emerald-500/25',
            badgeText: 'حدث بالمنصة',
            dot: 'bg-emerald-500',
            Icon: Megaphone,
          },
          info: {
            bar: 'bg-[#0080FF]',
            glow: 'bg-[#0080FF]/12',
            iconBox: 'bg-blue-500/10 text-[#0080FF] dark:bg-sky-400/10 dark:text-sky-400 ring-1 ring-blue-500/20',
            badge: 'text-[#0066CC] bg-blue-50 border-blue-200/80 dark:text-sky-300 dark:bg-sky-500/10 dark:border-sky-500/25',
            badgeText: 'تنويه هام',
            dot: 'bg-[#0080FF]',
            Icon: Info,
          },
          warning: {
            bar: 'bg-amber-500',
            glow: 'bg-amber-500/12',
            iconBox: 'bg-amber-500/10 text-amber-600 dark:bg-amber-400/10 dark:text-amber-400 ring-1 ring-amber-500/20',
            badge: 'text-amber-800 bg-amber-50 border-amber-200/80 dark:text-amber-300 dark:bg-amber-500/10 dark:border-amber-500/25',
            badgeText: 'تحذير',
            dot: 'bg-amber-500',
            Icon: AlertTriangle,
          },
          critical: {
            bar: 'bg-rose-500',
            glow: 'bg-rose-500/12',
            iconBox: 'bg-rose-500/10 text-rose-600 dark:bg-rose-400/10 dark:text-rose-400 ring-1 ring-rose-500/20',
            badge: 'text-rose-700 bg-rose-50 border-rose-200/80 dark:text-rose-300 dark:bg-rose-500/10 dark:border-rose-500/25',
            badgeText: 'تنبيه عاجل',
            dot: 'bg-rose-500',
            Icon: ShieldAlert,
          },
        }[announcement.type];
        const BannerIcon = themeMap.Icon;

        return (
          <div className="announcement-banner-enter mx-auto w-full max-w-6xl px-4 pt-3 sm:px-6">
            <div className="relative flex items-center justify-between gap-4 overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 py-3.5 pr-5 pl-4 shadow-[0_12px_32px_-12px_rgba(15,23,42,0.12)] backdrop-blur-md dark:border-slate-800 dark:bg-[#0F172A]/95 dark:shadow-[0_16px_36px_-12px_rgba(0,0,0,0.45)]">
              {/* Refined Right Vertical Accent Hairline */}
              <div className={`absolute top-0 right-0 bottom-0 w-1 ${themeMap.bar}`} />
              {/* Subtle Ambient Corner Glow */}
              <div
                className={`pointer-events-none absolute -top-12 right-4 h-28 w-28 rounded-full blur-2xl ${themeMap.glow}`}
              />

              <div className="relative z-10 flex min-w-0 flex-1 items-center gap-3.5">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${themeMap.iconBox}`}
                >
                  <BannerIcon className="h-[18px] w-[18px]" />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${themeMap.badge}`}
                    >
                      <span className={`h-1.5 w-1.5 animate-pulse rounded-full ${themeMap.dot}`} />
                      {themeMap.badgeText}
                    </span>
                    <span className="font-heading text-sm font-bold tracking-tight text-slate-900 dark:text-slate-50">
                      {announcement.title}
                    </span>
                  </div>
                  {announcement.message && (
                    <p className="mt-0.5 truncate text-xs text-slate-600 sm:text-[13px] dark:text-slate-400">
                      {announcement.message}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setDismissedAt(announcement.updatedAt)}
                aria-label="إغلاق التنبيه"
                className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        );
      })()}

      {/* Main Content (Smooth Route Entrance) */}
      <main className="relative z-10 flex-1">
        <div key={location.pathname} className="page-route-enter">
          {children}
        </div>
      </main>

      {/* Clean Footer */}
      <footer className="relative z-10 mt-16 border-t border-[#b2d2ec] bg-[#cde5f7] px-6 pt-12 pb-24 md:px-14 md:pb-12 dark:border-slate-800 dark:bg-[#0D1526]">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-10 md:flex-row md:items-center">
          <div className="space-y-4 md:w-1/2">
            <EeluMascotLogo theme="on-light" size="lg" />
            <p className="max-w-md text-sm leading-relaxed font-medium text-[#013399] dark:text-[#B5ECFF]">
              تم صنع هذه المنصة بهدف تهيئة طلاب جامعة EELU للمذاكرة المنظمة والامتحانات التفاعلية
              مع حفظ تلقائي للإجابات وتصحيح فوري عادل.
            </p>
            <div className="text-xs font-extrabold text-slate-900 dark:text-slate-200">
              جميع الحقوق محفوظة © 2026 — EELU EXAMS
            </div>
          </div>

          <div className="grid w-full grid-cols-2 gap-8 sm:grid-cols-3 md:w-1/2">
            <div className="space-y-2.5 text-sm">
              <div className="font-heading font-extrabold text-[#013399] dark:text-[#83E2FF]">
                الصفحات
              </div>
              <div className="flex flex-col space-y-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <Link to="/" className="hover:text-[#0080FF]">
                  الرئيسية
                </Link>
                <Link to="/welcome" className="hover:text-[#0080FF]">
                  إزاي المنصة بتشتغل؟
                </Link>
                <Link to="/subjects" className="hover:text-[#0080FF]">
                  المواد الدراسية
                </Link>
                <Link to="/results" className="hover:text-[#0080FF]">
                  نتائجي ومراجعاتي
                </Link>
              </div>
            </div>

            <div className="space-y-2.5 text-sm">
              <div className="font-heading font-extrabold text-[#013399] dark:text-[#83E2FF]">
                الدعم والحساب
              </div>
              <div className="flex flex-col space-y-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <Link to="/tickets" className="hover:text-[#0080FF]">
                  الشكاوى والدعم الفني
                </Link>
                <Link to="/login" className="hover:text-[#0080FF]">
                  تسجيل الدخول
                </Link>
                <Link to="/register" className="hover:text-[#0080FF]">
                  إنشاء حساب جديد
                </Link>
              </div>
            </div>

            <div className="col-span-2 space-y-2.5 text-sm sm:col-span-1">
              <div className="font-heading font-extrabold text-[#013399] dark:text-[#83E2FF]">
                مميزات الامتحان
              </div>
              <div className="flex flex-col space-y-1.5 text-xs text-slate-500 dark:text-slate-400">
                <span>• حفظ لحظي حتى مع انقطاع النت</span>
                <span>• معادلات KaTeX وكود برمجي LTR</span>
                <span>• توزيع درجات متساوٍ ومراجعة</span>
              </div>
            </div>
          </div>
        </div>
      </footer>

      {/* Floating Support Pill Button (Hidden on /tickets and for Admin) */}
      {!isTicketsScreen && currentUser?.role !== 'admin' && (
        <Link
          to={currentUser ? '/tickets' : '/login'}
          className="touch-target fixed bottom-20 left-4 z-30 flex items-center gap-2.5 rounded-full bg-[#0E64D2] px-5 py-3 text-sm font-bold text-white shadow-[0_10px_25px_rgba(0,100,210,0.42)] transition hover:scale-105 hover:bg-[#0080FF] md:bottom-6 md:left-6"
        >
          <span>تواصل مع الدعم</span>
          <MessageSquare className="h-4 w-4" />
        </Link>
      )}

      {/* Mobile Bottom Navigation Bar */}
      {currentUser && (
        <nav
          aria-label="التنقل السفلي للموبايل"
          className="fixed right-0 bottom-0 left-0 z-40 flex items-center justify-around border-t border-[#b9d7ee] bg-[#e6f3fc]/95 px-2 py-1.5 backdrop-blur md:hidden dark:border-slate-800 dark:bg-slate-900/95"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `touch-target flex flex-col items-center justify-center rounded-xl px-3 py-1 text-[11px] font-medium transition ${
                    isActive
                      ? 'font-extrabold text-[#0080FF] dark:text-[#48CFFF]'
                      : 'text-slate-500 dark:text-slate-400'
                  }`
                }
              >
                <Icon className="mb-0.5 h-5 w-5" />
                {item.label}
              </NavLink>
            );
          })}
          {currentUser.role === 'admin' ? (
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
          )}
        </nav>
      )}
    </div>
  );
};
