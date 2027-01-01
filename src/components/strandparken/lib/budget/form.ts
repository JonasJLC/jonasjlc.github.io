import type { Tables } from '../../../../lib/supabase/database.types.ts';
import { activityLevels, type Activity, type Sex } from '../kalorier/model.ts';
import type { IsoDate } from '../madplan/dates.ts';
import { defaults, type Goal, type Profile, type TrainingGoals } from './model.ts';

/** The goal form as typed: text until it is read, so "74," can be on its way to "74,5". */
export type PlanForm = {
  sex: Sex; birthYear: string; height: string; weight: string; activity: Activity;
  target: string; pace: string; training: TrainingGoals;
  minKcal: string; ceilingPct: string; activePct: string;
};

export const emptyForm: PlanForm = {
  sex: 'female', birthYear: '', height: '', weight: '', activity: 'light', target: '', pace: '0,5',
  training: { strength: 2, cardio: 2, mobility: 0 }, minKcal: '', ceilingPct: String(defaults.ceilingPct), activePct: String(defaults.activePct),
};

/** "74,5" or "74.5"; NaN when empty or not a number. */
export const num = (s: string) => (s.trim() === '' ? NaN : Number(s.trim().replace(',', '.')));
const text = (n: number) => String(n).replace('.', ',');
const round1 = (n: number) => Math.round(n * 10) / 10;

export const toForm = (p: Profile, g: Goal, weightKg: number): PlanForm => ({
  sex: p.sex, birthYear: String(p.birthYear), height: text(p.heightCm), weight: text(round1(weightKg)), activity: p.activity,
  target: text(g.targetKg), pace: text(g.paceKg), training: g.training,
  minKcal: p.minKcal === null ? '' : String(p.minKcal), ceilingPct: String(p.ceilingPct), activePct: String(p.activePct),
});

/** True when everything the calculation needs has been typed; until then an error would only be noise. */
export const isFilled = (f: PlanForm) => [f.birthYear, f.height, f.weight, f.target].every((s) => s.trim() !== '');

/**
 * The form as profile and goal. A new target weight starts a new goal from today's weight; changing only the pace or the
 * training keeps the start, so progress is still measured from where the person began.
 */
export function readForm(f: PlanForm, saved: Goal | null, today: IsoDate): { profile: Profile; goal: Goal } {
  const targetKg = round1(num(f.target));
  const same = saved !== null && saved.targetKg === targetKg;
  const startKg = same ? saved.startKg : round1(num(f.weight));
  return {
    profile: {
      sex: f.sex, birthYear: num(f.birthYear), heightCm: round1(num(f.height)), activity: f.activity,
      minKcal: f.minKcal.trim() === '' ? null : Math.round(num(f.minKcal)),
      ceilingPct: Math.round(num(f.ceilingPct)), activePct: Math.round(num(f.activePct)),
    },
    goal: {
      startKg, targetKg, paceKg: startKg === targetKg ? 0 : Math.round(num(f.pace) * 100) / 100,
      startDate: same ? saved.startDate : today, training: f.training,
    },
  };
}

/** The goal from before the budget (kg before a date) as a target weight and a pace, held inside today's limits. */
export function fromOldGoal(r: Tables<'sp_calorie_goals'>, today: IsoDate): { profile: Profile; goal: Goal } {
  const startKg = Number(r.weight_kg);
  const lose = Number(r.lose_kg);
  const weeks = Math.max(1, (Date.parse(r.target_date) - Date.parse(r.updated_at.slice(0, 10))) / (7 * 86_400_000));
  const max = lose > 0 ? defaults.maxLossPace : defaults.maxGainPace;
  return {
    profile: {
      sex: r.sex === 'male' ? 'male' : 'female', birthYear: Number(r.updated_at.slice(0, 4)) - r.age, heightCm: Number(r.height_cm),
      activity: activityLevels.find((a) => a.value === r.activity)?.value ?? 'light',
      minKcal: null, ceilingPct: defaults.ceilingPct, activePct: defaults.activePct,
    },
    goal: {
      startKg, targetKg: Math.round((startKg - lose) * 10) / 10,
      paceKg: Math.min(max, Math.max(0.05, Math.round((Math.abs(lose) / weeks) * 20) / 20)),
      startDate: today, training: { strength: 0, cardio: 0, mobility: 0 },
    },
  };
}
