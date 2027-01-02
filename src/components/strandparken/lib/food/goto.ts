// Go-to meals (ADR-21): a favourite is one portion with known kcal, so it can be logged in one tap. Pure functions.
import type { IsoDate } from '../madplan/dates.ts';
import type { Person } from '../people.ts';
import { confidenceFor, gramsOf, mealTypeAt, sumItems, type Favorite, type Item, type Meal, type MealType, type Nutrition } from './model.ts';

export const portionSizes = [{ value: 0.5, label: '½' }, { value: 1, label: '1' }, { value: 1.5, label: '1½' }, { value: 2, label: '2' }] as const;

const round = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits;

export const scaled = (items: readonly Item[], factor: number): Item[] => items.map((i) => ({ ...i, g: Math.max(0.1, round(i.g * factor, 1)) }));

/** A whole portion as one line: what was typed is for the portion, a food is stored per 100 g. Null when the numbers cannot be right for that weight. */
export function portionItem(name: string, grams: number, n: Nutrition): Item | null {
  if (name.trim() === '' || !(grams > 0 && grams <= 20_000)) return null;
  const per100 = (v: number) => round((v / grams) * 100, 3);
  const item: Item = { ref: null, name: name.trim(), g: grams, kcal: per100(n.kcal), protein: per100(n.protein), carbs: per100(n.carbs), fat: per100(n.fat) };
  const macros = [item.protein, item.carbs, item.fat];
  return item.kcal > 0 && item.kcal <= 950 && macros.every((v) => v >= 0) && macros.reduce((s, v) => s + v, 0) <= 100 ? item : null;
}

/** The meal to save when a go-to meal is eaten. */
export function goToMeal(f: Favorite, { id, person, date, time, factor = 1, type = mealTypeAt(time) }: { id: string; person: Person; date: IsoDate; time: string; factor?: number; type?: MealType }) {
  const items = scaled(f.items, factor);
  const totalG = round(gramsOf(items), 1);
  return { id, date, time, type, source: 'favorite' as const, title: f.name, confidence: confidenceFor('favorite', items, false), recipeId: null, totalG, items, portions: [{ person, portionG: totalG }] };
}

/** The ones used most first, then by name. */
export function byUse(favorites: readonly Favorite[], meals: readonly Meal[]): Favorite[] {
  const uses = (f: Favorite) => meals.filter((m) => m.source === 'favorite' && m.title === f.name).length;
  return [...favorites].sort((a, b) => uses(b) - uses(a) || a.name.localeCompare(b.name, 'da'));
}

export const kcalOf = (f: Favorite) => sumItems(f.items).kcal;
