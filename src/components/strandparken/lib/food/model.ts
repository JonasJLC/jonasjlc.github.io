// Food logging (ADR-12), without network: ingredients, totals, search order and barcode answers. All numbers on a food are
// per 100 g; an ingredient adds how many grams. The database works the saved totals out again from the same ingredients.
import { pauseOn, type Pause } from '../pause/model.ts';
import type { Macros } from '../kalorier/model.ts';
import { planWeek, expectedActive, type DayInput, type Goal, type Profile, type WeekPlan, targetsFor } from '../budget/model.ts';
import { weekDays, mondayOf, type IsoDate } from '../madplan/dates.ts';
import type { Person } from '../people.ts';
import { fold } from '../recipes/filter.ts';

export type Nutrition = Macros & { kcal: number };
/** `ref` is `frida:<id>`, `off:<barcode>` or null for something typed by hand. */
export type Food = Nutrition & { ref: string | null; name: string };
export type Item = Food & { g: number };

export const mealTypes = [
  { value: 'breakfast', label: 'Morgenmad' }, { value: 'lunch', label: 'Frokost' },
  { value: 'dinner', label: 'Aftensmad' }, { value: 'snack', label: 'Snack' },
] as const;
export type MealType = (typeof mealTypes)[number]['value'];
export const mealLabel = (t: MealType) => mealTypes.find((m) => m.value === t)!.label;

export type MealSource = 'photo' | 'barcode' | 'search' | 'recipe' | 'favorite' | 'copy';
export type Confidence = 'high' | 'medium' | 'low';
export const confidenceLabels: Record<Confidence, string> = { high: 'høj', medium: 'middel', low: 'lav' };

export type Portion = Nutrition & { person: Person; portionG: number };
export type Meal = {
  id: string; date: IsoDate; time: string; type: MealType; source: MealSource; title: string; confidence: Confidence;
  recipeId: string | null; totalG: number; items: Item[]; portions: Portion[];
};
export type Favorite = { id: string; name: string; items: Item[] };

const zero: Nutrition = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
const add = (a: Nutrition, b: Nutrition, factor = 1): Nutrition => ({
  kcal: a.kcal + b.kcal * factor, protein: a.protein + b.protein * factor, carbs: a.carbs + b.carbs * factor, fat: a.fat + b.fat * factor,
});

export const sumItems = (items: readonly Item[]): Nutrition => items.reduce((s, i) => add(s, i, i.g / 100), zero);
export const gramsOf = (items: readonly Item[]) => items.reduce((s, i) => s + i.g, 0);

export const portionOf = (meal: Meal, person: Person): Portion | null => meal.portions.find((p) => p.person === person) ?? null;

/** One person's kcal and macros on one day; null when they logged nothing that day. */
export function dayTotals(meals: readonly Meal[], person: Person, date: IsoDate): Nutrition | null {
  const mine = meals.flatMap((m) => (m.date === date ? (portionOf(m, person) ?? []) : []));
  return mine.length === 0 ? null : mine.reduce<Nutrition>((s, p) => add(s, p), zero);
}

/** Active kcal from the watch, by date. A day without watch data is left out. */
export type ActiveKcal = Readonly<Record<IsoDate, number | undefined>>;

export type WeekData = { profile: Profile; goal: Goal; weightKg: number; meals: readonly Meal[]; person: Person; active: ActiveKcal; reserved: Readonly<Record<IsoDate, number | undefined>>; pauses?: readonly Pause[] };

/** The week that holds `date`, seen from that date unless another `today` is given, with what was logged, set aside and burned. */
export function weekFor({ profile: p, goal: g, weightKg, meals, person, active, reserved, pauses = [] }: WeekData, date: IsoDate, today: IsoDate = date): WeekPlan {
  const t = targetsFor(p, g, weightKg, today);
  const inputs: Record<IsoDate, DayInput> = {};
  for (const d of weekDays(mondayOf(date))) inputs[d] = { eaten: dayTotals(meals, person, d)?.kcal ?? null, active: active[d] ?? null, reserved: reserved[d], paused: pauseOn(pauses, d) !== null };
  return planWeek({ day: t.day, min: t.min, ceilingPct: p.ceilingPct, activePct: p.activePct, expectedActive: expectedActive(p, weightKg, today) }, inputs, today, mondayOf(date));
}

