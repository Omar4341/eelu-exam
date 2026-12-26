import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import {
  BentoDiscussionCapArt,
  BentoExamsLibraryArt,
  BentoSelectYearArt,
  BentoStudentDeskArt,
  HeroIllustrationScene,
  SubjectPickerArt,
} from '../components/BassthalkArt';
import { useApp } from '../context/AppContext';
import { TEAM_MEMBERS, TEAM_NAME, TEAM_PORTFOLIO_URL } from '../data/teamData';

const LinkedInIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    className={className}
  >
    <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77Z" />
  </svg>
);

export const AboutPage: React.FC = () => {
  const { currentUser } = useApp();

  return (
    <div className="space-y-16 pt-8 pb-6 sm:pt-10">
      {/* 1. "إزاي ETQAN بتشتغل؟" — Dedicated Walkthrough */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mb-10 text-center md:text-right">
          <h1 className="font-heading text-3xl leading-[1.55] font-black text-slate-900 sm:text-5xl dark:text-white">
            إزاي{' '}
            <span className="relative mx-2.5 inline-block px-6 py-2 align-middle sm:mx-3.5 sm:px-7 sm:py-2.5">
              <span
                dir="ltr"
                className="relative z-10 inline-block bg-gradient-to-l from-[#0EA5E9] via-[#0077ED] to-[#0855B8] bg-clip-text font-brand text-[1.04em] font-black tracking-tight text-transparent drop-shadow-[0_2px_8px_rgba(0,119,237,0.18)] dark:from-[#7DD3FC] dark:via-[#38BDF8] dark:to-[#0EA5E9] dark:drop-shadow-[0_2px_10px_rgba(56,189,248,0.28)]"
              >
                ETQAN
              </span>
              <svg
                viewBox="0 0 320 116"
                fill="none"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="pointer-events-none absolute -inset-x-3 -inset-y-2 h-[calc(100%+16px)] w-[calc(100%+24px)] overflow-visible"
              >
                <path
                  d="M 56 23 C 122 4, 248 7, 295 30 C 322 46, 314 87, 260 99 C 188 114, 64 111, 21 86 C -7 69, 5 26, 76 14 C 128 6, 184 7, 234 14"
                  pathLength={100}
                  strokeWidth="4.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="brand-circle-path stroke-[#F59E0B] dark:stroke-[#FACC15]"
                />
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
          </h1>
          <p className="mx-auto mt-3 max-w-lg text-base font-medium text-slate-600 sm:text-lg md:mx-0 dark:text-slate-300">
            كل خطوة في المنصة معمولة علشان تخلّي رحلتك الدراسية والامتحانية أسهل وأوضح:
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Card 1 */}
          <div className="relative grid min-h-[290px] grid-cols-1 overflow-hidden rounded-3xl bg-[#0080FF] text-white shadow-sm sm:grid-cols-[1.08fr_0.92fr]">
            <div className="flex flex-col justify-start gap-3.5 p-7 sm:p-8">
              <div className="font-heading text-5xl leading-none font-black">1</div>
              <div className="space-y-2.5">
                <h2 className="font-heading text-xl leading-snug font-black sm:text-[23px]">
                  اختار فرقتك ومادتك
                </h2>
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

          {/* Card 2 */}
          <div className="relative grid min-h-[290px] grid-cols-1 overflow-hidden rounded-3xl bg-[#B5ECFF] text-slate-900 shadow-sm sm:grid-cols-[1.08fr_0.92fr] dark:bg-[#0861C5] dark:text-white">
            <div className="flex flex-col justify-start gap-3.5 p-7 sm:p-8">
              <div className="font-heading text-5xl leading-none font-black">2</div>
              <div className="space-y-2.5">
                <h2 className="font-heading text-xl leading-snug font-black sm:text-[23px]">
                  شوف الامتحانات والفيديوهات والملخصات
                </h2>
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

          {/* Card 3 */}
          <div className="relative grid min-h-[290px] grid-cols-1 overflow-hidden rounded-3xl bg-[#4EE6DF] text-slate-950 shadow-sm sm:grid-cols-[1.08fr_0.92fr] dark:bg-[#0E7490] dark:text-white">
            <div className="flex flex-col justify-start gap-3.5 p-7 sm:p-8">
              <div className="font-heading text-5xl leading-none font-black">3</div>
              <div className="space-y-2.5">
                <h2 className="font-heading text-xl leading-snug font-black sm:text-[23px]">
                  افتح الامتحان وتصحيح تلقائي فوري بالـ AI
                </h2>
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

          {/* Card 4 */}
          <div className="relative grid min-h-[290px] grid-cols-1 overflow-hidden rounded-3xl bg-[#D2F2DF] text-slate-900 shadow-sm sm:grid-cols-[1.08fr_0.92fr] dark:bg-[#134E4A] dark:text-white">
            <div className="flex flex-col justify-start gap-3.5 p-7 sm:p-8">
              <div className="font-heading text-5xl leading-none font-black">4</div>
              <div className="space-y-2.5">
                <h2 className="font-heading text-xl leading-snug font-black sm:text-[23px]">
                  تواصل مع أدمن المنصة
                </h2>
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

      {/* 2. Organized Study Philosophy */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-2">
          <div className="space-y-4 text-center lg:text-right">
            <h2 className="font-heading text-3xl leading-tight font-black text-slate-900 sm:text-5xl dark:text-white">
              مواد دراسية منظمة
              <br />
              مخصوص ليك
            </h2>
            <p className="mx-auto max-w-md text-base leading-relaxed text-slate-600 sm:text-lg lg:mx-0 dark:text-slate-300">
              ريحنا دماغك وجمعنا لك كل مواد فرقتك، امتحانات السنين، والملخصات في مكان واحد مرتب
              يساعدك تذاكر بتركيز بدون تشتيت.
            </p>
          </div>
          <SubjectPickerArt />
        </div>
      </section>

      {/* 3. Primary Action Banner (Before closing team credits) */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6">
        <HeroIllustrationScene variant="watermark">
          <div className="mx-auto flex max-w-3xl flex-col items-center space-y-5 text-center">
            <h2 className="font-heading text-2xl leading-tight font-black text-slate-900 sm:text-3xl dark:text-white">
              {currentUser
                ? 'جاهز تكمل مذاكرتك وامتحاناتك؟'
                : 'جرّب تجربة الامتحان بنفسك دلوقتي — حتى كزائر!'}
            </h2>
            <p className="max-w-xl text-sm leading-relaxed font-medium text-slate-700 sm:text-base dark:text-slate-200">
              {currentUser
                ? 'ارجع لمواد فرقتك واختار الامتحان اللي عليه الدور أو راجع نتائجك السابقة بالتفصيل.'
                : 'افتح المواد المتاحة للمعاينة وجرّب نظام الامتحانات والتصحيح الفوري، أو اعمل حساب مجاني لحفظ درجاتك وتقدمك.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              {currentUser ? (
                <Link
                  to="/"
                  className="touch-target inline-flex items-center gap-2 rounded-2xl bg-[#0080FF] px-7 py-3.5 font-heading text-sm font-extrabold text-white shadow-lg shadow-blue-600/25 transition hover:-translate-y-0.5 hover:bg-[#0861C5]"
                >
                  <span>العودة إلى الرئيسية</span>
                  <ArrowLeft className="h-4 w-4" />
                </Link>
              ) : (
                <>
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
                </>
              )}
            </div>
          </div>
        </HeroIllustrationScene>
      </section>

      {/* 4. Closing Editorial Credits — Team Ao Nexus (Properly placed at bottom of About page) */}
      <section
        id="team-ao-nexus"
        className="mx-auto max-w-5xl scroll-mt-28 border-t border-slate-200/80 px-4 pt-12 sm:px-6 dark:border-slate-800/80"
      >
        <div className="mx-auto max-w-xl text-center">
          <span className="text-xs font-extrabold tracking-wide text-[#0073E6] dark:text-sky-400">
            فريق التطوير
          </span>
          <h2 className="mt-2 font-heading text-2xl font-black text-slate-900 sm:text-3xl dark:text-white">
            صُنع بواسطة{' '}
            <span dir="ltr" className="inline-block font-brand text-[#0073E6] dark:text-sky-400">
              {TEAM_NAME}
            </span>
          </h2>
          <p className="mt-2 text-sm leading-relaxed font-medium text-slate-500 dark:text-slate-400">
            وراء منصة إتقان فريق شغوف بتبسيط المذاكرة وبناء تجربة امتحانات سريعة وموثوقة للطلاب.
          </p>
          <div className="mt-4">
            <a
              href={TEAM_PORTFOLIO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="touch-target inline-flex items-center gap-2 rounded-full border border-[#0073E6]/30 bg-[#EAF4FF] px-5 py-2 text-xs font-extrabold text-[#0066CC] transition hover:-translate-y-0.5 hover:bg-[#0073E6] hover:text-white dark:border-sky-400/35 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-500 dark:hover:text-slate-950"
            >
              <span>زيارة بورتفوليو {TEAM_NAME}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        <div className="mt-9 grid grid-cols-2 gap-5 sm:gap-6 lg:grid-cols-4">
          {TEAM_MEMBERS.map((member) => (
            <a
              key={member.id}
              href={member.linkedinUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col items-center rounded-3xl border border-slate-200/80 bg-white/90 px-4 py-6 text-center transition duration-200 hover:-translate-y-1 hover:border-[#0A66C2]/45 hover:bg-white hover:shadow-[0_18px_36px_-18px_rgba(10,102,194,0.28)] dark:border-slate-800/90 dark:bg-[#0E1627]/90 dark:hover:border-sky-400/45 dark:hover:bg-[#111C33]"
            >
              <div className="relative h-24 w-24 overflow-hidden rounded-full bg-slate-100 ring-4 ring-slate-100 transition duration-200 group-hover:ring-[#0A66C2]/25 sm:h-28 sm:w-28 dark:bg-slate-800 dark:ring-slate-800 dark:group-hover:ring-sky-400/30">
                <img
                  src={member.avatarUrl}
                  width={112}
                  height={112}
                  decoding="async"
                  alt={member.name}
                  loading="lazy"
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
              </div>

              <h3
                dir="ltr"
                className="mt-4 font-heading text-sm font-extrabold text-slate-900 transition-colors group-hover:text-[#0A66C2] sm:text-base dark:text-white dark:group-hover:text-sky-300"
              >
                {member.name}
              </h3>

              <span
                dir="ltr"
                className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold text-[#0A66C2] transition group-hover:bg-[#0A66C2] group-hover:text-white dark:bg-slate-800/90 dark:text-sky-300 dark:group-hover:bg-sky-500 dark:group-hover:text-slate-950"
              >
                <LinkedInIcon className="h-3.5 w-3.5" />
                <span>LinkedIn</span>
                <ExternalLink className="h-3 w-3 opacity-75" />
              </span>
            </a>
          ))}
        </div>
      </section>
    </div>
  );
};
