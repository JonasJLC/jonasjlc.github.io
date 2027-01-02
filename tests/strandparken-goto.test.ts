import assert from 'node:assert/strict';
import test from 'node:test';
import { byUse, goToMeal, kcalOf, portionItem, scaled } from '../src/components/strandparken/lib/food/goto.ts';
import { sumItems, type Favorite, type Meal } from '../src/components/strandparken/lib/food/model.ts';

const wrap = portionItem('Kyllingewrap', 320, { kcal: 540, protein: 38, carbs: 45, fat: 21 })!;
const favorite = (name: string): Favorite => ({ id: name, name, items: [wrap] });

test('a typed portion gives its own numbers back', () => {
  const n = sumItems([wrap]);
  assert.deepEqual([n.kcal, n.protein, n.carbs, n.fat].map((v) => Math.round(v * 10) / 10), [540, 38, 45, 21]);
});

test('numbers that cannot be right for the weight are refused', () => {
  const n = { kcal: 540, protein: 38, carbs: 45, fat: 21 };
  assert.equal(portionItem('x', 50, n), null); // over 950 kcal per 100 g
  assert.equal(portionItem('x', 90, n), null); // more protein, carbs and fat than food
  assert.equal(portionItem('x', NaN, n), null);
  assert.equal(portionItem(' ', 320, n), null);
  assert.equal(portionItem('x', 320, { ...n, kcal: NaN }), null);
});

test('logging takes the portions eaten, and the meal of the hour', () => {
  const m = goToMeal(favorite('Wrap'), { id: 'm', person: 'jonas', date: '2027-01-02', time: '12:10', factor: 1.5 });
  assert.deepEqual([m.type, m.source, m.title, m.totalG, m.portions], ['lunch', 'favorite', 'Wrap', 480, [{ person: 'jonas', portionG: 480 }]]);
  assert.equal(Math.round(sumItems(m.items).kcal), 810);
  assert.equal(Math.round(kcalOf({ ...favorite('x'), items: scaled([wrap], 0.5) })), 270);
});

test('the most used come first', () => {
  const meal = { source: 'favorite', title: 'Skyr' } as Meal;
  assert.deepEqual(byUse([favorite('Wrap'), favorite('Skyr'), favorite('Burger')], [meal, { ...meal, source: 'search', title: 'Wrap' }]).map((f) => f.name), ['Skyr', 'Burger', 'Wrap']);
});
