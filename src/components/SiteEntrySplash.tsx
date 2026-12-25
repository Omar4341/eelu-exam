import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';

const MascotIntro = lazy(() =>
  import('./MascotIntro').then((mod) => ({ default: mod.MascotIntro }))
);

const SPLASH_SESSION_KEY = 'etqan_splash_seen';

type SplashPhase = 'intro' | 'intro_exit' | 'done';

function shouldSkipSplash(): boolean {
  try {
    if (typeof window === 'undefined') return true;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    return sessionStorage.getItem(SPLASH_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Full-Screen Graduate Mascot Intro — plays once per browser session so
 * repeat refreshes and navigations are instant (and GSAP is lazy-loaded only when needed).
 */
export const SiteEntrySplash: React.FC = () => {
  const [phase, setPhase] = useState<SplashPhase>(() => {
    const skip = shouldSkipSplash();
    if (skip && typeof window !== 'undefined') {
      (window as unknown as { __etqanSplashDone?: boolean }).__etqanSplashDone = true;
    }
    return skip ? 'done' : 'intro';
  });

  // Lock body scroll while intro is covering the screen
  useEffect(() => {
    if (phase === 'done') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [phase]);

  // Smooth fade from Mascot Intro -> Site Content
  useEffect(() => {
    if (phase !== 'intro_exit') return;
    try {
      sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
    } catch {
      // Ignore storage errors
    }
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
      <Suspense fallback={null}>
        <MascotIntro
          onComplete={finishIntro}
          onSkip={skipAll}
          fadingOut={isExitingSite}
        />
      </Suspense>
    </div>
  );
};
