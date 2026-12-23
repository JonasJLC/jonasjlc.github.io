import type { Idea } from '../ideas/model.ts';
import type { Recipe } from '../recipes/model.ts';
import { dishOf, quickDishes, type PlanEntry } from '../madplan/model.ts';
import { dinnerText, planDates, type Macros } from './model.ts';

// Everything here is pure (no network): which dinners go to the model for review, and which of its answers are changes.

/** What the model answers for one day. */
export type PlannedDay = { date: string; title: string; kcal: number; protein: number; carbs: number; fat: number };

/** A dinner sent for review. */
export type ReviewItem = { entry: PlanEntry; title: string };

/** One change the model suggests, shown to the person before anything is written. */
export type ReviewChange = {
  entryId: string;
  date: string;
  oldTitle: string;
  /** The new dish name, without macros. */
  newTitle: string;
  /** The text to write to Madplan: the title with kcal and macros. */
  text: string;
  kcal: number;
  macros: Macros;
  /** True when accepting removes a recipe or idea from the day. */
  replacesLink: 'recipe' | 'idea' | null;
};

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('da-DK');
const quick = new Set(quickDishes.map(norm));

/** "Kylling og ris · 650 kcal · P45 K70 F18" -> "Kylling og ris": the dish name of a dinner the app wrote earlier. */
export const stripMacros = (text: string): string => text.replace(/\s*·\s*\d+\s*kcal\s*·\s*P\d+\s*K\d+\s*F\d+\s*$/, '').trim();

/** The quick one-tap dishes ("Rester", "Ude at spise", "Takeaway") are not meals to adjust. */
export const isQuickDish = (entry: PlanEntry): boolean => !entry.recipe_id && !entry.idea_id && quick.has(norm(stripMacros(entry.free_text ?? '')));

/** The planned dinners in the next seven days that are worth a review, with the names the person sees. */
export function reviewItems(entries: readonly PlanEntry[], today: string, recipes: readonly Recipe[], ideas: readonly Idea[]): ReviewItem[] {
  const week = new Set(planDates(today));
  return entries
    .filter((e) => week.has(e.date) && !isQuickDish(e))
    .map((entry) => {
      const title = dishOf(entry, recipes, ideas).title;
      return { entry, title: entry.recipe_id || entry.idea_id ? title : stripMacros(title) };
    })
    .sort((a, b) => a.entry.date.localeCompare(b.entry.date));
}

/**
 * The changes to offer: only days that were sent, and only where the dish itself changed. A dinner the model keeps (same
 * title, whatever the macros) is not a change, so it is never written and a recipe dinner keeps its recipe.
 */
export function reviewChanges(items: readonly ReviewItem[], days: readonly PlannedDay[]): ReviewChange[] {
  const out: ReviewChange[] = [];
  for (const d of days) {
    const item = items.find((i) => i.entry.date === d.date);
    if (!item || norm(d.title) === norm(item.title)) continue;
    const macros = { protein: d.protein, carbs: d.carbs, fat: d.fat };
    out.push({
      entryId: item.entry.id, date: d.date, oldTitle: item.title, newTitle: d.title, text: dinnerText(d.title, d.kcal, macros),
      kcal: d.kcal, macros, replacesLink: item.entry.recipe_id ? 'recipe' : item.entry.idea_id ? 'idea' : null,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** The changes the person accepted, in the order they were suggested. */
export const acceptedChanges = (changes: readonly ReviewChange[], accepted: ReadonlySet<string>): ReviewChange[] => changes.filter((c) => accepted.has(c.entryId));
