// "Det påvirker dig": what tends to go together in one person's own data. For each everyday factor (steps, training, bedtime,
// habits) the days with it are compared with the days without it, on what the body shows the night after. Only clear and
// steady differences are shown; the wording is always "hænger sammen med", because this cannot prove a cause.
import type { DayView } from './model.ts';
import { clockMinutes, recovery, shiftDate, signalOf, strainPoints, valuesOf, type History } from './scores.ts';
import { mean, median, welch } from './stats.ts';

export interface HabitLog {
  id: string;
  title: string;
  /** First date the habit existed; earlier days say nothing about it. */
  since: string;
  dates: ReadonlySet<string>;
}

export type Outcome = 'recovery' | 'sleep_score' | 'hrv';
export interface Pattern {
  key: string;
  /** "Tidlig sengetid (før 23.00)" */
  factor: string;
  outcome: Outcome;
  withMean: number;
  withoutMean: number;
  withN: number;
  withoutN: number;
  /** withMean − withoutMean. */
  diff: number;
  /** Null for hard days with a lower night after: that is training doing its work, not something to avoid. */
  good: boolean | null;
}

export const PATTERN_DAYS = 120;
/** Days needed on each side, and how clear and how large a difference must be. */
export const MIN_SIDE = 8;
const MIN_T = 2.5;
const MIN_DIFF: Record<Outcome, number> = { recovery: 6, sleep_score: 4, hrv: 3 };

const EFFORT = new Set(['steps', 'strain', 'workout']);

/** `yes` for day D is compared with the night that ends on D + 1; null leaves the day out. */
interface Factor {
  key: string;
  label: string;
  yes: (date: string, d: DayView | undefined) => boolean | null;
  outcomes: Outcome[];
}

const clock = (m: number) => { const x = ((m % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, '0')}.${String(x % 60).padStart(2, '0')}`; };

function factors(h: History, date: string, habits: readonly HabitLog[]): Factor[] {
  const all: Outcome[] = ['recovery', 'sleep_score', 'hrv'];
  const out: Factor[] = [];
  const steps = valuesOf(h, date, PATTERN_DAYS, (d) => d.steps);
  if (steps.length >= 2 * MIN_SIDE) {
    const cut = Math.max(1000, Math.round(median(steps) / 500) * 500);
    out.push({ key: 'steps', label: `Mindst ${String(cut).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} skridt`, yes: (_, d) => (d?.steps == null ? null : d.steps >= cut), outcomes: all });
  }
  const points = valuesOf(h, date, PATTERN_DAYS, (d) => strainPoints(d)?.points);
  if (points.length >= 2 * MIN_SIDE) {
    const cut = [...points].sort((a, b) => a - b)[Math.floor(points.length * 0.7)];
    out.push({ key: 'strain', label: 'Dage med høj belastning', yes: (_, d) => { const p = strainPoints(d); return p ? p.points >= cut : null; }, outcomes: all });
  }
  // The night that starts on D belongs to D + 1, so bedtime is read from the day after.
  const bedtime = (d: DayView | undefined) => clockMinutes(d?.detail?.sleep_detail?.start);
  const beds = valuesOf(h, date, PATTERN_DAYS, bedtime);
  if (beds.length >= 2 * MIN_SIDE) {
    const cut = Math.round(median(beds) / 15) * 15;
    out.push({ key: 'bedtime', label: `I seng før ${clock(cut)}`, yes: (day) => { const b = bedtime(h.get(shiftDate(day, 1))); return b === null ? null : b < cut; }, outcomes: all });
  }
  const measured = (d: DayView | undefined) => d?.detail?.training !== undefined;
  out.push({ key: 'workout', label: 'Dage med træning', yes: (_, d) => (measured(d) ? (d!.detail!.training!.workouts?.length ?? 0) > 0 : null), outcomes: all });
  out.push({
    key: 'late_workout', label: 'Træning efter kl. 19',
    yes: (_, d) => {
      const w = d?.detail?.training?.workouts;
      return w?.length ? w.some((x) => Number(x.start?.slice(11, 13) ?? 0) >= 19) : null;
    },
    outcomes: all,
  });
  // Sleep length is already part of restitution and the sleep score, so it is only held against HRV.
  out.push({ key: 'long_sleep', label: 'Mindst 7½ times søvn', yes: (day) => { const s = h.get(shiftDate(day, 1))?.detail?.sleep_detail?.asleep; return s === undefined ? null : s >= 450; }, outcomes: ['hrv'] });
  for (const habit of habits) out.push({ key: `habit:${habit.id}`, label: `“${habit.title}”`, yes: (day) => (day < habit.since ? null : habit.dates.has(day)), outcomes: all });
  return out;
}

/** The clearest patterns up to and including the night before `date`, at most one per factor. */
export function patterns(h: History, date: string, habits: readonly HabitLog[] = [], limit = 5): Pattern[] {
  const days = Array.from({ length: PATTERN_DAYS }, (_, i) => shiftDate(date, i - PATTERN_DAYS));
  const outcomeOn = new Map<string, Record<Outcome, number | null>>();
  for (const day of days) {
    const next = shiftDate(day, 1);
    const r = recovery(h, next);
    outcomeOn.set(day, { recovery: r && !r.provisional ? r.score : null, sleep_score: h.get(next)?.sleep_score ?? null, hrv: signalOf(h.get(next), 'hrv') });
  }

  const found: (Pattern & { t: number })[] = [];
  for (const f of factors(h, date, habits)) {
    let best: (Pattern & { t: number }) | null = null;
    for (const outcome of f.outcomes) {
      const yes: number[] = [];
      const no: number[] = [];
      for (const day of days) {
        const v = outcomeOn.get(day)![outcome];
        const side = v === null ? null : f.yes(day, h.get(day));
        if (side !== null) (side ? yes : no).push(v!);
      }
      if (yes.length < MIN_SIDE || no.length < MIN_SIDE) continue;
      const t = welch(yes, no);
      const diff = mean(yes) - mean(no);
      if (Math.abs(t) < MIN_T || Math.abs(diff) < MIN_DIFF[outcome]) continue;
      if (!best || Math.abs(t) > Math.abs(best.t)) {
        best = { key: f.key, factor: f.label, outcome, withMean: mean(yes), withoutMean: mean(no), withN: yes.length, withoutN: no.length, diff, good: diff > 0 ? true : EFFORT.has(f.key) ? null : false, t };
      }
    }
    if (best) found.push(best);
  }
  found.sort((a, b) => Math.abs(b.t) - Math.abs(a.t));
  // Steps, load and workouts tell the same story, so only the clearest of them is shown.
  const effort = found.find((p) => EFFORT.has(p.key));
  return found.filter((p) => p === effort || !EFFORT.has(p.key)).slice(0, limit).map(({ t: _t, ...p }) => p);
}

/** Nights with a sleep score or HRV so far, for "vi leder stadig". */
export const patternNights = (h: History, date: string): number =>
  valuesOf(h, date, PATTERN_DAYS, (d) => d.sleep_score ?? signalOf(d, 'hrv')).length;
