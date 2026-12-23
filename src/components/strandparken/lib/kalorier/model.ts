import type { Tables } from '../../../../lib/supabase/database.types.ts';
import { addDays } from '../madplan/dates.ts';

export type GoalRow = Tables<'sp_calorie_goals'>;

export type Sex = 'female' | 'male';
export const activityLevels = [
  { value: 'sedentary', label: 'Stillesiddende', factor: 1.2 },
  { value: 'light', label: 'Let aktiv (1-3 træninger om ugen)', factor: 1.375 },
  { value: 'moderate', label: 'Moderat aktiv (3-5 træninger om ugen)', factor: 1.55 },
  { value: 'high', label: 'Meget aktiv (6-7 træninger om ugen)', factor: 1.725 },
] as const;
export type Activity = (typeof activityLevels)[number]['value'];

/** What one person tells the app. `loseKg` is negative for a weight gain and 0 for keeping the weight. */
export type GoalInput = { sex: Sex; age: number; heightCm: number; weightKg: number; activity: Activity; loseKg: number; targetDate: string };

export type Macros = { protein: number; carbs: number; fat: number };
export type Targets = {
  /** Daily kcal to eat to reach the goal in time (after the safety floor). */
  kcal: number;
  macros: Macros;
  /** Kcal burned per day without a goal. */
  maintenance: number;
  /** True when the floor stopped the pace the goal asks for. */
  limited: boolean;
  /** The kg that the daily kcal reaches by the date. Equals `loseKg` unless `limited`. */
  achievableKg: number;
  days: number;
  /** Dinner's share of the day, for the meal plan. */
  dinner: { kcal: number; macros: Macros };
};

export const KCAL_PER_KG = 7700;
export const DINNER_SHARE = 0.35;
const floorKcal = (sex: Sex) => (sex === 'female' ? 1200 : 1500);

export const bmr = (i: Pick<GoalInput, 'sex' | 'age' | 'heightCm' | 'weightKg'>) =>
  10 * i.weightKg + 6.25 * i.heightCm - 5 * i.age + (i.sex === 'male' ? 5 : -161);

export function daysBetween(from: string, to: string): number {
  const ms = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  return Math.round((ms(to) - ms(from)) / 86_400_000);
}

export function macrosFor(kcal: number, weightKg: number): Macros {
  const protein = Math.round(1.8 * weightKg);
  const fat = Math.round((kcal * 0.25) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { protein, carbs, fat };
}

export type Check = { ok: true } | { ok: false; error: string };

export function validate(i: GoalInput, today: string): Check {
  if (!(i.age >= 15 && i.age <= 99)) return { ok: false, error: 'Alder skal være mellem 15 og 99 år.' };
  if (!(i.heightCm >= 120 && i.heightCm <= 230)) return { ok: false, error: 'Højde skal være mellem 120 og 230 cm.' };
  if (!(i.weightKg >= 35 && i.weightKg <= 300)) return { ok: false, error: 'Vægt skal være mellem 35 og 300 kg.' };
  if (!(Math.abs(i.loseKg) <= 50)) return { ok: false, error: 'Målet kan højst være 50 kg.' };
  if (i.loseKg !== 0 && !(daysBetween(today, i.targetDate) >= 7)) return { ok: false, error: 'Slutdatoen skal være mindst en uge ude i fremtiden.' };
  return { ok: true };
}

/** Daily kcal and macros for the goal. Needs `validate` to pass first. With no kg to change the goal is the weight kept. */
export function calculate(i: GoalInput, today: string): Targets {
  const maintenance = Math.round(bmr(i) * (activityLevels.find((a) => a.value === i.activity)?.factor ?? 1.2));
  const days = i.loseKg === 0 ? 0 : Math.max(1, daysBetween(today, i.targetDate));
  const wanted = days === 0 ? maintenance : Math.round(maintenance - (i.loseKg * KCAL_PER_KG) / days);
  // The floor keeps a loss safe; for a gain it never bites. A capped pace reaches less than the goal.
  const kcal = Math.max(wanted, Math.min(maintenance, floorKcal(i.sex)));
  const limited = kcal !== wanted;
  const achievableKg = days === 0 ? 0 : Math.round(((maintenance - kcal) * days) / KCAL_PER_KG * 10) / 10;
  const macros = macrosFor(kcal, i.weightKg);
  const dinnerKcal = Math.round(kcal * DINNER_SHARE);
  const share = (n: number) => Math.round(n * DINNER_SHARE);
  return { kcal, macros, maintenance, limited, achievableKg, days, dinner: { kcal: dinnerKcal, macros: { protein: share(macros.protein), carbs: share(macros.carbs), fat: share(macros.fat) } } };
}

export const toInput = (row: GoalRow): GoalInput => ({
  sex: row.sex === 'male' ? 'male' : 'female', age: row.age, heightCm: Number(row.height_cm), weightKg: Number(row.weight_kg),
  activity: activityLevels.find((a) => a.value === row.activity)?.value ?? 'light', loseKg: Number(row.lose_kg), targetDate: row.target_date,
});

/** "Kylling og ris · 650 kcal · P45 K70 F18": the text a planned dinner carries into Madplan (at most 120 characters). */
export function dinnerText(title: string, kcal: number, m: Macros): string {
  const tail = ` · ${Math.round(kcal)} kcal · P${Math.round(m.protein)} K${Math.round(m.carbs)} F${Math.round(m.fat)}`;
  const clean = title.trim().replace(/\s+/g, ' ');
  return clean.slice(0, 120 - tail.length).trimEnd() + tail;
}

/** Seven days from `today`: the days a generated plan covers. */
export const planDates = (today: string): string[] => Array.from({ length: 7 }, (_, i) => addDays(today, i));

export function kalorierErrorMessage(code: string | undefined): string {
  switch (code) {
    case 'rate_limited': return 'I har brugt dagens AI-kald. Prøv igen i morgen.';
    case 'budget_exceeded': return 'Månedens AI-budget er brugt.';
    case 'unauthorized': case 'forbidden': return 'Log ind igen og prøv igen.';
    case 'not_configured': return 'Madplanen med makroer er ikke sat op endnu.';
    default: return 'Det lykkedes ikke lige nu. Prøv igen.';
  }
}
