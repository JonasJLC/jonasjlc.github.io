import { getClient } from '../auth';
import { keyFromPerson, type Person } from '../people';
import { addEntry, loadEntries, removeEntry } from '../madplan/repo';
import { type PlanEntry } from '../madplan/model';
import { dinnerText, kalorierErrorMessage, planDates, type GoalInput, type GoalRow, type Macros } from './model';

export async function loadGoal(person: Person): Promise<GoalRow | null> {
  const c = await getClient();
  const { data, error } = await c.from('sp_calorie_goals').select('*').eq('person', keyFromPerson(person)).maybeSingle();
  if (error) throw error;
  return data;
}

/** Saves the signed-in person's own goal; the database refuses anyone else's (row-level security). */
export async function saveGoal(householdId: string, person: Person, g: GoalInput): Promise<void> {
  const c = await getClient();
  const { error } = await c.from('sp_calorie_goals').upsert(
    { household_id: householdId, person: keyFromPerson(person), sex: g.sex, age: g.age, height_cm: g.heightCm, weight_kg: g.weightKg, activity: g.activity, lose_kg: g.loseKg, target_date: g.targetDate },
    { onConflict: 'household_id,person' },
  );
  if (error) throw error;
}

export class PlanError extends Error {}
export type PlannedDay = { date: string; title: string; kcal: number; protein: number; carbs: number; fat: number };

async function ask(body: Record<string, unknown>): Promise<PlannedDay[]> {
  const c = await getClient();
  const { data, error } = await c.functions.invoke('meal-plan-macros', { body });
  if (error) {
    let code: string | undefined;
    try {
      code = ((await (error as { context?: Response }).context?.json()) as { error?: string } | undefined)?.error;
    } catch {
      /* no readable body */
    }
    throw new PlanError(kalorierErrorMessage(code));
  }
  return (data as { days: PlannedDay[] }).days;
}

export type PlanContext = { today: string; target: Macros & { kcal: number }; dislikes: string[]; preferences: string[]; titleOf: (e: PlanEntry) => string };

/**
 * "generate": dinners with macros for the empty days of the next seven days. "review": the model goes through every
 * planned dinner and changes the ones that are far from the target. Changed or new dinners are written to Madplan as
 * free-text dinners that carry their kcal and macros. Returns how many days were written.
 */
export async function planWeek(mode: 'generate' | 'review', householdId: string, ctx: PlanContext): Promise<number> {
  const all = planDates(ctx.today);
  const entries = await loadEntries(all[0], all[6]);
  const planned = new Map(entries.map((e) => [e.date, e]));
  const dates = mode === 'generate' ? all.filter((d) => !planned.has(d)) : all.filter((d) => planned.has(d));
  if (dates.length === 0) return 0;
  const days = await ask({
    mode, dates, target: ctx.target,
    existing: dates.flatMap((date) => (planned.has(date) ? [{ date, title: ctx.titleOf(planned.get(date)!) }] : [])),
    dislikes: ctx.dislikes, preferences: ctx.preferences,
  });
  let written = 0;
  for (const d of days) {
    const old = planned.get(d.date);
    const text = dinnerText(d.title, d.kcal, d);
    if (old && old.free_text === text) continue;
    if (old) await removeEntry(old.id);
    await addEntry(householdId, d.date, { freeText: text }, old?.servings ?? undefined);
    written++;
  }
  return written;
}

