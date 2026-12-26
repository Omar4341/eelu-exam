import React, { useCallback, useEffect, useState } from 'react';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { MascotIntro } from './MascotIntro';

type SplashPhase = 'intro' | 'intro_exit' | 'done';

const INTRO_SESSION_KEY = 'etqan_intro_seen_v1';

function hasSeenIntroThisSession(): boolean {
  try {
    return window.sessionStorage.getItem(INTRO_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function markIntroSeenThisSession(): void {
  try {
    window.sessionStorage.setItem(INTRO_SESSION_KEY, '1');
  } catch {
    // Ignore restricted storage modes
  }
}

/**
 * Full-Screen Graduate Mascot Intro on first site load per browser session.
 * Skips automatically on page refresh so returning users are never interrupted.
 */
export const SiteEntrySplash: React.FC = () => {
  const [phase, setPhase] = useState<SplashPhase>(() => {
    if (typeof window !== 'undefined' && hasSeenIntroThisSession()) {
      (window as unknown as { __etqanSplashDone?: boolean }).__etqanSplashDone = true;
      return 'done';
    }
    return 'intro';
  });

  useBodyScrollLock(phase !== 'done');

  // Mark seen immediately on first mount so an early refresh won't replay the intro
  useEffect(() => {
    if (phase === 'intro') {
      markIntroSeenThisSession();
    }
  }, [phase]);

  // Smooth fade from Mascot Intro -> Site Content
  useEffect(() => {
    if (phase !== 'intro_exit') return;
    markIntroSeenThisSession();
    (window as unknown as { __etqanSplashDone?: boolean }).__etqanSplashDone = true;
    window.dispatchEvent(new Event('etqan:splash-done'));
    const t = window.setTimeout(() => setPhase('done'), 320);
    return () => window.clearTimeout(t);
  }, [phase]);

  const finishIntro = useCallback(() => {
    setPhase((prev) => (prev === 'intro' ? 'intro_exit' : prev));
  }, []);

  const skipAll = useCallback(() => {
    setPhase('intro_exit');
  }, []);

  // Allow Escape key to skip intro immediately
  useEffect(() => {
    if (phase === 'done') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') skipAll();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, skipAll]);

  if (phase === 'done') return null;

  const isExitingSite = phase === 'intro_exit';

  return (
    <div
      className={`fixed inset-0 z-[9999] flex items-center justify-center bg-[#D8ECFA] transition-opacity duration-300 dark:bg-[#0B111E] ${
        isExitingSite ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      <MascotIntro
        onComplete={finishIntro}
        onSkip={skipAll}
        fadingOut={isExitingSite}
      />
    </div>
  );
};
