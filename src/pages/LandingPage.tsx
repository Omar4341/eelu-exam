import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, Clock, Code2, Database, Layers, Network, Sigma } from 'lucide-react';
import {
  BentoDiscussionCapArt,
  BentoNotebooksArt,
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
      {/* 1. Bassthalk Hero Section with Sky Wash & Full Vector Editorial Scene */}
      <section className="hero-sky-bg relative -mt-4 overflow-hidden pt-12 sm:pt-16">
        <div className="mx-auto max-w-4xl px-4 text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-blue-200/80 bg-white/90 px-4 py-1.5 text-xs font-extrabold text-[#0D549B] shadow-xs dark:border-slate-700 dark:bg-slate-900/80 dark:text-[#83E2FF]">
            <span className="h-2 w-2 rounded-full bg-[#4BF7A1]" />
            <span>منصة طلاب الجامعة المصرية للتعلم الإلكتروني الأهلية</span>
          </div>

          <h1 className="font-heading text-4xl leading-[1.3] font-black text-slate-900 sm:text-5xl lg:text-6xl dark:text-white">
            <span className="block">مرحباً بك في</span>
            <span className="relative mt-1 inline-block">
              <span
                dir="ltr"
                className="bg-gradient-to-l from-[#0080FF] via-[#0D549B] to-[#0080FF] bg-clip-text font-black tracking-wide text-transparent dark:from-[#FACC15] dark:via-[#FDE047] dark:to-[#F59E0B]"
              >
                EELU EXAMS
              </span>
              <HeroCurvedUnderline className="-mt-1" />
            </span>
          </h1>

          <p className="mx-auto mt-4 max-w-2xl font-heading text-lg leading-relaxed font-extrabold text-[#0D549B] sm:text-2xl dark:text-[#93C5FD]">
            تجميع شامل{' '}
            <span className="text-[#0080FF] dark:text-[#FACC15]">للامتحانات السابقة</span>{' '}
            والكويزات والاسايمنتات الحالية
          </p>

          <p className="mx-auto mt-2.5 max-w-xl text-sm font-medium text-slate-600 sm:text-base dark:text-slate-300">
            ذاكر موادك، حل امتحانات السنين، وراجع درجاتك فوراً مع حفظ تلقائي للإجابات حتى لو النت
            قطع.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            {currentUser ? (
              <Link
                to="/"
                className="touch-target rounded-xl bg-[#48B856] px-10 py-4 font-heading text-base font-extrabold text-white shadow-lg shadow-emerald-600/20 transition hover:bg-[#3CA249]"
              >
                اذهب إلى لوحة مذاكرتك
              </Link>
            ) : (
              <>
                <Link
                  to="/register"
                  className="touch-target rounded-xl bg-[#48B856] px-10 py-4 font-heading text-base font-extrabold text-white shadow-lg shadow-emerald-600/20 transition hover:bg-[#3CA249]"
                >
                  ابدأ رحلتك
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    signInAsDemo('stu-ahmed-1');
                    navigate('/');
                  }}
                  className="touch-target rounded-xl border-2 border-[#0E335D] bg-white/90 px-6 py-3.5 font-heading text-sm font-extrabold text-[#0E335D] transition hover:bg-[#0E335D] hover:text-white dark:border-[#83E2FF] dark:bg-slate-900 dark:text-[#83E2FF]"
                >
                  تجربة فورية كطالب
                </button>
              </>
            )}
          </div>
        </div>

        {/* Full Bassthalk-Style Editorial Vector Scene */}
        <div className="mt-6">
          <HeroIllustrationScene variant="full" />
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

        <div className="grid grid-cols-1 gap-6 md:grid-cols-4">
          {/* Card 1: Vibrant Dodger Blue (#0080FF) */}
          <div className="relative flex min-h-[240px] flex-col justify-between overflow-hidden rounded-2xl bg-[#0080FF] p-7 text-white shadow-sm">
            <div className="font-heading text-5xl font-black">1</div>
            <div className="mt-10 space-y-2">
              <h3 className="font-heading text-xl font-extrabold">اختار فرقتك ومادتك</h3>
              <p className="text-sm leading-relaxed text-blue-50">
                أول حاجة، بتختار فرقتك الدراسية (الأولى حتى الرابعة) وبعدين بتفتح المادة اللي
                عايز تذاكرها أو تمتحن فيها.
              </p>
            </div>
          </div>

          {/* Card 2: Soft Sky Blue (#B5ECFF) */}
          <div className="relative flex min-h-[240px] flex-col justify-between overflow-hidden rounded-2xl bg-[#B5ECFF] p-7 text-slate-900 shadow-sm dark:bg-[#0861C5] dark:text-white">
            <div className="font-heading text-5xl font-black">2</div>
            <div className="mt-10 space-y-2">
              <h3 className="font-heading text-xl font-extrabold">شوف الملخصات والفيديوهات</h3>
              <p className="text-sm leading-relaxed opacity-90">
                هتلاقي داخل كل مادة ملفات PDF، محاضرات فيديو، صور خرائط ذهنية، وروابط مراجعة
                مرتبة بوضوح.
              </p>
            </div>
          </div>

          {/* Card 3 (2-col wide): Pastel Mint Green (#CBEFD0) + Flush-Left Notebooks SVG */}
          <div className="relative flex min-h-[250px] flex-col justify-between overflow-hidden rounded-2xl bg-[#CBEFD0] text-slate-900 shadow-sm sm:flex-row md:col-span-2 dark:bg-[#14532D] dark:text-white">
            <div className="flex flex-1 flex-col justify-between p-7">
              <div className="font-heading text-5xl font-black">3</div>
              <div className="mt-8 space-y-2">
                <h3 className="font-heading text-xl font-extrabold">افتح الامتحان بأمان</h3>
                <p className="text-sm leading-relaxed opacity-90">
                  دوس «ابدأ الاختبار الآن» من الموبايل أو اللابتوب — إجاباتك بتتحفظ فوراً ولو النت
                  قطع تكمل من نفس السؤال!
                </p>
              </div>
            </div>
            <div className="flex items-end justify-end sm:w-5/12">
              <BentoNotebooksArt />
            </div>
          </div>

          {/* Card 4 (2-col wide): Vivid Turquoise Aqua (#4EE6DF) + Student at Desk SVG */}
          <div className="relative flex min-h-[270px] flex-col justify-between overflow-hidden rounded-2xl bg-[#4EE6DF] text-slate-950 shadow-sm sm:flex-row md:col-span-2 dark:bg-[#0E7490] dark:text-white">
            <div className="flex flex-1 flex-col justify-between p-7">
              <div className="font-heading text-5xl font-black">4</div>
              <div className="mt-8 space-y-2">
                <h3 className="font-heading text-xl font-extrabold">ذاكر واتمرّن وراجع درجاتك</h3>
                <p className="text-sm leading-relaxed opacity-90">
                  حل أسئلة الاختيار، الكود، المعادلات، التوصيل، والمقالي، وشوف درجتك وشرح كل سؤال
                  بمجرد التسليم.
                </p>
              </div>
            </div>
            <div className="flex items-end justify-end sm:w-6/12">
              <BentoStudentDeskArt />
            </div>
          </div>

          {/* Card 5 (2-col wide): Soft Seafoam Mint (#D2F2DF) + Chat Window & Graduation Cap SVG */}
          <div className="relative flex min-h-[270px] flex-col justify-between overflow-hidden rounded-2xl bg-[#D2F2DF] text-slate-900 shadow-sm sm:flex-row md:col-span-2 dark:bg-[#134E4A] dark:text-white">
            <div className="flex flex-1 flex-col justify-between p-7">
              <div className="font-heading text-5xl font-black">5</div>
              <div className="mt-8 space-y-2">
                <h3 className="font-heading text-xl font-extrabold">اسأل، تابع، وتواصل مع المدرّس</h3>
                <p className="text-sm leading-relaxed opacity-90">
                  ابعت أي استفسار أو طلب مراجعة درجة في نظام التذاكر، وهيوصلك إشعار فوري أول ما
                  الدكتور يرد عليك.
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
                    <div className="mb-4 flex h-28 flex-col items-center justify-center gap-2 rounded-xl bg-white/20">
                      <Icon className="h-10 w-10 text-white transition group-hover:scale-110" />
                      <span className="font-heading text-sm font-extrabold tracking-wide">
                        {folder.code}
                      </span>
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
                    onClick={() =>
                      navigate(currentUser ? `/subjects/${folder.id}` : '/login')
                    }
                    className="touch-target w-full rounded-xl bg-white py-2.5 font-heading text-sm font-extrabold text-[#0084FF] transition hover:bg-[#4BF7A1] hover:text-[#0E335D]"
                  >
                    اعرف أكتر
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. Subtle Light-Blue Watermark Strip (Matches User's 3rd Uploaded Screenshot) */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6">
        <HeroIllustrationScene variant="watermark" />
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
