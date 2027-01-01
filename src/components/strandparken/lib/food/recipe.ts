// A recipe as food, and a shared dinner as two portions (ADR-14). Pure functions: every number is worked out here, not by AI.
import { dayTotals, type Food, type Item, type Meal, type Nutrition, sumItems, type WeekData, weekFor } from './model.ts';
import { ingredientFoods, notCounted, type Weights } from './ingredient-foods.ts';
import type { IsoDate } from '../madplan/dates.ts';
import type { Person } from '../people.ts';
import type { IngredientRow, Recipe } from '../recipes/model.ts';
import { canonicalName, canonicalUnit, mass, volume } from '../shopping/model.ts';

/** `food_ref` on an ingredient that a person has chosen to leave out. */
export const NOT_COUNTED = 'none';

// ---- Which food an ingredient is

let index: Map<string, { ref: string; weights: Weights }> | null = null;
const table = () => {
  if (!index) {
    index = new Map();
    for (const [id, names, weights = {}] of ingredientFoods) for (const n of names.split(', ')) index.set(n, { ref: `frida:${id}`, weights });
  }
  return index;
};

/** Words in front that do not change what the food is. "Kogt" is not one: cooked rice has a third of the energy of raw. */
const filler = new Set([
  'store', 'stor', 'stort', 'små', 'lille', 'lidt', 'mellemstore', 'mellemstor', 'friske', 'frisk', 'friskt', 'modne', 'moden', 'økologiske', 'økologisk', 'øko', 'finthakket', 'finthakkede',
  'hakket', 'hakkede', 'revet', 'friskrevet', 'frosne', 'frosset', 'dansk', 'danske', 'evt.', 'eventuelt', 'et', 'en', 'én', 'ca.', 'varm', 'rød', 'røde',
]);
/** Recipes also put the unit in the name: "2 håndfulde frisk koriander", "1 liter bouillon". */
const unitWords: Readonly<Record<string, string>> = {
  håndfuld: 'håndfuld', håndfulde: 'håndfuld', stængel: 'stængel', stængler: 'stængel', liter: 'l', knivspids: 'knivspids', knivspidser: 'knivspids', nip: 'knivspids', skive: 'skive', skiver: 'skive',
  dåse: 'dåse', dåser: 'dåse', pakke: 'pakke', pakker: 'pakke', portion: 'portion', portioner: 'portion', bundt: 'bundt', bundter: 'bundt', fed: 'fed', dryp: 'dryp', dråber: 'dryp', dråbe: 'dryp',
};

/** The name and its simpler forms, the most exact first, with the unit when the name holds one. */
export function namesFor(name: string): { names: string[]; unit: string | null } {
  const out: string[] = [];
  let unit: string | null = null;
  let words = canonicalName(name).split(',')[0].trim().split(' ').filter(Boolean);
  for (;;) {
    out.push(words.join(' '));
    const first = words[0];
    if (words.length < 2) break;
    if (unitWords[first]) unit ??= unitWords[first];
    else if (!filler.has(first)) break;
    words = words.slice(1);
  }
  // "soltørrede tomater i olie" and "olie til stegning" are their first part. After "med" or "af" comes something that may matter, so those stay.
  for (const n of [...out]) {
    const short = n.replace(/\s+(i|på|til|uden|fra|eller|efter)\s+.*$/, '');
    if (short !== n) out.push(short);
  }
  return { names: [...new Set(out)], unit };
}

type Known = { ref: string; weights: Weights } | 'not-counted' | null;
/** What the table says about a name, and the unit the name holds. */
export function knownFood(name: string): { known: Known; unit: string | null } {
  const { names, unit } = namesFor(name);
  for (const n of names) {
    if (notCounted.has(n)) return { known: 'not-counted', unit };
    const hit = table().get(n);
    if (hit) return { known: hit, unit };
  }
  return { known: null, unit };
}

// ---- How much it weighs

const SPOON_ML: Readonly<Record<string, number>> = { tsk: 5, spsk: 15, knivspids: 0.3, dryp: 0.5 };
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Grams of an amount in a recipe; null when the unit says nothing about the weight. */
export function gramsFor(amount: number | null, unit: string | null, w: Weights): number | null {
  if (amount === null) return w.some ?? null;
  const raw = canonicalUnit(unit);
  const u = unitWords[raw] ?? raw;
  if (w.per?.[u]) return amount * w.per[u];
  if (u in mass) return amount * mass[u as keyof typeof mass];
  const ml = volume[u as keyof typeof volume] ?? SPOON_ML[u];
  if (ml) return amount * ml * (w.ml ?? 1);
  return (u === '' || u === 'stk') && w.pc ? amount * w.pc : null;
}

/** A line of a recipe as food. `food` and `g` are null when they are not known; `counted` is false for salt, water and the like. */
export type Line = { id: string; name: string; food: Food | null; g: number | null; counted: boolean };

/**
 * What an edited ingredient keeps of a person's own choice: the food as long as the name is the same, the grams as long as
 * the amount and unit are too.
 */
export function keptFood(before: Pick<IngredientRow, 'name' | 'amount' | 'unit' | 'food_ref' | 'food_g'> | undefined, now: Pick<IngredientRow, 'name' | 'amount' | 'unit'>) {
  const same = before !== undefined && canonicalName(before.name) === canonicalName(now.name);
  return { food_ref: same ? before.food_ref : null, food_g: same && before.amount === now.amount && (before.unit ?? null) === (now.unit ?? null) ? before.food_g : null };
}

type Ingredient = Pick<IngredientRow, 'id' | 'name' | 'amount' | 'unit' | 'scales' | 'food_ref' | 'food_g'>;

