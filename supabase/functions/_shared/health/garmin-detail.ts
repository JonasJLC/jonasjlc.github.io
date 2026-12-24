// Garmin's richer data mapped to `Detail` (detail.ts). Paths and fields follow the Personal API's OpenAPI schema, as typed in
// the npm package `@micsob/garmin-connect-personal-api` 1.0.0. Every field may be missing or null, so each goes through
// `within`, which leaves out anything out of range. Durations are seconds in the sleep summaries and milliseconds in the
// daily summaries (V2).
import { compact, minutes, typeKey, wallClock, within, type Detail, type Workout } from './detail.ts';

type Num = unknown;
export type GarminSleepDetail = {
  calendarDate?: unknown;
  sleepTimeSeconds?: Num; napTimeSeconds?: Num; deepSleepSeconds?: Num; lightSleepSeconds?: Num; remSleepSeconds?: Num; awakeSleepSeconds?: Num;
  sleepStartTimestampLocal?: unknown; sleepEndTimestampLocal?: unknown;
  averageSpO2Value?: Num; averageRespirationValue?: Num;
  sleepNeed?: { baseline?: Num; actual?: Num } | null;
};
export type GarminSummary = {
  calendarDate?: unknown;
  movement?: { floorsAscended?: { value?: Num } | null } | null;
  calories?: { burnedActive?: Num; burnedTotal?: Num } | null;
  heartRate?: { restingValue?: Num } | null;
  intensityMinutes?: { moderate?: Num; vigorous?: Num } | null;
  stress?: { avgLevel?: Num; restDurationInMillis?: Num; highStressDurationInMillis?: Num; mediumStressDurationInMillis?: Num } | null;
  bodyBattery?: { minValue?: Num; maxValue?: Num; chargedValue?: Num; drainedValue?: Num; latestValue?: Num } | null;
};
export type GarminHrv = { calendarDate?: unknown; lastNightAvg?: Num; baseline?: { balancedLow?: Num; balancedUpper?: Num } | null };
export type GarminBattery = {
  date?: unknown;
  startTimestampGMT?: unknown;
  startTimestampLocal?: unknown;
  bodyBatteryValuesArray?: unknown;
  bodyBatteryValueDescriptorDTOList?: { bodyBatteryValueDescriptorIndex?: Num; bodyBatteryValueDescriptorKey?: unknown }[] | null;
};
export type GarminVo2 = { generic?: { calendarDate?: unknown; vo2MaxPreciseValue?: Num; vo2MaxValue?: Num } | null };
export type GarminActivity = {
  startTimeLocal?: unknown; activityType?: { typeKey?: unknown } | null; duration?: Num; calories?: Num; distance?: Num;
  averageHR?: Num; maxHR?: Num; activityTrainingLoad?: Num;
};

export interface GarminExtras {
  summaries: GarminSummary[];
  hrv: GarminHrv[];
  battery: GarminBattery[];
  vo2: GarminVo2[];
  activities: GarminActivity[];
}

export const NO_EXTRAS: GarminExtras = { summaries: [], hrv: [], battery: [], vo2: [], activities: [] };

const millis = (v: unknown) => (typeof v === 'number' ? minutes(v / 1000) : undefined);
const byDate = <T>(rows: readonly T[], date: (r: T) => unknown): Map<string, T> => {
  const m = new Map<string, T>();
  for (const r of rows) {
    const d = r ? date(r) : null;
    if (typeof d === 'string') m.set(d.slice(0, 10), r);
  }
  return m;
};
/** Epoch milliseconds from a number or from ISO text without an offset, read as UTC. */
const epoch = (v: unknown): number | null => {
  if (typeof v === 'number') return v;
  const clock = wallClock(v);
  return clock ? Date.parse(`${clock}:00Z`) : null;
};

/** Body Battery through the day as [minute of day, level]. The descriptor list says which column is which. */
export function batteryCurve(b: GarminBattery | undefined, date: string): [number, number][] {
  if (!b || !Array.isArray(b.bodyBatteryValuesArray)) return [];
  const column = (re: RegExp) => b.bodyBatteryValueDescriptorDTOList?.find((d) => re.test(String(d?.bodyBatteryValueDescriptorKey ?? '')))?.bodyBatteryValueDescriptorIndex;
  const at = column(/time/i);
  const level = column(/level/i);
  if (typeof at !== 'number' || typeof level !== 'number') return [];
  const gmt = epoch(b.startTimestampGMT);
  const local = epoch(b.startTimestampLocal);
  const offset = gmt !== null && local !== null ? local - gmt : 0;
  const midnight = Date.parse(`${date}T00:00:00Z`);
  const out: [number, number][] = [];
  for (const row of b.bodyBatteryValuesArray as unknown[]) {
    if (!Array.isArray(row)) continue;
    const t = epoch(row[at]);
    const v = within(row[level], 0, 100);
    if (t === null || v === undefined) continue;
    const minute = Math.round((t + offset - midnight) / 60_000);
    if (minute >= 0 && minute < 1440) out.push([minute, v]);
  }
  return out.sort((x, y) => x[0] - y[0]);
}

const minuteOf = (clock: string | undefined, date: string) =>
  clock && clock.startsWith(date) ? Number(clock.slice(11, 13)) * 60 + Number(clock.slice(14, 16)) : null;

