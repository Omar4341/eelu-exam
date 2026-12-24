import React from 'react';

type MotifKind = 'openBook' | 'gradCap' | 'lightbulb' | 'atom' | 'bookStack' | 'code' | 'pen' | 'sigma';

interface FloatingMotif {
  id: string;
  kind: MotifKind;
  top: string;
  left: string;
  size: number;
  rotate: number;
  anim: 'drift-a' | 'drift-b' | 'drift-c';
  duration: string;
  delay: string;
  hideOnMobile?: boolean;
}

const MOTIFS: FloatingMotif[] = [
  { id: 'm1', kind: 'openBook', top: '9%', left: '6%', size: 54, rotate: -12, anim: 'drift-a', duration: '18s', delay: '-2s' },
  { id: 'm2', kind: 'gradCap', top: '14%', left: '84%', size: 52, rotate: 14, anim: 'drift-b', duration: '21s', delay: '-6s' },
  { id: 'm3', kind: 'lightbulb', top: '26%', left: '22%', size: 40, rotate: 8, anim: 'drift-c', duration: '16s', delay: '-4s', hideOnMobile: true },
  { id: 'm4', kind: 'atom', top: '24%', left: '72%', size: 46, rotate: -8, anim: 'drift-a', duration: '23s', delay: '-11s', hideOnMobile: true },
  { id: 'm5', kind: 'bookStack', top: '42%', left: '4%', size: 48, rotate: 10, anim: 'drift-b', duration: '19s', delay: '-9s' },
  { id: 'm6', kind: 'openBook', top: '46%', left: '90%', size: 56, rotate: -15, anim: 'drift-c', duration: '22s', delay: '-3s' },
  { id: 'm7', kind: 'code', top: '58%', left: '16%', size: 42, rotate: -6, anim: 'drift-a', duration: '17s', delay: '-13s', hideOnMobile: true },
  { id: 'm8', kind: 'pen', top: '62%', left: '78%', size: 44, rotate: 18, anim: 'drift-b', duration: '20s', delay: '-5s', hideOnMobile: true },
  { id: 'm9', kind: 'sigma', top: '34%', left: '48%', size: 38, rotate: -10, anim: 'drift-c', duration: '24s', delay: '-8s', hideOnMobile: true },
  { id: 'm10', kind: 'gradCap', top: '76%', left: '8%', size: 50, rotate: -14, anim: 'drift-b', duration: '21s', delay: '-15s' },
  { id: 'm11', kind: 'openBook', top: '80%', left: '86%', size: 52, rotate: 11, anim: 'drift-a', duration: '19s', delay: '-7s' },
  { id: 'm12', kind: 'lightbulb', top: '86%', left: '34%', size: 42, rotate: -8, anim: 'drift-c', duration: '18s', delay: '-12s', hideOnMobile: true },
  { id: 'm13', kind: 'bookStack', top: '72%', left: '58%', size: 44, rotate: 9, anim: 'drift-a', duration: '25s', delay: '-1s', hideOnMobile: true },
  { id: 'm14', kind: 'atom', top: '12%', left: '44%', size: 36, rotate: 12, anim: 'drift-b', duration: '20s', delay: '-10s', hideOnMobile: true },
];

const MotifSvg: React.FC<{ kind: MotifKind; size: number }> = ({ kind, size }) => {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 48 48',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  switch (kind) {
    case 'openBook':
      return (
        <svg {...common}>
          <path d="M24 13 C19 9.5 12 9 6 10.5 V35.5 C12 34 19 34.5 24 38 C29 34.5 36 34 42 35.5 V10.5 C36 9 29 9.5 24 13 Z" />
          <path d="M24 13 V38" />
          <path d="M11 17 H19 M11 22 H18 M11 27 H17" strokeWidth="1.4" opacity="0.75" />
          <path d="M29 17 H37 M30 22 H37 M31 27 H37" strokeWidth="1.4" opacity="0.75" />
        </svg>
      );
    case 'gradCap':
      return (
        <svg {...common}>
          <polygon points="24,10 43,19 24,28 5,19" />
          <path d="M12 22.5 V32 C12 35.5 17.5 38 24 38 C30.5 38 36 35.5 36 32 V22.5" />
          <path d="M40 20.5 V31" />
          <circle cx="40" cy="33" r="2" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'lightbulb':
      return (
        <svg {...common}>
          <path d="M18 32 C18 28 13 25.5 13 19.5 C13 13.5 17.8 9 24 9 C30.2 9 35 13.5 35 19.5 C35 25.5 30 28 30 32 Z" />
          <path d="M19 36 H29 M20.5 40 H27.5" />
          <path d="M24 4 V6 M8 19 H6 M42 19 H40 M12.5 9.5 L11 8 M35.5 9.5 L37 8" strokeWidth="1.5" opacity="0.75" />
        </svg>
      );
    case 'atom':
      return (
        <svg {...common}>
          <circle cx="24" cy="24" r="3" fill="currentColor" stroke="none" />
          <ellipse cx="24" cy="24" rx="18" ry="7.5" />
          <ellipse cx="24" cy="24" rx="18" ry="7.5" transform="rotate(60 24 24)" />
          <ellipse cx="24" cy="24" rx="18" ry="7.5" transform="rotate(120 24 24)" />
        </svg>
      );
    case 'bookStack':
      return (
        <svg {...common}>
          <rect x="8" y="10" width="30" height="8" rx="2.5" />
          <rect x="11" y="20" width="29" height="8" rx="2.5" />
          <rect x="8" y="30" width="32" height="8" rx="2.5" />
          <path d="M15 10 V18 M18 20 V28 M15 30 V38" strokeWidth="1.4" opacity="0.7" />
        </svg>
      );
    case 'code':
      return (
        <svg {...common}>
          <path d="M16 15 L7 24 L16 33" />
          <path d="M32 15 L41 24 L32 33" />
          <path d="M27 11 L21 37" />
        </svg>
      );
    case 'pen':
      return (
        <svg {...common}>
          <path d="M34 9 L39 14 L18 35 L10 38 L13 30 Z" />
          <path d="M29 14 L34 19" />
          <path d="M11 40 H36" strokeWidth="1.4" opacity="0.7" />
        </svg>
      );
    case 'sigma':
      return (
        <svg {...common}>
          <path d="M35 12 H13 L25 24 L13 36 H35" />
          <circle cx="37" cy="12" r="1.5" fill="currentColor" stroke="none" />
          <circle cx="37" cy="36" r="1.5" fill="currentColor" stroke="none" />
        </svg>
      );
  }
};

/**
 * Calm, GPU-composited floating academic & knowledge SVG backdrop
 * (open books, graduation caps, lightbulbs, atoms, pens, code, sigma).
 */
export const AcademicBackdrop: React.FC<{ subtle?: boolean }> = ({ subtle = false }) => {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-0 overflow-hidden select-none ${
        subtle
          ? 'text-[#0855B8]/[0.08] dark:text-sky-300/[0.06]'
          : 'text-[#0855B8]/[0.13] dark:text-sky-300/[0.095]'
      }`}
    >
      {MOTIFS.map((m) => (
        <div
          key={m.id}
          className={`absolute will-change-transform ${
            m.hideOnMobile ? 'hidden sm:block' : 'block'
          } academic-${m.anim}`}
          style={{
            top: m.top,
            left: m.left,
            animationDuration: m.duration,
            animationDelay: m.delay,
          }}
        >
          <div style={{ transform: `rotate(${m.rotate}deg)` }}>
            <MotifSvg kind={m.kind} size={m.size} />
          </div>
        </div>
      ))}
    </div>
  );
};
