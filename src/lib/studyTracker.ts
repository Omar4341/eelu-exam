export interface StudyTrackerState {
  completedResourceIds: string[];
  resourceSeconds: Record<string, number>;
  dailySeconds: Record<string, number>;
  resourceNotes: Record<string, string>;
  dailyGoalMinutes: number;
}

const DEFAULT_STATE: StudyTrackerState = {
  completedResourceIds: [],
  resourceSeconds: {},
  dailySeconds: {},
  resourceNotes: {},
  dailyGoalMinutes: 45,
};

function storageKey(userId: string | null | undefined): string {
  return `etqan_study_tracker_v1_${userId || 'guest'}`;
}

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function loadStudyTracker(userId: string | null | undefined): StudyTrackerState {
  if (typeof window === 'undefined') return { ...DEFAULT_STATE };
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return { ...DEFAULT_STATE };
    const parsed = JSON.parse(raw) as Partial<StudyTrackerState>;
    const completedResourceIds = Array.isArray(parsed.completedResourceIds)
      ? [...new Set(parsed.completedResourceIds.map(String))]
      : [];
    const resourceSeconds: Record<string, number> = {};
    if (parsed.resourceSeconds && typeof parsed.resourceSeconds === 'object') {
      for (const [k, v] of Object.entries(parsed.resourceSeconds)) {
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
          resourceSeconds[k] = Math.floor(v);
        }
      }
    }
    const dailySeconds: Record<string, number> = {};
    if (parsed.dailySeconds && typeof parsed.dailySeconds === 'object') {
      for (const [k, v] of Object.entries(parsed.dailySeconds)) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === 'number' && Number.isFinite(v) && v > 0) {
          dailySeconds[k] = Math.floor(v);
        }
      }
    }
    const resourceNotes: Record<string, string> = {};
    if (parsed.resourceNotes && typeof parsed.resourceNotes === 'object') {
      for (const [k, v] of Object.entries(parsed.resourceNotes)) {
        if (typeof v === 'string' && v.length <= 12000) {
          resourceNotes[k] = v;
        }
      }
    }
    const dailyGoalMinutes =
      typeof parsed.dailyGoalMinutes === 'number' &&
      parsed.dailyGoalMinutes >= 10 &&
      parsed.dailyGoalMinutes <= 480
        ? Math.round(parsed.dailyGoalMinutes)
        : 45;
    return {
      completedResourceIds,
      resourceSeconds,
      dailySeconds,
      resourceNotes,
      dailyGoalMinutes,
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

export function saveStudyTracker(
  userId: string | null | undefined,
  state: StudyTrackerState
): void {
  if (typeof window === 'undefined') return;
  try {
    // Keep last 120 daily entries so localStorage stays feather-light
    const sortedDays = Object.keys(state.dailySeconds).sort().slice(-120);
    const trimmedDaily: Record<string, number> = {};
    for (const day of sortedDays) {
      trimmedDaily[day] = state.dailySeconds[day];
    }
    window.localStorage.setItem(
      storageKey(userId),
      JSON.stringify({
        ...state,
        dailySeconds: trimmedDaily,
      })
    );
  } catch {
    // Ignore storage quota errors silently
  }
}

/**
 * Counts consecutive days with at least 60 seconds of focused study,
 * starting from today (or yesterday if the student hasn't started today's session yet).
 */
export function computeStudyStreak(
  dailySeconds: Record<string, number>,
  now = new Date()
): number {
  const MIN_ACTIVE_SECONDS = 60;
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayKey = getLocalDateKey(cursor);
  if ((dailySeconds[todayKey] ?? 0) < MIN_ACTIVE_SECONDS) {
    cursor.setDate(cursor.getDate() - 1);
    const yesterdayKey = getLocalDateKey(cursor);
    if ((dailySeconds[yesterdayKey] ?? 0) < MIN_ACTIVE_SECONDS) {
      return 0;
    }
  }
  let streak = 0;
  while (streak < 365) {
    const key = getLocalDateKey(cursor);
    if ((dailySeconds[key] ?? 0) < MIN_ACTIVE_SECONDS) break;
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function formatStudyClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatStudyMinutesAr(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  if (s === 0) return '0 دقيقة';
  if (s < 60) return 'أقل من دقيقة';
  const totalMins = Math.floor(s / 60);
  if (totalMins < 60) {
    if (totalMins === 1) return 'دقيقة واحدة';
    if (totalMins === 2) return 'دقيقتين';
    if (totalMins <= 10) return `${totalMins} دقايق`;
    return `${totalMins} دقيقة`;
  }
  const hrs = Math.floor(totalMins / 60);
  const remMins = totalMins % 60;
  const hrLabel = hrs === 1 ? 'ساعة' : hrs === 2 ? 'ساعتين' : `${hrs} ساعات`;
  if (remMins === 0) return hrLabel;
  return `${hrLabel} و ${remMins} د`;
}

/**
 * Plays a gentle 3-note chime via Web Audio API when a Pomodoro focus session completes.
 * Zero external audio files required; silently no-ops if audio is blocked.
 */
export function playGentleStudyChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99]; // C5 -> E5 -> G5
    const now = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.11, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.58);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 1500);
  } catch {
    // Ignore browser autoplay restrictions
  }
}

export interface AmbientFocusController {
  stop: () => void;
}

/**
 * Generates soft warm rain-like brown noise locally via Web Audio API (0 KB assets).
 */
export function startAmbientFocusRain(): AmbientFocusController | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();
    const bufferSize = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      output[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = output[i];
      output[i] *= 1.8;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.09, ctx.currentTime + 0.6);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();

    return {
      stop: () => {
        try {
          gain.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
          window.setTimeout(() => {
            try {
              noise.stop();
              void ctx.close();
            } catch {
              // ignore
            }
          }, 280);
        } catch {
          // ignore
        }
      },
    };
  } catch {
    return null;
  }
}
