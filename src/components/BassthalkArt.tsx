import React, { useEffect, useState } from 'react';

const BRAND_STROKES: Array<{
  id: string;
  d: string;
  accent: 'primary' | 'secondary';
  delayMs: number;
  durationMs: number;
}> = [
  // E
  { id: 'e-main', d: 'M 22 7 H 8 V 26 H 22', accent: 'primary', delayMs: 50, durationMs: 280 },
  { id: 'e-mid', d: 'M 8 16.5 H 20', accent: 'primary', delayMs: 260, durationMs: 120 },
  // T
  { id: 't-top', d: 'M 29 7 H 45', accent: 'primary', delayMs: 360, durationMs: 160 },
  { id: 't-stem', d: 'M 37 7 V 26', accent: 'primary', delayMs: 490, durationMs: 200 },
  // Q
  {
    id: 'q-loop',
    d: 'M 62 7 C 55.8 7 52 11.2 52 16.5 C 52 21.8 55.8 26 62 26 C 68.2 26 72 21.8 72 16.5 C 72 11.2 68.2 7 62 7',
    accent: 'secondary',
    delayMs: 660,
    durationMs: 360,
  },
  { id: 'q-tail', d: 'M 64.5 20.5 L 72.5 27.5', accent: 'secondary', delayMs: 960, durationMs: 140 },
  // A
  { id: 'a-main', d: 'M 79 26 L 88 7 L 97 26', accent: 'secondary', delayMs: 1080, durationMs: 260 },
  { id: 'a-bar', d: 'M 82 20 H 94', accent: 'secondary', delayMs: 1290, durationMs: 120 },
  // N
  { id: 'n-main', d: 'M 104 26 V 7 L 122 26 V 7', accent: 'secondary', delayMs: 1400, durationMs: 340 },
];

function useSplashReady(): boolean {
  const [ready, setReady] = useState<boolean>(() =>
    Boolean((window as unknown as { __etqanSplashDone?: boolean }).__etqanSplashDone)
  );

  useEffect(() => {
    if (ready) return;
    const onReady = () => setReady(true);
    window.addEventListener('etqan:splash-done', onReady, { once: true });
    // Safety fallback if mounted outside splash context
    const fallback = window.setTimeout(onReady, 4200);
    return () => {
      window.removeEventListener('etqan:splash-done', onReady);
      window.clearTimeout(fallback);
    };
  }, [ready]);

  return ready;
}

/**
 * Reusable SVG Line-Drawing Wordmark for "ETQAN" (إتقان)
 * Supports both Navbar (blue/navy) and Hero (bold golden yellow) variants.
 */
export const EtqanDrawnWordmark: React.FC<{
  variant?: 'navbar' | 'hero';
  className?: string;
}> = ({ variant = 'navbar', className = '' }) => {
  const ready = useSplashReady();
  const isHero = variant === 'hero';
  const baseOffsetMs = isHero ? 180 : 0;

  return (
    <svg
      viewBox="0 0 132 38"
      className={`w-auto overflow-visible ${
        isHero
          ? 'h-12 drop-shadow-[0_4px_14px_rgba(250,204,21,0.28)] sm:h-16 lg:h-[74px]'
          : 'h-7'
      } ${className}`}
      role="img"
      aria-label="ETQAN — إتقان"
      fill="none"
    >
      {BRAND_STROKES.map((s) => (
        <path
          key={s.id}
          d={s.d}
          pathLength={100}
          strokeWidth={isHero ? '3.7' : '3.5'}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`${ready ? 'brand-draw-stroke' : 'opacity-0'} ${
            isHero
              ? 'stroke-[#FACC15]'
              : s.accent === 'primary'
                ? 'stroke-[#0077ED] dark:stroke-sky-400'
                : 'stroke-[#0E335D] dark:stroke-white'
          }`}
          style={
            ready
              ? {
                  animationDelay: `${s.delayMs + baseOffsetMs}ms`,
                  animationDuration: `${s.durationMs}ms`,
                }
              : undefined
          }
        />
      ))}
      <path
        d="M 6 33.8 Q 65 29.2 124 33.2"
        pathLength={100}
        strokeWidth={isHero ? '2.8' : '2.3'}
        strokeLinecap="round"
        className={`${ready ? 'brand-draw-stroke' : 'opacity-0'} ${
          isHero ? 'stroke-[#F5B82E]' : 'stroke-[#0080FF] dark:stroke-sky-400'
        }`}
        style={
          ready
            ? {
                animationDelay: `${1680 + baseOffsetMs}ms`,
                animationDuration: '420ms',
              }
            : undefined
        }
      />
    </svg>
  );
};

/**
 * 1. Official Etqan (إتقان) Mascot Logo — Clean transparent lockup with true SVG stroke-drawing wordmark
 */
