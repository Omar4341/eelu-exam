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

export type AmbientSoundMode = 'off' | 'rain' | 'lofi';

export interface AmbientFocusController {
  setVolume: (vol: number) => void;
  stop: () => void;
}

/**
 * Generates realistic ambient focus soundscapes locally via Web Audio API (0 KB audio assets):
 * - `'rain'`: Light stereo drizzle bed (pink-filtered noise) + organic randomized crisp raindrops
 *   pattering softly across the stereo field (sounds like real rain, NOT muddy low-end wind).
 * - `'lofi'`: Warm, calm ambient chord pad (Cmaj9 -> Am9 -> Fmaj9 -> G6) with mellow lowpass swell.
 */
export function startAmbientFocusSound(
  mode: Exclude<AmbientSoundMode, 'off'>,
  initialVolume = 0.55
): AmbientFocusController | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    const masterGain = ctx.createGain();
    const clampedVol = Math.max(0.05, Math.min(1, initialVolume));
    masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    masterGain.gain.linearRampToValueAtTime(clampedVol, ctx.currentTime + 0.45);
    masterGain.connect(ctx.destination);

    let stopped = false;
    const timers: number[] = [];
    const activeNodes: Array<{ stop?: () => void; disconnect?: () => void }> = [];

    if (mode === 'rain') {
      // 1. Soft stereo pink-noise drizzle bed (higher airy band, no boomy wind rumble)
      const seconds = 4;
      const buf = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const out = buf.getChannelData(ch);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < out.length; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
          b6 = white * 0.115926;
        }
      }

      const bed = ctx.createBufferSource();
      bed.buffer = buf;
      bed.loop = true;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 650; // Cuts out wind/air rumble completely

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3400; // Soft natural rain hiss

      const bedGain = ctx.createGain();
      bedGain.gain.value = 0.28;

      bed.connect(hp);
      hp.connect(lp);
      lp.connect(bedGain);
      bedGain.connect(masterGain);
      bed.start();
      activeNodes.push(bed);

      // 2. Pre-built short crisp noise burst buffer for organic raindrops pattering on glass/leaves
      const dropBufLen = Math.floor(ctx.sampleRate * 0.035);
      const dropBuf = ctx.createBuffer(1, dropBufLen, ctx.sampleRate);
      const dropData = dropBuf.getChannelData(0);
      for (let i = 0; i < dropBufLen; i++) {
        const env = Math.exp(-i / (dropBufLen * 0.18));
        dropData[i] = (Math.random() * 2 - 1) * env;
      }

      const spawnRaindrop = () => {
        if (stopped) return;
        const now = ctx.currentTime;
        const src = ctx.createBufferSource();
        src.buffer = dropBuf;

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        // Mix of soft window taps (1200–2200 Hz) and crisp high drops (2600–5800 Hz)
        const isSoftTap = Math.random() < 0.3;
        bp.frequency.value = isSoftTap
          ? 1200 + Math.random() * 1000
          : 2500 + Math.random() * 3200;
        bp.Q.value = isSoftTap ? 5.5 : 3.2;

        const g = ctx.createGain();
        const peak = isSoftTap
          ? 0.05 + Math.random() * 0.07
          : 0.04 + Math.random() * 0.08;
        g.gain.setValueAtTime(peak, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + (isSoftTap ? 0.032 : 0.02));

        src.connect(bp);
        bp.connect(g);
        if (typeof ctx.createStereoPanner === 'function') {
          const pan = ctx.createStereoPanner();
          pan.pan.value = Math.random() * 1.6 - 0.8;
          g.connect(pan);
          pan.connect(masterGain);
        } else {
          g.connect(masterGain);
        }

        src.start(now);
        src.stop(now + 0.036);

        // Schedule next drop organically (25–95 ms -> realistic gentle rain density)
        const nextMs = 24 + Math.random() * 72;
        const tid = window.setTimeout(spawnRaindrop, nextMs);
        timers.push(tid);
      };

      // Launch 2 overlapping droplet streams for lush natural rain texture
      timers.push(window.setTimeout(spawnRaindrop, 30));
      timers.push(window.setTimeout(spawnRaindrop, 65));
    } else {
      // Warm calm Lo-Fi ambient chord pad (Cmaj9 -> Am9 -> Fmaj7 -> G6)
      const chords = [
        [261.63, 329.63, 392.0, 493.88, 587.33],
        [220.0, 261.63, 329.63, 392.0, 493.88],
        [174.61, 220.0, 261.63, 329.63, 392.0],
        [196.0, 246.94, 293.66, 329.63, 392.0],
      ];
      let chordIdx = 0;

      const padFilter = ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.value = 950;
      padFilter.connect(masterGain);

      const playChord = () => {
        if (stopped) return;
        const freqs = chords[chordIdx % chords.length];
        chordIdx += 1;
        const now = ctx.currentTime;
        const dur = 5.4;

        freqs.forEach((freq, i) => {
          const osc = ctx.createOscillator();
          osc.type = i % 2 === 0 ? 'sine' : 'triangle';
          osc.frequency.setValueAtTime(freq, now);
          osc.detune.setValueAtTime((Math.random() - 0.5) * 6, now);

          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(0.032, now + 1.3);
          g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

          osc.connect(g);
          g.connect(padFilter);
          osc.start(now);
          osc.stop(now + dur + 0.05);
          activeNodes.push(osc);
        });

        timers.push(window.setTimeout(playChord, 4600));
      };

      playChord();
    }

    return {
      setVolume: (vol: number) => {
        if (stopped) return;
        const next = Math.max(0.05, Math.min(1, vol));
        try {
          masterGain.gain.linearRampToValueAtTime(next, ctx.currentTime + 0.12);
        } catch {
          // ignore
        }
      },
      stop: () => {
        if (stopped) return;
        stopped = true;
        for (const t of timers) window.clearTimeout(t);
        timers.length = 0;
        try {
          masterGain.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
          window.setTimeout(() => {
            for (const n of activeNodes) {
              try {
                n.stop?.();
              } catch {
                // ignore
              }
            }
            void ctx.close().catch(() => undefined);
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
