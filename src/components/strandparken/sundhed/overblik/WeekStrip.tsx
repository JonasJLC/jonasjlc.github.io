import { useEffect, useMemo, useRef, type KeyboardEvent } from 'react';
import { bandText } from '../../lib/health/insights';
import { dateLabel } from '../../lib/health/overview';
import { recovery, shiftDate, strain, type Band, type History } from '../../lib/health/scores';
import { cn } from '../../lib/utils';

const SHOWN = 56;
const letters = ['S', 'M', 'T', 'O', 'T', 'F', 'L'];
const arc: Record<Band | 'sleep' | 'strain', string> = { high: 'stroke-sp-viz-high', mid: 'stroke-sp-viz-mid', low: 'stroke-sp-viz-low', sleep: 'stroke-sp-viz-sleep', strain: 'stroke-sp-viz-strain' };
const R = 17;
const LENGTH = 2 * Math.PI * R;

/**
 * The last eight weeks as a row of small rings to swipe through and tap: each shows that day's restitution, or the sleep score
 * when restitution is not there, or belastning when the night was not measured. One tab stop; the arrow keys move a day at a time.
 */
export function WeekStrip({ history, date, today, onPick }: { history: History; date: string; today: string; onPick: (date: string) => void }) {
  const days = useMemo(() => {
    const first = [...history.keys()].sort()[0] ?? today;
    return Array.from({ length: SHOWN }, (_, i) => shiftDate(today, i - SHOWN + 1)).filter((d) => d >= first || d > shiftDate(today, -7)).map((d) => {
      const rec = recovery(history, d);
      const sleep = history.get(d)?.sleep_score ?? null;
      const effort = strain(history, d)?.score ?? null;
      return { date: d, score: rec?.score ?? sleep ?? effort, colour: arc[rec?.band ?? (sleep !== null ? 'sleep' : 'strain')], text: rec ? `restitution ${rec.score}, ${bandText[rec.band].toLowerCase()}` : sleep !== null ? `søvn ${sleep}` : effort !== null ? `belastning ${effort}` : 'ingen data', gone: d < first };
    });
  }, [history, today]);
  const row = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  useEffect(() => {
    const box = row.current;
    const item = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!box || !item) return;
    const left = item.offsetLeft - box.clientWidth + item.offsetWidth + 12;
    const right = item.offsetLeft - item.offsetWidth / 2;
    if (box.scrollLeft < left || !moved.current) box.scrollLeft = date === today ? box.scrollWidth : left;
    else if (box.scrollLeft > right) box.scrollLeft = right;
    if (moved.current) item.focus({ preventScroll: true });
    moved.current = false;
  }, [date, days, today]);

  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, PageUp: -7, PageDown: 7 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = shiftDate(date, step);
    if (next <= today && next >= days.find((d) => !d.gone)!.date) { moved.current = true; onPick(next); }
  };

  return (
    <div ref={row} role="group" aria-label="Vælg dag" onKeyDown={onKeyDown} className="sp-snap-row relative -mx-sp-page-x flex scroll-px-3 overflow-x-auto px-3 py-1">
      {days.map((d) => {
        const on = d.date === date;
        return (
          <button
            key={d.date} type="button" disabled={d.gone} aria-pressed={on} tabIndex={on ? 0 : -1} aria-label={`${dateLabel(d.date)}: ${d.text}`} onClick={() => onPick(d.date)}
            className={cn('flex w-[14.28%] shrink-0 snap-end flex-col items-center gap-1 rounded-sp-inset py-1.5 active:bg-sp-track disabled:opacity-45', on && 'bg-sp-surface shadow-sp-seg')}
          >
            <span aria-hidden="true" className={cn('sp-caption', on ? 'font-semibold text-sp-ink' : 'text-sp-muted')}>{letters[new Date(`${d.date}T12:00:00Z`).getUTCDay()]}</span>
            <span aria-hidden="true" className="relative inline-flex size-9 items-center justify-center">
              <svg viewBox="0 0 40 40" className="absolute inset-0 size-full -rotate-90" focusable="false">
                <circle cx="20" cy="20" r={R} fill="none" strokeWidth="3.5" className="stroke-sp-track" />
                {d.score !== null && <circle cx="20" cy="20" r={R} fill="none" strokeWidth="3.5" strokeLinecap="round" className={d.colour} strokeDasharray={`${(d.score / 100) * LENGTH} ${LENGTH}`} />}
              </svg>
              <span className={cn('sp-caption sp-figures relative', on ? 'font-semibold' : '')}>{Number(d.date.slice(8))}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