/** What a meal logged at this time of day most likely is ("08:10"). */
export function mealTypeAt(time: string): MealType {
  if (time >= '04:00' && time < '10:30') return 'breakfast';
  if (time >= '10:30' && time < '14:00') return 'lunch';
  if (time >= '17:00' && time < '21:30') return 'dinner';
  return 'snack';
}

/** "Skyr, blåbær og 2 mere". */
export function titleFor(items: readonly Item[]): string {
  const names = items.map((i) => i.name.split(',')[0].trim());
  const text = names.length <= 2 ? names.join(' og ') : `${names.slice(0, 2).join(', ')} og ${names.length - 2} mere`;
  return text.slice(0, 200);
}

/** Copies keep what was eaten, not when: a portion of a shared dish becomes that share of every ingredient. */
export function itemsEaten(meal: Meal, person: Person): Item[] {
  const p = portionOf(meal, person);
  const share = p ? p.portionG / meal.totalG : 1;
  return meal.items.map((i) => ({ ...i, g: Math.max(1, Math.round(i.g * share)) }));
}

/** The latest meal of this type on the day before `date` ("Som i går"); null when there was none. */
export const sameAsYesterday = (meals: readonly Meal[], person: Person, type: MealType, yesterday: IsoDate): Meal | null =>
  meals.filter((m) => m.date === yesterday && m.type === type && portionOf(m, person)).sort((a, b) => a.time.localeCompare(b.time)).at(-1) ?? null;

const keyOf = (f: Pick<Food, 'ref' | 'name'>) => f.ref ?? fold(f.name);

