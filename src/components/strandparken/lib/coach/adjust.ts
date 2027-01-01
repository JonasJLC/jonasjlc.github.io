// The weekly adjustment (ADR-18), without network: does the weight move as the food log says it should? If not, and the
// difference is large over weeks, the estimate of what the person burns is moved a little. Never the minimum.
import { currentWeight, expectedActive, targetsFor, type Weight } from '../budget/model.ts';
import { dayTotals, type WeekData } from '../food/model.ts';
import { addDays, mondayOf, type IsoDate } from '../madplan/dates.ts';
import { justBack, pauseOn } from '../pause/model.ts';
import { KCAL_PER_KG } from '../kalorier/model.ts';

export const rules = {
  /** Kg a week between what happened and what was expected before anything is changed. Water alone moves a 7-day mean by 0.2 to 0.3. */
  minGapKg: 0.25,
  /** Weigh-ins needed in each of the two weeks that are compared. */
  minWeighIns: 3,
  /** Logged days needed of the 14 between them. */
  minLogged: 10,
  /** Most kcal a day in one step, and in all. */
  maxStep: 100, maxTotal: 400,
  /** Weeks between two steps, so the same weeks are not counted twice. */
  restDays: 14,
};

export type Adjustment = { /** Change in kcal a day. */ step: number; /** All changes together. */ total: number };

/**
 * Looks at the three weeks before this week's Monday: the mean weight of the last of them against the first, and what was
 * eaten and burned on the 14 days from the middle of one to the middle of the other. Null: nothing to change, or too
 * little to go by. Weigh-ins and meals in a pause are left out (ADR-19), and nothing is changed in one or on the day after.
 */
export function weeklyAdjustment(w: WeekData, weights: readonly Weight[], today: IsoDate): Adjustment | null {
  const monday = mondayOf(today);
  const before = w.goal.adjustKcal ?? 0;
  const pauses = w.pauses ?? [];
  if (pauseOn(pauses, today) || justBack(pauses, today)) return null;
  if (w.goal.adjustedOn && w.goal.adjustedOn > addDays(monday, -rules.restDays)) return null;

  const mean = (from: IsoDate) => {
    const inside = weights.filter((x) => x.date >= from && x.date < addDays(from, 7) && !pauseOn(pauses, x.date));
    return inside.length < rules.minWeighIns ? null : inside.reduce((s, x) => s + x.kg, 0) / inside.length;
  };
  const first = mean(addDays(monday, -21));
  const last = mean(addDays(monday, -7));
  if (first === null || last === null) return null;

  const days = Array.from({ length: 14 }, (_, i) => addDays(monday, i - 18)).filter((d) => !pauseOn(pauses, d));
  const eaten = days.flatMap((d) => dayTotals(w.meals, w.person, d)?.kcal ?? []);
  if (eaten.length < rules.minLogged) return null;
  const kg = (first + last) / 2;
  const t = targetsFor(w.profile, w.goal, kg, today);
  const usual = expectedActive(w.profile, kg, today);
  const extra = days.reduce((s, d) => s + (w.active[d] === undefined ? 0 : w.active[d]! - usual), 0) / days.length;
  const burned = t.maintenance + (extra * w.profile.activePct) / 100;
  const balance = eaten.reduce((s, k) => s + k, 0) / eaten.length - burned;
  const expected = (balance * 7) / KCAL_PER_KG;
  const gap = (last - first) / 2 - expected;
  if (Math.abs(gap) < rules.minGapKg) return null;

  // Half of the difference: the weight is a rough measure, and the next step can take the rest.
  const wanted = Math.round((-gap * KCAL_PER_KG) / 7 / 2 / 10) * 10;
  const capped = Math.max(-rules.maxStep, Math.min(rules.maxStep, wanted));
  const total = Math.max(-rules.maxTotal, Math.min(rules.maxTotal, before + capped));
  const step = total - before;
  const now = currentWeight(weights, w.goal, today);
  const budget = (adjustKcal: number) => targetsFor(w.profile, { ...w.goal, adjustKcal }, now, today).day;
  // At the minimum a lower estimate changes nothing, so there is nothing to tell either.
  return step === 0 || budget(total) === budget(before) ? null : { step, total };
}
