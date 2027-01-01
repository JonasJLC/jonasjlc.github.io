import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  confidenceFor, dayTotals, foodFromOff, foodsFromFrida, gramsOf, isBarcode, itemsEaten, mealTypeAt, readItems, recentItems, sameAsYesterday, searchFoods, sumItems, titleFor, weekFor,
  type Item, type Meal,
} from '../src/components/strandparken/lib/food/model.ts';
import { emptyForm, readForm } from '../src/components/strandparken/lib/budget/form.ts';

const foods = foodsFromFrida(JSON.parse(readFileSync(new URL('../src/components/strandparken/lib/food/frida.json', import.meta.url), 'utf8')));
const item = (name: string, g: number, kcal = 100, ref: string | null = `frida:${name}`): Item => ({ ref, name, g, kcal, protein: 10, carbs: 5, fat: 2 });
const meal = (date: string, time: string, type: Meal['type'], items: Item[], portionG = gramsOf(items)): Meal => {
  const totalG = gramsOf(items);
  const s = sumItems(items);
  const f = portionG / totalG;
  return {
    id: `${date}${time}`, date, time, type, source: 'search', title: titleFor(items), confidence: 'high', recipeId: null, totalG, items,
    portions: [{ person: 'jonas', portionG, kcal: s.kcal * f, protein: s.protein * f, carbs: s.carbs * f, fat: s.fat * f }],
  };
};

test('the Frida file has the foods, with numbers that make sense', () => {
  assert.equal(foods.length, 1390);
  assert.equal(new Set(foods.map((f) => f.ref)).size, 1390);
  assert.deepEqual(foods.find((f) => f.ref === 'frida:1'), { ref: 'frida:1', name: 'Jordbær, rå', kcal: 35.3, protein: 0.7, carbs: 6.1, fat: 0.6 });
});

test('totals and the day', () => {
  const s = sumItems([item('a', 150, 200), item('b', 50, 100)]);
  assert.deepEqual(s, { kcal: 350, protein: 20, carbs: 10, fat: 4 });
  const meals = [meal('2027-01-04', '08:00', 'breakfast', [item('a', 100)]), meal('2027-01-04', '12:00', 'lunch', [item('b', 200)], 100)];
  assert.equal(dayTotals(meals, 'jonas', '2027-01-04')?.kcal, 200);
  assert.equal(dayTotals(meals, 'camilla', '2027-01-04'), null);
  assert.equal(dayTotals(meals, 'jonas', '2027-01-05'), null);
});

test('search puts used foods first, then the plain food, and reads Danish compounds', () => {
  const first = (q: string, recent: Item[] = []) => searchFoods(q, foods, recent)[0]?.food.name;
  assert.equal(first('skyr'), 'Skyr, 0.2 % fedt');
  assert.match(first('æg')!, /^Æg/);
  assert.match(first('kyllingebryst')!, /^Kylling, bryst/);
  assert.equal(searchFoods('xyzzy', foods, []).length, 0);
  const used = item('Skyr med vanilje', 200);
  assert.deepEqual(searchFoods('skyr', foods, [used])[0], { food: { ref: used.ref, name: used.name, kcal: 100, protein: 10, carbs: 5, fat: 2 }, g: 200, recent: true });
  assert.equal(searchFoods('', foods, [used]).length, 1);
});

test('recent items come newest first and only once', () => {
  const meals = [meal('2027-01-02', '12:00', 'lunch', [item('a', 100), item('b', 50)]), meal('2027-01-03', '12:00', 'lunch', [item('a', 80)])];
  assert.deepEqual(recentItems(meals, 'jonas').map((i) => [i.name, i.g]), [['a', 80], ['b', 50]]);
  assert.deepEqual(recentItems(meals, 'camilla'), []);
});

test('"som i går" takes the same meal type, and a share of a shared dish', () => {
  const y = meal('2027-01-03', '12:00', 'lunch', [item('a', 300), item('b', 100)], 100);
  const meals = [y, meal('2027-01-03', '18:00', 'dinner', [item('c', 100)]), meal('2027-01-02', '12:00', 'lunch', [item('d', 100)])];
  assert.equal(sameAsYesterday(meals, 'jonas', 'lunch', '2027-01-03'), y);
  assert.equal(sameAsYesterday(meals, 'jonas', 'snack', '2027-01-03'), null);
  assert.equal(sameAsYesterday(meals, 'camilla', 'lunch', '2027-01-03'), null);
  assert.deepEqual(itemsEaten(y, 'jonas').map((i) => i.g), [75, 25]);
});

test('meal type, title and confidence', () => {
  assert.deepEqual(['07:30', '12:00', '15:00', '18:30', '23:00', '02:00'].map(mealTypeAt), ['breakfast', 'lunch', 'snack', 'dinner', 'snack', 'snack']);
  assert.equal(titleFor([item('Skyr, 0.2 % fedt', 1), item('Blåbær, rå', 1), item('c', 1), item('d', 1)]), 'Skyr, Blåbær og 2 mere');
  assert.equal(confidenceFor('search', [item('a', 1)]), 'high');
  assert.equal(confidenceFor('search', [item('a', 1, 1, null)]), 'medium');
  assert.equal(confidenceFor('photo', [item('a', 1)]), 'medium');
});

test('barcodes are checked by their check digit', () => {
  for (const ok of ['5901234123457', '96385074', '036000291452']) assert.equal(isBarcode(ok), true, ok);
  for (const bad of ['5901234123456', '123', '', '59012341234571']) assert.equal(isBarcode(bad), false, bad);
});

test('an Open Food Facts product becomes a food', () => {
  const product = { product_name: 'Skyr', product_name_da: '', brands: 'Arla, Arla Foods', serving_quantity: '150', nutriments: { 'energy-kcal_100g': 63, proteins_100g: 11, carbohydrates_100g: '4.04', fat_100g: 0.2 } };
  assert.deepEqual(foodFromOff('1', { product }), { food: { ref: 'off:1', name: 'Skyr, Arla', kcal: 63, protein: 11, carbs: 4, fat: 0.2 }, g: 150 });
  assert.equal(foodFromOff('1', { product: { ...product, nutriments: { energy_100g: 418.4 } } })?.food.kcal, 100);
  assert.equal(foodFromOff('1', { product: { ...product, nutriments: {} } }), null);
  assert.equal(foodFromOff('1', { status: 0 }), null);
});

test('broken ingredients from the database are dropped', () => {
  assert.deepEqual(readItems([item('a', 10), { name: 'b' }, null, { ...item('c', 0) }]).map((i) => i.name), ['a']);
  assert.deepEqual(readItems('x'), []);
});

test('the week counts what was logged', () => {
  const { profile, goal } = readForm({ ...emptyForm, birthYear: '1990', height: '170', weight: '75', target: '70' }, null, '2027-01-04');
  const empty = weekFor({ profile, goal, weightKg: 75, meals: [], person: 'jonas', active: {}, reserved: {} }, '2027-01-04');
  const meals = [meal('2027-01-04', '08:00', 'breakfast', [item('a', 300)])];
  const week = weekFor({ profile, goal, weightKg: 75, meals, person: 'jonas', active: {}, reserved: {} }, '2027-01-04');
  assert.equal(week.leftToday, empty.leftToday! - 300);
  assert.equal(week.left, empty.left - 300);
});
