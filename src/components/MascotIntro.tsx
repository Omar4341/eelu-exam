import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';

interface MascotIntroProps {
  onComplete: () => void;
  onSkip: () => void;
  fadingOut?: boolean;
}

/**
 * Full-Screen Animated Graduate Mascot Website Intro (exact 2s GSAP choreography)
 */
export const MascotIntro: React.FC<MascotIntroProps> = ({
  onComplete,
  onSkip,
  fadingOut = false,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const completedRef = useRef(false);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    const triggerDone = () => {
      if (completedRef.current) return;
      completedRef.current = true;
      onComplete();
    };

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      el.querySelectorAll<SVGPathElement>('.mi-draw').forEach((p) => {
        p.style.strokeDashoffset = '0';
      });
      const timer = window.setTimeout(triggerDone, 450);
      return () => window.clearTimeout(timer);
    }

    let holdTimer: number | undefined;
    const ctx = gsap.context(() => {
      gsap.set(['.mi-face', '.mi-cap', '.mi-tassel', '.mi-handL', '.mi-pen', '.mi-opt'], {
        autoAlpha: 0,
      });

      const tl = gsap.timeline({ paused: true });

      // Phase 1: Reveal
      tl.fromTo(
        '.mi-paper',
        { scale: 0, svgOrigin: '1018 975' },
        { scale: 1, duration: 0.45, ease: 'back.out(1.7)' },
        0
      )
        .fromTo(
          '.mi-face',
          { autoAlpha: 0, scale: 0.2, y: 120, svgOrigin: '1152 760' },
          { autoAlpha: 1, scale: 1, y: 0, duration: 0.55, ease: 'back.out(1.7)', immediateRender: false },
          0.1
        )
        .fromTo(
          ['.mi-cap', '.mi-tassel'],
          { y: 800 },
          { y: 0, duration: 0.55, ease: 'back.out(1.3)', immediateRender: false },
          0.18
        )
        .fromTo(
          ['.mi-cap', '.mi-tassel'],
          { autoAlpha: 0 },
          { autoAlpha: 1, duration: 0.12, immediateRender: false },
          0.18
        )
        .fromTo(
          '.mi-handL',
          { autoAlpha: 0, x: -130, scale: 0.5, svgOrigin: '765 955' },
          { autoAlpha: 1, x: 0, scale: 1, duration: 0.35, ease: 'back.out(2)', immediateRender: false },
          0.4
        )
        .fromTo(
          '.mi-pen',
          { autoAlpha: 0, x: 160, y: 60 },
          { autoAlpha: 1, x: 0, y: 0, duration: 0.35, ease: 'back.out(1.8)', immediateRender: false },
          0.45
        )
        .fromTo(
          '.mi-opt',
          { autoAlpha: 0, scale: 0, transformOrigin: '50% 50%' },
          { autoAlpha: 1, scale: 1, duration: 0.25, stagger: 0.07, ease: 'back.out(2.5)', immediateRender: false },
          0.45
        )
        .to('.mi-bar', { strokeDashoffset: 0, duration: 0.3, stagger: 0.08, ease: 'power3.out' }, 0.55);

      // Phase 2: Settle, blink & checkmark
      tl.to('.mi-cap', { y: 18, duration: 0.16, ease: 'power2.out' }, 0.85)
        .to('.mi-cap', { y: 0, duration: 0.6, ease: 'elastic.out(1,.4)' }, 1.01)
        .to(
          '.mi-tassel',
          { keyframes: { rotation: [0, 5, -3.5, 2, -1, 0] }, svgOrigin: '1462 305', duration: 1.2, ease: 'sine.inOut' },
          0.85
        )
        .to(
          '.mi-fringe',
          { keyframes: { rotation: [0, 11, -8, 4, -2, 0] }, svgOrigin: '1629 545', duration: 1.25, ease: 'sine.inOut' },
          0.9
        )
        .to('.mi-eyeL', { scaleY: 0.08, svgOrigin: '1002 675', duration: 0.08, yoyo: true, repeat: 1 }, 1.05)
        .to('.mi-eyeR', { scaleY: 0.08, svgOrigin: '1319 675', duration: 0.08, yoyo: true, repeat: 1 }, 1.05)
        .to('.mi-pen', { x: -24, y: -18, rotation: -4, svgOrigin: '1480 1040', duration: 0.18, ease: 'power2.out' }, 1.25)
        .to('.mi-check', { strokeDashoffset: 0, duration: 0.4, ease: 'power3.out' }, 1.33)
        .to('.mi-pen', { x: 0, y: 0, rotation: 0, duration: 0.5, ease: 'elastic.out(1,.5)' }, 1.5);

      // Whole sequence = 2.0s
      const master = gsap.timeline({
        onComplete: () => {
          holdTimer = window.setTimeout(triggerDone, 360);
        },
      });
      master.add(tl.paused(false).timeScale(tl.duration() / 2), 0);
      master.fromTo(
        '.mi-caption',
        { autoAlpha: 0, y: 12 },
        { autoAlpha: 1, y: 0, duration: 0.45, ease: 'power2.out' },
        0.55
      );
    }, rootRef);

    return () => {
      if (holdTimer) window.clearTimeout(holdTimer);
      ctx.revert();
    };
  }, [onComplete]);

  return (
    <div
      ref={rootRef}
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-[#D8ECFA] px-6 transition-all duration-400 dark:bg-[#0B111E] ${
        fadingOut ? 'pointer-events-none scale-[1.02] opacity-0' : 'scale-100 opacity-100'
      }`}
    >
      <button
        type="button"
        onClick={onSkip}
        className="absolute top-5 left-5 rounded-xl border border-[#B9D7EE] bg-white/75 px-3.5 py-1.5 text-xs font-bold text-[#0E335D] backdrop-blur-md transition hover:bg-white dark:border-slate-700/80 dark:bg-slate-800/75 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        تخطي الانترو
      </button>

      <svg
        viewBox="475 90 1400 1180"
        role="img"
        aria-label="EELU EXAMS Graduate Mascot Intro"
        className="w-[min(360px,78vw)] overflow-visible"
      >
        <g>
          <g className="mi-face">
            <ellipse
              fill="#0A58F2"
              stroke="#0B1E40"
              strokeWidth="28"
              strokeLinejoin="round"
              strokeLinecap="round"
              cx="1152"
              cy="750"
              rx="372"
              ry="350"
            />
            <g className="mi-eyeL">
              <ellipse
                fill="#fff"
                stroke="#0B1E40"
                strokeWidth="28"
                strokeLinejoin="round"
                strokeLinecap="round"
                cx="1002"
                cy="658"
                rx="122"
                ry="120"
              />
              <ellipse fill="#0B1E40" cx="1043" cy="656" rx="61" ry="69" />
              <circle fill="#fff" cx="1057" cy="624" r="22" />
            </g>
            <g className="mi-eyeR">
              <ellipse
                fill="#fff"
                stroke="#0B1E40"
                strokeWidth="28"
                strokeLinejoin="round"
                strokeLinecap="round"
                cx="1319"
                cy="658"
                rx="122"
                ry="120"
              />
              <ellipse fill="#0B1E40" cx="1280" cy="657" rx="61" ry="69" />
              <circle fill="#fff" cx="1266" cy="626" r="22" />
            </g>
          </g>

          <g className="mi-cap">
            <path
              fill="#11376B"
              stroke="#0B1E40"
              strokeWidth="28"
              strokeLinejoin="round"
              strokeLinecap="round"
              d="M627 357Q605 383 630 404L805 488Q1160 330 1512 496L1715 410Q1745 388 1712 364L1220 159Q1180 143 1140 159L650 345Z"
            />
            <path
              fill="#38B6FF"
              stroke="#0B1E40"
              strokeWidth="28"
              strokeLinejoin="round"
              strokeLinecap="round"
              d="M807 489C990 355 1350 360 1509 495L1514 635Q1515 660 1500 645C1330 490 970 490 813 635Q797 655 798 620Z"
            />
          </g>

          <path
            className="mi-paper"
            fill="#fff"
            stroke="#0B1E40"
            strokeWidth="28"
            strokeLinejoin="round"
            strokeLinecap="round"
            d="M742 746C900 742 1060 770 1210 798C1245 910 1270 1025 1294 1138C1150 1180 1000 1200 866 1203C825 1050 780 900 742 746Z"
          />

          <g>
            <g fill="none" stroke="#5B8BD9" strokeWidth="16" strokeLinecap="round">
              <circle className="mi-opt" cx="898" cy="864" r="40" />
              <circle className="mi-opt" cx="927" cy="975" r="36" />
              <circle className="mi-opt" cx="948" cy="1083" r="36" />
            </g>
            <g fill="none" stroke="#93B3E2" strokeWidth="31" strokeLinecap="round">
              <path className="mi-draw mi-bar" pathLength={1} strokeDasharray={1} strokeDashoffset={1} d="M988 867L1152 871" />
              <path className="mi-draw mi-bar" pathLength={1} strokeDasharray={1} strokeDashoffset={1} d="M1010 975L1189 973" />
              <path className="mi-draw mi-bar" pathLength={1} strokeDasharray={1} strokeDashoffset={1} d="M1032 1078L1216 1072" />
            </g>
            <path
              className="mi-draw mi-check"
              fill="none"
              pathLength={1}
              strokeDasharray={1}
              strokeDashoffset={1}
              stroke="#0A58F2"
              strokeWidth="22"
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M882 850L904 872L956 813"
            />
          </g>

          <g className="mi-handL">
            <path
              fill="#fff"
              stroke="#0B1E40"
              strokeWidth="28"
              strokeLinejoin="round"
              strokeLinecap="round"
              d="M750 838C690 840 665 885 670 945C678 1030 725 1072 778 1070C830 1068 862 1028 844 996Q832 979 808 981Q848 966 838 933Q827 905 792 908Q826 885 810 858Q790 835 750 838Z"
            />
            <path
              fill="none"
              stroke="#0B1E40"
              strokeWidth="10"
              strokeLinecap="round"
              d="M738 924Q765 912 805 910M768 995Q788 980 815 979"
            />
          </g>

          <g className="mi-pen">
            <circle
              fill="#fff"
              stroke="#0B1E40"
              strokeWidth="28"
              strokeLinejoin="round"
              strokeLinecap="round"
              cx="1362"
              cy="942"
              r="52"
            />
            <path
              fill="#0A58F2"
              stroke="#0B1E40"
              strokeWidth="28"
              strokeLinejoin="round"
              strokeLinecap="round"
              d="M1435 800L1465 758Q1500 730 1535 765Q1550 790 1525 830L1395 1100L1332 1175L1320 1070Z"
            />
            <path
              fill="#fff"
              stroke="#0B1E40"
              strokeWidth="28"
              strokeLinejoin="round"
              strokeLinecap="round"
              d="M1318 1068Q1355 1095 1400 1096L1345 1155Q1325 1180 1322 1150Z"
            />
            <path
              fill="#38B6FF"
              stroke="#0B1E40"
              strokeWidth="28"
              strokeLinejoin="round"
              strokeLinecap="round"
              d="M1438 797L1532 835L1518 865L1424 828Z"
            />
            <path
              fill="#38B6FF"
              stroke="#0B1E40"
              strokeWidth="18"
              strokeLinejoin="round"
              strokeLinecap="round"
              d="M1535 838Q1568 848 1552 885L1520 942L1496 935Z"
            />
            <path
              fill="#fff"
              stroke="#0B1E40"
              strokeWidth="28"
              strokeLinejoin="round"
              strokeLinecap="round"
              d="M1482 935C1430 935 1385 975 1400 1020Q1406 1030 1420 1030Q1385 1040 1392 1070Q1397 1105 1445 1100Q1400 1115 1430 1135Q1470 1150 1520 1115C1560 1085 1575 1030 1566 990Q1550 935 1482 935Z"
            />
            <path
              fill="none"
              stroke="#0B1E40"
              strokeWidth="11"
              strokeLinecap="round"
              d="M1420 1030L1468 1022M1432 1103L1465 1092"
            />
          </g>

          <g className="mi-tassel">
            <path
              fill="#6EE7B7"
              stroke="#0B1E40"
              strokeWidth="28"
              strokeLinejoin="round"
              strokeLinecap="round"
              d="M1448 290C1530 275 1650 330 1648 500L1604 502C1600 420 1590 350 1475 330C1425 325 1420 295 1448 290Z"
            />
            <g className="mi-fringe">
              <path
                fill="#6EE7B7"
                stroke="#0B1E40"
                strokeWidth="28"
                strokeLinejoin="round"
                strokeLinecap="round"
                d="M1592 580L1665 578L1735 715Q1735 750 1695 752L1650 645L1682 755Q1660 782 1620 768L1616 645L1608 755Q1560 772 1562 730Z"
              />
              <ellipse
                fill="#6EE7B7"
                stroke="#0B1E40"
                strokeWidth="28"
                strokeLinejoin="round"
                strokeLinecap="round"
                cx="1629"
                cy="545"
                rx="50"
                ry="42"
              />
            </g>
          </g>
        </g>
      </svg>

      <div className="mi-caption mt-4 text-center opacity-0">
        <div
          dir="ltr"
          className="font-brand text-2xl font-extrabold tracking-wider text-[#0855B8] sm:text-3xl dark:text-sky-400"
        >
          EELU <span className="text-[#0E335D] dark:text-white">EXAMS</span>
        </div>
      </div>
    </div>
  );
};
