import assert from 'node:assert/strict';
import test from 'node:test';
import frida from '../src/components/strandparken/lib/food/frida.json' with { type: 'json' };
import { confidenceFor, foodsFromFrida } from '../src/components/strandparken/lib/food/model.ts';
import { photoItems, pickedItem } from '../src/components/strandparken/lib/food/photo.ts';

const foods = foodsFromFrida(frida);
const one = (name: string, grams = 100, cooked = false) => photoItems([{ name, grams, cooked, sure: true }], foods)[0];
const kcal = (name: string, grams: number, cooked: boolean) => { const i = one(name, grams, cooked); return i.food ? Math.round((i.food.kcal * i.g) / 100) : null; };

test('cooked food counts as cooked: rice and pasta are not the dry ones', () => {
  assert.equal(one('ris', 180, true).food?.name, 'Ris, kogte');
  assert.equal(kcal('ris', 180, true), 240);
  assert.equal(one('spaghetti', 200, true).food?.name, 'Pasta, kogt');
  assert.equal(one('kartofler', 200, true).food?.name, 'Kartoffel, kogt');
  assert.equal(one('bulgur', 150, true).g, 60);
  assert.equal(one('quinoa', 100, true).g, 40);
  assert.equal(one('havregrød', 280, true).g, 40);
});

test('cooked meat and fish are turned into raw weight; what is not cooked, eggs and bread keep theirs', () => {
  assert.deepEqual([one('kyllingebryst', 150, true).food?.name, one('kyllingebryst', 150, true).g], ['Kylling, kød, rå', 200]);
  assert.equal(one('laks', 120, true).g, 160);
  assert.equal(one('laks', 120, false).g, 120);
  for (const n of ['æg', 'rugbrød', 'gulerod']) assert.equal(one(n, 50, true).g, 50, n);
});

test('everyday foods are found, unknown ones are left to the person, and salt and water are dropped', () => {
  const missing = ['æble', 'banan', 'tomat', 'agurk', 'avocado', 'smør', 'ost', 'skyr', 'mælk', 'olivenolie', 'mayonnaise', 'hakket oksekød', 'leverpostej', 'pizza', 'croissant', 'champignon'].filter((n) => !one(n).food);
  assert.deepEqual(missing, []);
  assert.equal(one('xyzret', 90).food, null);
  assert.deepEqual(photoItems([{ name: 'salt', grams: 1, cooked: false, sure: true }, { name: 'vand', grams: 200, cooked: false, sure: true }], foods), []);
  const beef = foods.find((f) => f.name === 'Oksekød, hakket, 8-12% fedt, rå')!;
  assert.equal(pickedItem({ name: 'bøf', grams: 150, cooked: true, sure: false }, beef).g, 200);
});

test('a photo is medium at best and low when something in it was a guess', () => {
  const item = { ...foods[0], g: 100 };
  assert.equal(confidenceFor('photo', [item]), 'medium');
  assert.equal(confidenceFor('photo', [item], true), 'low');
  assert.equal(confidenceFor('search', [item], true), 'high');
});
