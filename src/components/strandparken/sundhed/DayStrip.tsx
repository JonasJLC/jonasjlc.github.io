import type { DayBudget } from '../lib/budget/model';
import { dayOfMonth, longDate, weekdayLong, type IsoDate } from '../lib/madplan/dates';
import type { Person } from '../lib/people';
import { sundhedDagHref } from '../lib/routes';
import { cn } from '../lib/utils';

const RADIUS = 17;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const whole = (n: number) => Math.round(n).toLocaleString('da-DK');

export type StripDay = { date: IsoDate; eaten: number | null; budget: DayBudget | null };

const describe = ({ date, eaten, budget }: StripDay, today: IsoDate) =>
  [longDate(date), date === today ? 'i dag' : null, budget?.paused ? 'pause' : null, eaten !== null ? `spist ${whole(eaten)} kcal` : date <= today ? 'intet logget' : null].filter((t) => t !== null).join(', ');

/**
 * The seven days of a week, each a link. The day on the screen is filled and today says "I dag", so both are seen before
 * anything is logged. The ring is how much of the day's budget has been eaten.
 */
export function DayStrip({ days, selected, today, person }: { days: readonly StripDay[]; selected: IsoDate; today: IsoDate; person: Person }) {
  return (
    <ol aria-label="Ugens dage" className="grid grid-cols-7 gap-1">
      {days.map((d) => {
        const on = d.date === selected;
        const fill = d.budget && !d.budget.paused && d.eaten ? Math.min(1, d.eaten / d.budget.budget) : 0;
        return (
          <li key={d.date}>
            <a
              href={sundhedDagHref(d.date, person)} aria-label={describe(d, today)} aria-current={on ? 'date' : undefined}
              // Replaced, so Back leaves the day instead of going through every day that was looked at.
              onClick={(e) => { e.preventDefault(); window.location.replace(e.currentTarget.href); }}
              className={cn('flex flex-col items-center gap-1 rounded-sp-inset py-2', on ? 'bg-sp-primary text-sp-on-primary' : d.date === today ? 'bg-sp-primary-tint text-sp-primary' : 'text-sp-muted active:bg-sp-track')}
            >
              <span aria-hidden className={d.date === today ? 'sp-caption-strong' : 'sp-caption'}>{d.date === today ? 'I dag' : weekdayLong(d.date).slice(0, 3)}</span>
              <span aria-hidden className="relative inline-flex size-10 items-center justify-center">
                <svg viewBox="0 0 40 40" className="absolute inset-0 size-full -rotate-90" focusable="false">
                  <circle cx="20" cy="20" r={RADIUS} strokeWidth="3.5" className="fill-sp-surface stroke-sp-track" />
                  {fill > 0 && <circle cx="20" cy="20" r={RADIUS} fill="none" strokeWidth="3.5" strokeLinecap="round" className="stroke-sp-primary-soft" strokeDasharray={`${fill * CIRCUMFERENCE} ${CIRCUMFERENCE}`} />}
                </svg>
                <span className={cn('sp-small relative text-sp-ink', on && 'font-bold')}>{dayOfMonth(d.date)}</span>
              </span>
            </a>
          </li>
        );
      })}
    </ol>
  );
}