export const EtqanMascotLogo: React.FC<{
  theme?: 'on-blue' | 'on-light';
  size?: 'sm' | 'md' | 'lg';
  layout?: 'stacked' | 'horizontal';
}> = ({ theme = 'on-blue', size = 'md', layout = 'stacked' }) => {
  if (layout === 'horizontal') {
    const imgSize =
      size === 'lg' ? 'h-12 w-auto' : size === 'sm' ? 'h-9 w-auto' : 'h-11 w-auto';
    const imgDims =
      size === 'lg' ? { width: 54, height: 48 } : size === 'sm' ? { width: 41, height: 36 } : { width: 50, height: 44 };
    const wordmarkHeight =
      size === 'lg' ? 'h-8' : size === 'sm' ? 'h-6' : 'h-7';

    return (
      <div className="inline-flex items-center gap-2.5 select-none">
        <img
          src="/etqan-logo-96.webp"
          srcSet="/etqan-logo-96.webp 96w, /etqan-logo-180.webp 180w"
          sizes="54px"
          width={imgDims.width}
          height={imgDims.height}
          decoding="async"
          alt="شعار منصة إتقان"
          className={`${imgSize} shrink-0 object-contain drop-shadow-xs`}
        />
        <EtqanDrawnWordmark variant="navbar" className={wordmarkHeight} />
      </div>
    );
  }

  const imgSize =
    size === 'lg'
      ? 'h-16 w-auto'
      : size === 'sm'
        ? 'h-9 w-auto'
        : 'h-11 w-auto';
  const imgDims =
    size === 'lg'
      ? { width: 73, height: 64 }
      : size === 'sm'
        ? { width: 41, height: 36 }
        : { width: 50, height: 44 };
  const textCls =
    size === 'lg'
      ? 'text-xl font-extrabold'
      : size === 'sm'
        ? 'text-xs font-extrabold'
        : 'text-[14px] font-extrabold';
  const labelColor =
    theme === 'on-blue' ? 'text-white' : 'text-[#0052B4] dark:text-[#48CFFF]';

  return (
    <div className="inline-flex flex-col items-center justify-center leading-none select-none">
      <img
        src="/etqan-logo-96.webp"
        srcSet="/etqan-logo-96.webp 96w, /etqan-logo-180.webp 180w"
        sizes="73px"
        width={imgDims.width}
        height={imgDims.height}
        decoding="async"
        alt="شعار منصة إتقان"
        className={`${imgSize} object-contain ${
          theme === 'on-blue'
            ? 'drop-shadow-[0_2px_6px_rgba(255,255,255,0.45)]'
            : 'drop-shadow-xs'
        }`}
      />
      <span
        dir="ltr"
        className={`-mt-0.5 font-brand tracking-[0.12em] ${textCls} ${labelColor}`}
      >
        ETQAN
      </span>
    </div>
  );
};

/**
 * 2. Hero & Watermark Editorial Scene
 * Matches both the vibrant Hero scene (steps/136/media_0.jpg) AND the subtle light-blue
 * watermark divider strip (user's 3rd uploaded reference image)!
 */
