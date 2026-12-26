import React, { useEffect, useRef } from 'react';
import { AlertTriangle, Info, Megaphone, X } from 'lucide-react';
import type { AnnouncementType, PlatformAnnouncement } from '../types/domain';

interface PlatformAnnouncementBarProps {
  announcement: PlatformAnnouncement;
  onDismiss: () => void;
  /** Use sticky positioning when rendered standalone (e.g. exam screen); normal flow when inside fixed top stack */
  sticky?: boolean;
}

const ANNOUNCEMENT_STYLES: Record<
  AnnouncementType,
  {
    bgCls: string;
    borderCls: string;
    label: string;
    Icon: React.FC<{ className?: string; strokeWidth?: number }>;
    shakeOnce?: boolean;
  }
> = {
  critical: {
    bgCls: 'bg-[#BE123C]',
    borderCls: 'border-b border-[#9F1239]',
    label: 'تنبيه عاجل',
    Icon: AlertTriangle,
    shakeOnce: true,
  },
  warning: {
    bgCls: 'bg-[#B45309]',
    borderCls: 'border-b border-[#92400E]',
    label: 'تحذير',
    Icon: AlertTriangle,
    shakeOnce: true,
  },
  info: {
    bgCls: 'bg-[#0062C4]',
    borderCls: 'border-b border-[#004E9E]',
    label: 'تنويه هام',
    Icon: Info,
  },
  event: {
    bgCls: 'bg-[#047857]',
    borderCls: 'border-b border-[#065F46]',
    label: 'حدث بالمنصة',
    Icon: Megaphone,
  },
};

/**
 * Full-width flat-solid top announcement bar rendered above the navbar.
 * - Horizontally centered content group (icon, type label, 16px bold title, thin divider, 15px regular white details)
 * - 12px gaps, vertically aligned on the same line, wraps cleanly up to 2 lines without overlapping the far-left close button
 * - Slides down (250ms); warning/urgent icon shakes once (no blinking or glow)
 * - Publishes live height to `--urgent-bar-h` so sticky bars below never overlap
 */
export const PlatformAnnouncementBar: React.FC<PlatformAnnouncementBarProps> = ({
  announcement,
  onDismiss,
  sticky = false,
}) => {
  const barRef = useRef<HTMLDivElement | null>(null);
  const detailsText = announcement.message.trim();
  const cfg = ANNOUNCEMENT_STYLES[announcement.type] ?? ANNOUNCEMENT_STYLES.info;
  const Icon = cfg.Icon;

  useEffect(() => {
    const el = barRef.current;
    if (!el) return;

    const syncHeight = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      document.documentElement.style.setProperty('--urgent-bar-h', `${h}px`);
    };

    syncHeight();

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(syncHeight);
      observer.observe(el);
    }
    window.addEventListener('resize', syncHeight);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', syncHeight);
      document.documentElement.style.setProperty('--urgent-bar-h', '0px');
    };
  }, [announcement.updatedAt, announcement.type, announcement.title, detailsText]);

  return (
    <div
      key={`${announcement.type}-${announcement.updatedAt}`}
      ref={barRef}
      dir="rtl"
      role={announcement.type === 'critical' ? 'alert' : 'status'}
      aria-live={announcement.type === 'critical' ? 'assertive' : 'polite'}
      className={`urgent-bar-enter relative w-full text-white ${cfg.bgCls} ${cfg.borderCls} ${
        sticky ? 'sticky top-0 z-50' : 'z-50'
      }`}
    >
      {/* Symmetric horizontal padding guarantees true centering and prevents text from ever going under the close button */}
      <div className="relative mx-auto flex min-h-[52px] max-w-7xl items-center justify-center px-14 py-2.5 sm:px-16">
        {/* Centered RTL Group: Icon + Type Label + Title + Thin Divider + Details (12px gaps) */}
        <div className="flex max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center">
          <span
            aria-hidden="true"
            className={`inline-flex shrink-0 items-center justify-center ${
              cfg.shakeOnce ? 'urgent-bar-icon' : ''
            }`}
          >
            <Icon className="h-5 w-5 text-white" strokeWidth={2.25} />
          </span>

          <span className="shrink-0 rounded-md bg-white/20 px-2.5 py-0.5 font-heading text-xs font-extrabold tracking-wide text-white">
            {cfg.label}
          </span>

          <span className="font-heading text-[16px] leading-snug font-bold text-white">
            {announcement.title}
          </span>

          {detailsText && (
            <>
              <span
                aria-hidden="true"
                className="hidden h-4 w-px shrink-0 bg-white/45 sm:inline-block"
              />
              <span className="line-clamp-2 max-w-full text-[15px] leading-snug font-normal text-white">
                {detailsText}
              </span>
            </>
          )}
        </div>

        {/* Far-Left Close Button (RTL end) */}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="إغلاق التنبيه"
          className="absolute top-1/2 left-3 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-white/90 transition-colors hover:bg-white/18 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white sm:left-5"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
