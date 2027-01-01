import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ingredientFoods, notCounted } from '../src/components/strandparken/lib/food/ingredient-foods.ts';
import { foodsFromFrida, type Item, type Meal } from '../src/components/strandparken/lib/food/model.ts';
import {
  dayLeft, foodMap, gramsFor, isMissing, isShared, isSide, itemsFrom, kcalPer100, keptFood, knownFood, linesFor, namesFor, perPerson, sidesFor, suggestPortions,
} from '../src/components/strandparken/lib/food/recipe.ts';

const foods = foodMap(foodsFromFrida(JSON.parse(readFileSync(new URL('../src/components/strandparken/lib/food/frida.json', import.meta.url), 'utf8'))));
const ing = (name: string, amount: number | null = null, unit: string | null = null, more: object = {}) => ({ id: name, name, amount, unit, scales: true, food_ref: null, food_g: null, ...more });
const one = (name: string, amount: number | null, unit: string | null, more = {}) => linesFor({ base_servings: 2, ingredients: [ing(name, amount, unit, more)] }, 2, foods)[0];

test('the table points at foods that exist, and no name is in it twice', () => {
  const seen = new Set<string>();
  for (const [id, names] of ingredientFoods) {
    assert.ok(foods.has(`frida:${id}`), `${id} ${names}`);
    for (const n of names.split(', ')) { assert.ok(!seen.has(n) && !notCounted.has(n), n); seen.add(n); }
  }
});

test('a name is found in the ways recipes write it', () => {
  const ref = (n: string) => { const k = knownFood(n).known; return k && k !== 'not-counted' ? k.ref : k; };
  assert.equal(ref('Frisk mozzarella'), 'frida:1299');
  assert.equal(ref('soltørrede tomater i olie'), 'frida:169');
  assert.equal(ref('olie til stegning'), 'frida:1483');
  assert.equal(ref('håndfuld bredbladet persille, finthakket'), 'frida:8');
  assert.equal(ref('lime, saften heraf'), 'frida:268');
  assert.equal(ref('salt og friskkværnet peber'), 'not-counted');
  assert.equal(ref('surdej'), null);
  assert.deepEqual(namesFor('liter grøntsagsbouillon').unit, 'l');
});

test('amounts become grams', () => {
  const grams = (name: string, amount: number | null, unit: string | null) => one(name, amount, unit).g;
  assert.equal(grams('hakket oksekød', 0.5, 'kg'), 500);
  assert.equal(grams('hvidløg', 3, 'fed'), 12);
  assert.equal(grams('olivenolie', 2, 'spsk'), 27.6);
  assert.equal(grams('hvedemel', 1, 'dl'), 60);
  assert.equal(grams('kikærter', 2, 'dåser'), 480);
  assert.equal(grams('liter grøntsagsbouillon', 1, null), 1000);
  assert.equal(grams('håndfulde frisk koriander', 2, null), 20);
  assert.equal(grams('olie til stegning', null, null), 10);
  assert.equal(grams('laks', 2, 'pakker'), null, 'a unit that says nothing about the weight');
  assert.equal(gramsFor(1, 'bundt', {}), null);
});

test('a person\'s own choice wins, and lines scale with the number of persons', () => {
  assert.equal(one('surdej', 100, 'g', { food_ref: 'frida:319' }).food?.ref, 'frida:319');
  assert.equal(one('løg', 1, null, { food_ref: 'none' }).counted, false);
  assert.equal(one('løg', 1, null, { food_g: 200 }).g, 200);
  const recipe = { base_servings: 2, ingredients: [ing('pasta', 200, 'g'), ing('smør', 10, 'g', { scales: false })] };
  assert.deepEqual(linesFor(recipe, 4, foods).map((l) => l.g), [400, 10]);
});

test('per person, with the ingredients that are not in the numbers', () => {
  const lines = linesFor({ base_servings: 2, ingredients: [ing('pasta', 200, 'g'), ing('surdej', 100, 'g'), ing('salt')] }, 2, foods);
  const { nutrition, missing } = perPerson(lines, 2);
  assert.equal(Math.round(nutrition.kcal), Math.round(foods.get('frida:305')!.kcal));
  assert.deepEqual(missing, ['surdej']);
  assert.equal(lines.filter(isMissing).length, 1);
  assert.equal(itemsFrom(lines).length, 1);
});