export const HeroIllustrationScene: React.FC<{
  variant?: 'full' | 'watermark';
  children?: React.ReactNode;
}> = ({ variant = 'full', children }) => {
  const isWatermark = variant === 'watermark';

  return (
    <div
      className={`relative w-full overflow-hidden ${
        isWatermark
          ? 'rounded-3xl border border-blue-200/70 bg-[#D9EEFF] px-6 py-10 sm:px-10 sm:py-12 dark:border-blue-900/50 dark:bg-[#0D223D]'
          : 'pointer-events-none pt-2 select-none'
      }`}
    >
      <svg
        viewBox="0 0 1160 390"
        className={`pointer-events-none select-none ${
          isWatermark
            ? 'absolute inset-0 h-full w-full object-cover opacity-[0.20] saturate-75 dark:opacity-[0.18]'
            : 'mx-auto w-full max-w-5xl'
        }`}
        fill="none"
        aria-hidden="true"
      >
        {/* Soft floating circles */}
        <circle cx="155" cy="308" r="21" fill="#FFFFFF" />
        <circle cx="196" cy="264" r="11" fill="#4BF7A1" />
        <circle cx="578" cy="346" r="7" fill="#0A3977" />
        <circle cx="645" cy="378" r="6.5" fill="#0080FF" />
        <circle cx="688" cy="380" r="13" fill="#4BF7A1" />
        <circle cx="944" cy="374" r="9" fill="#0080FF" />

        {/* Left hand-drawn squiggly loop */}
        <path
          d="M168 232 C188 228, 177 315, 200 315 C224 315, 224 276, 241 292 C258 308, 286 308, 315 224 C344 139, 382 128, 419 164 C456 200, 478 214, 514 160"
          stroke="#111827"
          strokeWidth="2.4"
          strokeLinecap="round"
        />

        {/* Top-Left Floating Browser Chat Bubble Card */}
        <g transform="translate(328, 152)">
          <rect x="0" y="0" width="136" height="98" rx="16" fill="#4BF7A1" />
          <path d="M84 97 L102 115 L106 97 Z" fill="#4BF7A1" />
          <path d="M0 14 C0 6.268 6.268 0 14 0 H122 C129.732 0 136 6.268 136 14 V24 H0 V14 Z" fill="#FFFFFF" />
          <circle cx="110" cy="12" r="4.5" fill="#0A3977" />
          <polygon points="123,16.5 128,7.5 133,16.5" fill="#0080FF" />
          {/* Student character inside top-left card */}
          <path d="M18 98 V66 C18 55 30 49 46 49 H72 L114 38 L120 48 L76 66 V98 Z" fill="#0080FF" />
          <path d="M22 62 C12 67 12 92 26 95 L72 95 L72 83 L34 83 Z" fill="#0A3977" />
          <polygon points="44,49 56,49 50,74" fill="#FFFFFF" />
          <polygon points="48,53 52,53 50,71" fill="#4BF7A1" />
          <circle cx="48" cy="34" r="13" fill="#FDE2C4" />
          <path d="M35 31 C35 20 55 18 58 29 C51 26 42 27 37 34 Z" fill="#4A2C18" />
          <circle cx="51" cy="33" r="1.4" fill="#111827" />
          <path d="M48 39 Q52 41 55 39" stroke="#111827" strokeWidth="1.4" strokeLinecap="round" />
        </g>

        {/* Floating Tilted Graduation Cap #1 (Left) */}
        <g transform="translate(220, 228) rotate(-28)">
          <polygon points="26,0 52,11 26,22 0,11" fill="#0A3977" />
          <rect x="11" y="14" width="30" height="11" rx="4" fill="#0080FF" />
          <path d="M48 11 Q56 18 54 29" stroke="#4BF7A1" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="54" cy="30" r="2.5" fill="#4BF7A1" />
        </g>

        {/* Bottom-Left Floating Browser Chat Bubble Card */}
        <g transform="translate(274, 294)">
          <rect x="0" y="0" width="144" height="88" rx="16" fill="#4BF7A1" />
          <path d="M22 0 H122 C134 0 144 8 144 18 V23 H0 V18 C0 8 10 0 22 0 Z" fill="#FFFFFF" />
          <polygon points="15,17 20,8 25,17" fill="#0A3977" />
          <circle cx="33" cy="12.5" r="4.5" fill="#0080FF" />
          {/* Student raising hand */}
          <path d="M22 88 C22 60 40 48 66 48 C88 48 100 62 114 82 L22 88 Z" fill="#0080FF" />
          <path d="M84 54 L106 16 L116 21 L96 62 Z" fill="#0A3977" />
          <circle cx="111" cy="14" r="6" fill="#FDE2C4" />
          <circle cx="65" cy="31" r="13" fill="#FDE2C4" />
          <path d="M51 33 C49 20 68 14 77 25 C75 31 61 35 51 33 Z" fill="#5A3821" />
        </g>

        {/* Floating Tilted Graduation Cap #2 */}
        <g transform="translate(416, 295) rotate(32)">
          <polygon points="24,0 48,10 24,20 0,10" fill="#0080FF" />
          <rect x="10" y="12" width="28" height="10" rx="3.5" fill="#1EB1FF" />
          <path d="M45 10 Q52 17 50 27" stroke="#4BF7A1" strokeWidth="2.2" strokeLinecap="round" />
        </g>

        {/* 3D Isometric Cube (Center) */}
        <g transform="translate(486, 272)">
          <polygon points="6,16 48,4 60,15 18,27" fill="#4BF7A1" />
          <polygon points="48,4 60,15 72,56 60,67" fill="#0A3977" />
          <polygon
            points="6,16 48,4 60,46 18,58"
            transform="translate(0, 11)"
            fill="#FFFFFF"
            stroke="#111827"
            strokeWidth="2.2"
          />
        </g>

        {/* Tilted 3D Cylinder (Center) */}
        <g transform="translate(612, 206) rotate(22)">
          <rect x="0" y="10" width="40" height="86" fill="#FFFFFF" stroke="#111827" strokeWidth="2" />
          <ellipse cx="20" cy="10" rx="20" ry="7.5" fill="#0080FF" stroke="#111827" strokeWidth="1.8" />
          <ellipse cx="20" cy="96" rx="20" ry="7.5" fill="#4BF7A1" stroke="#111827" strokeWidth="1.8" />
        </g>

        {/* Deep Navy Globe with Wavy White Contour Lines */}
        <g transform="translate(694, 146)">
          <circle cx="72" cy="72" r="70" fill="#0A3977" />
          <path
            d="M14 44 C36 62, 54 62, 52 38 C50 16, 70 16, 76 34 C82 52, 102 44, 118 22"
            stroke="#FFFFFF"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            d="M6 76 C42 94, 72 114, 76 88 C80 62, 98 54, 102 86 C106 118, 126 114, 138 92"
            stroke="#FFFFFF"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        </g>

        {/* Tilted 3D Smartphone + Enthusiastic Waving Academic Figure */}
        <g transform="translate(682, 118)">
          {/* Phone 3D Body */}
          <g transform="translate(152, 88) rotate(31)">
            <rect x="8" y="8" width="158" height="278" rx="26" fill="#0A3977" />
            <rect
              x="0"
              y="0"
              width="156"
              height="274"
              rx="25"
              fill="#FFFFFF"
              stroke="#111827"
              strokeWidth="2.4"
            />
            <rect x="11" y="18" width="134" height="226" rx="14" fill="#4BF7A1" />
            <path
              d="M68 256 A10 10 0 0 0 88 256"
              stroke="#0A3977"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </g>

          {/* Waving Figure Emerging Out of Phone Screen */}
          <g transform="translate(42, 0)">
            {/* Raised Waving Hand */}
            <path
              d="M174 114 L208 22 L224 28 L196 128 Z"
              fill="#0080FF"
            />
            <circle cx="218" cy="18" r="13" fill="#FDE2C4" />
            {/* Torso / Blazer */}
            <path
              d="M104 128 C108 106 132 98 158 102 L196 114 L172 246 L94 218 Z"
              fill="#0080FF"
            />
            {/* Right Arm reaching forward */}
            <path d="M110 132 L54 212 L34 216 L26 228 L68 230 L128 166 Z" fill="#1EB1FF" />
            <circle cx="28" cy="224" r="11" fill="#FDE2C4" />
            {/* White Collar & Mint Tie */}
            <polygon points="138,104 164,108 148,162" fill="#FFFFFF" />
            <polygon points="147,112 155,113 150,156 144,148" fill="#4BF7A1" />
            {/* Lapels */}
            <path d="M136 104 L128 142 L146 158" stroke="#0A3977" strokeWidth="2.4" />
            <path d="M165 108 L166 146 L148 158" stroke="#0A3977" strokeWidth="2.4" />
            {/* Head & Hair */}
            <circle cx="146" cy="78" r="22" fill="#FDE2C4" />
            <path
              d="M125 74 C122 50 156 42 168 60 C174 68 170 82 165 84 C164 70 156 64 134 66 C130 72 128 78 125 74 Z"
              fill="#4A2C18"
            />
            <circle cx="140" cy="77" r="2" fill="#111827" />
            <circle cx="153" cy="78" r="2" fill="#111827" />
            <path d="M142 88 Q147 93 153 88" stroke="#111827" strokeWidth="2" strokeLinecap="round" />
          </g>
        </g>

        {/* Bottom-Center & Right Hand-Drawn Squiggly Loops + 3D Cone */}
        <path
          d="M598 342 C632 346, 638 380, 622 380 C606 380, 616 346, 654 362 C676 372, 672 385, 662 382 C652 378, 678 326, 728 334 C762 339, 782 356, 792 366"
          stroke="#111827"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M926 266 C978 232, 1022 214, 1012 248 C1002 282, 964 306, 976 318 C988 330, 1012 318, 1004 334 C996 348, 1018 352, 1034 342"
          stroke="#111827"
          strokeWidth="2.4"
          strokeLinecap="round"
        />

        {/* 3D Cone (Bottom Right) */}
        <g transform="translate(972, 330) rotate(-32)">
          <polygon points="22,0 44,50 0,50" fill="#FFFFFF" stroke="#111827" strokeWidth="2" />
          <ellipse cx="22" cy="50" rx="22" ry="7" fill="#4BF7A1" stroke="#111827" strokeWidth="1.8" />
        </g>
      </svg>
      {children && <div className="relative z-10">{children}</div>}
    </div>
  );
};

