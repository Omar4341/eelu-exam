import React, { useCallback, useEffect, useState } from 'react';
import { MascotIntro } from './MascotIntro';

type SplashPhase = 'intro' | 'intro_exit' | 'done';

/**
 * Full-screen Graduate Mascot Intro on initial site load.
 */
export const SiteEntrySplash: React.FC = () => {
  const [phase, setPhase] = useState<SplashPhase>('intro');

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
    // Notify drawn wordmarks (navbar & hero) to start drawing as splash reveals the site
    (window as unknown as { __etqanSplashDone?: boolean }).__etqanSplashDone = true;
    window.dispatchEvent(new Event('etqan:splash-done'));
    const t = window.setTimeout(() => setPhase('done'), 380);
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
      className={`fixed inset-0 z-[9999] flex items-center justify-center bg-[#D8ECFA] transition-opacity duration-400 dark:bg-[#0B111E] ${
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
