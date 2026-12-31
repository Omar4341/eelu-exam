import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  CloudRain,
  Coffee,
  Copy,
  ExternalLink,
  Flame,
  ListVideo,
  Maximize2,
  Minimize2,
  Music2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  StickyNote,
  VolumeX,
  X,
} from 'lucide-react';
import { ModalLayer } from './ModalLayer';
import {
  computeStudyStreak,
  formatStudyClock,
  formatStudyMinutesAr,
  getLocalDateKey,
  playGentleStudyChime,
  startAmbientFocusSound,
  type AmbientFocusController,
  type AmbientSoundMode,
  type StudyTrackerState,
} from '../lib/studyTracker';
import type { Exam, FolderResource } from '../types/domain';

type TimerMode = 'stopwatch' | 'pomo25' | 'pomo50';
type StudioTab = 'timer' | 'notes' | 'playlist';

export interface ActiveStudioVideo {
  resourceId: string;
  title: string;
  embedUrl: string;
  externalUrl?: string;
}

interface VideoStudyStudioModalProps {
  activeVideo: ActiveStudioVideo;
  playlistVideos: FolderResource[];
  folderExam?: Exam | null;
  tracker: StudyTrackerState;
  onTickSecond: (resourceId: string) => void;
  onToggleComplete: (resourceId: string) => void;
  onUpdateNote: (resourceId: string, text: string) => void;
  onChangeDailyGoal: (minutes: number) => void;
  onSelectVideo: (res: FolderResource) => void;
  onOpenExam?: (examId: string) => void;
  onClose: () => void;
}

const GOAL_PRESETS = [30, 45, 60, 90];