/**
 * 3. Bento Card 3 Illustration: Oversized Green Study Notebooks with Navy Ribbon Bookmarks
 */
export const BentoNotebooksArt: React.FC = () => (
  <svg viewBox="0 0 280 230" className="h-full w-full max-h-56 select-none" aria-hidden="true">
    {/* Back Notebook */}
    <g transform="translate(98, 22)">
      <rect x="0" y="0" width="142" height="205" rx="14" fill="#B2E6B8" />
      <path d="M92 0 V46 L104 37 L116 46 V0 Z" fill="#102A56" />
      <rect x="14" y="48" width="76" height="16" rx="5" fill="#2563C9" />
      <rect x="14" y="78" width="96" height="7" rx="3.5" fill="#7FA886" />
      <rect x="14" y="96" width="68" height="7" rx="3.5" fill="#7FA886" />
      <rect x="14" y="114" width="82" height="7" rx="3.5" fill="#7FA886" />
    </g>
    {/* Front Notebook */}
    <g transform="translate(0, 6)">
      <rect x="0" y="0" width="150" height="220" rx="16" fill="#BCEFC2" stroke="#A3DFAA" strokeWidth="2" />
      <path d="M96 0 V48 L109 38 L122 48 V0 Z" fill="#102A56" />
      <rect x="0" y="46" width="82" height="20" rx="6" fill="#2563C9" />
      <rect x="0" y="84" width="102" height="8" rx="4" fill="#7FA886" />
      <rect x="0" y="106" width="66" height="8" rx="4" fill="#7FA886" />
      <rect x="0" y="128" width="84" height="8" rx="4" fill="#7FA886" />
      <rect x="0" y="150" width="64" height="8" rx="4" fill="#7FA886" />
      <rect x="0" y="178" width="118" height="32" rx="14" fill="#2563C9" />
    </g>
  </svg>
);

