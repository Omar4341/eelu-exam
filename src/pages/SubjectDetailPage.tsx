import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Clock,
  ExternalLink,
  FileText,
  Home,
  Image as ImageIcon,
  Link2,
  PlayCircle,
  Sparkles,
  Video,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

export const SubjectDetailPage: React.FC = () => {
  const { folderId } = useParams<{ folderId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { currentUser, folders, resources, exams, attempts } = useApp();
  const initialTab = (searchParams.get('type') as 'all' | 'exam' | 'pdf' | 'video' | 'image' | 'link') || 'all';
  const [tab, setTab] = useState<'all' | 'exam' | 'pdf' | 'video' | 'image' | 'link'>(initialTab);
  const [activeVideoUrl, setActiveVideoUrl] = useState<string | null>(null);

  const folder = folders.find((f) => f.id === folderId);

  const folderExams = useMemo(
    () =>
      exams.filter(
        (e) => e.folderId === folderId && (e.isPublished || currentUser?.role === 'admin')
      ),
    [exams, folderId, currentUser]
  );

  const folderResources = useMemo(
    () => resources.filter((r) => r.folderId === folderId && !r.isArchived),
    [resources, folderId]
  );

  if (!folder) {
    return (
      <div className="mx-auto max-w-4xl px-4 pt-8">
        <div className="app-card rounded-3xl p-10 text-center">
          <p className="text-slate-600 dark:text-slate-300">المادة غير موجودة.</p>
          <Link
            to="/"
            className="mt-4 inline-block text-sm font-extrabold text-[#0080FF] hover:underline"
          >
            العودة للرئيسية
          </Link>
        </div>
      </div>
    );
  }

  const showExams = tab === 'all' || tab === 'exam';
  const filteredResources =
    tab === 'exam'
      ? []
      : tab === 'all'
        ? folderResources
        : folderResources.filter((r) => r.resourceType === tab);

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 pt-8 sm:px-6">
      {/* Folder Header Banner with Breadcrumb & Optional Cover Image */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-l from-[#0080FF] to-[#0D549B] p-6 text-white shadow-lg sm:p-8">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1.5 text-white transition hover:bg-white/25"
          >
            <Home className="h-3.5 w-3.5" />
            <span>الرئيسية</span>
          </Link>
          <span className="text-blue-200">/</span>
          <span className="rounded-full bg-white/10 px-3 py-1.5 text-blue-50">{folder.title}</span>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-block rounded-lg bg-[#4BF7A1] px-3 py-1 text-xs font-black text-[#0E335D]">
              {folder.code}
            </span>
            <h1 className="mt-3 font-heading text-2xl font-black sm:text-4xl">{folder.title}</h1>
            <p className="mt-2 max-w-2xl text-sm text-blue-100 sm:text-base">
              {folder.description}
            </p>
          </div>
          {folder.coverImageUrl && (
            <img
              src={folder.coverImageUrl}
              alt={folder.title}
              className="h-24 w-36 rounded-2xl border-2 border-white/30 object-cover shadow-md"
            />
          )}
        </div>

        {/* Resource Filter Tabs */}
        <div className="mt-6 flex flex-wrap gap-2">
          {[
            { id: 'all', label: 'الكل' },
            { id: 'exam', label: `امتحانات (${folderExams.length})` },
            { id: 'pdf', label: 'ملفات PDF' },
            { id: 'video', label: 'فيديوهات' },
            { id: 'image', label: 'صور' },
            { id: 'link', label: 'روابط' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`touch-target rounded-full px-4 py-1.5 text-xs font-extrabold transition sm:text-sm ${
                tab === item.id
                  ? 'bg-white text-[#0080FF] shadow-sm'
                  : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Exams List */}
      {showExams && (
        <section className="space-y-4">
          <h2 className="font-heading text-xl font-black text-slate-900 dark:text-white">
            الامتحانات المتاحة
          </h2>
          {folderExams.length === 0 ? (
            <div className="app-card rounded-2xl p-6 text-center text-sm text-slate-500">
              لا توجد امتحانات منشورة في هذه المادة حالياً.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {folderExams.map((exam) => {
                const userAttempts = attempts.filter(
                  (a) => a.examId === exam.id && a.userId === currentUser?.userId
                );
                const active = userAttempts.find((a) => a.status === 'in_progress');
                const lastCompleted = userAttempts.find(
                  (a) => a.status === 'graded' || a.status === 'submitted'
                );
                const canStartNew =
                  userAttempts.length < exam.maxAttempts || currentUser?.role === 'admin';

                return (
                  <div
                    key={exam.id}
                    className="app-card app-card-hover flex flex-col justify-between rounded-2xl p-6"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 rounded-md border border-cyan-400/50 bg-cyan-50 px-2.5 py-1 text-xs font-extrabold text-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-200">
                          <Clock className="h-3.5 w-3.5" />
                          {exam.durationMinutes ? `${exam.durationMinutes} دقيقة` : 'وقت مفتوح'}
                        </span>
                        <span className="text-xs font-bold text-slate-500">
                          {exam.totalPoints} درجات •{' '}
                          {exam.equalWeight ? 'توزيع متساوٍ' : 'حسب النقاط'}
                        </span>
                      </div>
                      <h3 className="mt-3 font-heading text-lg font-extrabold text-[#0861C5] dark:text-[#83E2FF]">
                        {exam.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                        {exam.description}
                      </p>
                      <div className="mt-3 text-xs font-semibold text-slate-500">
                        المحاولات: {userAttempts.length} / {exam.maxAttempts}
                      </div>
                    </div>

                    <div className="mt-5 flex flex-wrap items-center gap-2.5">
                      {active ? (
                        <button
                          type="button"
                          onClick={() => navigate(`/exam/${exam.id}`)}
                          className="touch-target flex-1 rounded-xl bg-[#1F8A4C] px-4 py-2.5 text-sm font-extrabold text-white transition hover:bg-[#19743F]"
                        >
                          استكمال الاختبار الجاري
                        </button>
                      ) : canStartNew ? (
                        <button
                          type="button"
                          onClick={() => navigate(`/exam/${exam.id}`)}
                          className="touch-target flex-1 rounded-xl bg-[#0080FF] px-4 py-2.5 text-sm font-extrabold text-white transition hover:bg-[#0861C5]"
                        >
                          بدء الاختبار الآن
                        </button>
                      ) : (
                        <span className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-500 dark:bg-slate-800">
                          تم استنفاد المحاولات
                        </span>
                      )}

                      {lastCompleted && (
                        <Link
                          to={`/results/${lastCompleted.id}`}
                          className="touch-target inline-flex items-center justify-center rounded-xl border-2 border-[#0080FF]/30 px-4 py-2 text-xs font-extrabold text-[#0080FF] hover:bg-blue-50 dark:border-blue-700 dark:text-blue-300 dark:hover:bg-slate-800"
                        >
                          مراجعة النتيجة ({lastCompleted.score}/{lastCompleted.maxScore})
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Study Resources */}
      {filteredResources.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-heading text-xl font-black text-slate-900 dark:text-white">
            المصادر والملفات الدراسية
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredResources.map((res) => {
              const Icon =
                res.resourceType === 'pdf'
                  ? FileText
                  : res.resourceType === 'video'
                    ? Video
                    : res.resourceType === 'image'
                      ? ImageIcon
                      : Link2;

              return (
                <div
                  key={res.id}
                  className="app-card flex items-center justify-between gap-4 rounded-2xl p-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EAF4FF] text-[#0080FF] dark:bg-blue-950/60 dark:text-blue-400">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                        {res.title}
                      </div>
                      {res.description && (
                        <div className="mt-0.5 text-xs text-slate-500">{res.description}</div>
                      )}
                      {res.durationOrSize && (
                        <span className="mt-1 inline-block text-[11px] font-bold text-[#0080FF] dark:text-blue-400">
                          {res.durationOrSize}
                        </span>
                      )}
                    </div>
                  </div>

                  {res.resourceType === 'video' ? (
                    <button
                      type="button"
                      onClick={() => setActiveVideoUrl(res.url)}
                      className="touch-target inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-extrabold text-rose-700 hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-300"
                    >
                      <PlayCircle className="h-4 w-4" />
                      مشاهدة
                    </button>
                  ) : (
                    <a
                      href={res.url}
                      target="_blank"
                      rel="noreferrer"
                      className="touch-target inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#EAF4FF] px-3.5 py-2 text-xs font-extrabold text-[#0080FF] hover:bg-[#0080FF] hover:text-white dark:bg-slate-800 dark:text-slate-200"
                    >
                      <span>فتح</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Unlisted YouTube Video Modal */}
      {activeVideoUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="w-full max-w-3xl overflow-hidden rounded-3xl bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between px-5 py-3 text-white">
              <span className="flex items-center gap-2 text-sm font-bold">
                <Sparkles className="h-4 w-4 text-[#FFE866]" />
                مشاهدة المحاضرة (YouTube غير مدرج)
              </span>
              <button
                type="button"
                onClick={() => setActiveVideoUrl(null)}
                className="rounded-lg bg-white/10 px-3 py-1 text-xs font-semibold hover:bg-white/20"
              >
                إغلاق
              </button>
            </div>
            <div className="aspect-video w-full bg-black">
              <iframe
                src={activeVideoUrl}
                title="فيديو تعليمي"
                className="h-full w-full"
                allowFullScreen
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
