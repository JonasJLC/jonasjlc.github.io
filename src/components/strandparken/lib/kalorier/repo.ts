import { getClient } from '../auth';
import { keyFromPerson, type Person } from '../people';
import { addEntry, loadEntries, replaceWithFreeText } from '../madplan/repo';
import type { Idea } from '../ideas/model';
import type { Recipe } from '../recipes/model';
import { dinnerText, kalorierErrorMessage, planDates, type GoalInput, type GoalRow, type Macros } from './model';
import { reviewChanges, reviewItems, type PlannedDay, type ReviewChange, type ReviewItem } from './review';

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

export type PlanContext = { today: string; target: Macros & { kcal: number }; dislikes: string[]; preferences: string[] };

/** "Lav madplan": dinners with macros for the empty days of the next seven days, written to Madplan as free text. Returns how many days were written. */
export async function generateWeek(householdId: string, ctx: PlanContext): Promise<number> {
  const all = planDates(ctx.today);
  const planned = new Set((await loadEntries(all[0], all[6])).map((e) => e.date));
  const dates = all.filter((d) => !planned.has(d));
  if (dates.length === 0) return 0;
  const days = await ask({ mode: 'generate', dates, target: ctx.target, existing: [], dislikes: ctx.dislikes, preferences: ctx.preferences });
  for (const d of days) await addEntry(householdId, d.date, { freeText: dinnerText(d.title, d.kcal, d) });
  return days.length;
}

/**
 * "Gennemgå": the model goes through the planned dinners (not Rester, Ude at spise or Takeaway) and suggests changes.
 * Nothing is written here; the person picks which changes to accept and `applyChanges` writes only those.
 */
export async function proposeReview(ctx: PlanContext & { recipes: readonly Recipe[]; ideas: readonly Idea[] }): Promise<{ items: ReviewItem[]; changes: ReviewChange[] }> {
  const all = planDates(ctx.today);
  const items = reviewItems(await loadEntries(all[0], all[6]), ctx.today, ctx.recipes, ctx.ideas);
  if (items.length === 0) return { items, changes: [] };
  const days = await ask({
    mode: 'review', dates: items.map((i) => i.entry.date), target: ctx.target,
    existing: items.map((i) => ({ date: i.entry.date, title: i.title })), dislikes: ctx.dislikes, preferences: ctx.preferences,
  });
  return { items, changes: reviewChanges(items, days) };
}

/** Writes the accepted changes, one in-place update per day. Returns how many were written; stops at the first failure. */
export async function applyChanges(changes: readonly ReviewChange[]): Promise<number> {
  let written = 0;
  for (const c of changes) {
    await replaceWithFreeText(c.entryId, c.text);
    written++;
  }
  return written;
}
