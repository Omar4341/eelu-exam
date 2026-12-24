import React, { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import type { SocEvent } from '../../../types/soc';

interface SocEventsChartProps {
  events: SocEvent[];
}

interface ChartBucket {
  label: string;
  rangeLabel: string;
  total: number;
  elevated: number; // critical + high
}

export const SocEventsChart: React.FC<SocEventsChartProps> = ({ events }) => {
  const [range, setRange] = useState<'24h' | '7d'>('24h');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const buckets = useMemo<ChartBucket[]>(() => {
    const now = new Date();

    if (range === '24h') {
      // 12 buckets of 2 hours each covering the last 24 hours
      const bucketCount = 12;
      const bucketMs = 2 * 60 * 60 * 1000;
      const endMs = now.getTime();
      const startMs = endMs - bucketCount * bucketMs;

      const list: ChartBucket[] = Array.from({ length: bucketCount }, (_, idx) => {
        const bStart = new Date(startMs + idx * bucketMs);
        const bEnd = new Date(bStart.getTime() + bucketMs);
        const fmt = (d: Date) =>
          d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', hour12: false });
        return {
          label: fmt(bStart),
          rangeLabel: `${fmt(bStart)} – ${fmt(bEnd)}`,
          total: 0,
          elevated: 0,
        };
      });

      for (const ev of events) {
        const ts = new Date(ev.created_at).getTime();
        if (ts < startMs || ts > endMs) continue;
        const idx = Math.min(bucketCount - 1, Math.max(0, Math.floor((ts - startMs) / bucketMs)));
        list[idx].total += 1;
        if (ev.severity === 'critical' || ev.severity === 'high') {
          list[idx].elevated += 1;
        }
      }
      return list;
    }

    // 7 daily buckets
    const days = 7;
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const dayMs = 24 * 60 * 60 * 1000;
    const startMs = todayStart - (days - 1) * dayMs;

    const list: ChartBucket[] = Array.from({ length: days }, (_, idx) => {
      const d = new Date(startMs + idx * dayMs);
      return {
        label: d.toLocaleDateString('ar-EG', { weekday: 'short' }),
        rangeLabel: d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' }),
        total: 0,
        elevated: 0,
      };
    });

    for (const ev of events) {
      const ts = new Date(ev.created_at).getTime();
      if (ts < startMs) continue;
      const idx = Math.floor((ts - startMs) / dayMs);
      if (idx < 0 || idx >= days) continue;
      list[idx].total += 1;
      if (ev.severity === 'critical' || ev.severity === 'high') {
        list[idx].elevated += 1;
      }
    }
    return list;
  }, [events, range]);

  const totalInRange = buckets.reduce((acc, b) => acc + b.total, 0);
  const maxTotal = Math.max(1, ...buckets.map((b) => b.total));
  const activeBucket = hoveredIdx !== null ? buckets[hoveredIdx] : null;

  return (
    <div className="app-card rounded-3xl p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-heading text-base font-black text-slate-900 dark:text-white">
            <BarChart3 className="h-4.5 w-4.5 text-[#0080FF] dark:text-sky-400" />
            <span>حركة الأحداث الأمنية</span>
          </h3>
          <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            {totalInRange > 0
              ? `إجمالي ${totalInRange} حدث مسجل خلال ${range === '24h' ? 'آخر 24 ساعة' : 'آخر 7 أيام'}`
              : 'يعرض الأرقام الفعلية من جدول soc_events بدون بيانات وهمية'}
          </p>
        </div>

        <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setRange('24h')}
            className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-extrabold transition ${
              range === '24h'
                ? 'bg-[#0080FF] text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            آخر 24 ساعة
          </button>
          <button
            type="button"
            onClick={() => setRange('7d')}
            className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-extrabold transition ${
              range === '7d'
                ? 'bg-[#0080FF] text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            آخر 7 أيام
          </button>
        </div>
      </div>

      {totalInRange === 0 ? (
        <div className="mt-5 flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-12 text-center dark:border-slate-800 dark:bg-slate-900/40">
          <BarChart3 className="h-8 w-8 text-slate-300 dark:text-slate-600" />
          <p className="mt-2 text-sm font-bold text-slate-600 dark:text-slate-300">
            لا توجد أحداث مسجلة خلال هذه الفترة
          </p>
          <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
            ستظهر الأعمدة تلقائياً عند تسجيل أحداث فعلية أو عند تحميل البيانات التجريبية.
          </p>
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          {/* Legend + Active Hover Readout */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-4 font-bold text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#0080FF] dark:bg-sky-400" />
                أحداث عادية / متوسطة
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-rose-500" />
                حرج / عالي
              </span>
            </div>

            <div className="min-h-[20px] text-xs font-bold text-slate-700 dark:text-slate-200">
              {activeBucket ? (
                <span>
                  {activeBucket.rangeLabel}:{' '}
                  <strong className="text-[#0080FF] dark:text-sky-400">
                    {activeBucket.total} حدث
                  </strong>
                  {activeBucket.elevated > 0 && (
                    <span className="mr-1.5 text-rose-600 dark:text-rose-400">
                      ({activeBucket.elevated} حرج/عالي)
                    </span>
                  )}
                </span>
              ) : (
                <span className="text-slate-400 dark:text-slate-500">
                  مرّر المؤشر على أي عمود لعرض التفاصيل
                </span>
              )}
            </div>
          </div>

          {/* Bars Plot */}
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-[#0B1222]">
            <div className="flex h-44 items-end gap-1.5 sm:gap-2.5" dir="ltr">
              {buckets.map((bucket, idx) => {
                const totalPct = bucket.total > 0 ? Math.max(8, Math.round((bucket.total / maxTotal) * 100)) : 0;
                const elevatedPct =
                  bucket.total > 0 ? Math.round((bucket.elevated / bucket.total) * 100) : 0;
                const normalPct = 100 - elevatedPct;
                const isHovered = hoveredIdx === idx;

                return (
                  <button
                    key={`${bucket.label}-${idx}`}
                    type="button"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    onFocus={() => setHoveredIdx(idx)}
                    onBlur={() => setHoveredIdx(null)}
                    aria-label={`${bucket.rangeLabel}: ${bucket.total} حدث`}
                    className="group flex h-full flex-1 cursor-pointer flex-col items-center justify-end gap-1.5 focus:outline-none"
                  >
                    <span
                      className={`font-mono text-[10px] font-bold transition-opacity ${
                        bucket.total > 0
                          ? isHovered
                            ? 'text-slate-900 opacity-100 dark:text-white'
                            : 'text-slate-400 opacity-75 dark:text-slate-500'
                          : 'opacity-0'
                      }`}
                    >
                      {bucket.total}
                    </span>
                    <div className="flex h-32 w-full items-end justify-center">
                      {bucket.total > 0 ? (
                        <div
                          style={{ height: `${totalPct}%` }}
                          className={`flex w-full max-w-[34px] flex-col overflow-hidden rounded-t-lg transition-all duration-200 ${
                            isHovered ? 'opacity-100 ring-2 ring-[#0080FF]/30' : 'opacity-90'
                          }`}
                        >
                          {elevatedPct > 0 && (
                            <div
                              style={{ height: `${elevatedPct}%` }}
                              className="w-full bg-rose-500"
                            />
                          )}
                          {normalPct > 0 && (
                            <div
                              style={{ height: `${normalPct}%` }}
                              className="w-full bg-[#0080FF] dark:bg-sky-400"
                            />
                          )}
                        </div>
                      ) : (
                        <div className="h-1 w-full max-w-[34px] rounded-full bg-slate-200/80 dark:bg-slate-800" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* X-axis labels */}
            <div className="mt-2.5 flex items-center gap-1.5 border-t border-slate-200/75 pt-2 sm:gap-2.5 dark:border-slate-800" dir="ltr">
              {buckets.map((bucket, idx) => (
                <div
                  key={`lbl-${idx}`}
                  className="flex-1 truncate text-center font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400"
                >
                  {range === '24h' && idx % 2 !== 0 ? '' : bucket.label}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
