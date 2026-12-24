// The richer half of a health day, as health-sync stores it in `sp_health_daily.detail` (the same shape as
// supabase/functions/_shared/health/detail.ts; keep them in step). One group per sharing switch. Minutes, metres, kcal, bpm,
// ms, percent and °C; clock times are local `YYYY-MM-DDTHH:MM`. A missing field means no data.

export type DetailGroup = 'sleep_detail' | 'recovery' | 'stress' | 'training';
export const DETAIL_GROUPS: readonly DetailGroup[] = ['sleep_detail', 'recovery', 'stress', 'training'];

export interface SleepDetail {
  asleep?: number; deep?: number; light?: number; rem?: number; awake?: number; nap?: number;
  latency?: number; efficiency?: number; start?: string; end?: string; need?: number; hypno?: string;
}
export interface RecoveryDetail {
  hrv?: number; hrv_low?: number; hrv_high?: number; rhr?: number; resp?: number; spo2?: number; temp?: number;
  readiness?: number; battery_wake?: number;
}
export interface StressDetail {
  avg?: number; high?: number; rest?: number; battery?: number; battery_high?: number; battery_low?: number;
  charged?: number; drained?: number; curve?: [number, number][]; resilience?: string;
}
export interface Workout {
  type: string; start?: string; min?: number; kcal?: number; distance?: number; hr?: number; hr_max?: number; load?: number;
}
export interface TrainingDetail {
  moderate?: number; vigorous?: number; active_kcal?: number; total_kcal?: number; floors?: number;
  vo2max?: number; fitness_age?: number; workouts?: Workout[];
}
export interface Detail {
  sleep_detail?: SleepDetail; recovery?: RecoveryDetail; stress?: StressDetail; training?: TrainingDetail;
}

/** The stored JSON as `Detail`. health-sync has already checked every value; here only the outer shape is. */
export function readDetail(json: unknown): Detail {
  if (typeof json !== 'object' || json === null || Array.isArray(json)) return {};
  const out: Detail = {};
  for (const g of DETAIL_GROUPS) {
    const v = (json as Record<string, unknown>)[g];
    if (typeof v === 'object' && v !== null && !Array.isArray(v)) Object.assign(out, { [g]: v });
  }
  return out;
}
