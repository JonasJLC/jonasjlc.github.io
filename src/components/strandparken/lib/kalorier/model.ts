import { addDays } from '../madplan/dates.ts';

export type Sex = 'female' | 'male';
export const activityLevels = [
  { value: 'sedentary', label: 'Stillesiddende', factor: 1.2 },
  { value: 'light', label: 'Let aktiv (1-3 træninger om ugen)', factor: 1.375 },
  { value: 'moderate', label: 'Moderat aktiv (3-5 træninger om ugen)', factor: 1.55 },
  { value: 'high', label: 'Meget aktiv (6-7 træninger om ugen)', factor: 1.725 },
] as const;
export type Activity = (typeof activityLevels)[number]['value'];

export type Macros = { protein: number; carbs: number; fat: number };
export const KCAL_PER_KG = 7700;
export const DINNER_SHARE = 0.35;

/** Mifflin-St Jeor: kcal a day at rest. */
export const bmr = (i: { sex: Sex; age: number; heightCm: number; weightKg: number }) =>
  10 * i.weightKg + 6.25 * i.heightCm - 5 * i.age + (i.sex === 'male' ? 5 : -161);

export function macrosFor(kcal: number, weightKg: number): Macros {
  const protein = Math.round(1.8 * weightKg);
  const fat = Math.round((kcal * 0.25) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { protein, carbs, fat };
}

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
    case 'ai_credit': return 'Der er ikke flere penge på kontoen hos Claude. Fyld op i Claude Console.';
    case 'ai_key': return 'Nøglen til Claude virker ikke længere. Den skal skiftes i Supabase.';
    case 'budget_exceeded': return 'Månedens AI-budget er brugt.';
    case 'unauthorized': case 'forbidden': return 'Log ind igen og prøv igen.';
    case 'not_configured': return 'Madplanen med makroer er ikke sat op endnu.';
    default: return 'Det lykkedes ikke lige nu. Prøv igen.';
  }
}
