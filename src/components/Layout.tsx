import React, { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  BookOpen,
  ClipboardCheck,
  GraduationCap,
  HeadphonesIcon,
  Home,
  LogOut,
  MessageSquareWarning,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ACADEMIC_YEARS } from '../data/seedData';

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    currentUser,
    darkMode,
    toggleDarkMode,
    searchQuery,
    setSearchQuery,
    notifications,
    markAllNotificationsRead,
    signOut,
    signInAsDemo,
  } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const isExamScreen = location.pathname.startsWith('/exam/');
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const yearLabel =
    ACADEMIC_YEARS.find((y) => y.id === currentUser?.academicYearId)?.shortLabel ?? 'اختر الفرقة';

  const navItems = [
    { to: '/', label: 'الرئيسية', icon: Home, end: true },
    { to: '/subjects', label: 'المواد', icon: BookOpen },
    { to: '/results', label: 'نتائجي', icon: ClipboardCheck },
    { to: '/tickets', label: 'الشكاوى', icon: MessageSquareWarning },
  ];

  if (isExamScreen) {
    return <main className="min-h-screen">{children}</main>;
  }

  return (
    <div className="min-h-screen pb-24 md:pb-12">
      {/* Floating Royal Blue Pill Navbar (Desktop & Mobile Top Bar) */}
      <header className="sticky top-0 z-40 px-3 pt-3 sm:px-6 sm:pt-4">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 rounded-full bg-gradient-to-l from-[#1251A3] via-[#1565C0] to-[#1976D2] px-4 py-2.5 text-white shadow-[0_12px_32px_-8px_rgba(21,101,192,0.55)]">
          {/* Brand + Theme Toggle + Search */}
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="flex items-center gap-2 rounded-full px-1 py-1 font-heading text-base font-bold tracking-tight text-white transition hover:opacity-90"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15">
                <GraduationCap className="h-5 w-5" />
              </span>
              <span className="hidden sm:inline">EELU Exams</span>
            </Link>

            <button
              type="button"
              onClick={toggleDarkMode}
              title={darkMode ? 'الوضع النهاري' : 'الوضع الليلي'}
              className="touch-target flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-amber-300 transition hover:bg-white/20"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4 text-white" />}
            </button>

            <div className="relative hidden lg:block">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث عن مادة أو اختبار..."
                className="w-56 rounded-full bg-white/95 py-1.5 pr-9 pl-4 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-white/70"
              />
            </div>
          </div>

          {/* Center Nav Links (Desktop) */}
          <nav className="hidden items-center gap-1 md:flex" aria-label="التنقل الرئيسي">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `rounded-full px-4 py-2 text-sm font-medium transition ${
                    isActive
                      ? 'bg-white text-[#1565C0] shadow-sm font-semibold'
                      : 'text-white/90 hover:bg-white/15'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
            {currentUser?.role === 'admin' && (
              <NavLink
                to="/admin"
                className={({ isActive }) =>
                  `flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium transition ${
                    isActive
                      ? 'bg-amber-400 text-slate-950 font-bold shadow-sm'
                      : 'bg-white/15 text-amber-200 hover:bg-white/25'
                  }`
                }
              >
                <ShieldCheck className="h-4 w-4" />
                لوحة الأدمن
              </NavLink>
            )}
          </nav>

          {/* Left Controls: Notifications + User Pill */}
          <div className="flex items-center gap-2">
            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  setProfileMenuOpen(false);
                }}
                className="touch-target relative flex h-10 w-10 items-center justify-center rounded-full bg-white/15 transition hover:bg-white/25"
                aria-label="الإشعارات"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute left-0 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-3 text-slate-800 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                  <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                    <span className="font-heading text-sm font-bold">الإشعارات</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllNotificationsRead}
                        className="text-xs font-medium text-blue-600 hover:underline"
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
                            setNotifOpen(false);
                            if (n.link) navigate(n.link);
                          }}
                          className={`block w-full rounded-xl p-2.5 text-right text-xs transition ${
                            n.isRead
                              ? 'bg-slate-50 dark:bg-slate-800/50'
                              : 'bg-blue-50 font-medium dark:bg-blue-950/50'
                          }`}
                        >
                          <div className="font-semibold text-slate-900 dark:text-white">{n.title}</div>
                          <div className="mt-0.5 text-slate-600 dark:text-slate-300">{n.body}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* User Pill */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="touch-target flex items-center gap-2 rounded-full bg-[#0D3E82]/90 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0B336B] sm:text-sm"
              >
                <span className="max-w-[120px] truncate">
                  {currentUser?.fullName.split(' ')[0]} • {currentUser?.role === 'admin' ? 'أدمن' : yearLabel}
                </span>
              </button>

              {profileMenuOpen && (
                <div className="absolute left-0 mt-2 w-60 rounded-2xl border border-slate-200 bg-white p-2 text-slate-800 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                  <div className="border-b border-slate-100 px-3 py-2 dark:border-slate-800">
                    <div className="text-sm font-bold">{currentUser?.fullName}</div>
                    <div className="text-xs text-slate-500">{currentUser?.email}</div>
                  </div>
                  <Link
                    to="/account"
                    onClick={() => setProfileMenuOpen(false)}
                    className="mt-1 flex items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <User className="h-4 w-4 text-blue-600" />
                    حسابي وإعدادات الفرقة
                  </Link>
                  {/* Quick demo switcher */}
                  <div className="my-1 border-t border-slate-100 pt-1 dark:border-slate-800">
                    <div className="px-3 py-1 text-[11px] font-semibold text-slate-400">
                      تبديل سريع (وضع التجربة)
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        signInAsDemo('stu-ahmed-1');
                        setProfileMenuOpen(false);
                        navigate('/');
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-right text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <GraduationCap className="h-4 w-4 text-blue-600" />
                      عرض كطالب (أحمد • الفرقة 2)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        signInAsDemo('admin-omar-1');
                        setProfileMenuOpen(false);
                        navigate('/admin');
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-right text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <ShieldCheck className="h-4 w-4 text-amber-600" />
                      عرض كأدمن (د. عمر حسن)
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      signOut();
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                  >
                    <LogOut className="h-4 w-4" />
                    تسجيل الخروج
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">{children}</main>

      {/* Floating Support Button (Bottom-Left as in mockup) */}
      <Link
        to="/tickets"
        className="touch-target fixed bottom-20 left-4 z-30 flex items-center gap-2 rounded-full bg-[#1565C0] px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-700/30 transition hover:bg-[#0F4EA0] md:bottom-6 md:left-6"
      >
        <HeadphonesIcon className="h-4 w-4" />
        <span>تواصل مع الدعم</span>
      </Link>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="التنقل السفلي للموبايل"
        className="fixed right-0 bottom-0 left-0 z-40 flex items-center justify-around border-t border-slate-200 bg-white/95 px-2 py-1.5 backdrop-blur md:hidden dark:border-slate-800 dark:bg-slate-900/95"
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
                    ? 'text-[#1565C0] dark:text-blue-400 font-bold'
                    : 'text-slate-500 dark:text-slate-400'
                }`
              }
            >
              <Icon className="mb-0.5 h-5 w-5" />
              {item.label}
            </NavLink>
          );
        })}
        {currentUser?.role === 'admin' ? (
          <NavLink
            to="/admin"
            className={({ isActive }) =>
              `touch-target flex flex-col items-center justify-center rounded-xl px-3 py-1 text-[11px] font-medium transition ${
                isActive ? 'text-amber-600 font-bold' : 'text-slate-500'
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
                isActive ? 'text-[#1565C0] font-bold' : 'text-slate-500'
              }`
            }
          >
            <User className="mb-0.5 h-5 w-5" />
            حسابي
          </NavLink>
        )}
      </nav>
    </div>
  );
};
