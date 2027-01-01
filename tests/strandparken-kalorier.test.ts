import assert from 'node:assert/strict';
import test from 'node:test';
import { bmr, dinnerText, macrosFor } from '../src/components/strandparken/lib/kalorier/model.ts';
import { parseSundhedPath } from '../src/components/strandparken/lib/routes.ts';

test('bmr: Mifflin-St Jeor for both sexes', () => {
  assert.equal(bmr({ sex: 'female', age: 35, heightCm: 168, weightKg: 75 }), 750 + 1050 - 175 - 161);
  assert.equal(bmr({ sex: 'male', age: 35, heightCm: 168, weightKg: 75 }), 750 + 1050 - 175 + 5);
});

test('macrosFor: adds up to the kcal, with 1.8 g protein a kg', () => {
  const m = macrosFor(1800, 75);
  assert.equal(m.protein, 135);
  assert.ok(Math.abs(m.protein * 4 + m.carbs * 4 + m.fat * 9 - 1800) <= 10);
});

test('dinnerText keeps the macros and shortens the title to 120 characters', () => {
  assert.equal(dinnerText('Kylling med ris', 648.4, { protein: 45, carbs: 70, fat: 18 }), 'Kylling med ris · 648 kcal · P45 K70 F18');
  const long = dinnerText('x'.repeat(200), 650, { protein: 45, carbs: 70, fat: 18 });
  assert.equal(long.length, 120);
  assert.ok(long.endsWith('· 650 kcal · P45 K70 F18'));
});

test('the Mål tab has a route', () => {
  assert.deepEqual(parseSundhedPath(['maal']), { tab: 'maal', person: null });
});
