"use client";

import React, { useEffect, useMemo, useRef, useState } from 'react';
import CalendarHeatmap from 'react-calendar-heatmap';
// The library's stylesheet is optional light-theme defaults, and because it is
// imported from a component it lands *after* globals.css and wins the cascade
// at equal specificity — which painted every empty square #eeeeee. All the
// heatmap styling lives in globals.css instead.
import { format } from 'date-fns';
import { Tooltip } from 'react-tooltip';
import 'react-tooltip/dist/react-tooltip.css';
import { dayToLocalDate } from '@/lib/dates';
import type { HeatmapPoint } from '@/lib/stats';

interface HeatmapProps {
  data: HeatmapPoint[];
  loading?: boolean;
}

interface Counts {
  count: number;
  posts: number;
  replies: number;
  reposts: number;
}

/** Same numbers as a HeatmapPoint, but with the day as a real Date. */
interface Square extends Counts {
  date: Date;
  day: string;
}

/**
 * Quartiles of the *active* days, not a fraction of the busiest day. One
 * unusually loud day (29 posts) otherwise drags every ordinary day down onto
 * the faintest shade, so a year of real activity renders as a blank grid.
 */
function thresholds(points: HeatmapPoint[]): [number, number, number] {
  const active = points.map((p) => p.count).filter((c) => c > 0).sort((a, b) => a - b);
  if (active.length === 0) return [1, 2, 3];
  const q = (p: number) => active[Math.min(active.length - 1, Math.floor(active.length * p))];
  const t1 = q(0.25);
  const t2 = Math.max(q(0.5), t1 + 1);
  const t3 = Math.max(q(0.75), t2 + 1);
  return [t1, t2, t3];
}

function levelFor(count: number, [t1, t2, t3]: [number, number, number]): number {
  if (count <= 0) return 0;
  if (count <= t1) return 1;
  if (count <= t2) return 2;
  if (count <= t3) return 3;
  return 4;
}

function summarize(p: Counts): string {
  const parts: string[] = [];
  if (p.posts) parts.push(`${p.posts} post${p.posts === 1 ? '' : 's'}`);
  if (p.replies) parts.push(`${p.replies} repl${p.replies === 1 ? 'y' : 'ies'}`);
  if (p.reposts) parts.push(`${p.reposts} repost${p.reposts === 1 ? '' : 's'}`);
  return parts.join(' · ');
}

function label(v: Square | undefined): string {
  if (!v) return '';
  const when = format(v.date, 'EEE, MMM d yyyy');
  return v.count === 0 ? `No activity · ${when}` : `${summarize(v)} · ${when}`;
}

