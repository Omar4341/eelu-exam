import React, { useMemo, useRef, useState, useEffect } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  BookOpen,
  ClipboardCheck,
  Clock,
  GraduationCap,
  Home,
  LogOut,
  MessageSquare,
  MessageSquareWarning,
  Moon,
  Search,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { EeluMascotLogo } from './BassthalkArt';
import { useApp } from '../context/AppContext';
import { ACADEMIC_YEARS } from '../data/seedData';

const RadiatingSunIcon: React.FC = () => (
  <svg viewBox="0 0 28 28" className="h-6 w-6 text-[#FFE866]" fill="none" aria-hidden="true">
    <circle cx="14" cy="14" r="5.2" stroke="currentColor" strokeWidth="2.4" fill="#FFE866" fillOpacity="0.25" />
    <path
      d="M14 2.5V5.5M14 22.5V25.5M2.5 14H5.5M22.5 14H25.5M5.8 5.8L8 8M20 20L22.2 22.2M22.2 5.8L20 8M8 20L5.8 22.2"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
    />
  </svg>
);

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    currentUser,
    darkMode,
    toggleDarkMode,
    searchQuery,
    setSearchQuery,
    folders,
    exams,
    notifications,
    markAllNotificationsRead,
    signOut,
    signInAsDemo,
  } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  const isExamScreen = location.pathname.startsWith('/exam/');
  const isAuthScreen = location.pathname === '/login' || location.pathname === '/register';
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const yearLabel =
    ACADEMIC_YEARS.find((y) => y.id === currentUser?.academicYearId)?.shortLabel ?? 'الفرقة 2';

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const liveSearchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return { matchedFolders: [], matchedExams: [] };
    const matchedFolders = folders
      .filter(
        (f) =>
          !f.isArchived &&
          (f.title.toLowerCase().includes(q) ||
            f.code.toLowerCase().includes(q) ||
            f.description.toLowerCase().includes(q))
      )
      .slice(0, 4);
    const matchedExams = exams
      .filter((e) => e.isPublished && e.title.toLowerCase().includes(q))
      .slice(0, 4);
    return { matchedFolders, matchedExams };
  }, [searchQuery, folders, exams]);

  const navItems = currentUser
    ? [
        { to: '/', label: 'الرئيسية', icon: Home, end: true },
        { to: '/subjects', label: 'المواد', icon: BookOpen },
        { to: '/results', label: 'نتائجي', icon: ClipboardCheck },
        { to: '/tickets', label: 'الشكاوى', icon: MessageSquareWarning },
      ]
    : [
        { to: '/', label: 'الرئيسية', icon: Home, end: true },
        { to: '/welcome', label: 'المميزات والمواد', icon: Sparkles },
      ];

  if (isExamScreen || isAuthScreen) {
    return <main className="min-h-screen">{children}</main>;
  }

  return (
    <div className="flex min-h-screen flex-col pb-20 md:pb-0">
      {/* Bassthalk Electric Dodger-Blue Floating Pill Navbar */}
      <header className="sticky top-0 z-40 px-2.5 pt-3 sm:px-6 sm:pt-4">
        <div className="bassthalk-nav-shadow mx-auto flex min-h-[72px] max-w-7xl items-center justify-between gap-3 rounded-full bg-[#0080FF] px-4 py-2.5 text-white sm:px-7">
          {/* Right: Mascot Brand + Theme Sun/Moon + Search Pill */}
          <div className="flex items-center gap-3 sm:gap-4">
            <Link to="/" className="transition hover:opacity-95">
              <EeluMascotLogo theme="on-blue" size="md" />
            </Link>

            <button
              type="button"
              onClick={toggleDarkMode}
              title={darkMode ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي'}
              aria-label={darkMode ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي'}
              className="touch-target flex h-10 w-10 items-center justify-center rounded-full bg-white/10 transition hover:scale-105 hover:bg-white/20"
            >
              {darkMode ? <Moon className="h-5 w-5 text-[#FFE866]" /> : <RadiatingSunIcon />}
            </button>

            {/* Search Pill with Instant Dropdown */}
            <div ref={searchWrapRef} className="relative hidden lg:block">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
              <input
                type="search"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchFocused(true);
                }}
                placeholder="ابحث في الموقع..."
                className="w-56 rounded-full bg-[#DCE8F8] py-2 pr-4 pl-9 text-sm font-medium text-slate-900 placeholder:text-slate-600 transition focus:w-68 focus:bg-white focus:outline-none focus:ring-2 focus:ring-white"
              />

              {searchFocused && searchQuery.trim().length > 0 && (
                <div className="absolute right-0 mt-2.5 w-80 rounded-2xl border border-slate-200 bg-white p-3 text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-white">
                  {liveSearchResults.matchedFolders.length === 0 &&
                  liveSearchResults.matchedExams.length === 0 ? (
                    <div className="py-4 text-center text-xs text-slate-500">
                      لا توجد نتائج مطابقة لـ «{searchQuery}»
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {liveSearchResults.matchedFolders.length > 0 && (
                        <div>
                          <div className="mb-1 px-2 text-[11px] font-bold text-slate-400">
                            المواد الدراسية
                          </div>
                          {liveSearchResults.matchedFolders.map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => {
                                setSearchFocused(false);
                                navigate(currentUser ? `/subjects/${f.id}` : '/login');
                              }}
                              className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-right text-xs font-bold hover:bg-blue-50 dark:hover:bg-slate-800"
                            >
                              <span>{f.title}</span>
                              <span className="rounded-md bg-blue-100 px-2 py-0.5 text-[10px] text-[#0080FF] dark:bg-blue-950 dark:text-blue-300">
                                {f.code}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                      {liveSearchResults.matchedExams.length > 0 && (
                        <div>
                          <div className="mb-1 px-2 text-[11px] font-bold text-slate-400">
                            الاختبارات
                          </div>
                          {liveSearchResults.matchedExams.map((ex) => (
                            <button
                              key={ex.id}
                              type="button"
                              onClick={() => {
                                setSearchFocused(false);
                                navigate(currentUser ? `/subjects/${ex.folderId}` : '/login');
                              }}
                              className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-right text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-slate-800"
                            >
                              <span className="truncate">{ex.title}</span>
                              <span className="inline-flex shrink-0 items-center gap-1 text-[10px] text-emerald-700 dark:text-emerald-400">
                                <Clock className="h-3 w-3" />
                                {ex.durationMinutes ? `${ex.durationMinutes} د` : 'مفتوح'}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Center Nav Links (Desktop) */}
          <nav className="hidden items-center gap-1.5 md:flex" aria-label="التنقل الرئيسي">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `rounded-full px-4 py-2 text-sm font-bold transition ${
                    isActive
                      ? 'bg-white text-[#0080FF] shadow-sm'
                      : 'text-white hover:bg-white/15'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
            {currentUser && (
              <NavLink
                to="/welcome"
                className={({ isActive }) =>
                  `rounded-full px-3.5 py-2 text-sm font-bold transition ${
                    isActive
                      ? 'bg-white text-[#0080FF] shadow-sm'
                      : 'text-blue-100 hover:bg-white/15 hover:text-white'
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
                  `flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-extrabold transition ${
                    isActive
                      ? 'bg-[#4BF7A1] text-[#0E335D] shadow-sm'
                      : 'bg-[#0E335D]/70 text-[#4BF7A1] hover:bg-[#0E335D]'
                  }`
                }
              >
                <ShieldCheck className="h-4 w-4" />
                لوحة الأدمن
              </NavLink>
            )}
          </nav>

          {/* Left: Auth Buttons (Guest) OR Notifications + User Pill (Authenticated) */}
          {!currentUser ? (
            <div className="flex items-center gap-2.5">
              <Link
                to="/login"
                className="touch-target inline-flex items-center justify-center rounded-lg border-2 border-[#0E335D] bg-[#0E335D] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#0A2545] sm:text-sm"
              >
                تسجيل الدخول
              </Link>
              <Link
                to="/register"
                className="touch-target inline-flex items-center justify-center rounded-lg border-2 border-[#4BF7A1] bg-[#4BF7A1] px-4 py-2 text-xs font-extrabold text-[#0E335D] transition hover:bg-[#72F9B6] sm:text-sm"
              >
                حساب جديد
              </Link>
            </div>
          ) : (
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
                  <div className="absolute left-0 mt-2.5 w-80 rounded-2xl border border-slate-200 bg-white p-3 text-slate-800 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                    <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                      <span className="font-heading text-sm font-bold">الإشعارات</span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllNotificationsRead}
                          className="text-xs font-bold text-[#0080FF] hover:underline"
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
                                : 'bg-blue-50 font-semibold dark:bg-blue-950/50'
                            }`}
                          >
                            <div className="font-bold text-slate-900 dark:text-white">{n.title}</div>
                            <div className="mt-0.5 text-slate-600 dark:text-slate-300">{n.body}</div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* User Pill (Navy #0E335D + Mint Dot) */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen((v) => !v);
                    setNotifOpen(false);
                  }}
                  className="touch-target flex items-center gap-2 rounded-full bg-[#0E335D] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#092342] sm:text-sm"
                >
                  <span className="h-2 w-2 rounded-full bg-[#4BF7A1]" />
                  <span className="max-w-[130px] truncate">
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
      </header>

      {/* Main Content */}
      <main className="flex-1">{children}</main>

      {/* Bassthalk-Style Clean Footer */}
      <footer className="mt-16 border-t border-slate-200/80 bg-white px-6 pt-12 pb-24 md:px-14 md:pb-12 dark:border-slate-800 dark:bg-[#0D1526]">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-10 md:flex-row md:items-center">
          <div className="space-y-4 md:w-1/2">
            <EeluMascotLogo theme="on-light" size="lg" />
            <p className="max-w-md text-sm leading-relaxed font-medium text-[#013399] dark:text-[#B5ECFF]">
              تم صنع هذه المنصة بهدف تهيئة طلاب جامعة EELU للمذاكرة المنظمة والامتحانات التفاعلية
              مع حفظ تلقائي للإجابات وتصحيح فوري عادل.
            </p>
            <div className="text-xs font-extrabold text-slate-900 dark:text-slate-200">
              جميع الحقوق محفوظة © 2026 — EELU Exams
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

      {/* Floating Bassthalk Support Pill Button (Bottom-Left) */}
      <Link
        to={currentUser ? '/tickets' : '/login'}
        className="touch-target fixed bottom-20 left-4 z-30 flex items-center gap-2.5 rounded-full bg-[#0E64D2] px-5 py-3 text-sm font-bold text-white shadow-[0_10px_25px_rgba(0,100,210,0.42)] transition hover:scale-105 hover:bg-[#0080FF] md:bottom-6 md:left-6"
      >
        <span>تواصل مع الدعم</span>
        <MessageSquare className="h-4 w-4" />
      </Link>

      {/* Mobile Bottom Navigation Bar */}
      {currentUser && (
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