/**
 * 4. Bento Card 4 Illustration: Student Studying at Desk with Laptop, Lamp & Notebook
 */
export const BentoStudentDeskArt: React.FC = () => (
  <svg viewBox="0 0 300 240" className="h-52 w-full max-w-[275px] select-none sm:h-60" aria-hidden="true">
    {/* Drafting geometric lines behind */}
    <polygon points="8,92 62,122 8,122" stroke="#0B3B49" strokeWidth="2" fill="none" />
    {/* Speech bubble */}
    <rect x="20" y="64" width="52" height="30" rx="12" fill="#0B7A86" />
    <path d="M52 94 L60 103 L62 94 Z" fill="#0B7A86" />
    <circle cx="33" cy="79" r="2.8" fill="#FFFFFF" />
    <circle cx="46" cy="79" r="2.8" fill="#FFFFFF" />
    <circle cx="59" cy="79" r="2.8" fill="#FFFFFF" />

    {/* Desk Lamp */}
    <path d="M74 176 L58 140 L82 126" stroke="#111827" strokeWidth="3" fill="none" />
    <path d="M74 118 C86 112 98 122 94 134 L70 136 Z" fill="#0B7A86" stroke="#111827" strokeWidth="2" />

    {/* Laptop on Left */}
    <polygon points="0,124 58,136 52,196 0,188" fill="#FFFFFF" stroke="#111827" strokeWidth="2.4" />
    <polygon points="4,132 51,141 47,188 4,181" fill="#00C4D4" />
    {/* Mini teacher inside laptop */}
    <circle cx="24" cy="156" r="6" fill="#FDE2C4" />
    <path d="M12 182 C14 168 34 168 36 182 Z" fill="#0A6C78" />
    <polygon points="0,192 52,198 86,214 0,214" fill="#FFFFFF" stroke="#111827" strokeWidth="2.2" />

    {/* Student Character */}
    {/* Chair back */}
    <rect x="206" y="138" width="46" height="82" rx="12" fill="#111827" />
    {/* Sweater / Body */}
    <path
      d="M116 144 C124 122 148 114 176 116 C204 118 226 134 230 170 L226 220 L122 216 Z"
      fill="#00D2E6"
      stroke="#111827"
      strokeWidth="2.4"
    />
    {/* White Collar */}
    <polygon points="154,115 186,117 170,138" fill="#FFFFFF" stroke="#111827" strokeWidth="2" />
    {/* Head & Curly Dark Hair */}
    <circle cx="164" cy="88" r="24" fill="#FDE2C4" stroke="#111827" strokeWidth="2.2" />
    <path
      d="M140 80 C134 62 150 48 168 52 C184 48 198 62 192 78 C196 86 190 98 184 96 C184 78 174 70 146 72 Z"
      fill="#111827"
    />
    <circle cx="155" cy="88" r="2.2" fill="#111827" />
    <circle cx="170" cy="89" r="2.2" fill="#111827" />
    <path d="M158 99 Q164 104 170 99" stroke="#111827" strokeWidth="2" strokeLinecap="round" />

    {/* Desk Surface & Open Notebook */}
    <polygon points="0,206 245,206 260,240 0,240" fill="#FFFFFF" stroke="#111827" strokeWidth="2.2" />
    <polygon points="116,204 206,196 226,228 130,236" fill="#FFFFFF" stroke="#111827" strokeWidth="2" />
    <line x1="140" y1="212" x2="196" y2="207" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
    <line x1="144" y1="220" x2="202" y2="215" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
    {/* Pen in Right Hand */}
    <line x1="158" y1="206" x2="176" y2="176" stroke="#111827" strokeWidth="4" strokeLinecap="round" />
    <circle cx="164" cy="198" r="9" fill="#FDE2C4" stroke="#111827" strokeWidth="1.8" />
    <circle cx="104" cy="198" r="9" fill="#FDE2C4" stroke="#111827" strokeWidth="1.8" />
  </svg>
);

