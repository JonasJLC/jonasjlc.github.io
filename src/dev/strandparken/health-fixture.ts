// Made-up health days for the development pages and the tests: 120 days with a plausible weekly rhythm, a hard week, a bad night
// and an evening habit that really does help. Nobody's real numbers.
import type { DayView } from '../../components/strandparken/lib/health/model.ts';
import { shiftDate } from '../../components/strandparken/lib/health/scores.ts';

/** Small repeatable random numbers (mulberry32), so screenshots and tests never change. */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clock = (date: string, minutes: number) => {
  const day = minutes < 0 ? shiftDate(date, -1) : date;
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${day}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;
};

/** A night in 5-minute steps the way Oura writes it (1 deep, 2 light, 3 REM, 4 awake): deep sleep early, REM late. */
function hypnogram(deep: number, light: number, rem: number, awake: number): string {
  const left: Record<string, number> = { 1: Math.round(deep / 5), 2: Math.round(light / 5), 3: Math.round(rem / 5), 4: Math.max(1, Math.round(awake / 5) - 2) };
  const cycles = 5;
  let out = '44';
  for (let c = 0; c < cycles; c++) {
    const rest = cycles - c;
    const take = (k: string, share: number) => { const n = c === cycles - 1 ? left[k] : Math.min(left[k], Math.round(left[k] * share)); left[k] -= n; return k.repeat(n); };
    out += take('2', 0.5 / rest) + take('1', 1.6 / rest) + take('2', 0.7 / rest) + take('3', c === 0 ? 0.08 : 1.1 / rest) + take('4', 1 / rest);
  }
  return out;
}

export interface Fixture {
  days: DayView[];
  /** Dates the made-up evening habit was done. */
  habit: Set<string>;
}

export function healthFixture(today: string, count = 120, source: 'garmin' | 'oura' = 'garmin'): Fixture {
  const r = random(source === 'garmin' ? 7 : 11);
  const spread = (n: number) => (r() + r() + r() - 1.5) * n;
  const habit = new Set<string>();
  const days: DayView[] = [];
  let tired = 0;
  let relaxed = false;
  for (let i = count - 1; i >= 0; i--) {
    const date = shiftDate(today, -i);
    const dow = new Date(`${date}T12:00:00Z`).getUTCDay();
    const weekend = dow === 0 || dow === 6;
    const late = dow === 6 || dow === 0 ? 55 : 0;
    const bed = -55 + late + spread(35) - (relaxed ? 25 : 0);
    const asleep = Math.round(425 + spread(50) + (weekend ? 35 : 0) + (relaxed ? 18 : 0) - (i === 9 ? 130 : 0));
    const awake = Math.round(22 + Math.abs(spread(18)));
    const deep = Math.round(asleep * (0.18 + spread(0.03)));
    const rem = Math.round(asleep * (0.22 + spread(0.03)));
    const cycle = source === 'oura' ? ((count - i + 4) % 28) + 1 : null;
    const second = cycle !== null && cycle > 14;
    const push = (second ? -6 : 0) - tired * 9 + (relaxed ? 5 : 0) + (asleep - 425) / 12 + spread(5) + (count - i) / 40;
    const hrv = Math.round(56 + push);
    const rhr = Math.round(50 - push / 4 + spread(1.5) - (count - i) / 60 + (second ? 1 : 0));
    const workout = [1, 3, 6].includes(dow) || (i < 6 && dow !== 5 && i > 0);
    const vigorous = workout ? Math.round(22 + r() * 26) : Math.round(r() * 3);
    const moderate = Math.round(12 + r() * 20 + (workout ? 12 : 0));
    const steps = Math.round((i === 0 ? 4200 : 7600) + spread(2600) + (workout ? 3200 : 0));
    const sleepScore = Math.max(30, Math.min(97, Math.round(76 + (asleep - 425) / 5 + (relaxed ? 5 : 0) + spread(6))));
    const wakeAt = bed + asleep + awake + 8;
    const start = 82 + Math.round(spread(10));
    const curve: [number, number][] = [];
    for (let m = 0; m < 1440 && (i > 0 || m <= 10 * 60 + 40); m += 45) {
      const level = m < wakeAt ? 28 + (start - 28) * (m / wakeAt) : start - ((m - wakeAt) / 15) * (workout && m > 1020 && m < 1080 ? 2.6 : 0.95);
      curve.push([m, Math.max(5, Math.round(level + spread(3)))]);
    }
    days.push({
      date, sleep_score: sleepScore, steps, cycle_day: cycle, sources: { sleep_score: source, steps: source, activity: source },
      activity: { progress: Math.round((steps / 9000) * 100) / 100, goal: 9000, unit: 'steps' },
      detail: {
        sleep_detail: {
          asleep, deep, rem, light: asleep - deep - rem, awake, start: clock(date, bed), end: clock(date, wakeAt),
          ...(source === 'garmin' ? { need: 470 } : { latency: 9, efficiency: 91, hypno: hypnogram(deep, asleep - deep - rem, rem, awake) }),
        },
        recovery: {
          hrv, rhr, resp: Math.round((14.2 + spread(0.5) + (i === 9 ? 1.4 : 0)) * 10) / 10, spo2: Math.round(95.5 + spread(1)),
          ...(source === 'garmin' ? { battery_wake: start } : { temp: Math.round((spread(0.3) + (second ? 0.3 : -0.1)) * 10) / 10, readiness: 79 }),
        },
        stress: source === 'garmin'
          ? { avg: Math.round(31 + spread(8)), high: Math.round(48 + spread(30)), rest: Math.round(210 + spread(60)), battery: curve.at(-1)![1], battery_high: start, battery_low: 22, charged: 58, drained: 61, curve: i < 8 ? curve : undefined }
          : { high: Math.round(95 + spread(50)), rest: Math.round(80 + spread(30)), resilience: 'solid' },
        training: {
          moderate, vigorous, active_kcal: Math.round(380 + vigorous * 11 + moderate * 4), total_kcal: 2500 + vigorous * 11, floors: Math.round(8 + r() * 8),
          vo2max: Math.round((49.5 + (count - i) / 80) * 10) / 10, ...(source === 'oura' ? { fitness_age: 31 } : {}),
          workouts: workout ? [{ type: dow === 3 ? 'strength_training' : 'running', start: `${date}T17:20`, min: vigorous + 14, kcal: vigorous * 13, hr: 148, hr_max: 174, ...(dow === 3 ? {} : { distance: vigorous * 190 }), load: vigorous * 3 }] : undefined,
        },
      },
    });
    if (!workout) delete days.at(-1)!.detail!.training!.workouts;
    tired = Math.max(0, tired * 0.4 + (workout ? 0.55 : -0.2) + (vigorous > 40 ? 0.4 : 0));
    relaxed = r() < 0.45;
    if (relaxed) habit.add(date);
  }
  return { days, habit };
}
