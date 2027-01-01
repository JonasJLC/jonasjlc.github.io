import type { Tables } from '../../../../lib/supabase/database.types.ts';
import { getClient } from '../auth';
import { activityLevels } from '../kalorier/model';
import { addDays, type IsoDate } from '../madplan/dates';
import { keyFromPerson, type Person } from '../people';
import { fromOldGoal } from './form';
import type { Goal, Profile, Weight } from './model';

const toProfile = (r: Tables<'sp_health_profiles'>): Profile => ({
  sex: r.sex === 'male' ? 'male' : 'female', birthYear: r.birth_year, heightCm: Number(r.height_cm),
  activity: activityLevels.find((a) => a.value === r.activity)?.value ?? 'light',
  minKcal: r.min_kcal, ceilingPct: r.ceiling_pct, activePct: r.active_pct,
});

const toGoal = (r: Tables<'sp_weight_goals'>): Goal => ({
  startKg: Number(r.start_kg), targetKg: Number(r.target_kg), paceKg: Number(r.pace_kg), startDate: r.start_date,
  training: { strength: r.strength_per_week, cardio: r.cardio_per_week, mobility: r.mobility_per_week },
  adjustKcal: r.adjust_kcal ?? 0, adjustStep: r.adjust_step ?? 0, adjustedOn: r.adjusted_on ?? null,
});

export type Plan = { profile: Profile; goal: Goal; saved: boolean };

/**
 * A person's profile and goal. Someone who only has the older goal ("tab 4 kg inden 17. februar") gets it translated and
 * `saved: false`, so the form is filled in but nothing is stored before they save. Null when there is neither.
 */
export async function loadPlan(person: Person, today: IsoDate): Promise<Plan | null> {
  const c = await getClient();
  const key = keyFromPerson(person);
  const [p, g] = await Promise.all([
    c.from('sp_health_profiles').select('*').eq('person', key).maybeSingle(),
    c.from('sp_weight_goals').select('*').eq('person', key).maybeSingle(),
  ]);
  if (p.error) throw p.error;
  if (g.error) throw g.error;
  if (p.data && g.data) return { profile: toProfile(p.data), goal: toGoal(g.data), saved: true };
  const { data: old, error } = await c.from('sp_calorie_goals').select('*').eq('person', key).maybeSingle();
  if (error) throw error;
  return old ? { ...fromOldGoal(old, today), saved: false } : null;
}

/** Saves the signed-in person's own profile and goal; the database refuses anyone else's (row-level security). */
export async function savePlan(householdId: string, person: Person, p: Profile, g: Goal): Promise<void> {
  const c = await getClient();
  const who = { household_id: householdId, person: keyFromPerson(person) };
  const profile = await c.from('sp_health_profiles').upsert({
    ...who, sex: p.sex, birth_year: p.birthYear, height_cm: p.heightCm, activity: p.activity,
    min_kcal: p.minKcal, ceiling_pct: p.ceilingPct, active_pct: p.activePct,
  }, { onConflict: 'household_id,person' });
  if (profile.error) throw profile.error;
  const goal = await c.from('sp_weight_goals').upsert({
    ...who, start_kg: g.startKg, target_kg: g.targetKg, pace_kg: g.paceKg, start_date: g.startDate,
    strength_per_week: g.training.strength, cardio_per_week: g.training.cardio, mobility_per_week: g.training.mobility, adjust_kcal: g.adjustKcal ?? 0,
  }, { onConflict: 'household_id,person' });
  if (goal.error) throw goal.error;
}

/** Stores this week's adjustment. False when another phone already did, so it is never added twice. */
export async function saveAdjustment(person: Person, step: number, total: number, today: IsoDate, monday: IsoDate): Promise<boolean> {
  const c = await getClient();
  const { data, error } = await c.from('sp_weight_goals').update({ adjust_kcal: total, adjust_step: step, adjusted_on: today })
    .eq('person', keyFromPerson(person)).or(`adjusted_on.is.null,adjusted_on.lt.${monday}`).select('person');
  if (error) throw error;
  return data.length > 0;
}

/** The weigh-ins of the last `days` days, oldest first, plus the newest one before that when there are none. */
export async function loadWeights(person: Person, today: IsoDate, days = 30): Promise<Weight[]> {
  const c = await getClient();
  const rows = c.from('sp_weights').select('date, kg').eq('person', keyFromPerson(person)).order('date', { ascending: false });
  const { data, error } = await rows.limit(days);
  if (error) throw error;
  const all = data.map((r) => ({ date: r.date, kg: Number(r.kg) })).reverse();
  const recent = all.filter((w) => w.date > addDays(today, -days));
  return recent.length > 0 ? recent : all.slice(-1);
}

/** One weigh-in a day: weighing again the same day replaces it. */
export async function saveWeight(householdId: string, person: Person, w: Weight): Promise<void> {
  const c = await getClient();
  const { error } = await c.from('sp_weights').upsert(
    { household_id: householdId, person: keyFromPerson(person), date: w.date, kg: w.kg },
    { onConflict: 'household_id,person,date' },
  );
  if (error) throw error;
}