test('an edited ingredient keeps the choice only while it is still the same', () => {
  const before = { name: 'Løg', amount: 2, unit: null, food_ref: 'frida:716', food_g: 150 };
  assert.deepEqual(keptFood(before, { name: 'løg', amount: 2, unit: null }), { food_ref: 'frida:716', food_g: 150 });
  assert.deepEqual(keptFood(before, { name: 'løg', amount: 3, unit: null }), { food_ref: 'frida:716', food_g: null });
  assert.deepEqual(keptFood(before, { name: 'porre', amount: 2, unit: null }), { food_ref: null, food_g: null });
  assert.deepEqual(keptFood(undefined, { name: 'løg', amount: 2, unit: null }), { food_ref: null, food_g: null });
});

const day = (left: number, budget = 2000) => ({ left, budget });
test('portions follow what each has left', () => {
  // 1,840 g at 1.64 kcal per gram.
  const p = suggestPortions(1840, 3018, [{ person: 'camilla', day: day(600) }, { person: 'jonas', day: day(1000) }]);
  assert.deepEqual(p, { camilla: 270, jonas: 450 });
});
test('a spent day still gets a dinner, and a small dish is shared in the same proportion', () => {
  assert.equal(suggestPortions(1000, 1000, [{ person: 'jonas', day: day(-300) }]).jonas, 400);
  const p = suggestPortions(500, 1000, [{ person: 'camilla', day: day(800) }, { person: 'jonas', day: day(1600) }]);
  assert.ok(p.camilla + p.jonas <= 500);
  assert.ok(Math.abs(p.jonas / p.camilla - 2) < 0.1);
});
test('without a budget the dish is shared equally, and sides count first', () => {
  assert.equal(suggestPortions(1200, 1500, [{ person: 'jonas', day: null }], 4).jonas, 300);
  assert.equal(suggestPortions(1000, 1000, [{ person: 'jonas', day: day(1000), taken: 150 }]).jonas, 600);
  assert.deepEqual(suggestPortions(0, 1000, [{ person: 'jonas', day: null }]), {});
});

test('sides are toppings, and only worth it with a real difference', () => {
  const named = (n: string) => one(n, 1, 'g').food!.name;
  for (const n of ['parmesan', 'brød', 'flute', 'naan', 'nachos', 'feta', 'avocado']) assert.ok(isSide(named(n)), n);
  for (const n of ['olivenolie', 'burgerboller', 'tortillas', 'pasta', 'flødeost']) assert.ok(!isSide(named(n)), n);
  assert.equal(sidesFor({ person: 'jonas', day: day(700) }, { person: 'camilla', day: day(600) }), null);
  assert.deepEqual(sidesFor({ person: 'camilla', day: day(400) }, { person: 'jonas', day: day(900) }), { person: 'jonas', more: 500 });
  assert.equal(sidesFor({ person: 'camilla', day: null }, { person: 'jonas', day: day(900) }), null);
});

const item = (g: number, kcal: number): Item => ({ ref: null, name: 'Ret', g, kcal, protein: 0, carbs: 0, fat: 0 });
const meal = (m: Partial<Meal>): Meal => ({
  id: 'm', date: '2027-01-06', time: '18:30', type: 'dinner', source: 'search', title: 'Ret', confidence: 'high', recipeId: null, totalG: 1000, items: [item(1000, 100)],
  portions: [{ person: 'jonas', portionG: 1000, kcal: 1000, protein: 0, carbs: 0, fat: 0 }], ...m,
});
test('kcal per 100 g uses the finished weight', () => assert.equal(kcalPer100([item(500, 400)], 1000), 200));
test('a share of a dish opens in the dinner sheet', () => {
  assert.equal(isShared(meal({})), false);
  assert.equal(isShared(meal({ source: 'recipe' })), true);
  assert.equal(isShared(meal({ totalG: 2000 })), true);
});
test('what is left leaves out the meal being changed', () => {
  const week = {
    profile: { sex: 'male' as const, birthYear: 1990, heightCm: 180, activity: 'light' as const, minKcal: null, ceilingPct: 110, activePct: 50 },
    goal: { startKg: 85, targetKg: 80, paceKg: 0.5, startDate: '2027-01-04', training: { strength: 0, cardio: 0, mobility: 0 } },
    weightKg: 85, meals: [meal({})], person: 'jonas' as const, active: {}, reserved: {},
  };
  const all = dayLeft(week, '2027-01-06', '2027-01-06');
  const without = dayLeft(week, '2027-01-06', '2027-01-06', 'm');
  assert.equal(all.left, all.budget - 1000);
  assert.equal(without.left, without.budget);
});
