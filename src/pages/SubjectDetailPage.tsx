import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowRight,
  Clock,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Link2,
  PlayCircle,
  Sparkles,
  Video,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

export const SubjectDetailPage: React.FC = () => {
  const { folderId } = useParams<{ folderId: string }>();
  const navigate = useNavigate();
  const { currentUser, folders, resources, exams, attempts } = useApp();
  const [tab, setTab] = useState<'all' | 'exam' | 'pdf' | 'video' | 'image' | 'link'>('all');
  const [activeVideoUrl, setActiveVideoUrl] = useState<string | null>(null);

  const folder = folders.find((f) => f.id === folderId);

  const folderExams = useMemo(
    () => exams.filter((e) => e.folderId === folderId && (e.isPublished || currentUser?.role === 'admin')),
    [exams, folderId, currentUser]
  );

  const folderResources = useMemo(
    () => resources.filter((r) => r.folderId === folderId && !r.isArchived),
    [resources, folderId]
  );

  if (!folder) {
    return (
      <div className="app-card rounded-3xl p-10 text-center">
        <p className="text-slate-600 dark:text-slate-300">المادة غير موجودة.</p>
        <Link to="/" className="mt-4 inline-block text-sm font-bold text-blue-600 hover:underline">
          العودة للرئيسية
        </Link>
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
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="app-card rounded-3xl p-6 sm:p-8">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:underline"
        >
          <ArrowRight className="h-4 w-4" />
          العودة إلى المواد
        </Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-block rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
              {folder.code}
            </span>
            <h1 className="mt-2 font-heading text-2xl font-extrabold text-slate-900 sm:text-3xl dark:text-white">
              {folder.title}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-slate-600 dark:text-slate-300">
              {folder.description}
            </p>
          </div>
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
              className={`touch-target rounded-full px-4 py-1.5 text-xs font-semibold transition sm:text-sm ${
                tab === item.id
                  ? 'bg-[#1565C0] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Exams List */}
      {showExams && (
        <section className="space-y-3">
          <h2 className="font-heading text-lg font-bold text-slate-900 dark:text-white">
            الامتحانات المتاحة
          </h2>
          {folderExams.length === 0 ? (
            <div className="app-card rounded-2xl p-6 text-center text-sm text-slate-500">
              لا توجد امتحانات منشورة في هذه المادة حالياً.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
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
                    className="app-card flex flex-col justify-between rounded-2xl p-5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                          <Clock className="h-3.5 w-3.5" />
                          {exam.durationMinutes ? `${exam.durationMinutes} دقيقة` : 'وقت مفتوح'}
                        </span>
                        <span className="text-xs font-semibold text-slate-500">
                          {exam.totalPoints} درجات • {exam.equalWeight ? 'توزيع متساوي' : 'حسب النقاط'}
                        </span>
                      </div>
                      <h3 className="mt-3 font-heading text-base font-bold text-slate-900 dark:text-white">
                        {exam.title}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {exam.description}
                      </p>
                      <div className="mt-3 text-xs text-slate-500">
                        المحاولات: {userAttempts.length} / {exam.maxAttempts}
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      {active ? (
                        <button
                          type="button"
                          onClick={() => navigate(`/exam/${exam.id}`)}
                          className="touch-target flex-1 rounded-xl bg-[#1F8A4C] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#19743F]"
                        >
                          استكمال الاختبار الجاري
                        </button>
                      ) : canStartNew ? (
                        <button
                          type="button"
                          onClick={() => navigate(`/exam/${exam.id}`)}
                          className="touch-target flex-1 rounded-xl bg-[#1565C0] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#0F4EA0]"
                        >
                          بدء الاختبار الآن
                        </button>
                      ) : (
                        <span className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-500 dark:bg-slate-800">
                          تم استنفاد المحاولات
                        </span>
                      )}

                      {lastCompleted && (
                        <Link
                          to={`/results/${lastCompleted.id}`}
                          className="touch-target inline-flex items-center justify-center rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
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
        <section className="space-y-3">
          <h2 className="font-heading text-lg font-bold text-slate-900 dark:text-white">
            المصادر والملفات الدراسية
          </h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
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
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {res.title}
                      </div>
                      {res.description && (
                        <div className="mt-0.5 text-xs text-slate-500">{res.description}</div>
                      )}
                      {res.durationOrSize && (
                        <span className="mt-1 inline-block text-[11px] font-medium text-blue-600 dark:text-blue-400">
                          {res.durationOrSize}
                        </span>
                      )}
                    </div>
                  </div>

                  {res.resourceType === 'video' ? (
                    <button
                      type="button"
                      onClick={() => setActiveVideoUrl(res.url)}
                      className="touch-target inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-300"
                    >
                      <PlayCircle className="h-4 w-4" />
                      مشاهدة
                    </button>
                  ) : (
                    <a
                      href={res.url}
                      target="_blank"
                      rel="noreferrer"
                      className="touch-target inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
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
                <Sparkles className="h-4 w-4 text-amber-400" />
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
