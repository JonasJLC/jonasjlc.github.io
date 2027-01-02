import type { Tables } from '../../../../lib/supabase/database.types.ts';
import { getClient } from '../auth';
import type { IsoDate } from '../madplan/dates';
import { keyFromPerson, personFromKey, type Person } from '../people';
import type { Pot } from './recipe';
import { foodFromOff, foodsFromFrida, mealTypes, readItems, type Confidence, type Favorite, type Food, type Item, type Meal, type MealSource } from './model';

const PAGE = 1000;
/** The Frida foods, a file of about 1,400 rows fetched the first time someone logs, so searching needs no network. */
export const loadFoods = async (): Promise<Food[]> => foodsFromFrida((await import('./frida.json')).default);

type MealRow = Tables<'sp_meals'> & { sp_meal_portions: Tables<'sp_meal_portions'>[] };

function toMeal(r: MealRow): Meal {
  return {
    id: r.id, date: r.date, time: r.time.slice(0, 5), type: mealTypes.find((t) => t.value === r.type)?.value ?? 'snack',
    source: r.source as MealSource, title: r.title, confidence: r.confidence as Confidence, recipeId: r.recipe_id, totalG: Number(r.total_g),
    items: readItems(r.items),
    portions: r.sp_meal_portions.flatMap((p) => {
      const person = personFromKey(p.person);
      return person ? [{ person, portionG: Number(p.portion_g), kcal: Number(p.kcal), protein: Number(p.protein), carbs: Number(p.carbs), fat: Number(p.fat) }] : [];
    }),
  };
}

/** The meals the signed-in person may see with `from <= date <= to`, oldest first. */
export async function loadMeals(from: IsoDate, to: IsoDate): Promise<Meal[]> {
  const c = await getClient();
  const out: Meal[] = [];
  for (let start = 0; ; start += PAGE) {
    const { data, error } = await c.from('sp_meals').select('*, sp_meal_portions(*)')
      .gte('date', from).lte('date', to).order('date').order('time').order('id').range(start, start + PAGE - 1);
    if (error) throw error;
    out.push(...(data as unknown as MealRow[]).map(toMeal));
    if (data.length < PAGE) return out;
  }
}

export type MealDraft = Omit<Meal, 'portions'> & { portions: { person: Person; portionG: number }[] };

/** Saves a new or changed meal with its portions in one step; the database works out the kcal. */
export async function saveMeal(m: MealDraft): Promise<void> {
  const c = await getClient();
  const { error } = await c.rpc('sp_save_meal', {
    p_meal: { id: m.id, date: m.date, time: m.time, type: m.type, source: m.source, title: m.title, confidence: m.confidence, recipe_id: m.recipeId, total_g: m.totalG, items: m.items },
    p_portions: m.portions.map((p) => ({ person: keyFromPerson(p.person), portion_g: p.portionG })),
  });
  if (error) throw error;
}

export async function deleteMeal(id: string): Promise<void> {
  const c = await getClient();
  const { error } = await c.from('sp_meals').delete().eq('id', id);
  if (error) throw error;
}

export async function loadFavorites(person: Person): Promise<Favorite[]> {
  const c = await getClient();
  const { data, error } = await c.from('sp_food_favorites').select('id, name, items').eq('person', keyFromPerson(person)).order('name');
  if (error) throw error;
  return data.map((r) => ({ id: r.id, name: r.name, items: readItems(r.items) })).filter((f) => f.items.length > 0);
}

export async function saveFavorite(householdId: string, person: Person, name: string, items: readonly Item[]): Promise<Favorite> {
  const c = await getClient();
  const id = crypto.randomUUID();
  const { error } = await c.from('sp_food_favorites').insert({ id, household_id: householdId, person: keyFromPerson(person), name, items: items.map((i) => ({ ...i })) });
  if (error) throw error;
  return { id, name, items: [...items] };
}

export async function updateFavorite({ id, name, items }: Favorite): Promise<void> {
  const c = await getClient();
  const { error } = await c.from('sp_food_favorites').update({ name, items: items.map((i) => ({ ...i })) }).eq('id', id);
  if (error) throw error;
}

export async function deleteFavorite(id: string): Promise<void> {
  const c = await getClient();
  const { error } = await c.from('sp_food_favorites').delete().eq('id', id);
  if (error) throw error;
}

export async function loadPots(): Promise<Pot[]> {
  const c = await getClient();
  const { data, error } = await c.from('sp_pots').select('id, name, grams').order('name');
  if (error) throw error;
  return data;
}

export async function savePot(householdId: string, pot: Omit<Pot, 'id'>): Promise<Pot> {
  const c = await getClient();
  const row = { id: crypto.randomUUID(), ...pot };
  const { error } = await c.from('sp_pots').insert({ household_id: householdId, ...row });
  if (error) throw error;
  return row;
}

export async function deletePot(id: string): Promise<void> {
  const c = await getClient();
  const { error } = await c.from('sp_pots').delete().eq('id', id);
  if (error) throw error;
}

const FIELDS = 'product_name,product_name_da,brands,serving_quantity,nutriments';

/** Looks a barcode up in Open Food Facts, straight from the phone. Null: unknown product, or one without kcal. Throws when the service does not answer. */
export async function lookUpBarcode(code: string): Promise<{ food: Food; g: number } | null> {
  const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${FIELDS}`, { signal: AbortSignal.timeout(10_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`openfoodfacts ${res.status}`);
  return foodFromOff(code, await res.json());
}
