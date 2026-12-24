// The richer half of a health day: everything beyond the score, activity and steps columns. It is stored as one JSON object
// in `sp_health_daily.detail` with one key per sharing switch, so `sp_health_for` can drop a whole group the owner has not
// shared without knowing its fields. Units: minutes, metres, kcal, bpm, ms (HRV), percent, °C. Times are local wall clock
// (`YYYY-MM-DDTHH:MM`). A missing field is left out; it is never 0.

export type DetailGroup = 'sleep_detail' | 'recovery' | 'stress' | 'training';

export interface SleepDetail {
  asleep?: number;
  deep?: number;
  light?: number;
  rem?: number;
  awake?: number;
  nap?: number;
  latency?: number;
  efficiency?: number;
  start?: string;
  end?: string;
  /** The provider's own sleep need for this night (Garmin). */
  need?: number;
  /** One digit per 5 minutes: 1 deep, 2 light, 3 REM, 4 awake (Oura). */
  hypno?: string;
}

export interface RecoveryDetail {
  hrv?: number;
  /** The provider's normal range for HRV (Garmin). */
  hrv_low?: number;
  hrv_high?: number;
  rhr?: number;
  resp?: number;
  spo2?: number;
  /** Deviation from the person's normal skin temperature (Oura). */
  temp?: number;
  /** Oura's own readiness score. */
  readiness?: number;
  /** Body Battery on waking (Garmin). */
  battery_wake?: number;
}

export interface StressDetail {
  avg?: number;
  high?: number;
  rest?: number;
  battery?: number;
  battery_high?: number;
  battery_low?: number;
  charged?: number;
  drained?: number;
  /** Body Battery through the day: [minute of day, level]. */
  curve?: [number, number][];
  /** Oura's resilience level. */
  resilience?: string;
}

export interface Workout {
  type: string;
  start?: string;
  min?: number;
  kcal?: number;
  distance?: number;
  hr?: number;
  hr_max?: number;
  /** Garmin's training load for the activity. */
  load?: number;
}

export interface TrainingDetail {
  moderate?: number;
  vigorous?: number;
  active_kcal?: number;
  total_kcal?: number;
  floors?: number;
  vo2max?: number;
  fitness_age?: number;
  workouts?: Workout[];
}

export interface Detail {
  sleep_detail?: SleepDetail;
  recovery?: RecoveryDetail;
  stress?: StressDetail;
  training?: TrainingDetail;
}

type Loose = Record<string, unknown>;

/** A finite number inside [min, max], rounded to `digits`; undefined otherwise, so the field is left out. */
export function within(v: unknown, min: number, max: number, digits = 0): number | undefined {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) return undefined;
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

/** Seconds → whole minutes, at most a day. */
export const minutes = (v: unknown): number | undefined => (typeof v === 'number' ? within(v / 60, 0, 1440) : undefined);

/**
 * Local wall clock as `YYYY-MM-DDTHH:MM`. Garmin sends "local" times either as text or as epoch milliseconds that already
 * carry the offset; Oura sends ISO text with an offset. In every case the clock reading is what is written first.
 */
export function wallClock(v: unknown): string | undefined {
  if (typeof v === 'number' && Number.isFinite(v) && v > 1e11 && v < 1e13) return new Date(v).toISOString().slice(0, 16);
  if (typeof v !== 'string') return undefined;
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(v);
  return m ? `${m[1]}T${m[2]}` : undefined;
}

/** A provider's key such as `trail_running` or `strengthTraining`: short, plain, never free text the person wrote. */
export function typeKey(v: unknown): string {
  if (typeof v !== 'string') return 'other';
  const k = v.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  return k.slice(0, 40) || 'other';
}

/** Drops undefined fields; undefined when nothing is left. */
export function compact<T extends object>(o: T): T | undefined {
  const entries = Object.entries(o as Loose).filter(([, v]) => v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0));
  return entries.length ? (Object.fromEntries(entries) as T) : undefined;
}
