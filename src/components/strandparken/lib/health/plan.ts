// "Resten af dagen": how much is left to today's target, and what would fill it, in the kinds of training this person actually
// does. Fixed rules over the stored days (ADR-10).
import { workoutName } from './insights.ts';
import { lastDays, pointsFor, strain, strainPoints, strainTarget, type History, type Recovery } from './scores.ts';
import { clamp, mean, median } from './stats.ts';

export interface Suggestion {
  type: string;
  label: string;
  minutes: number;
}
export interface MovePlan {
  done: number;
  target: { low: number; high: number };
  /** `rest`: enough for a day like this. `reached`: inside the target. `over`: past it. */
  state: 'open' | 'reached' | 'over' | 'rest';
  options: Suggestion[];
}

/** A brisk walk: a moderate minute, and about 100 steps. */
const WALK = 1.2;
const LOOK_BACK = 90;
/** Days with one workout of a kind needed before its own pace is trusted. */
const MIN_DAYS = 3;

/** Points per minute for each kind of workout, from days with that one workout against days with none. The most frequent first. */
export function paceOf(h: History, date: string): { type: string; perMinute: number }[] {
  const days = lastDays(h, date, LOOK_BACK).filter((d) => d !== undefined);
  const quiet = days.flatMap((d) => { const p = strainPoints(d); return p && !d.detail?.training?.workouts?.length ? [p.points] : []; });
  const base = quiet.length > 0 ? median(quiet) : 0;
  const by = new Map<string, { name: string; pace: number[]; type: string }>();
  for (const d of days) {
    const w = d.detail?.training?.workouts;
    const p = strainPoints(d);
    if (!p || w?.length !== 1 || !w[0].min || w[0].min < 10) continue;
    const name = workoutName(w[0].type);
    const entry = by.get(name) ?? { name, pace: [], type: w[0].type };
    entry.pace.push((p.points - base) / w[0].min);
    by.set(name, entry);
  }
  return [...by.values()].filter((e) => e.pace.length >= MIN_DAYS).sort((a, b) => b.pace.length - a.pace.length)
    .map((e) => ({ type: e.type, perMinute: clamp(mean(e.pace), 0.5, 3) }));
}

export function movePlan(h: History, date: string, rec: Recovery | null): MovePlan | null {
  const target = strainTarget(h, date, rec);
  const now = strain(h, date);
  if (!rec || !target || !now) return null;
  const done = now.score;
  if (done > target.high) return { done, target, state: 'over', options: [] };
  if (rec.band === 'low' && done >= target.low - 10) return { done, target, state: 'rest', options: [] };
  if (done >= target.low) return { done, target, state: 'reached', options: [] };
  // The rest of the day brings some steps by itself, so the aim is the lower end of the target.
  const missing = pointsFor(rec.band === 'low' ? target.low : (target.low * 2 + target.high) / 3) - now.points;
  const minutes = (perMinute: number) => Math.max(10, Math.round(missing / perMinute / 5) * 5);
  const own = rec.band === 'low' ? [] : paceOf(h, date).filter((p) => workoutName(p.type) !== 'Gåtur').slice(0, 2);
  const options = [
    ...own.map((p) => ({ type: p.type, label: workoutName(p.type), minutes: minutes(p.perMinute) })),
    { type: 'walking', label: 'Gåtur', minutes: minutes(WALK) },
  ].filter((o) => o.minutes <= 120);
  return { done, target, state: 'open', options };
}

