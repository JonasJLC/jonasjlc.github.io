// Sundhed › Fremskridt (ADR-20), without network: the weight as a 7-day mean, and the finished weeks one by one.
import type { TrainingGoals, TrainingType, Weight } from '../budget/model.ts';
import { weekFor, type WeekData } from '../food/model.ts';
import type { Completion, Habit } from '../habits/model.ts';
import { addDays, mondayOf, weekDays, type IsoDate } from '../madplan/dates.ts';
import { pauseOn, type Pause } from '../pause/model.ts';
import { goalsIn, trainingWeek, type Manual, type Watch } from '../training/model.ts';
import { habitPercent } from '../uge/model.ts';

/** Finished weeks shown; the weight covers the same time. */
export const WEEKS = 12;
/** Logged days a week needs, of those not in a pause, before it says anything about the budget. */
const ENOUGH = 5 / 7;
/** How far from the week's budget still counts as kept: a food log is not more exact than this. */
const MARGIN = 0.03;

export type WeightPoint = { date: IsoDate; raw: number | null; /** Mean of the 7 days ending here; null without a weigh-in in them. */ mean: number | null };

/** Every day from the first weigh-in in the period to the last. */
export function weightSeries(weights: readonly Weight[], from: IsoDate, today: IsoDate): WeightPoint[] {
  const sorted = weights.filter((w) => w.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  const inside = sorted.filter((w) => w.date >= from);
  if (inside.length === 0) return [];
  const out: WeightPoint[] = [];
  for (let date = inside[0].date; date <= inside.at(-1)!.date; date = addDays(date, 1)) {
    const week = sorted.filter((w) => w.date > addDays(date, -7) && w.date <= date);
    out.push({ date, raw: inside.find((w) => w.date === date)?.kg ?? null, mean: week.length === 0 ? null : week.reduce((s, w) => s + w.kg, 0) / week.length });
  }
  return out;
}

export type WeekResult = {
  monday: IsoDate;
  /** Null without a goal or with too few logged days. `eaten` counts a day without a log as an ordinary day. */
  budget: { eaten: number; total: number; kept: boolean } | null;
  training: { type: TrainingType; done: number; goal: number }[];
  habits: number | null;
  /** All of it in a pause. */
  paused: boolean;
};
export type Progress = { week: WeekData | null; goals: TrainingGoals; watch: Watch; manual: readonly Manual[]; habits: Habit[]; completions: Completion[]; who: 'a' | 'b' | null; pauses: readonly Pause[] };

/** The finished weeks, newest first, from the first one with anything in it. Worked out from the goal as it is now: older goals are not stored. */
export function weekResults(p: Progress, weights: readonly Weight[], today: IsoDate): WeekResult[] {
  const all = Array.from({ length: WEEKS }, (_, i) => addDays(mondayOf(today), -7 * (i + 1))).map((monday): WeekResult => {
    const sunday = addDays(monday, 6);
    const on = weekDays(monday).filter((d) => !pauseOn(p.pauses, d));
    const training = trainingWeek(monday, sunday, goalsIn(p.goals, on.length), [], {}, p.watch, p.manual).items;
    return {
      monday, training, paused: on.length === 0, budget: budgetOf(p.week, weights, monday, on.length),
      habits: p.who && habitPercent(p.habits, p.completions, p.who, monday, sunday, p.pauses),
    };
  });
  const first = all.findLastIndex((w) => w.budget !== null || w.training.some((t) => t.done > 0) || (w.habits ?? 0) > 0);
  return all.slice(0, first + 1);
}

function budgetOf(week: WeekData | null, weights: readonly Weight[], monday: IsoDate, days: number): WeekResult['budget'] {
  if (!week || days === 0) return null;
  // The weight as it was then: the mean of that week, else the newest before it, else the one used now.
  const sunday = addDays(monday, 6);
  const known = weights.filter((w) => w.date <= sunday).sort((a, b) => a.date.localeCompare(b.date));
  const inside = known.filter((w) => w.date >= monday);
  const weightKg = inside.length > 0 ? inside.reduce((s, w) => s + w.kg, 0) / inside.length : known.at(-1)?.kg ?? week.weightKg;
  const plan = weekFor({ ...week, weightKg }, monday, addDays(monday, 7));
  const logged = plan.days.filter((d) => !d.paused && d.eaten !== null).length;
  if (logged < Math.ceil(days * ENOUGH)) return null;
  const gaining = week.goal.targetKg > week.goal.startKg;
  // Someone who wants to gain keeps the budget by eating enough.
  const eaten = plan.days.reduce((s, d) => s + (d.paused ? 0 : d.eaten ?? plan.total / days), 0);
  return { eaten, total: plan.total, kept: gaining ? eaten >= plan.total * (1 - MARGIN) : eaten <= plan.total * (1 + MARGIN) };
}