/**
 * 5. Bento Card 5 Illustration: Mint Chat Browser Window + Tilted Academic Cap
 */
export const BentoDiscussionCapArt: React.FC = () => (
  <svg viewBox="0 0 280 220" className="h-48 w-full max-w-[260px] select-none sm:h-56" aria-hidden="true">
    {/* Browser Window Bubble */}
    <rect x="0" y="28" width="214" height="148" rx="20" fill="#7CE3AE" />
    <path d="M126 175 L154 206 L162 175 Z" fill="#7CE3AE" />
    <path d="M0 44 C0 35.163 7.163 28 16 28 H198 C206.837 28 214 35.163 214 44 V60 H0 V44 Z" fill="#BCEFD2" />
    <polygon points="10,51 17,37 24,51" fill="#1E5AA8" />
    <circle cx="36" cy="44" r="7" fill="#1E5AA8" />

    {/* Tilted Graduation Cap on Top-Right Corner */}
    <g transform="translate(194, 14) rotate(36)">
      <polygon points="36,0 72,16 36,32 0,16" fill="#0E478B" />
      <rect x="15" y="19" width="42" height="16" rx="5" fill="#2166BA" />
      <path d="M68 16 Q80 26 78 44" stroke="#64D89B" strokeWidth="2.8" strokeLinecap="round" />
      <circle cx="78" cy="45" r="3.5" fill="#64D89B" />
    </g>
  </svg>
);

/**
 * 6. Subject Picker Framed Card Illustration ("موادك الدراسية منظمة مخصوص ليك")
 */