export default function XGridHeatmap({ data, loading = false }: HeatmapProps) {
  const [selected, setSelected] = useState<Square | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // react-calendar-heatmap anchors its grid at local midnight but parses
  // string dates as UTC midnight, which shifts every square by a day in
  // negative-offset timezones. Handing it real Date objects avoids that.
  const squares = useMemo<Square[]>(
    () => data.map((p) => ({ ...p, date: dayToLocalDate(p.date), day: p.date })),
    [data],
  );

  const levels = useMemo(() => thresholds(data), [data]);

  // The grid is wider than a phone, and the interesting end is the right one.
  // Without this the user lands on last September and has to scroll a year.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && squares.length > 0) el.scrollLeft = el.scrollWidth;
  }, [squares.length]);

  /*
   * react-calendar-heatmap's getHeight() adds getWeekdayLabelSize() to the
   * SVG height, but in horizontal mode those labels sit to the *left* and are
   * already paid for in getWidth(). The result is ~30 of 120 viewBox units of
   * permanently blank space under the grid. Re-fit the viewBox to what was
   * actually drawn; only ever shrink it.
   */
  useEffect(() => {
    const svg = scrollRef.current?.querySelector<SVGSVGElement>('svg.react-calendar-heatmap');
    if (!svg) return;
    const [, , vw, vh] = (svg.getAttribute('viewBox') ?? '').split(' ').map(Number);
    if (!vw || !vh) return;
    const box = svg.getBBox();
    const fitted = Math.ceil(box.y + box.height);
    if (fitted > 0 && fitted < vh) svg.setAttribute('viewBox', `0 0 ${vw} ${fitted}`);
  }, [squares]);

  if (loading) {
    return <div className="h-[168px] sm:h-[196px] w-full animate-pulse bg-[#16181c] border border-[#2f3336] rounded-2xl" />;
  }

  if (squares.length === 0) {
    return (
      <div className="h-[168px] sm:h-[196px] w-full flex items-center justify-center text-center px-6 bg-[#0a0a0b] border border-dashed border-[#2f3336] rounded-2xl">
        <p className="text-sm text-[#71767b] max-w-xs">
          No activity yet. Connect your account to pull in your posts and replies.
        </p>
      </div>
    );
  }

  const detail = selected ?? squares[squares.length - 1];

  return (
    <div className="w-full bg-[#0a0a0b] rounded-2xl border border-[#2f3336] overflow-hidden">
      <div ref={scrollRef} className="w-full overflow-x-auto no-scrollbar p-3 pb-1 sm:p-5 sm:pb-2">
        <div className="min-w-[720px] sm:min-w-[820px]">
          <CalendarHeatmap<Date>
            startDate={squares[0].date}
            endDate={squares[squares.length - 1].date}
            values={squares}
            classForValue={(value) => {
              const v = value as Square | undefined;
              if (!v) return 'color-empty';
              const base = `color-scale-${levelFor(v.count, levels)}`;
              const cls = v.count === 0 ? 'color-empty' : base;
              return selected && +selected.date === +v.date ? `${cls} selected` : cls;
            }}
            onClick={(value) => {
              const v = value as Square | undefined;
              if (!v) return;
              // Tapping the same square again clears it.
              setSelected((cur) => (cur && +cur.date === +v.date ? null : v));
            }}
            tooltipDataAttrs={
              ((value: Square | undefined) => ({
                'data-tooltip-id': 'heatmap-tooltip',
                'data-tooltip-content': label(value),
              })) as unknown as React.SVGAttributes<SVGSVGElement>
            }
            showWeekdayLabels
          />
        </div>
      </div>

      {/* Touch devices never get a hover tooltip, so the tapped day is
          reported here instead. */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-[#2f3336] px-3 py-3 sm:px-5">
        <p data-testid="day-detail" className="text-xs sm:text-sm text-[#e7e9ea] min-w-0">
          <span className="text-[#71767b]">{selected ? 'Selected' : 'Latest'}: </span>
          <span className="font-medium">{format(detail.date, 'MMM d, yyyy')}</span>
          <span className="text-[#71767b]"> — {detail.count === 0 ? 'no activity' : summarize(detail)}</span>
        </p>

        <div className="flex items-center gap-1.5 text-[10px] sm:text-xs text-[#71767b] shrink-0">
          Less
          <span className="inline-block w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-sm" style={{ backgroundColor: '#1c1f23' }} />
          <span className="inline-block w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-sm" style={{ backgroundColor: '#14476f' }} />
          <span className="inline-block w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-sm" style={{ backgroundColor: '#1a6ba8' }} />
          <span className="inline-block w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-sm" style={{ backgroundColor: '#1d9bf0' }} />
          <span className="inline-block w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-sm" style={{ backgroundColor: '#7dcbff' }} />
          More
        </div>
      </div>

      <Tooltip
        id="heatmap-tooltip"
        style={{
          backgroundColor: '#2f3336',
          color: '#e7e9ea',
          borderRadius: '8px',
          fontSize: '12px',
          padding: '6px 10px',
          fontWeight: 500,
          zIndex: 100,
        }}
      />
    </div>
  );
}
