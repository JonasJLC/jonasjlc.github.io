// A photo's ingredients as foods from the table (ADR-17). Pure functions. The photo gives names and the weight on the plate;
// the kcal come from Frida, which mostly lists food as raw, so cooked weights are turned into raw ones first.
import { searchFoods, type Food, type Item } from './model.ts';
import { knownFood } from './recipe.ts';

export type PhotoLine = { name: string; grams: number; cooked: boolean; sure: boolean };
export type PhotoMeal = { title: string; ingredients: PhotoLine[] };
/** `food` null: not in the table, so a person has to say what it is. */
export type PhotoItem = { name: string; g: number; food: Food | null; sure: boolean };

/** Foods that Frida has as cooked, by the names a photo gives. */
const cookedFoods: readonly (readonly [food: number, names: string])[] = [
  [1973, 'ris, hvide ris, basmatiris, basmati ris, jasminris, sushiris, brune ris'],
  [1296, 'pasta, spaghetti, penne, fusilli, tagliatelle, linguine, macaroni, makaroni, nudler, ægnudler, risnudler, lasagneplader'],
  [801, 'kartoffel, kartofler, nye kartofler'], [914, 'broccoli'], [562, 'torsk'], [1807, 'linser, grønne linser'],
  [1813, 'kikærter'], [1816, 'kidneybønner'], [1814, 'sorte bønner'], [1815, 'hvide bønner'], [1209, 'pommes frites, fritter'],
];
const cookedRef = new Map(cookedFoods.flatMap(([id, names]) => names.split(', ').map((n) => [n, `frida:${id}`] as const)));

/** Raw grams for one cooked gram. Meat and fish lose about a quarter in the pan; dry grains and pulses take up water. */
const MEAT = 1 / 0.75;
const DRY = 1 / 2.5;
/** Porridge is about one part oats to six parts water. */
const PORRIDGE = 1 / 7;
const dryWithoutSaying = new Set(['frida:1730', 'frida:189']); // Perlebyg, Hvedekerner

export function rawFactor(f: Food): number {
  const raw = /(^|[\s,])rå(t)?($|[\s,])/.test(f.name);
  if (raw && f.protein >= 12 && f.carbs < 3 && !f.name.startsWith('Æg')) return MEAT;
  if (dryWithoutSaying.has(f.ref ?? '') || (raw && f.carbs >= 25 && f.kcal >= 250)) return DRY;
  return 1;
}

function find(line: PhotoLine, foods: readonly Food[], byRef: ReadonlyMap<string, Food>): { food: Food; factor: number } | null {
  const name = line.name.trim().toLocaleLowerCase('da');
  if (/^(havre)?grød$/.test(name)) {
    const oats = byRef.get('frida:59');
    return oats ? { food: oats, factor: PORRIDGE } : null;
  }
  const cooked = line.cooked ? byRef.get(cookedRef.get(name) ?? '') : undefined;
  if (cooked) return { food: cooked, factor: 1 };
  const { known } = knownFood(name);
  const table = known && known !== 'not-counted' ? byRef.get(known.ref) : undefined;
  // A search may only answer with a food that is called the same: "suppe" must not become "Suppehøne".
  const food = table ?? searchFoods(name, foods, []).find(({ food: f }) => f.name.toLocaleLowerCase('da').split(/[\s,]+/)[0] === name.split(/\s+/)[0])?.food;
  return food ? { food, factor: line.cooked ? rawFactor(food) : 1 } : null;
}

/** Salt, water and the like are left out. */
export function photoItems(lines: readonly PhotoLine[], foods: readonly Food[]): PhotoItem[] {
  const byRef = new Map(foods.flatMap((f) => (f.ref ? [[f.ref, f] as const] : [])));
  return lines.filter((l) => knownFood(l.name).known !== 'not-counted').map((l) => {
    const hit = find(l, foods, byRef);
    return { name: l.name, g: Math.max(1, Math.round(l.grams * (hit?.factor ?? 1))), food: hit?.food ?? null, sure: l.sure };
  });
}

/** What a person picks for a line that was not found. The grams are turned into raw ones here too. */
export const pickedItem = (line: PhotoLine, food: Food): Item => ({ ...food, g: Math.max(1, Math.round(line.grams * (line.cooked ? rawFactor(food) : 1))) });

export function photoErrorMessage(code: string | undefined): string {
  switch (code) {
    case 'no_food': return 'Jeg kan ikke se mad på billedet. Prøv et nyt, eller søg maden frem.';
    case 'refused': case 'bad_request': return 'Billedet kan ikke bruges. Prøv et andet, eller søg maden frem.';
    case 'rate_limited': return 'Du har brugt dagens AI-kald. Søg maden frem i stedet.';
    case 'ai_credit': return 'Der er ikke flere penge på kontoen hos Claude. Fyld op i Claude Console. Søg maden frem imens.';
    case 'ai_key': return 'Nøglen til Claude virker ikke længere. Den skal skiftes i Supabase. Søg maden frem imens.';
    case 'budget_exceeded': return 'Månedens AI-budget er brugt. Søg maden frem i stedet.';
    case 'unauthorized': case 'forbidden': return 'Log ind igen, og prøv igen.';
    default: return 'Billedet kunne ikke læses lige nu. Prøv igen, eller søg maden frem.';
  }
}
