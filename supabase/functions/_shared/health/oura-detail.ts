// Oura's richer data mapped to `Detail` (detail.ts). `sleep` and `daily_readiness` come with the `daily` scope; `workout`,
// `daily_spo2`, `daily_stress`, `daily_resilience`, `vO2_max` and `daily_cardiovascular_age` need their own scopes, and are
// simply empty until the person has granted them. Durations are seconds.
import { compact, minutes, typeKey, wallClock, within, type Detail, type Workout } from './detail.ts';

type Num = unknown;
export type OuraNight = {
  day?: unknown; type?: unknown;
  total_sleep_duration?: Num; deep_sleep_duration?: Num; light_sleep_duration?: Num; rem_sleep_duration?: Num; awake_time?: Num;
  latency?: Num; efficiency?: Num; bedtime_start?: unknown; bedtime_end?: unknown;
  average_hrv?: Num; lowest_heart_rate?: Num; average_breath?: Num; sleep_phase_5_min?: unknown;
};
export type OuraReadiness = { day?: unknown; score?: Num; temperature_deviation?: Num };
export type OuraActivityDetail = { day?: unknown; medium_activity_time?: Num; high_activity_time?: Num; active_calories?: Num; total_calories?: Num };
export type OuraWorkout = { day?: unknown; activity?: unknown; start_datetime?: unknown; end_datetime?: unknown; calories?: Num; distance?: Num };

export interface OuraExtras {
  nights: OuraNight[];
  readiness: OuraReadiness[];
  workouts: OuraWorkout[];
  spo2: { day?: unknown; spo2_percentage?: { average?: Num } | null }[];
  stress: { day?: unknown; stress_high?: Num; recovery_high?: Num }[];
  resilience: { day?: unknown; level?: unknown }[];
  vo2: { day?: unknown; vo2_max?: Num }[];
  cardio: { day?: unknown; vascular_age?: Num }[];
}

export const NO_EXTRAS: OuraExtras = { nights: [], readiness: [], workouts: [], spo2: [], stress: [], resilience: [], vo2: [], cardio: [] };

const index = <T extends { day?: unknown }>(rows: readonly T[]): Map<string, T> => {
  const m = new Map<string, T>();
  for (const r of rows) if (typeof r?.day === 'string') m.set(r.day, r);
  return m;
};

/** The night itself: Oura's `long_sleep`, the longest if there are two. Everything shorter counts as nap time. */
function nightsByDay(rows: readonly OuraNight[]): Map<string, { night?: OuraNight; nap: number }> {
  const out = new Map<string, { night?: OuraNight; nap: number }>();
  const asleep = (n: OuraNight | undefined) => minutes(n?.total_sleep_duration) ?? 0;
  for (const n of rows) {
    if (typeof n?.day !== 'string') continue;
    const e = out.get(n.day) ?? { nap: 0 };
    if (n.type === 'long_sleep') {
      if (!e.night) e.night = n;
      else if (asleep(n) > asleep(e.night)) { e.nap += asleep(e.night); e.night = n; } else e.nap += asleep(n);
    } else if (n.type === 'late_nap' || n.type === 'sleep') e.nap += asleep(n);
    out.set(n.day, e);
  }
  return out;
}

const LEVELS = ['limited', 'adequate', 'solid', 'strong', 'exceptional'];

function workout(w: OuraWorkout): Workout | undefined {
  const from = Date.parse(String(w.start_datetime));
  const to = Date.parse(String(w.end_datetime));
  return compact({
    type: typeKey(w.activity),
    start: wallClock(w.start_datetime),
    min: to > from ? minutes((to - from) / 1000) : undefined,
    kcal: within(w.calories, 1, 20_000),
    distance: within(w.distance, 1, 1_000_000),
  }) as Workout | undefined;
}

export function ouraDetails(activity: readonly OuraActivityDetail[], x: OuraExtras): Map<string, Detail> {
  const nights = nightsByDay(x.nights);
  const act = index(activity);
  const ready = index(x.readiness);
  const spo2 = index(x.spo2);
  const stress = index(x.stress);
  const resilience = index(x.resilience);
  const vo2 = index(x.vo2);
  const cardio = index(x.cardio);
  const workouts = new Map<string, Workout[]>();
  for (const w of x.workouts) {
    const mapped = w ? workout(w) : undefined;
    if (mapped && typeof w.day === 'string') workouts.set(w.day, [...(workouts.get(w.day) ?? []), mapped]);
  }

  const out = new Map<string, Detail>();
  const dates = [nights, act, ready, spo2, stress, resilience, vo2, cardio, workouts].flatMap((m) => [...m.keys()]);
  for (const date of new Set(dates)) {
    const { night: n, nap } = nights.get(date) ?? { nap: 0 };
    const a = act.get(date);
    const s = stress.get(date);
    const level = resilience.get(date)?.level;
    const phases = n?.sleep_phase_5_min;
    const detail = compact<Detail>({
      sleep_detail: compact({
        asleep: minutes(n?.total_sleep_duration) || undefined,
        deep: minutes(n?.deep_sleep_duration),
        light: minutes(n?.light_sleep_duration),
        rem: minutes(n?.rem_sleep_duration),
        awake: minutes(n?.awake_time),
        nap: nap || undefined,
        latency: minutes(n?.latency),
        efficiency: within(n?.efficiency, 1, 100),
        start: wallClock(n?.bedtime_start),
        end: wallClock(n?.bedtime_end),
        hypno: typeof phases === 'string' && /^[1-4]{6,240}$/.test(phases) ? phases : undefined,
      }),
      recovery: compact({
        hrv: within(n?.average_hrv, 1, 300),
        rhr: within(n?.lowest_heart_rate, 25, 150),
        resp: within(n?.average_breath, 5, 40, 1),
        temp: within(ready.get(date)?.temperature_deviation, -5, 5, 2),
        readiness: within(ready.get(date)?.score, 1, 100),
        spo2: within(spo2.get(date)?.spo2_percentage?.average, 60, 100, 1),
      }),
      stress: compact({
        high: minutes(s?.stress_high),
        rest: minutes(s?.recovery_high),
        resilience: typeof level === 'string' && LEVELS.includes(level) ? level : undefined,
      }),
      training: compact({
        moderate: minutes(a?.medium_activity_time),
        vigorous: minutes(a?.high_activity_time),
        active_kcal: within(a?.active_calories, 0, 20_000),
        total_kcal: within(a?.total_calories, 0, 30_000),
        vo2max: within(vo2.get(date)?.vo2_max, 10, 100, 1),
        fitness_age: within(cardio.get(date)?.vascular_age, 10, 110),
        workouts: workouts.get(date),
      }),
    });
    if (detail) out.set(date, detail);
  }
  return out;
}
