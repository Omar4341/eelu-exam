import React, { useEffect, useRef } from 'react';

interface MascotIntroProps {
  onComplete: () => void;
  onSkip: () => void;
  fadingOut?: boolean;
}

/**
 * Full-Screen Animated Graduate Mascot Website Intro.
 * Pure GPU-composited CSS choreography (0 KB GSAP, 0ms forced reflow) preserving the exact 2s mascot sequence.
 */
export const MascotIntro: React.FC<MascotIntroProps> = ({
  onComplete,
  onSkip,
  fadingOut = false,
}) => {
  const completedRef = useRef(false);

  useEffect(() => {
    const triggerDone = () => {
      if (completedRef.current) return;
      completedRef.current = true;
      onComplete();
    };

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const durationMs = prefersReduced ? 420 : 2250;
    const timer = window.setTimeout(triggerDone, durationMs);
    return () => window.clearTimeout(timer);
  }, [onComplete]);

  return (
    <div
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-[#D8ECFA] px-6 transition-all duration-300 dark:bg-[#0B111E] ${
        fadingOut ? 'pointer-events-none scale-[1.02] opacity-0' : 'scale-100 opacity-100'
      }`}
    >
      <button
        type="button"
        onClick={onSkip}
        className="absolute top-5 left-5 cursor-pointer rounded-xl border border-[#B9D7EE] bg-white/80 px-3.5 py-1.5 text-xs font-bold text-[#0E335D] backdrop-blur-md transition hover:bg-white dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        تخطي الانترو
      </button>

      <svg
        viewBox="475 90 1400 1180"
        role="img"
        aria-label="Etqan Graduate Mascot Intro"
        className="mi-svg w-[min(360px,78vw)] overflow-visible"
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
              <circle className="mi-opt mi-opt-1" cx="898" cy="864" r="40" />
              <circle className="mi-opt mi-opt-2" cx="927" cy="975" r="36" />
              <circle className="mi-opt mi-opt-3" cx="948" cy="1083" r="36" />
            </g>
            <g fill="none" stroke="#93B3E2" strokeWidth="31" strokeLinecap="round">
              <path className="mi-draw mi-bar mi-bar-1" pathLength={1} strokeDasharray={1} strokeDashoffset={1} d="M988 867L1152 871" />
              <path className="mi-draw mi-bar mi-bar-2" pathLength={1} strokeDasharray={1} strokeDashoffset={1} d="M1010 975L1189 973" />
              <path className="mi-draw mi-bar mi-bar-3" pathLength={1} strokeDasharray={1} strokeDashoffset={1} d="M1032 1078L1216 1072" />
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

      <div className="mi-caption mt-4 text-center">
        <div
          dir="ltr"
          className="font-brand text-2xl font-extrabold tracking-wider text-[#0855B8] sm:text-3xl dark:text-sky-400"
        >
          ETQAN <span className="text-[#0E335D] dark:text-white">• إتقان</span>
        </div>
      </div>
    </div>
  );
};
