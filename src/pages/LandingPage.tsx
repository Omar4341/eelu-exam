import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BentoDiscussionCapArt,
  BentoExamsLibraryArt,
  BentoSelectYearArt,
  BentoStudentDeskArt,
  EeluDrawnWordmark,
  HeroIllustrationScene,
  SubjectPickerArt,
} from '../components/BassthalkArt';
import { useApp } from '../context/AppContext';

export const LandingPage: React.FC<{ hideHero?: boolean }> = ({ hideHero = false }) => {
  const { currentUser, signInAsDemo } = useApp();
  const navigate = useNavigate();

  return (
    <div className={hideHero ? 'space-y-16 pt-8 sm:pt-10' : 'space-y-16'}>
      {/* 1. Contained Rounded Royal-Blue Hero Card (Hidden on /welcome "عن المنصة") */}
      {!hideHero && (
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
                  <EeluDrawnWordmark variant="hero" />
                </span>
              </h1>

              <p className="hero-enter-3 mx-auto mt-4 max-w-xl text-sm leading-relaxed font-semibold text-blue-100/90 sm:text-lg lg:mx-0">
                تجميع شامل للامتحانات السابقة والكويزات والاسايمنتات الحالية — ذاكر موادك، حل
                امتحانات السنين، وراجع درجاتك فوراً مع حفظ تلقائي للإجابات حتى لو النت قطع.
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
                    <Link
                      to="/subjects"
                      className="touch-target inline-flex items-center justify-center rounded-xl border border-white/55 bg-white/5 px-6 py-3 font-heading text-sm font-bold text-white backdrop-blur-xs transition hover:border-white hover:bg-white/15 sm:text-base"
                    >
                      تصفح وجرّب الامتحانات كزائر
                    </Link>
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
                  <span className="truncate">eelu-exams.edu.eg</span>
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#FACC15]" />
                </div>

                <div className="relative z-10 my-5 flex justify-center">
                  <img
                    src="/eelu-logo.png?v=2"
                    alt="شعار EELU EXAMS"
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
      )}

      {/* 2. "إزاي المنصة بتشتغل؟" — Exact 5-Card Bento Grid from Bassthalk Screenshot */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mb-10 text-center md:text-right">
          <h2 className="font-heading text-3xl leading-[1.55] font-black text-slate-900 sm:text-5xl dark:text-white">
            إزاي{' '}
            <span className="relative mx-2.5 inline-block px-6 py-2 align-middle sm:mx-3.5 sm:px-7 sm:py-2.5">
              <span
                dir="ltr"
                className="relative z-10 inline-block bg-gradient-to-l from-[#0EA5E9] via-[#0077ED] to-[#0855B8] bg-clip-text font-brand text-[1.04em] font-black tracking-tight text-transparent drop-shadow-[0_2px_8px_rgba(0,119,237,0.18)] dark:from-[#7DD3FC] dark:via-[#38BDF8] dark:to-[#0EA5E9] dark:drop-shadow-[0_2px_10px_rgba(56,189,248,0.28)]"
              >
                EELU EXAMS
              </span>
              <svg
                viewBox="0 0 320 116"
                fill="none"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="pointer-events-none absolute -inset-x-3 -inset-y-2 h-[calc(100%+16px)] w-[calc(100%+24px)] overflow-visible"
              >
                {/* Primary hand-drawn marker loop with realistic overshoot */}
                <path
                  d="M 56 23 C 122 4, 248 7, 295 30 C 322 46, 314 87, 260 99 C 188 114, 64 111, 21 86 C -7 69, 5 26, 76 14 C 128 6, 184 7, 234 14"
                  pathLength={100}
                  strokeWidth="4.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="brand-circle-path stroke-[#F59E0B] dark:stroke-[#FACC15]"
                />
                {/* Second sketchy scribble pass for natural hand-circled feel */}
                <path
                  d="M 248 18 C 304 33, 317 73, 273 94 C 209 116, 76 113, 17 89 C -6 74, 8 37, 58 20 C 106 5, 176 5, 240 12"
                  pathLength={100}
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeOpacity="0.72"
                  className="brand-circle-scribble stroke-[#F59E0B] dark:stroke-[#FDE047]"
                />
              </svg>
            </span>{' '}
            بتشتغل؟
          </h2>
          <p className="mx-auto mt-3 max-w-lg text-base font-medium text-slate-600 sm:text-lg md:mx-0 dark:text-slate-300">
            كل خطوة في المنصة معمولة علشان تخلّي رحلتك الدراسية والامتحانية أسهل وأوضح:
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Card 1: Vibrant Dodger Blue (#0080FF) + Select Year/Subject Vector */}
          <div className="relative grid min-h-[290px] grid-cols-1 overflow-hidden rounded-3xl bg-[#0080FF] text-white shadow-sm sm:grid-cols-[1.08fr_0.92fr]">
            <div className="flex flex-col justify-start gap-3.5 p-7 sm:p-8">
              <div className="font-heading text-5xl leading-none font-black">1</div>
              <div className="space-y-2.5">
                <h3 className="font-heading text-xl leading-snug font-black sm:text-[23px]">
                  اختار فرقتك ومادتك
                </h3>
                <p className="text-[15px] leading-relaxed font-medium text-blue-50/95 sm:text-[15.5px]">
                  أول حاجة، بتختار فرقتك الدراسية (الأولى حتى الرابعة) وبعدين بتفتح المادة اللي
                  عايز تذاكرها أو تمتحن فيها.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-center p-4 sm:items-end sm:p-5">
              <BentoSelectYearArt />
            </div>
          </div>

          {/* Card 2: Soft Sky Blue (#B5ECFF) + Exams & Optional Summaries/Videos Vector */}
          <div className="relative grid min-h-[290px] grid-cols-1 overflow-hidden rounded-3xl bg-[#B5ECFF] text-slate-900 shadow-sm sm:grid-cols-[1.08fr_0.92fr] dark:bg-[#0861C5] dark:text-white">
            <div className="flex flex-col justify-start gap-3.5 p-7 sm:p-8">
              <div className="font-heading text-5xl leading-none font-black">2</div>
              <div className="space-y-2.5">
                <h3 className="font-heading text-xl leading-snug font-black sm:text-[23px]">
                  شوف الامتحانات والفيديوهات والملخصات
                </h3>
                <p className="text-[15px] leading-relaxed font-medium opacity-90 sm:text-[15.5px]">
                  هتلاقي داخل كل مادة الامتحانات السابقة والكويزات المرتبة، ولو متاح للمادة
                  فيديوهات شرح أو ملخصات PDF هتلاقيها جاهزة جواها.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-center p-4 sm:items-end sm:p-5">
              <BentoExamsLibraryArt />
            </div>
          </div>

          {/* Card 3: Vivid Turquoise Aqua (#4EE6DF) — Merged Instant Auto-Grading + AI Essay & Features */}
          <div className="relative grid min-h-[290px] grid-cols-1 overflow-hidden rounded-3xl bg-[#4EE6DF] text-slate-950 shadow-sm sm:grid-cols-[1.08fr_0.92fr] dark:bg-[#0E7490] dark:text-white">
            <div className="flex flex-col justify-start gap-3.5 p-7 sm:p-8">
              <div className="font-heading text-5xl leading-none font-black">3</div>
              <div className="space-y-2.5">
                <h3 className="font-heading text-xl leading-snug font-black sm:text-[23px]">
                  افتح الامتحان وتصحيح تلقائي فوري بالـ AI
                </h3>
                <p className="text-[15px] leading-relaxed font-medium opacity-90 sm:text-[15.5px]">
                  حل أسئلة الاختيار، الكود، المعادلات، التوصيل، والمقالي المدعوم بتصحيح الذكاء
                  الاصطناعي (AI) — وبتعرف الإجابة الصحيحة وشرحها وترجمتها فوراً مع حفظ تلقائي!
                </p>
              </div>
            </div>
            <div className="flex items-end justify-center pt-4 sm:justify-end">
              <BentoStudentDeskArt />
            </div>
          </div>

          {/* Card 4: Soft Seafoam Mint (#D2F2DF) — Platform Admin Support */}
          <div className="relative grid min-h-[290px] grid-cols-1 overflow-hidden rounded-3xl bg-[#D2F2DF] text-slate-900 shadow-sm sm:grid-cols-[1.08fr_0.92fr] dark:bg-[#134E4A] dark:text-white">
            <div className="flex flex-col justify-start gap-3.5 p-7 sm:p-8">
              <div className="font-heading text-5xl leading-none font-black">4</div>
              <div className="space-y-2.5">
                <h3 className="font-heading text-xl leading-snug font-black sm:text-[23px]">
                  تواصل مع أدمن المنصة
                </h3>
                <p className="text-[15px] leading-relaxed font-medium opacity-90 sm:text-[15.5px]">
                  لو واجهتك أي مشكلة تقنية أو استفسار في المنصة، ابعتلنا في نظام التذاكر وهنحلها
                  في أقرب وقت وهيوصلك إشعار فوري بالرد.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-center p-4 sm:items-end sm:p-5">
              <BentoDiscussionCapArt />
            </div>
          </div>
        </div>
      </section>

      {/* 3. "مواد مختارة ومنظمة مخصوص ليك" + SubjectPickerArt + Vivid Blue Bassthalk Subject Cards */}
      <section className="mx-auto max-w-6xl space-y-10 px-4 sm:px-6">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-2">
          <div className="space-y-4 text-center lg:text-right">
            <h2 className="font-heading text-3xl leading-tight font-black text-slate-900 sm:text-5xl dark:text-white">
              مواد دراسية منظمة
              <br />
              مخصوص ليك
            </h2>
            <p className="mx-auto max-w-md text-base leading-relaxed text-slate-600 sm:text-lg lg:mx-0 dark:text-slate-300">
              ريحنا دماغك وجمعنا لك كل مواد فرقتك، امتحانات السنين، والملخصات في مكان واحد مرتب
              يساعدك تذاكر بتركيز!
            </p>
          </div>
          <SubjectPickerArt />
        </div>
      </section>

      {/* 4. Actionable Guest Quick-Try Watermark Banner */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6">
        <HeroIllustrationScene variant="watermark">
          <div className="mx-auto flex max-w-3xl flex-col items-center space-y-5 text-center">
            <div className="inline-flex flex-wrap items-center justify-center gap-2">
              <span className="rounded-full bg-white/85 px-3.5 py-1 text-xs font-extrabold text-[#0080FF] shadow-xs dark:bg-slate-900/80 dark:text-[#48CFFF]">
                بدون تسجيل دخول
              </span>
              <span className="rounded-full bg-white/85 px-3.5 py-1 text-xs font-extrabold text-emerald-700 shadow-xs dark:bg-slate-900/80 dark:text-[#4BF7A1]">
                تصحيح فوري وترجمة ذكية
              </span>
            </div>

            <h2 className="font-heading text-2xl leading-tight font-black text-slate-900 sm:text-3xl dark:text-white">
              جرّب تجربة الامتحان بنفسك دلوقتي — حتى كزائر!
            </h2>

            <p className="max-w-xl text-sm leading-relaxed font-medium text-slate-700 sm:text-base dark:text-slate-200">
              افتح أي مادة وجرّب نظام الامتحانات والتصحيح الفوري وترجمة الأسئلة والشرح، أو اعمل
              حساب مجاني عشان تحفظ درجاتك وتقدمك على طول.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <Link
                to="/subjects"
                className="touch-target inline-flex items-center justify-center rounded-2xl bg-[#0080FF] px-7 py-3.5 font-heading text-sm font-extrabold text-white shadow-lg shadow-blue-600/25 transition hover:-translate-y-0.5 hover:bg-[#0861C5]"
              >
                جرّب امتحان كزائر الآن
              </Link>
              <Link
                to="/register"
                className="touch-target inline-flex items-center justify-center rounded-2xl border-2 border-[#0E335D]/20 bg-white/90 px-6 py-3 font-heading text-sm font-extrabold text-[#0E335D] backdrop-blur-xs transition hover:-translate-y-0.5 hover:bg-white dark:border-white/20 dark:bg-slate-900/80 dark:text-white dark:hover:bg-slate-900"
              >
                إنشاء حساب مجاني
              </Link>
            </div>
          </div>
        </HeroIllustrationScene>
      </section>

      {/* 5. Deep Royal Blue Bottom CTA Section (#013399 bg-mediumBlue) */}
      <section className="bg-[#013399] text-white">
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-8 px-6 py-14 md:grid-cols-2">
          <div className="space-y-5 text-center md:text-right">
            <h2 className="font-heading text-3xl leading-tight font-black sm:text-5xl">
              جاهز تختبر مستواك قبل الميدتيرم والفاينال؟
            </h2>
            <p className="text-base leading-relaxed text-blue-100 sm:text-lg">
              ادخل بحسابك الآن أو جرّب الامتحانات المتاحة كزائر — حل اختبارات موادك مع حفظ تلقائي
              لإجاباتك، تصحيح فوري وشرح مفصل لكل سؤال، ودعم الترجمة وتصحيح المقالي بالـ AI.
            </p>
            <div className="flex flex-wrap justify-center gap-3 md:justify-start">
              <button
                type="button"
                onClick={() => {
                  if (!currentUser) signInAsDemo('stu-ahmed-1');
                  navigate('/');
                }}
                className="touch-target rounded-xl bg-[#48B856] px-8 py-3 font-heading text-base font-extrabold text-white transition hover:bg-[#3AA047]"
              >
                ابدأ رحلتك الآن
              </button>
              <button
                type="button"
                onClick={() => {
                  signInAsDemo('admin-omar-1');
                  navigate('/admin');
                }}
                className="touch-target rounded-xl border-2 border-[#4BF7A1] px-6 py-3 font-heading text-sm font-extrabold text-[#4BF7A1] transition hover:bg-[#4BF7A1] hover:text-[#0E335D]"
              >
                معاينة لوحة المدرّس (الأدمن)
              </button>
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
                <span className="font-mono text-xs font-bold text-[#0080FF]">9.5 / 10</span>
              </div>
              <div className="mt-4 space-y-2.5">
                <div className="h-3 w-3/4 rounded-full bg-blue-100" />
                <div className="h-3 w-1/2 rounded-full bg-emerald-100" />
                <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs font-bold">
                  <div className="rounded-xl bg-[#EEF6FF] p-2.5 text-[#0080FF]">حفظ تلقائي</div>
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