export const VideoStudyStudioModal: React.FC<VideoStudyStudioModalProps> = ({
  activeVideo,
  playlistVideos,
  folderExam,
  tracker,
  onTickSecond,
  onToggleComplete,
  onUpdateNote,
  onChangeDailyGoal,
  onSelectVideo,
  onOpenExam,
  onClose,
}) => {
  const [studioTab, setStudioTab] = useState<StudioTab>('timer');
  const [theaterMode, setTheaterMode] = useState(false);

  // Timer state
  const [timerMode, setTimerMode] = useState<TimerMode>('stopwatch');
  const [running, setRunning] = useState(true);
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [pomoPhase, setPomoPhase] = useState<'focus' | 'break'>('focus');
  const [pomoRemaining, setPomoRemaining] = useState(25 * 60);
  const [pomoNotice, setPomoNotice] = useState<string | null>(null);
  const [ambientMode, setAmbientMode] = useState<AmbientSoundMode>('off');
  const [ambientVolume, setAmbientVolume] = useState(0.55);
  const [copiedNote, setCopiedNote] = useState(false);

  const ambientRef = useRef<AmbientFocusController | null>(null);
  const tickCallbackRef = useRef(onTickSecond);
  tickCallbackRef.current = onTickSecond;

  // Reset per-video session counter when switching to another video in the playlist
  useEffect(() => {
    setSessionSeconds(0);
    setPomoNotice(null);
  }, [activeVideo.resourceId]);

  // Stop ambient audio cleanly on unmount
  useEffect(() => {
    return () => {
      ambientRef.current?.stop();
      ambientRef.current = null;
    };
  }, []);

  const selectAmbientMode = (nextMode: AmbientSoundMode) => {
    ambientRef.current?.stop();
    ambientRef.current = null;
    if (nextMode === 'off') {
      setAmbientMode('off');
      return;
    }
    const ctrl = startAmbientFocusSound(nextMode, ambientVolume);
    if (ctrl) {
      ambientRef.current = ctrl;
      setAmbientMode(nextMode);
    } else {
      setAmbientMode('off');
    }
  };

  const handleAmbientVolume = (val: number) => {
    setAmbientVolume(val);
    ambientRef.current?.setVolume(val);
  };

  const switchTimerMode = (mode: TimerMode) => {
    setTimerMode(mode);
    setPomoPhase('focus');
    setPomoNotice(null);
    if (mode === 'pomo25') setPomoRemaining(25 * 60);
    if (mode === 'pomo50') setPomoRemaining(50 * 60);
  };

  // Main 1-second study timer tick (counts only while running AND tab is visible)
  useEffect(() => {
    if (!running) return;
    const interval = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (timerMode === 'stopwatch' || pomoPhase === 'focus') {
        setSessionSeconds((s) => s + 1);
        tickCallbackRef.current(activeVideo.resourceId);
      }
      if (timerMode !== 'stopwatch') {
        setPomoRemaining((rem) => {
          if (rem <= 1) {
            playGentleStudyChime();
            if (pomoPhase === 'focus') {
              const breakMins = timerMode === 'pomo50' ? 10 : 5;
              setPomoPhase('break');
              setPomoNotice(`عاش يا بطل! خلّصت جلسة تركيز كاملة — خد بريك ${breakMins} دقايق ☕`);
              return breakMins * 60;
            }
            const focusMins = timerMode === 'pomo50' ? 50 : 25;
            setPomoPhase('focus');
            setPomoNotice('البريك خلص — جاهز نكمل جلسة تركيز جديدة؟ 🚀');
            setRunning(false);
            return focusMins * 60;
          }
          return rem - 1;
        });
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [running, timerMode, pomoPhase, activeVideo.resourceId]);

  const isCompleted = tracker.completedResourceIds.includes(activeVideo.resourceId);
  const videoTotalSeconds = tracker.resourceSeconds[activeVideo.resourceId] ?? 0;
  const todaySeconds = tracker.dailySeconds[getLocalDateKey()] ?? 0;
  const streak = useMemo(() => computeStudyStreak(tracker.dailySeconds), [tracker.dailySeconds]);
  const goalPct = Math.min(
    100,
    Math.round((todaySeconds / Math.max(1, tracker.dailyGoalMinutes * 60)) * 100)
  );
  const currentNote = tracker.resourceNotes[activeVideo.resourceId] ?? '';

  const currentPlaylistIdx = useMemo(
    () => playlistVideos.findIndex((v) => v.id === activeVideo.resourceId),
    [playlistVideos, activeVideo.resourceId]
  );
  const prevVideo = currentPlaylistIdx > 0 ? playlistVideos[currentPlaylistIdx - 1] : null;
  const nextVideo =
    currentPlaylistIdx >= 0 && currentPlaylistIdx < playlistVideos.length - 1
      ? playlistVideos[currentPlaylistIdx + 1]
      : null;

  const displayedClock =
    timerMode === 'stopwatch' ? formatStudyClock(sessionSeconds) : formatStudyClock(pomoRemaining);

  const handleInsertTimestamp = () => {
    const stamp = `[${formatStudyClock(sessionSeconds)}] `;
    const next = currentNote ? `${currentNote}${currentNote.endsWith('\n') ? '' : '\n'}${stamp}` : stamp;
    onUpdateNote(activeVideo.resourceId, next);
  };

  const handleCopyNote = async () => {
    if (!currentNote.trim()) return;
    try {
      await navigator.clipboard.writeText(`${activeVideo.title}\n\n${currentNote}`);
      setCopiedNote(true);
      window.setTimeout(() => setCopiedNote(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCompleteAndNext = () => {
    if (!isCompleted) onToggleComplete(activeVideo.resourceId);
    if (nextVideo) onSelectVideo(nextVideo);
  };

  return (
    <ModalLayer
      onDismiss={onClose}
      onClick={onClose}
      className="z-50 flex items-center justify-center bg-slate-950/88 p-2 backdrop-blur-xs sm:p-4"
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        className={`flex max-h-[95vh] w-full flex-col overflow-hidden rounded-3xl border border-slate-700/80 bg-[#0B1222] text-white shadow-2xl transition-all duration-200 ${
          theaterMode ? 'max-w-6xl' : 'max-w-6xl'
        }`}
      >
        {/* Top Studio Bar */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0E172A] px-3.5 py-2.5 sm:px-5 sm:py-3">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0080FF] to-indigo-600 text-white shadow-xs">
              <Sparkles className="h-4 w-4 text-amber-300" />
            </span>
            <div className="min-w-0">
              <div className="truncate font-heading text-xs font-black text-white sm:text-sm">
                {activeVideo.title}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] font-bold text-slate-300 sm:text-[11px]">
                <span className="inline-flex items-center gap-1 font-mono text-sky-300">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      running ? 'animate-pulse bg-emerald-400' : 'bg-amber-400'
                    }`}
                  />
                  {displayedClock}
                </span>
                <span className="text-slate-600">•</span>
                <span>مذاكرتك اليوم: {formatStudyMinutesAr(todaySeconds)}</span>
                {streak > 0 && (
                  <>
                    <span className="text-slate-600">•</span>
                    <span className="inline-flex items-center gap-0.5 text-amber-300">
                      <Flame className="h-3 w-3 fill-amber-400 text-amber-400" />
                      {streak} يوم
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onToggleComplete(activeVideo.resourceId)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-extrabold transition sm:text-xs ${
                isCompleted
                  ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30 hover:bg-emerald-500'
                  : 'border border-slate-700 bg-slate-800/90 text-slate-200 hover:border-emerald-500/60 hover:text-emerald-300'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{isCompleted ? 'خلصت المحاضرة ✓' : 'علّم كـ خلصتها'}</span>
            </button>

            <button
              type="button"
              onClick={() => setTheaterMode((v) => !v)}
              title={theaterMode ? 'إظهار لوحة المؤقت والملاحظات' : 'وضع السينما (تكبير الفيديو)'}
              className="hidden cursor-pointer items-center gap-1 rounded-xl border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 transition hover:bg-slate-700 lg:inline-flex"
            >
              {theaterMode ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span>{theaterMode ? 'إظهار الاستوديو' : 'وضع السينما'}</span>
            </button>

            {activeVideo.externalUrl && (
              <a
                href={activeVideo.externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="فتح في نافذة خارجية"
                className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 transition hover:bg-slate-700"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">خارجي</span>
              </a>
            )}

            <button
              type="button"
              aria-label="إغلاق"
              onClick={onClose}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-slate-700 bg-slate-800/90 text-slate-300 transition hover:bg-rose-600 hover:border-rose-500 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Main Scrollable Split Body */}
        <div
          data-scroll-lock-allow
          className={`modal-scroll grid flex-1 grid-cols-1 overflow-y-auto ${
            theaterMode ? '' : 'lg:grid-cols-[1fr_340px]'
          }`}
        >
          {/* Video Column */}
          <div className="flex flex-col bg-black">
            <div className="relative aspect-video w-full bg-black">
              <iframe
                key={activeVideo.embedUrl}
                src={activeVideo.embedUrl}
                title={activeVideo.title}
                className="h-full w-full"
                sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
                referrerPolicy="strict-origin-when-cross-origin"
                allow="autoplay; fullscreen"
                allowFullScreen
              />
            </div>

            {/* Action Bar Under Video (Quick Timer + Prev/Next Lecture + Exam Jump) */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-[#0E172A] px-3.5 py-2.5 sm:px-4">
              {/* Mini Inline Play/Pause Timer Pill for Instant Access */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRunning((r) => !r)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                    running
                      ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/40 hover:bg-amber-500/30'
                      : 'bg-emerald-600 text-white hover:bg-emerald-500'
                  }`}
                >
                  {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  <span>{running ? 'إيقاف المؤقت' : 'تشغيل المؤقت'}</span>
                </button>
                <span className="font-mono text-xs font-black text-sky-300">
                  {displayedClock}
                </span>
                <span className="hidden text-[11px] font-bold text-slate-400 sm:inline">
                  (الفيديو ده: {formatStudyMinutesAr(videoTotalSeconds)})
                </span>
              </div>

              {/* Next / Previous Lecture + Direct Exam Shortcut */}
              <div className="flex flex-wrap items-center gap-1.5">
                {folderExam && onOpenExam && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenExam(folderExam.id);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-1.5 text-[11px] font-black text-slate-950 transition hover:bg-amber-300"
                  >
                    <ClipboardList className="h-3.5 w-3.5" />
                    <span>اختبر نفسك</span>
                  </button>
                )}

                {prevVideo && (
                  <button
                    type="button"
                    onClick={() => onSelectVideo(prevVideo)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 transition hover:bg-slate-700"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                    <span>السابقة</span>
                  </button>
                )}

                {nextVideo && (
                  <button
                    type="button"
                    onClick={handleCompleteAndNext}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#0080FF] px-3 py-1.5 text-[11px] font-extrabold text-white shadow-sm transition hover:bg-[#0861C5]"
                  >
                    <span>{isCompleted ? 'المحاضرة التالية' : 'خلصتها ← التالية'}</span>
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Interactive Study Studio Side Panel */}
          {!theaterMode && (
            <aside className="flex flex-col border-t border-slate-800 bg-[#0F1A30] lg:border-t-0 lg:border-r">
              {/* Panel Mini Tabs */}
              <div className="grid shrink-0 grid-cols-3 gap-1 border-b border-slate-800 p-2">
                <button
                  type="button"
                  onClick={() => setStudioTab('timer')}
                  className={`flex cursor-pointer items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-extrabold transition ${
                    studioTab === 'timer'
                      ? 'bg-[#0080FF] text-white shadow-xs'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" />
                  <span>المؤقت</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStudioTab('notes')}
                  className={`flex cursor-pointer items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-extrabold transition ${
                    studioTab === 'notes'
                      ? 'bg-[#0080FF] text-white shadow-xs'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <StickyNote className="h-3.5 w-3.5" />
                  <span>نوتة</span>
                  {currentNote.trim().length > 0 && (
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setStudioTab('playlist')}
                  className={`flex cursor-pointer items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-extrabold transition ${
                    studioTab === 'playlist'
                      ? 'bg-[#0080FF] text-white shadow-xs'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <ListVideo className="h-3.5 w-3.5" />
                  <span>القائمة ({playlistVideos.length})</span>
                </button>
              </div>

              {/* TAB 1: SMART STUDY TIMER & POMODORO */}
              {studioTab === 'timer' && (
                <div className="flex-1 space-y-3.5 p-3.5">
                  {/* Timer Mode Switcher */}
                  <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-900/90 p-1">
                    {(
                      [
                        { id: 'stopwatch', label: 'مؤقت حر' },
                        { id: 'pomo25', label: '25 / 5' },
                        { id: 'pomo50', label: '50 / 10' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => switchTimerMode(m.id)}
                        className={`cursor-pointer rounded-lg py-1.5 text-[11px] font-extrabold transition ${
                          timerMode === m.id
                            ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/40'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {/* Big Digital Clock Card */}
                  <div
                    className={`rounded-2xl border p-4 text-center transition ${
                      pomoPhase === 'break' && timerMode !== 'stopwatch'
                        ? 'border-amber-400/40 bg-amber-950/30'
                        : running
                          ? 'border-sky-500/35 bg-gradient-to-b from-[#132544] to-[#0E1A33]'
                          : 'border-slate-700/80 bg-slate-900/70'
                    }`}
                  >
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-extrabold text-sky-200">
                      {timerMode !== 'stopwatch' && pomoPhase === 'break' ? (
                        <>
                          <Coffee className="h-3 w-3 text-amber-300" />
                          <span>وقت بريك قصير</span>
                        </>
                      ) : running ? (
                        <>
                          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                          <span>جاري احتساب وقت مذاكرتك</span>
                        </>
                      ) : (
                        <span>المؤقت متوقف مؤقتاً</span>
                      )}
                    </div>

                    <div className="mt-2 font-mono text-4xl font-black tracking-wider text-white tabular-nums">
                      {displayedClock}
                    </div>

                    <div className="mt-3 flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPomoNotice(null);
                          setRunning((r) => !r);
                        }}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black transition ${
                          running
                            ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                            : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                        }`}
                      >
                        {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                        <span>{running ? 'إيقاف مؤقت' : 'استئناف'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setRunning(false);
                          setSessionSeconds(0);
                          setPomoPhase('focus');
                          setPomoNotice(null);
                          if (timerMode === 'pomo25') setPomoRemaining(25 * 60);
                          if (timerMode === 'pomo50') setPomoRemaining(50 * 60);
                        }}
                        title="إعادة تصفير عداد الجلسة"
                        className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 transition hover:bg-slate-700"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>تصفير</span>
                      </button>
                    </div>
                  </div>

                  {pomoNotice && (
                    <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-200">
                      {pomoNotice}
                    </div>
                  )}

                  {/* Per-Video & Today's Study Summary */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-3">
                      <div className="text-[10px] font-bold text-slate-400">قعدت في الفيديو ده</div>
                      <div className="mt-1 font-heading text-sm font-black text-sky-300">
                        {formatStudyMinutesAr(videoTotalSeconds)}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-3">
                      <div className="text-[10px] font-bold text-slate-400">سلسلة المذاكرة</div>
                      <div className="mt-1 inline-flex items-center gap-1 font-heading text-sm font-black text-amber-300">
                        <Flame className="h-4 w-4 fill-amber-400 text-amber-400" />
                        <span>{streak > 0 ? `${streak} يوم` : 'ابدأ اليوم!'}</span>
                      </div>
                    </div>
                  </div>

                  {/* Daily Study Goal Progress */}
                  <div className="space-y-2 rounded-2xl border border-slate-800 bg-slate-900/75 p-3">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-slate-300">هدفك اليومي</span>
                      <span className="font-mono font-black text-emerald-300">
                        {formatStudyMinutesAr(todaySeconds)} / {tracker.dailyGoalMinutes} د
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-l from-emerald-400 to-[#0080FF] transition-all duration-300"
                        style={{ width: `${goalPct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-1 pt-0.5">
                      <span className="text-[10px] font-semibold text-slate-400">غيّر الهدف:</span>
                      <div className="flex items-center gap-1">
                        {GOAL_PRESETS.map((mins) => (
                          <button
                            key={mins}
                            type="button"
                            onClick={() => onChangeDailyGoal(mins)}
                            className={`cursor-pointer rounded-md px-2 py-0.5 font-mono text-[10px] font-black transition ${
                              tracker.dailyGoalMinutes === mins
                                ? 'bg-[#0080FF] text-white'
                                : 'bg-slate-800 text-slate-400 hover:text-white'
                            }`}
                          >
                            {mins}د
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Optional Soft Ambient Focus Soundscapes (Real Raindrops + Lo-Fi Chords) */}
                  <div className="space-y-2 rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
                    <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-300">
                      <span>أصوات التركيز في الخلفية</span>
                      {ambientMode !== 'off' && (
                        <span className="font-mono text-[10px] text-sky-300">
                          {Math.round(ambientVolume * 100)}%
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => selectAmbientMode('off')}
                        className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-extrabold transition ${
                          ambientMode === 'off'
                            ? 'bg-slate-700 text-white'
                            : 'bg-slate-950/60 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <VolumeX className="h-3.5 w-3.5" />
                        <span>مغلق</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => selectAmbientMode('rain')}
                        className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-extrabold transition ${
                          ambientMode === 'rain'
                            ? 'bg-sky-500/25 text-sky-200 ring-1 ring-sky-400/50'
                            : 'bg-slate-950/60 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <CloudRain className="h-3.5 w-3.5" />
                        <span>مطر</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => selectAmbientMode('lofi')}
                        className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-extrabold transition ${
                          ambientMode === 'lofi'
                            ? 'bg-indigo-500/30 text-indigo-200 ring-1 ring-indigo-400/50'
                            : 'bg-slate-950/60 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <Music2 className="h-3.5 w-3.5" />
                        <span>هادي Lo-Fi</span>
                      </button>
                    </div>
                    {ambientMode !== 'off' && (
                      <input
                        type="range"
                        aria-label="مستوى صوت التركيز"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={ambientVolume}
                        onChange={(e) => handleAmbientVolume(Number(e.target.value))}
                        className="h-1.5 w-full cursor-pointer accent-[#0080FF]"
                      />
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: PERSONAL AUTO-SAVED LECTURE NOTES */}
              {studioTab === 'notes' && (
                <div className="flex flex-1 flex-col gap-2.5 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-200">
                      ملاحظاتك على المحاضرة (تتحفظ تلقائياً)
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={handleInsertTimestamp}
                        title="أضف وقت الجلسة الحالي في النوتة"
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-sky-500/20 px-2 py-1 font-mono text-[10px] font-black text-sky-200 transition hover:bg-sky-500/35"
                      >
                        <Clock className="h-3 w-3" />
                        +{formatStudyClock(sessionSeconds)}
                      </button>
                      <button
                        type="button"
                        disabled={!currentNote.trim()}
                        onClick={() => void handleCopyNote()}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-bold text-slate-200 transition hover:bg-slate-700 disabled:opacity-40"
                      >
                        {copiedNote ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedNote ? 'اتنسخت' : 'نسخ'}</span>
                      </button>
                    </div>
                  </div>
                  <textarea
                    value={currentNote}
                    onChange={(e) => onUpdateNote(activeVideo.resourceId, e.target.value)}
                    placeholder="اكتب هنا القوانين المهمة، أسئلة الدكتور المتوقعة في الامتحان، أو أي ملاحظة سريعة عشان ترجعلها ليلة الامتحان..."
                    className="min-h-[240px] flex-1 resize-none rounded-2xl border border-slate-700/80 bg-slate-950/70 p-3 text-xs leading-relaxed font-semibold text-slate-100 placeholder:text-slate-500 outline-none focus:border-[#0080FF]"
                  />
                  <p className="text-[10px] font-semibold text-slate-400">
                    محفوظة على جهازك لحسابك الحالي وتقدر تفتكرها في أي وقت لما تفتح المحاضرة تاني.
                  </p>
                </div>
              )}

              {/* TAB 3: COURSE PLAYLIST (ALL VIDEOS IN THIS FOLDER) */}
              {studioTab === 'playlist' && (
                <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
                  {playlistVideos.map((vid, idx) => {
                    const isCurrent = vid.id === activeVideo.resourceId;
                    const done = tracker.completedResourceIds.includes(vid.id);
                    const watchedSecs = tracker.resourceSeconds[vid.id] ?? 0;
                    return (
                      <button
                        key={vid.id}
                        type="button"
                        onClick={() => onSelectVideo(vid)}
                        className={`flex w-full cursor-pointer items-start gap-2.5 rounded-2xl border p-2.5 text-right transition ${
                          isCurrent
                            ? 'border-[#0080FF] bg-[#0080FF]/20'
                            : 'border-slate-800 bg-slate-900/60 hover:border-slate-700 hover:bg-slate-800/80'
                        }`}
                      >
                        <span
                          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg font-mono text-[10px] font-black ${
                            done
                              ? 'bg-emerald-600 text-white'
                              : isCurrent
                                ? 'bg-[#0080FF] text-white'
                                : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {done ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div
                            dir={
                              /[A-Za-z]/.test(vid.title) && !/[\u0600-\u06FF]/.test(vid.title)
                                ? 'ltr'
                                : 'rtl'
                            }
                            className={`line-clamp-2 text-xs font-extrabold leading-snug text-white ${
                              /[A-Za-z]/.test(vid.title) && !/[\u0600-\u06FF]/.test(vid.title)
                                ? 'text-left'
                                : 'text-right'
                            }`}
                          >
                            {vid.title}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] font-bold text-slate-400">
                            {vid.durationOrSize && (
                              <span dir="ltr" className="font-mono">
                                {vid.durationOrSize}
                              </span>
                            )}
                            {watchedSecs >= 60 && (
                              <span className="text-sky-300">
                                ⏱️ {formatStudyMinutesAr(watchedSecs)}
                              </span>
                            )}
                            {isCurrent && <span className="text-amber-300">• يشتغل الآن</span>}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </aside>
          )}
        </div>
      </div>
    </ModalLayer>
  );
};
