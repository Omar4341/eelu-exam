import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Globe,
  GraduationCap,
  Lock,
  Sparkles,
} from 'lucide-react';
import { EtqanDrawnWordmark } from '../components/BassthalkArt';
import { useApp } from '../context/AppContext';
import { ACADEMIC_YEARS } from '../data/academicYears';
import { TEAM_NAME } from '../data/teamData';

const YEAR_CARD_ACCENTS: Record<number, { gradient: string; tab: string }> = {
  1: {
    gradient: 'from-[#062554] via-[#0B4B9E] to-[#0080FF]',
    tab: 'bg-[#0B4B9E]',
  },
  2: {
    gradient: 'from-[#171E54] via-[#2D3A8C] to-[#4F46E5]',
    tab: 'bg-[#2D3A8C]',
  },
  3: {
    gradient: 'from-[#0B2D48] via-[#0F5278] to-[#0284C7]',
    tab: 'bg-[#0F5278]',
  },
  4: {
    gradient: 'from-[#063A32] via-[#0B6656] to-[#0FA968]',
    tab: 'bg-[#0B6656]',
  },
};

export const LandingPage: React.FC = () => {
  const { currentUser, folders, exams } = useApp();

  return (
    <div className="space-y-14">
      {/* 1. Contained Rounded Royal-Blue Hero Card */}
      <section className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 sm:pt-8">
        <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-bl from-[#062454] via-[#0B4696] to-[#0073E6] px-6 py-10 text-white shadow-[0_24px_60px_-20px_rgba(6,36,84,0.45)] sm:px-10 sm:py-12 lg:px-14 lg:py-14 dark:from-[#061836] dark:via-[#0A316B] dark:to-[#0852A8] dark:shadow-[0_28px_64px_-18px_rgba(0,0,0,0.65)]">
          {/* Soft Ambient Glow */}
          <div
            aria-hidden="true"
            className="hero-glow-orb pointer-events-none absolute top-1/2 left-1/3 h-[340px] w-[520px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(56,189,248,0.22)_0%,rgba(6,36,84,0)_70%)]"
          />

          {/* Angled Golden Corner Ribbon */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-7 -left-11 z-20 w-44 -rotate-45 bg-[#FACC15] py-1.5 text-center font-heading text-xs font-black tracking-wide text-[#082046] shadow-md sm:top-7 sm:-left-10"
          >
            دليلك للتفوق
          </div>

          <div className="relative z-10 grid grid-cols-1 items-center gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:gap-12">
            {/* Right Side (RTL): Display Title + Copy + 2 CTAs */}
            <div className="text-center lg:text-right">
              <h1 className="font-heading text-3xl leading-[1.28] font-black text-white sm:text-5xl lg:text-[3.35rem]">
                <span className="hero-enter-1 block">مرحباً بك في</span>
                <span className="hero-enter-2 relative mt-2 inline-flex justify-center lg:justify-start">
                  <EtqanDrawnWordmark variant="hero" />
                </span>
              </h1>

              <p className="hero-enter-3 mx-auto mt-4 max-w-xl text-sm leading-relaxed font-semibold text-blue-100/90 sm:text-lg lg:mx-0">
                تجميع شامل للامتحانات السابقة والكويزات والملخصات — اختار فرقتك، جرّب الامتحانات
                المتاحة فوراً، وراجع درجاتك وشرح كل سؤال بسهولة.
              </p>

              <div className="hero-enter-3 mt-7 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
                {currentUser ? (
                  <Link
                    to="/"
                    className="touch-target inline-flex items-center justify-center rounded-xl bg-[#FACC15] px-7 py-3 font-heading text-sm font-black text-[#082046] shadow-lg shadow-black/15 transition hover:-translate-y-0.5 hover:bg-[#FDE047] sm:text-base"
                  >
                    اذهب إلى لوحة مذاكرتك
                  </Link>
                ) : (
                  <>
                    <Link
                      to="/register"
                      className="touch-target inline-flex items-center justify-center rounded-xl bg-[#FACC15] px-7 py-3 font-heading text-sm font-black text-[#082046] shadow-lg shadow-black/15 transition hover:-translate-y-0.5 hover:bg-[#FDE047] sm:text-base"
                    >
                      ابدأ رحلتك الآن
                    </Link>
                    <a
                      href="#guest-years"
                      className="touch-target inline-flex items-center justify-center rounded-xl border border-white/55 bg-white/5 px-6 py-3 font-heading text-sm font-bold text-white backdrop-blur-xs transition hover:border-white hover:bg-white/15 sm:text-base"
                    >
                      تصفح وجرّب الامتحانات كزائر
                    </a>
                  </>
                )}
              </div>
            </div>

            {/* Left Side (RTL): Framed Showcase Card */}
            <div className="mx-auto w-full max-w-[290px] sm:max-w-[315px] lg:mr-auto lg:ml-0">
              <div className="relative overflow-hidden rounded-[24px] border border-white/30 bg-gradient-to-b from-[#072B63]/85 via-[#0B3F8A]/80 to-[#051B3E]/95 p-5 shadow-[0_24px_50px_-14px_rgba(3,14,36,0.55)] backdrop-blur-md">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-1/2 h-44 w-44 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#38BDF8]/20 blur-2xl"
                />

                <div
                  dir="ltr"
                  className="relative z-10 flex items-center justify-between rounded-full border border-white/25 bg-white/10 px-3.5 py-1.5 text-[11px] font-semibold text-blue-100/90"
                >
                  <span className="truncate">etqan.etqan-ao.workers.dev</span>
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#FACC15]" />
                </div>

                <div className="relative z-10 my-5 flex justify-center">
                  <img
                    src="/etqan-logo-180.webp"
                    srcSet="/etqan-logo-180.webp 180w, /etqan-logo.webp 256w"
                    sizes="(min-width: 640px) 164px, 145px"
                    width={164}
                    height={144}
                    fetchPriority="high"
                    decoding="async"
                    alt="شعار منصة إتقان"
                    className="hero-float-a h-32 w-auto object-contain drop-shadow-[0_14px_24px_rgba(0,0,0,0.35)] sm:h-36"
                  />
                </div>

                <div className="relative z-10 pb-1 text-center">
                  <div className="font-heading text-xl leading-tight font-black text-white">
                    جمعنالك كل حاجة
                    <span className="mt-1 block text-[#FACC15]">في حتة واحدة</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Live 4-Year Quick Explorer — Immediate Action for Guests (Unique to Home) */}
      <section id="guest-years" className="mx-auto max-w-6xl scroll-mt-24 space-y-6 px-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-heading text-2xl font-black text-slate-900 sm:text-3xl dark:text-white">
              اختار فرقتك وابدأ المعاينة فوراً
            </h2>
            <p className="mt-1 text-sm font-medium text-slate-600 dark:text-slate-300">
              افتح مجلد فرقتك لاستكشاف المواد والامتحانات المفتوحة للزوار بدون تسجيل دخول.
            </p>
          </div>
          <Link
            to="/welcome"
            className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0080FF] hover:underline dark:text-[#83E2FF]"
          >
            <span>إزاي المنصة بتشتغل وفريق التطوير</span>
            <ArrowLeft className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {ACADEMIC_YEARS.map((yr) => {
            const yearRootFolders = folders.filter(
              (f) => !f.isArchived && !f.parentId && f.academicYearId === yr.id
            );
            const guestAllowedFolders = yearRootFolders.filter((f) => Boolean(f.allowGuest));
            const guestAllowedExams = exams.filter((e) => {
              if (!e.isPublished || !e.allowGuest) return false;
              const fld = folders.find((f) => f.id === e.folderId);
              return fld?.academicYearId === yr.id;
            });
            const yTheme = YEAR_CARD_ACCENTS[yr.id] ?? YEAR_CARD_ACCENTS[1];

            return (
              <Link
                key={yr.id}
                to={`/subjects?year=${yr.id}`}
                className="group relative flex flex-col pt-2.5 text-right focus:outline-none"
              >
                <div
                  aria-hidden="true"
                  className={`mr-5 h-3 w-24 rounded-t-xl ${yTheme.tab} opacity-85 transition-opacity group-hover:opacity-100`}
                />
                <div className="etqan-folder-card flex flex-1 flex-col overflow-hidden rounded-3xl rounded-tr-xl border border-slate-200/90 bg-white shadow-[0_10px_28px_-14px_rgba(14,51,93,0.12)] group-focus-visible:ring-2 group-focus-visible:ring-[#0080FF] dark:border-slate-800 dark:bg-[#0E1627] dark:shadow-[0_14px_34px_-16px_rgba(0,0,0,0.5)]">
                  <div
                    className={`relative flex h-32 w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-bl ${yTheme.gradient} p-4 text-white`}
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 opacity-[0.12]"
                      style={{
                        backgroundImage:
                          'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.85) 1px, transparent 0)',
                        backgroundSize: '18px 18px',
                      }}
                    />
                    <div className="relative z-10 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/25 bg-white/15 shadow-lg backdrop-blur-md transition-transform duration-300 group-hover:-translate-y-1 group-hover:scale-105">
                      <GraduationCap className="h-6 w-6 text-white" />
                    </div>
                    <span className="relative z-10 mt-2 rounded-full bg-white/15 px-3 py-0.5 font-mono text-[11px] font-black text-white backdrop-blur-xs">
                      YEAR {yr.id}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-4.5">
                    <div>
                      <h3 className="font-heading text-lg font-black text-slate-900 transition-colors group-hover:text-[#0080FF] dark:text-white dark:group-hover:text-sky-400">
                        {yr.nameAr}
                      </h3>
                      <p className="mt-1 text-xs font-bold text-slate-500 dark:text-slate-400">
                        {yearRootFolders.length === 0
                          ? 'تصفح مواد الفرقة'
                          : `${yearRootFolders.length} مادة دراسية`}
                      </p>
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800/90">
                      {guestAllowedFolders.length > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                          <Globe className="h-3 w-3" />
                          <span>
                            {guestAllowedFolders.length} متاحة
                            {guestAllowedExams.length > 0
                              ? ` · ${guestAllowedExams.length} اختبار`
                              : ''}
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                          <Lock className="h-3 w-3" />
                          <span>للمسجلين فقط</span>
                        </span>
                      )}

                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EAF4FF] text-[#0080FF] transition group-hover:-translate-x-1 group-hover:bg-[#0080FF] group-hover:text-white dark:bg-blue-950/60 dark:text-sky-400 dark:group-hover:bg-[#0080FF] dark:group-hover:text-white">
                        <ArrowLeft className="h-4 w-4" />
                      </span>
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 3. Bespoke Product-Native 3-Pillar Showcase (Real Mini UI Snapshots) */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {/* Pillar 1: Live Auto-Save Preview */}
          <div className="group flex flex-col overflow-hidden rounded-[24px] border border-slate-200/90 bg-white shadow-[0_14px_34px_-22px_rgba(14,51,93,0.22)] transition duration-300 hover:-translate-y-1 hover:border-[#0080FF]/40 dark:border-slate-800 dark:bg-[#0D1526]">
            <div className="relative overflow-hidden border-b border-slate-100 bg-gradient-to-bl from-[#EAF4FF] via-[#F4F9FF] to-white px-5 py-5 dark:border-slate-800/80 dark:from-[#0A254E]/75 dark:via-[#0D1C38] dark:to-[#0D1526]">
              <div className="rounded-2xl border border-blue-200/80 bg-white/95 p-3.5 shadow-xs dark:border-sky-500/20 dark:bg-[#091224]/95">
                <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold">
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    محفوظ تلقائياً
                  </span>
                  <span dir="ltr" className="font-mono text-slate-500 dark:text-slate-400">
                    12 / 15
                  </span>
                </div>
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div className="h-full w-4/5 rounded-full bg-gradient-to-l from-[#0080FF] to-[#38BDF8]" />
                </div>
                <div className="mt-2 flex items-center justify-between text-[10px] font-bold text-slate-400 dark:text-slate-500">
                  <span>السؤال ١٢ قيد المزامنة</span>
                  <span dir="ltr" className="font-mono text-[#0080FF] dark:text-sky-400">
                    SYNCED
                  </span>
                </div>
              </div>
            </div>
            <div className="flex flex-1 flex-col p-5">
              <h3 className="font-heading text-base font-black text-slate-900 dark:text-white">
                حفظ تلقائي لحظي
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed font-medium text-slate-600 dark:text-slate-300">
                إجاباتك محفوظة باستمرار أثناء الحل؛ حتى لو النت فصل أو أغلقت الصفحة ترجع تكمل من
                نفس السؤال بدون ما يضيع مجهودك.
              </p>
            </div>
          </div>

          {/* Pillar 2: Instant Correction & Bilingual Explanation Preview */}
          <div className="group flex flex-col overflow-hidden rounded-[24px] border border-slate-200/90 bg-white shadow-[0_14px_34px_-22px_rgba(14,51,93,0.22)] transition duration-300 hover:-translate-y-1 hover:border-emerald-400/50 dark:border-slate-800 dark:bg-[#0D1526]">
            <div className="relative overflow-hidden border-b border-slate-100 bg-gradient-to-bl from-[#E7FAF2] via-[#F2FCF7] to-white px-5 py-5 dark:border-slate-800/80 dark:from-[#083028]/70 dark:via-[#0A2024] dark:to-[#0D1526]">
              <div className="rounded-2xl border border-emerald-200/80 bg-white/95 p-3.5 shadow-xs dark:border-emerald-500/20 dark:bg-[#091224]/95">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    إجابة صحيحة
                  </span>
                  <span dir="ltr" className="font-mono text-[11px] font-black text-emerald-700 dark:text-emerald-400">
                    +1.0 pt
                  </span>
                </div>
                <p className="mt-2.5 text-[11px] leading-relaxed font-semibold text-slate-600 dark:text-slate-300">
                  <span dir="ltr" className="font-mono font-bold text-[#0066CC] dark:text-sky-400">
                    Polymorphism
                  </span>{' '}
                  يسمح لنفس الدالة بأكثر من سلوك حسب الكائن.
                </p>
              </div>
            </div>
            <div className="flex flex-1 flex-col p-5">
              <h3 className="font-heading text-base font-black text-slate-900 dark:text-white">
                تصحيح فوري وشرح مفصل
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed font-medium text-slate-600 dark:text-slate-300">
                اعرف نتيجتك وتفسير كل سؤال فوراً بالعربي مع المصطلحات الإنجليزية، ودعم الترجمة
                وتصحيح المقالي بالذكاء الاصطناعي.
              </p>
            </div>
          </div>

          {/* Pillar 3: Crisp Code & Math Preview */}
          <div className="group flex flex-col overflow-hidden rounded-[24px] border border-slate-200/90 bg-white shadow-[0_14px_34px_-22px_rgba(14,51,93,0.22)] transition duration-300 hover:-translate-y-1 hover:border-indigo-400/50 dark:border-slate-800 dark:bg-[#0D1526]">
            <div className="relative overflow-hidden border-b border-slate-100 bg-gradient-to-bl from-[#EEF0FF] via-[#F6F7FF] to-white px-5 py-5 dark:border-slate-800/80 dark:from-[#161B44]/80 dark:via-[#111734] dark:to-[#0D1526]">
              <div
                dir="ltr"
                className="rounded-2xl border border-slate-800 bg-[#0B1324] p-3.5 text-left font-mono text-[11px] text-slate-200 shadow-xs"
              >
                <div className="mb-2 flex items-center justify-between text-[10px] text-slate-400">
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-rose-400/85" />
                    <span className="h-2 w-2 rounded-full bg-amber-400/85" />
                    <span className="h-2 w-2 rounded-full bg-emerald-400/85" />
                  </span>
                  <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-bold text-sky-300">
                    SQL · Math
                  </span>
                </div>
                <div className="truncate text-sky-300">
                  SELECT <span className="text-amber-300">score</span> FROM{' '}
                  <span className="text-emerald-300">attempts</span>;
                </div>
                <div className="mt-1 truncate text-indigo-300">
                  T(n) = O(n log n) · ∑ xᵢ / n
                </div>
              </div>
            </div>
            <div className="flex flex-1 flex-col p-5">
              <h3 className="font-heading text-base font-black text-slate-900 dark:text-white">
                دعم الأكواد والمعادلات
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed font-medium text-slate-600 dark:text-slate-300">
                عرض مرتب لأكواد البرمجة من اليسار لليمين ومعادلات الرياضيات بوضوح تام على الموبايل
                والديسكتوب.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Deep Royal Blue Bottom CTA Section */}
      <section className="bg-[#013399] text-white">
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-8 px-6 py-14 md:grid-cols-2">
          <div className="space-y-5 text-center md:text-right">
            <h2 className="font-heading text-3xl leading-tight font-black sm:text-5xl">
              جاهز تختبر مستواك قبل الميدتيرم والفاينال؟
            </h2>
            <p className="text-base leading-relaxed text-blue-100 sm:text-lg">
              سجّل بحسابك المجاني في ثواني لفتح كل مواد فرقتك، حفظ درجاتك وتقدمك، والتواصل المباشر
              مع الدعم الفني في أي وقت.
            </p>
            <div className="flex flex-wrap justify-center gap-3 md:justify-start">
              <Link
                to="/register"
                className="touch-target inline-flex items-center justify-center rounded-xl bg-[#48B856] px-8 py-3 font-heading text-base font-extrabold text-white transition hover:bg-[#3AA047]"
              >
                إنشاء حساب مجاني
              </Link>
              <Link
                to="/login"
                className="touch-target inline-flex items-center justify-center rounded-xl border-2 border-[#4BF7A1] px-6 py-3 font-heading text-sm font-extrabold text-[#4BF7A1] transition hover:bg-[#4BF7A1] hover:text-[#0E335D]"
              >
                تسجيل الدخول
              </Link>
            </div>
            <div className="pt-1">
              <Link
                to="/welcome#team-ao-nexus"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-200/90 transition hover:text-white"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#FACC15]" />
                <span>
                  تعرّف على طريقة عمل المنصة وفريق التطوير{' '}
                  <span dir="ltr" className="font-extrabold text-white">
                    {TEAM_NAME}
                  </span>
                </span>
              </Link>
            </div>
          </div>

          {/* Illustrated Whiteboard Frame */}
          <div className="rounded-2xl border-2 border-blue-400/40 bg-[#0A46B8] p-4 shadow-xl">
            <div className="mb-3 flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-white/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-white/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-white/70" />
            </div>
            <div className="rounded-xl bg-white p-6 text-slate-900">
              <div className="flex items-center justify-between">
                <span className="rounded-lg bg-emerald-100 px-3 py-1 text-xs font-extrabold text-emerald-800">
                  تصحيح فوري وشرح كل سؤال
                </span>
                <span className="font-mono text-xs font-bold text-[#005CC8]">9.5 / 10</span>
              </div>
              <div className="mt-4 space-y-2.5">
                <div className="h-3 w-3/4 rounded-full bg-blue-100" />
                <div className="h-3 w-1/2 rounded-full bg-emerald-100" />
                <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs font-bold">
                  <div className="rounded-xl bg-[#EEF6FF] p-2.5 text-[#005CC8]">حفظ تلقائي</div>
                  <div className="rounded-xl bg-[#ECFDF5] p-2.5 text-emerald-700">دعم الكود والمعادلات</div>
                  <div className="rounded-xl bg-[#F0F9FF] p-2.5 text-sky-800">تصحيح بالـ AI</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
