import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, Clock, Code2, Database, Layers, Network, Sigma } from 'lucide-react';
import {
  BentoDiscussionCapArt,
  BentoExamsLibraryArt,
  BentoSelectYearArt,
  BentoStudentDeskArt,
  HeroCurvedUnderline,
  HeroIllustrationScene,
  SubjectPickerArt,
} from '../components/BassthalkArt';
import { useApp } from '../context/AppContext';
import { ACADEMIC_YEARS } from '../data/seedData';
import type { Folder } from '../types/domain';

const FOLDER_ICONS: Record<Folder['icon'], React.FC<{ className?: string }>> = {
  code: Code2,
  database: Database,
  sigma: Sigma,
  book: BookOpen,
  network: Network,
  layers: Layers,
};

export const LandingPage: React.FC = () => {
  const { currentUser, folders, exams, resources, signInAsDemo } = useApp();
  const navigate = useNavigate();
  const [selectedYear, setSelectedYear] = useState<number>(currentUser?.academicYearId ?? 2);

  const yearFolders = folders.filter(
    (f) => !f.isArchived && (selectedYear === 0 || f.academicYearId === selectedYear)
  );

  return (
    <div className="space-y-16">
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
                <span className="hero-enter-2 relative mt-1 inline-block">
                  <span dir="ltr" className="tracking-wide text-[#FACC15]">
                    EELU EXAMS
                  </span>
                  <HeroCurvedUnderline className="-mt-0.5 lg:mx-0" />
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

      {/* 2. "إزاي المنصة بتشتغل؟" — Exact 5-Card Bento Grid from Bassthalk Screenshot */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mb-10 text-center md:text-right">
          <h2 className="font-heading text-3xl font-medium text-slate-900 sm:text-5xl dark:text-white">
            إزاي <span className="font-black text-[#0080FF]">EELU Exams</span> بتشتغل؟
          </h2>
          <p className="mt-3 max-w-md text-base text-slate-600 sm:text-lg dark:text-slate-300 md:mx-0 mx-auto">
            كل خطوة في المنصة معمولة علشان تخلّي رحلتك الدراسية والامتحانية أسهل وأوضح:
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Card 1: Vibrant Dodger Blue (#0080FF) + Select Year/Subject Vector */}
          <div className="relative flex min-h-[250px] flex-col justify-between overflow-hidden rounded-2xl bg-[#0080FF] text-white shadow-sm sm:flex-row">
            <div className="flex flex-1 flex-col justify-between p-7">
              <div className="font-heading text-5xl font-black">1</div>
              <div className="mt-6 space-y-2">
                <h3 className="font-heading text-xl font-extrabold">اختار فرقتك ومادتك</h3>
                <p className="text-sm leading-relaxed text-blue-50">
                  أول حاجة، بتختار فرقتك الدراسية (الأولى حتى الرابعة) وبعدين بتفتح المادة اللي
                  عايز تذاكرها أو تمتحن فيها.
                </p>
              </div>
            </div>
            <div className="flex items-end justify-end p-3 sm:w-5/12">
              <BentoSelectYearArt />
            </div>
          </div>

          {/* Card 2: Soft Sky Blue (#B5ECFF) + Exams & Optional Summaries/Videos Vector */}
          <div className="relative flex min-h-[250px] flex-col justify-between overflow-hidden rounded-2xl bg-[#B5ECFF] text-slate-900 shadow-sm sm:flex-row dark:bg-[#0861C5] dark:text-white">
            <div className="flex flex-1 flex-col justify-between p-7">
              <div className="font-heading text-5xl font-black">2</div>
              <div className="mt-6 space-y-2">
                <h3 className="font-heading text-xl font-extrabold">
                  شوف الامتحانات ولو متاح فيديوهات وملخصات
                </h3>
                <p className="text-sm leading-relaxed opacity-90">
                  هتلاقي داخل كل مادة الامتحانات السابقة والكويزات المرتبة، ولو متاح للمادة
                  فيديوهات شرح أو ملخصات PDF هتلاقيها جاهزة جواها.
                </p>
              </div>
            </div>
            <div className="flex items-end justify-end p-3 sm:w-5/12">
              <BentoExamsLibraryArt />
            </div>
          </div>

          {/* Card 3: Vivid Turquoise Aqua (#4EE6DF) — Merged Instant Auto-Grading + AI Essay & Features */}
          <div className="relative flex min-h-[260px] flex-col justify-between overflow-hidden rounded-2xl bg-[#4EE6DF] text-slate-950 shadow-sm sm:flex-row dark:bg-[#0E7490] dark:text-white">
            <div className="flex flex-1 flex-col justify-between p-7">
              <div className="font-heading text-5xl font-black">3</div>
              <div className="mt-6 space-y-2">
                <h3 className="font-heading text-xl font-extrabold">
                  افتح الامتحان وتصحيح تلقائي فوري بالـ AI
                </h3>
                <p className="text-sm leading-relaxed opacity-90">
                  حل أسئلة الاختيار، الكود، المعادلات، التوصيل، والمقالي المدعوم بتصحيح الذكاء
                  الاصطناعي (AI) — التصحيح تلقائي وبتعرف وقتها الإجابة الصحيحة وشرحها وترجمتها
                  فوراً مع حفظ تلقائي لو النت قطع!
                </p>
              </div>
            </div>
            <div className="flex items-end justify-end sm:w-5/12">
              <BentoStudentDeskArt />
            </div>
          </div>

          {/* Card 4: Soft Seafoam Mint (#D2F2DF) — Platform Admin Support */}
          <div className="relative flex min-h-[260px] flex-col justify-between overflow-hidden rounded-2xl bg-[#D2F2DF] text-slate-900 shadow-sm sm:flex-row dark:bg-[#134E4A] dark:text-white">
            <div className="flex flex-1 flex-col justify-between p-7">
              <div className="font-heading text-5xl font-black">4</div>
              <div className="mt-6 space-y-2">
                <h3 className="font-heading text-xl font-extrabold">تواصل مع أدمن المنصة</h3>
                <p className="text-sm leading-relaxed opacity-90">
                  لو واجهتك أي مشكلة تقنية أو استفسار في المنصة، ابعتلنا في نظام التذاكر وهنحلها
                  في أقرب وقت وهيوصلك إشعار فوري بالرد.
                </p>
              </div>
            </div>
            <div className="flex items-end justify-end sm:w-5/12">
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

        {/* Academic Year Filter + Vivid Blue Bassthalk Subject Cards */}
        <div className="rounded-3xl bg-gradient-to-b from-[#EAF6FF] to-[#D6EEFF] p-6 sm:p-8 dark:from-[#0F213C] dark:to-[#0C1A30]">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <span className="font-heading text-lg font-extrabold text-slate-900 dark:text-white">
              تصفح المواد حسب الفرقة الدراسية:
            </span>
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="touch-target rounded-xl border-2 border-slate-900 bg-white px-4 py-2 text-sm font-bold text-slate-900 focus:outline-none dark:border-slate-300 dark:bg-slate-900 dark:text-white"
            >
              <option value={0}>كل الفرق الدراسية</option>
              {ACADEMIC_YEARS.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.nameAr}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {yearFolders.map((folder) => {
              const Icon = FOLDER_ICONS[folder.icon] ?? BookOpen;
              const exCount = exams.filter((e) => e.folderId === folder.id && e.isPublished).length;
              const resCount = resources.filter((r) => r.folderId === folder.id).length;
              const yr =
                ACADEMIC_YEARS.find((y) => y.id === folder.academicYearId)?.shortLabel ??
                'الفرقة 2';

              return (
                <div
                  key={folder.id}
                  className="group flex flex-col justify-between rounded-2xl bg-[#0694FF] p-5 text-white shadow-md transition duration-200 hover:-translate-y-1 hover:bg-[#0D549B]"
                >
                  <div>
                    <div className="relative mb-4 flex h-32 flex-col items-center justify-center gap-2 overflow-hidden rounded-xl bg-white/15">
                      {folder.coverImageUrl ? (
                        <>
                          <img
                            src={folder.coverImageUrl}
                            alt={folder.title}
                            className="h-full w-full object-cover object-center transition duration-300 group-hover:scale-105"
                          />
                          <span
                            dir="ltr"
                            className="absolute top-2 right-2 rounded-md bg-slate-950/55 px-2 py-0.5 font-mono text-[11px] font-extrabold text-white backdrop-blur-xs"
                          >
                            {folder.code}
                          </span>
                        </>
                      ) : (
                        <>
                          <Icon className="h-10 w-10 text-white transition group-hover:scale-110" />
                          <span className="font-heading text-sm font-extrabold tracking-wide">
                            {folder.code}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="mb-3 flex items-center justify-between gap-2">
                      <h3 className="font-heading text-lg font-extrabold">{folder.title}</h3>
                      <span className="shrink-0 text-xs font-black text-[#4BF7A1]">{yr}</span>
                    </div>

                    <div className="mb-5 space-y-2 text-xs text-white/90">
                      <div className="flex items-center justify-between">
                        <span>الاختبارات</span>
                        <span className="font-bold">{exCount}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>الملفات والمحاضرات</span>
                        <span className="font-bold">{resCount}</span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate(`/subjects/${folder.id}`)}
                    className="touch-target w-full rounded-xl bg-white py-2.5 font-heading text-sm font-extrabold text-[#0084FF] transition hover:bg-[#4BF7A1] hover:text-[#0E335D]"
                  >
                    افتح المادة
                  </button>
                </div>
              );
            })}
          </div>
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
              ادخل بحسابك الآن أو جرّب المنصة فوراً — حل اختبارات البرمجة وقواعد البيانات
              والرياضيات المتقطعة، وتابع درجاتك خطوة بخطوة.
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
                  توزيع درجات متساوٍ عادل
                </span>
                <span className="font-mono text-xs font-bold text-[#0080FF]">7.5 / 10.0</span>
              </div>
              <div className="mt-4 space-y-2.5">
                <div className="h-3 w-3/4 rounded-full bg-blue-100" />
                <div className="h-3 w-1/2 rounded-full bg-emerald-100" />
                <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs font-bold">
                  <div className="rounded-xl bg-[#EEF6FF] p-2.5 text-[#0080FF]">حفظ بدون نت</div>
                  <div className="rounded-xl bg-[#ECFDF5] p-2.5 text-emerald-700">KaTeX & Code</div>
                  <div className="rounded-xl bg-[#F0F9FF] p-2.5 text-sky-800">مراجعة فورية</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