/** Foods from earlier meals, the most recent first, each once, with the grams used last. */
export function recentItems(meals: readonly Meal[], person: Person, limit = 200): Item[] {
  const seen = new Map<string, Item>();
  const mine = meals.filter((m) => portionOf(m, person)).sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`));
  for (const m of mine) {
    for (const i of itemsEaten(m, person)) {
      if (seen.size >= limit) return [...seen.values()];
      if (!seen.has(keyOf(i))) seen.set(keyOf(i), i);
    }
  }
  return [...seen.values()];
}

export type Hit = { food: Food; g: number; recent: boolean };
const DEFAULT_G = 100;

/** "kyllingebryst" for "Kylling, bryst": Danish writes as one word what the table writes as two. */
function isCompoundOf(word: string, name: string): boolean {
  const parts = name.split(/[^\p{L}\d]+/u);
  const starts = (w: string) => w.length >= 3 && parts.some((p) => p.startsWith(w));
  for (let i = 3; i <= word.length - 3; i++) {
    if (starts(word.slice(0, i)) && (starts(word.slice(i)) || (/[es]/.test(word[i]) && starts(word.slice(i + 1))))) return true;
  }
  return false;
}

/**
 * Every word must be in the name; when no food has them, a word may also be a compound of two words in the name. Recently used foods come first, then names whose first word is what was asked for, then shorter
 * names (the plain food before its variants).
 */
export function searchFoods(query: string, foods: readonly Food[], recent: readonly Item[], limit = 25): Hit[] {
  const q = fold(query).trim();
  if (!q) return recent.slice(0, 8).map(({ g, ...food }) => ({ food, g, recent: true }));
  const words = q.split(/\s+/);
  const direct = (name: string) => { const n = fold(name); return words.every((w) => n.includes(w)); };
  const loose = (name: string) => { const n = fold(name); return words.every((w) => n.includes(w) || isCompoundOf(w, n)); };
  const has = [...foods, ...recent].some((f) => direct(f.name)) ? direct : loose;
  // "ris" means rice before rice flour, and "mælk" means sødmælk before mælkebøtte: the last part of a Danish word says what it is.
  const rank = (name: string) => {
    const n = fold(name);
    const parts = n.split(/[\s,]+/);
    const w = words[0];
    return n.length + (words.includes(parts[0]) ? 0 : parts[0].endsWith(w) ? 300 : n.startsWith(q) ? 600 : parts.some((p) => p.startsWith(w)) ? 1000 : 2000);
  };
  const used = recent.filter((i) => has(i.name)).map(({ g, ...food }) => ({ food, g, recent: true }));
  const keys = new Set(used.map((h) => keyOf(h.food)));
  const rest = foods.filter((f) => has(f.name) && !keys.has(keyOf(f))).sort((a, b) => rank(a.name) - rank(b.name));
  return [...used, ...rest.map((food) => ({ food, g: DEFAULT_G, recent: false }))].slice(0, limit);
}

/** The check digit of EAN-8, UPC-A and EAN-13: a misread code is refused before it is looked up. */
export function isBarcode(code: string): boolean {
  if (!/^(\d{8}|\d{12}|\d{13})$/.test(code)) return false;
  const digits = [...code].map(Number).reverse();
  return digits.reduce((s, d, i) => s + d * (i % 2 === 1 ? 3 : 1), 0) % 10 === 0;
}

/** `frida.json`: rows of id, name, kcal, protein, carbs and fat (made by scripts/frida-import.py). */
export const foodsFromFrida = (file: { foods: unknown }): Food[] =>
  (file.foods as [number, string, number, number, number, number][]).map(([id, name, kcal, protein, carbs, fat]) => ({ ref: `frida:${id}`, name, kcal, protein, carbs, fat }));

const fin = (v: unknown): number | null => { const n = typeof v === 'string' ? Number(v) : v; return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null; };
const r1 = (n: number) => Math.round(n * 10) / 10;

/** An Open Food Facts product as a food, with a serving as the suggested grams. Null without a name or usable kcal. */
export function foodFromOff(code: string, json: unknown): { food: Food; g: number } | null {
  const p = (json as { product?: Record<string, unknown> } | null)?.product;
  const n = p?.nutriments as Record<string, unknown> | undefined;
  if (!p || !n) return null;
  const text = (k: string) => (typeof p[k] === 'string' ? (p[k] as string).trim() : '');
  const name = text('product_name_da') || text('product_name');
  const kj = fin(n['energy_100g']);
  const kcal = fin(n['energy-kcal_100g']) ?? (kj === null ? null : kj / 4.184);
  if (!name || kcal === null || kcal > 950) return null;
  const macro = (k: string) => Math.min(100, r1(fin(n[k]) ?? 0));
  const brand = text('brands').split(',')[0].trim();
  const serving = fin(p['serving_quantity']);
  return {
    food: {
      ref: `off:${code}`, name: (brand && !fold(name).includes(fold(brand)) ? `${name}, ${brand}` : name).slice(0, 200),
      kcal: r1(kcal), protein: macro('proteins_100g'), carbs: macro('carbohydrates_100g'), fat: macro('fat_100g'),
    },
    g: serving !== null && serving >= 1 && serving <= 2000 ? Math.round(serving) : DEFAULT_G,
  };
}

/** Ingredients from the database's JSON; anything that does not look like one is dropped. */
export function readItems(json: unknown): Item[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((v) => {
    const o = (v ?? {}) as Record<string, unknown>;
    const [g, kcal, protein, carbs, fat] = [o.g, o.kcal, o.protein, o.carbs, o.fat].map(fin);
    if (typeof o.name !== 'string' || !g || kcal === null || protein === null || carbs === null || fat === null) return [];
    return [{ ref: typeof o.ref === 'string' ? o.ref : null, name: o.name, g, kcal, protein, carbs, fat }];
  });
}

/** Typed-in foods are a guess; looked-up ones with entered grams are not. A photo is never better than medium, and low when something in it was `unsure`. */
export function confidenceFor(source: MealSource, items: readonly Item[], unsure = false): Confidence {
  const guessed = items.filter((i) => i.ref === null).length;
  if (source === 'photo') return guessed > 0 || unsure ? 'low' : 'medium';
  return guessed > 0 ? 'medium' : 'high';
}
