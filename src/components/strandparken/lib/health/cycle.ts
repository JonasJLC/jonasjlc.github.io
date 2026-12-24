// The menstrual cycle moves the body's own normal: after ovulation resting pulse and skin temperature rise and HRV falls,
// without anything being wrong (Alzueta et al. 2022, doi via PMC9005074). So nights are compared with nights from the same half
// of the cycle when the day of the cycle is known. Someone who may not see the cycle never gets a hint of it from here.
import type { History } from './scores.ts';
import { median } from './stats.ts';

export type CycleHalf = 'first' | 'second';
const DEFAULT_LENGTH = 28;
/** Ovulation lies about two weeks before the next period, whatever the length of the cycle. */
const SECOND_HALF_DAYS = 14;

const lengths = new WeakMap<History, number>();

/** The usual length, from the last day counted before each new period; 28 until one has been seen. */
export function cycleLength(h: History): number {
  const known = lengths.get(h);
  if (known !== undefined) return known;
  const found: number[] = [];
  let before: number | null = null;
  for (const date of [...h.keys()].sort()) {
    const day = h.get(date)!.cycle_day ?? null;
    if (day === null) continue;
    if (before !== null && day < before && before >= 21 && before <= 40) found.push(before);
    before = day;
  }
  const length = found.length > 0 ? Math.round(median(found)) : DEFAULT_LENGTH;
  lengths.set(h, length);
  return length;
}

/** Which half `date` lies in. Null without a cycle day, or when the last logged period is too long ago to say. */
export function cycleHalf(h: History, date: string): CycleHalf | null {
  const day = h.get(date)?.cycle_day;
  if (day == null || day < 1) return null;
  const length = cycleLength(h);
  if (day > length + 7) return null;
  return day > length - SECOND_HALF_DAYS ? 'second' : 'first';
}