/** The level on waking: the reading nearest the end of the sleep, within an hour. */
function levelAtWake(curve: [number, number][], end: string | undefined, date: string): number | undefined {
  const m = minuteOf(end, date);
  if (m === null) return undefined;
  const near = curve.filter(([t]) => Math.abs(t - m) <= 60).sort((a, b) => Math.abs(a[0] - m) - Math.abs(b[0] - m))[0];
  return near?.[1];
}

/** Sleep need arrives in minutes; anything outside 3 to 14 hours is not a need. */
const need = (s: GarminSleepDetail | undefined) => within(s?.sleepNeed?.actual, 180, 840) ?? within(s?.sleepNeed?.baseline, 180, 840);

export function garminWorkout(a: GarminActivity): Workout | undefined {
  return compact({
    type: typeKey(a.activityType?.typeKey),
    start: wallClock(a.startTimeLocal),
    min: minutes(a.duration),
    kcal: within(a.calories, 1, 20_000),
    distance: within(a.distance, 1, 1_000_000),
    hr: within(a.averageHR, 30, 250),
    hr_max: within(a.maxHR, 30, 250),
    load: within(a.activityTrainingLoad, 0, 2000),
  }) as Workout | undefined;
}

/** One `Detail` per date that has any. `curveFrom` limits the Body Battery curve to recent days, which is all the app draws. */
export function garminDetails(sleeps: readonly GarminSleepDetail[], x: GarminExtras, curveFrom: string): Map<string, Detail> {
  const sleep = byDate(sleeps, (r) => r.calendarDate);
  const summary = byDate(x.summaries, (r) => r.calendarDate);
  const hrv = byDate(x.hrv, (r) => r.calendarDate);
  const battery = byDate(x.battery, (r) => r.date);
  const vo2 = byDate(x.vo2, (r) => r.generic?.calendarDate);
  const workouts = new Map<string, Workout[]>();
  for (const a of x.activities) {
    const w = a ? garminWorkout(a) : undefined;
    if (!w?.start) continue;
    const d = w.start.slice(0, 10);
    workouts.set(d, [...(workouts.get(d) ?? []), w]);
  }

  const out = new Map<string, Detail>();
  for (const date of new Set([...sleep.keys(), ...summary.keys(), ...hrv.keys(), ...battery.keys(), ...vo2.keys(), ...workouts.keys()])) {
    const s = sleep.get(date);
    const d = summary.get(date);
    const h = hrv.get(date);
    const v = vo2.get(date)?.generic;
    // A night the device was not worn comes as zero seconds: no sleep fields at all.
    const slept = (minutes(s?.sleepTimeSeconds) ?? 0) > 0;
    const end = slept ? wallClock(s?.sleepEndTimestampLocal) : undefined;
    const curve = batteryCurve(battery.get(date), date);
    const detail = compact<Detail>({
      sleep_detail: slept ? compact({
        asleep: minutes(s?.sleepTimeSeconds),
        deep: minutes(s?.deepSleepSeconds),
        light: minutes(s?.lightSleepSeconds),
        rem: minutes(s?.remSleepSeconds),
        awake: minutes(s?.awakeSleepSeconds),
        nap: minutes(s?.napTimeSeconds) || undefined,
        start: wallClock(s?.sleepStartTimestampLocal),
        end,
        need: need(s),
      }) : undefined,
      recovery: compact({
        hrv: within(h?.lastNightAvg, 1, 300),
        hrv_low: within(h?.baseline?.balancedLow, 1, 300),
        hrv_high: within(h?.baseline?.balancedUpper, 1, 300),
        rhr: within(d?.heartRate?.restingValue, 25, 150),
        resp: slept ? within(s?.averageRespirationValue, 5, 40, 1) : undefined,
        spo2: slept ? within(s?.averageSpO2Value, 60, 100, 1) : undefined,
        battery_wake: levelAtWake(curve, end, date),
      }),
      stress: compact({
        avg: within(d?.stress?.avgLevel, 1, 100),
        high: millis(d?.stress?.highStressDurationInMillis),
        rest: millis(d?.stress?.restDurationInMillis),
        battery: within(d?.bodyBattery?.latestValue, 0, 100),
        battery_high: within(d?.bodyBattery?.maxValue, 0, 100),
        battery_low: within(d?.bodyBattery?.minValue, 0, 100),
        charged: within(d?.bodyBattery?.chargedValue, 0, 200),
        drained: within(d?.bodyBattery?.drainedValue, 0, 200),
        curve: date >= curveFrom ? curve : undefined,
      }),
      training: compact({
        moderate: within(d?.intensityMinutes?.moderate, 0, 1440),
        vigorous: within(d?.intensityMinutes?.vigorous, 0, 1440),
        active_kcal: within(d?.calories?.burnedActive, 0, 20_000),
        total_kcal: within(d?.calories?.burnedTotal, 0, 30_000),
        floors: within(d?.movement?.floorsAscended?.value, 0, 2000),
        vo2max: within(v?.vo2MaxPreciseValue ?? v?.vo2MaxValue, 10, 100, 1),
        workouts: workouts.get(date),
      }),
    });
    if (detail) out.set(date, detail);
  }
  return out;
}