export const SubjectPickerArt: React.FC = () => (
  <div className="rounded-3xl border border-[#AED3F2] bg-gradient-to-br from-[#D6EAFC] via-[#E5F2FE] to-[#CBE4FA] p-4 shadow-[0_14px_34px_-18px_rgba(14,51,93,0.22)] sm:p-6 dark:border-[#1E3A5F] dark:from-[#0F1B31] dark:via-[#142542] dark:to-[#0C172B]">
    <svg viewBox="0 0 480 250" className="w-full select-none" aria-hidden="true">
      {/* Subtle Inner Board Panel for Depth */}
      <rect
        x="48"
        y="12"
        width="276"
        height="226"
        rx="24"
        fill="#FFFFFF"
        fillOpacity="0.48"
        stroke="#93C5FD"
        strokeOpacity="0.65"
        strokeWidth="1.5"
      />

      {/* Grid of crisp subject circles */}
      {[0, 1, 2].map((row) =>
        [0, 1, 2].map((col) => {
          const cx = 100 + col * 86;
          const cy = 54 + row * 72;
          const isSelected = row === 1 && col === 1;
          return (
            <g key={`${row}-${col}`}>
              {isSelected && (
                <circle
                  cx={cx}
                  cy={cy}
                  r="34"
                  fill="#0080FF"
                  fillOpacity="0.16"
                />
              )}
              <circle
                cx={cx}
                cy={cy}
                r="27"
                fill={isSelected ? '#0080FF' : '#B5DAFC'}
                stroke={isSelected ? '#08489C' : '#7CB8F5'}
                strokeWidth={isSelected ? '3' : '1.8'}
              />
              {isSelected ? (
                <path
                  d={`M${cx - 9} ${cy} L${cx - 2} ${cy + 7} L${cx + 10} ${cy - 7}`}
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : (
                <rect
                  x={cx - 10}
                  y={cy - 3}
                  width="20"
                  height="6"
                  rx="3"
                  fill="#0E478B"
                  fillOpacity="0.22"
                />
              )}
            </g>
          );
        })
      )}

      {/* Bold Blue 3D Pointer Hand Clicking Center Subject */}
      <g transform="translate(190, 114) rotate(-24)">
        <path
          d="M0 16 C0 8 12 8 14 16 L16 42 L26 36 C32 34 38 40 36 48 L46 46 C52 46 56 52 54 60 L62 60 C68 62 70 70 66 78 L58 104 C52 118 32 124 16 116 L-8 98 C-18 90 -16 74 -4 72 L4 74 Z"
          fill="#006CE0"
          stroke="#072B5E"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
      </g>

      {/* Standing Student Character on Right */}
      <g transform="translate(336, 70)">
        {/* Ground Shadow */}
        <ellipse cx="46" cy="177" rx="34" ry="5.5" fill="#0E335D" fillOpacity="0.18" />
        {/* Head & Hair */}
        <circle cx="46" cy="26" r="16" fill="#FCD9B6" stroke="#0F172A" strokeWidth="2" />
        <path d="M31 23 C31 8 59 8 61 23 C53 18 39 18 31 23 Z" fill="#0F172A" />
        <circle cx="41" cy="26" r="1.5" fill="#0F172A" />
        <circle cx="51" cy="26" r="1.5" fill="#0F172A" />
        <path d="M42 33 Q46 36 50 33" fill="none" stroke="#0F172A" strokeWidth="1.6" strokeLinecap="round" />
        {/* Rich Royal-Blue Sweater (instead of white-on-white) */}
        <path
          d="M20 62 C22 48 34 44 46 44 C58 44 70 48 74 64 L81 125 L14 125 Z"
          fill="#1B66D8"
          stroke="#0F172A"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        {/* Crisp Collar */}
        <path d="M37 44 L46 55 L55 44" fill="#E0F2FE" stroke="#0F172A" strokeWidth="1.8" strokeLinejoin="round" />
        {/* Navy Trousers */}
        <path d="M26 125 L22 175 H42 L45 138 L50 175 H70 L66 125 Z" fill="#0C2A52" stroke="#0F172A" strokeWidth="1.6" strokeLinejoin="round" />
      </g>
    </svg>
  </div>
);

/**
 * 7. Split-Screen Login Illustration (3D Keyhole Portal with Clouds + Hot-Air-Balloon Key)
 */
export const LoginKeyholeArt: React.FC = () => (
  <svg viewBox="0 0 520 500" className="w-full max-w-md overflow-visible select-none" aria-hidden="true">
    {/* Subtle deep-blue floating clouds (parallax drift) */}
    <path
      d="M72 138 H112 C112 127 98 122 92 129 C87 120 72 124 72 138 Z"
      fill="#055AC2"
      className="login-cloud-slow"
    />
    <path
      d="M210 162 H268 C268 148 250 142 242 150 C235 136 210 142 210 162 Z"
      fill="#38A3FF"
      opacity="0.7"
      className="login-cloud-med"
    />
    <path
      d="M142 204 H196 C196 192 180 186 172 194 C165 182 142 188 142 204 Z"
      fill="#055AC2"
      className="login-cloud-fast"
    />

    {/* Subtle Twinkling Sky Sparkles */}
    <circle cx="236" cy="96" r="3.5" fill="#D6F3FF" className="login-sparkle-1" />
    <circle cx="468" cy="112" r="4" fill="#B5ECFF" className="login-sparkle-2" />
    <circle cx="252" cy="276" r="3" fill="#FFFFFF" className="login-sparkle-3" />

    {/* 3D Extruded Keyhole Portal */}
    <g transform="translate(274, 68)" className="login-portal-float">
      {/* 3D Depth Shadow Side */}
      <path
        d="M84 0 C38 0 4 36 4 80 C4 106 17 129 37 143 L4 248 H144 L112 143 C132 129 144 106 144 80 C144 36 114 0 84 0 Z"
        fill="#0A5ED0"
      />
      {/* White Keyhole Opening */}
      <path
        d="M108 0 C64 0 30 36 30 80 C30 106 43 129 63 143 L30 248 H186 L153 143 C173 129 186 106 186 80 C186 36 152 0 108 0 Z"
        fill="#FFFFFF"
      />
      {/* Clouds drifting gently across the keyhole */}
      <path
        d="M66 56 H148 C148 38 124 30 114 42 C104 24 66 32 66 56 Z"
        fill="#B5ECFF"
        className="login-portal-cloud-1"
      />
      <path
        d="M126 172 H178 C178 158 160 152 152 160 C145 148 126 154 126 172 Z"
        fill="#83E2FF"
        className="login-portal-cloud-2"
      />
      <path
        d="M10 222 H122 C122 198 92 188 78 202 C65 180 10 190 10 222 Z"
        fill="#B5ECFF"
        className="login-portal-cloud-3"
      />
    </g>

    {/* Giant 3D Floating Key Balloon Carrying Study Crate */}
    <g transform="translate(18, 224)">
      <g className="login-key-balloon">
        {/* Pendulum Ropes + Suspended Crate */}
        <g className="login-crate-sway" style={{ transformOrigin: '104px 86px' }}>
          <line x1="28" y1="92" x2="48" y2="206" stroke="#E0F2FE" strokeWidth="2" />
          <line x1="58" y1="94" x2="62" y2="206" stroke="#E0F2FE" strokeWidth="2" />
          <line x1="150" y1="80" x2="128" y2="206" stroke="#E0F2FE" strokeWidth="2" />
          <line x1="184" y1="80" x2="144" y2="206" stroke="#E0F2FE" strokeWidth="2" />

          {/* Suspended Crate */}
          <rect x="42" y="204" width="26" height="54" rx="3" fill="#074B9F" />
          <rect x="68" y="204" width="84" height="54" rx="3" fill="#B5ECFF" />
        </g>

        {/* 3D Pastel Key */}
        <circle cx="46" cy="52" r="46" fill="#D6F3FF" />
        <circle cx="46" cy="52" r="18" fill="#0080FF" />
        <rect x="84" y="36" width="116" height="28" rx="8" fill="#BCE6FF" />
        <rect x="144" y="60" width="20" height="26" rx="5" fill="#9BD7FF" />
        <rect x="176" y="60" width="22" height="32" rx="5" fill="#BCE6FF" />
      </g>
    </g>
  </svg>
);

/**
 * 7. Bento Card 1 Vector: Select Year & Subject Folder Stack
 */
export const BentoSelectYearArt: React.FC = () => (
  <svg viewBox="0 0 210 175" className="h-48 w-full max-w-[245px] select-none sm:h-52" fill="none" aria-hidden="true">
    {/* Floating Graduation Cap */}
    <g transform="translate(112, 12) rotate(12)">
      <polygon points="34,0 68,14 34,28 0,14" fill="#0E335D" />
      <rect x="15" y="18" width="38" height="13" rx="4" fill="#4BF7A1" />
      <path d="M62 14 Q70 23 68 36" stroke="#FFE866" strokeWidth="2.8" strokeLinecap="round" />
      <circle cx="68" cy="38" r="3" fill="#FFE866" />
    </g>

    {/* Back Folder Card */}
    <rect x="28" y="42" width="112" height="84" rx="14" fill="#0E335D" opacity="0.35" />
    {/* Main Folder */}
    <path d="M18 68 C18 60 24 54 32 54 H70 L82 66 H152 C160 66 166 72 166 80 V148 C166 156 160 162 152 162 H32 C24 162 18 156 18 148 V68 Z" fill="#FFFFFF" />
    <rect x="34" y="84" width="116" height="18" rx="9" fill="#B5ECFF" />
    <circle cx="48" cy="93" r="5" fill="#0080FF" />
    <rect x="60" y="90" width="76" height="6" rx="3" fill="#0E335D" opacity="0.7" />

    <rect x="34" y="110" width="116" height="18" rx="9" fill="#CBEFD0" />
    <circle cx="48" cy="119" r="5" fill="#10B981" />
    <rect x="60" y="116" width="60" height="6" rx="3" fill="#0E335D" opacity="0.7" />

    {/* Floating Accent Pills */}
    <rect x="132" y="132" width="56" height="24" rx="12" fill="#4BF7A1" />
    <path d="M148 144 L156 151 L172 137" stroke="#0E335D" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * 8. Bento Card 2 Vector: Exams + Optional Videos & PDF Summaries
 */
export const BentoExamsLibraryArt: React.FC = () => (
  <svg viewBox="0 0 215 175" className="h-48 w-full max-w-[250px] select-none sm:h-52" fill="none" aria-hidden="true">
    {/* Exam Paper Sheet */}
    <rect x="52" y="24" width="112" height="138" rx="16" fill="#FFFFFF" stroke="#0E335D" strokeWidth="2.5" />
    <rect x="70" y="44" width="54" height="8" rx="4" fill="#0080FF" />
    <rect x="70" y="64" width="76" height="7" rx="3.5" fill="#CBD5E1" />
    <rect x="70" y="80" width="66" height="7" rx="3.5" fill="#CBD5E1" />

    {/* Checkmarks Row */}
    <circle cx="80" cy="108" r="10" fill="#4BF7A1" />
    <path d="M75 108 L79 112 L86 104" stroke="#0E335D" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="98" y="104" width="48" height="8" rx="4" fill="#0E335D" opacity="0.8" />

    <circle cx="80" cy="134" r="10" fill="#0080FF" />
    <path d="M75 134 L79 138 L86 130" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="98" y="130" width="38" height="8" rx="4" fill="#94A3B8" />

    {/* Floating Video Play Pill */}
    <g transform="translate(12, 92)">
      <rect x="0" y="0" width="66" height="44" rx="12" fill="#0E335D" />
      <polygon points="27,13 45,22 27,31" fill="#4BF7A1" />
    </g>

    {/* Floating PDF Badge */}
    <g transform="translate(136, 10) rotate(10)">
      <rect x="0" y="0" width="56" height="36" rx="10" fill="#0080FF" />
      <rect x="12" y="12" width="32" height="4.5" rx="2" fill="#FFFFFF" />
      <rect x="12" y="21" width="20" height="4.5" rx="2" fill="#B5ECFF" />
    </g>
  </svg>
);