/** The ingredients for `persons`, linked to foods. What a person has chosen (`food_ref`, `food_g`) wins over the table. */
export function linesFor(recipe: Pick<Recipe, 'base_servings'> & { ingredients: readonly Ingredient[] }, persons: number, foods: ReadonlyMap<string, Food>): Line[] {
  return recipe.ingredients.map((i) => {
    const { known, unit } = knownFood(i.name);
    const ref = i.food_ref ?? (known === 'not-counted' ? NOT_COUNTED : known?.ref ?? null);
    if (ref === NOT_COUNTED) return { id: i.id, name: i.name, food: null, g: null, counted: false };
    const weights = known && known !== 'not-counted' ? known.weights : {};
    const written = i.food_g ?? gramsFor(i.amount, i.unit || unit, weights);
    const factor = i.scales && recipe.base_servings > 0 ? persons / recipe.base_servings : 1;
    return { id: i.id, name: i.name, food: (ref && foods.get(ref)) || null, g: written === null ? null : round1(written * factor), counted: true };
  });
}

export const foodMap = (foods: readonly Food[]): Map<string, Food> => new Map(foods.flatMap((f) => (f.ref ? [[f.ref, f]] : [])));

export const isMissing = (l: Line) => l.counted && (!l.food || !l.g);

/** The lines that can be counted, as a meal's ingredients. */
export const itemsFrom = (lines: readonly Line[]): Item[] => lines.flatMap((l) => (l.counted && l.food && l.g ? [{ ...l.food, g: l.g }] : []));

/** Kcal and macros for one person, and which ingredients are not in the numbers. */
export function perPerson(lines: readonly Line[], persons: number): { nutrition: Nutrition; missing: string[] } {
  const n = sumItems(itemsFrom(lines));
  const k = 1 / Math.max(1, persons);
  return { nutrition: { kcal: n.kcal * k, protein: n.protein * k, carbs: n.carbs * k, fat: n.fat * k }, missing: lines.filter(isMissing).map((l) => l.name) };
}

// ---- Sharing the finished dish

/** A pot or dish whose own weight is known. */
export type Pot = { id: string; name: string; grams: number };

/** How much of what is left today the dish itself may fill. The rest is for sides, a drink and the evening. */
export const DINNER_PART = 0.75;
/** A dinner is never suggested smaller than this part of the day's budget, also when the day is already spent. */
export const SMALLEST_PART = 0.2;

export type DayLeft = { budget: number; left: number };

/** The day's budget and what is left of it, without the meal that is being changed. A day gone by is seen from that day. Null in a pause. */
export function dayLeft(week: WeekData, date: IsoDate, today: IsoDate, except: string | null = null): DayLeft | null {
  const meals = week.meals.filter((m) => m.id !== except);
  const { budget, paused } = weekFor({ ...week, meals }, date, date < today ? date : today).days.find((d) => d.date === date)!;
  if (paused) return null;
  return { budget, left: budget - (dayTotals(meals, week.person, date)?.kcal ?? 0) };
}

/** A meal that is a share of a dish opens in the dinner sheet; one that was eaten whole opens in the log sheet. */
export const isShared = (m: Meal) => m.source === 'recipe' || m.portions.length > 1 || m.portions.some((p) => Math.abs(p.portionG - m.totalG) > 0.5);

/**
 * A portion for everyone, in whole 10 grams, from what each has left today. Someone without a budget gets an equal share of
 * the dish. When the dish is too small for all of it, everyone gets the same part of their portion. `taken` is kcal from
 * the same dinner that is already on one plate.
 */
export function suggestPortions(totalG: number, kcal: number, eaters: readonly { person: Person; day: DayLeft | null; taken?: number }[], servings = eaters.length): Record<string, number> {
  if (!(totalG > 0) || !(kcal > 0) || eaters.length === 0) return {};
  const perGram = kcal / totalG;
  const wanted = eaters.map(({ day, taken = 0 }) =>
    (day ? Math.max(day.left * DINNER_PART - taken, day.budget * SMALLEST_PART) / perGram : totalG / Math.max(servings, eaters.length)));
  const sum = wanted.reduce((s, g) => s + g, 0);
  const fit = Math.min(1, totalG / sum);
  return Object.fromEntries(eaters.map((e, i) => [e.person, Math.max(1, Math.floor((wanted[i] * fit) / 10) * 10)]));
}

/** Toppings and sides that can go on one plate only, by the names of Frida. Oil is not one: in a recipe it is nearly always fried in. */
const SIDES = /^(parmesan|pecorino|cheddar|feta|ost|franskbrød|rugbrød|flûte|hvedebrød, (?!bolle)|snacks|avocado|creme fraiche|aioli|mayonnaise|peanuts|pinjekerner|cashewnød)/i;
export const isSide = (name: string) => SIDES.test(name);

/** From this many kcal apart it is worth giving the sides to one person only. */
const WORTH_IT = 200;

/** Who could have the sides alone, and by how much they have more left today; null when it makes no difference. */
export function sidesFor(a: { person: Person; day: DayLeft | null }, b: { person: Person; day: DayLeft | null }): { person: Person; more: number } | null {
  if (!a.day || !b.day) return null;
  const more = Math.round(a.day.left - b.day.left);
  return Math.abs(more) < WORTH_IT ? null : { person: more > 0 ? a.person : b.person, more: Math.abs(more) };
}

/** Kcal per 100 g of the finished dish: the raw ingredients' energy spread over what came out of the pot. */
export const kcalPer100 = (items: readonly Item[], totalG: number) => (totalG > 0 ? (sumItems(items).kcal / totalG) * 100 : 0);
