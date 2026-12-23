import assert from 'node:assert/strict';
import test from 'node:test';
import { calculate, dinnerText, validate, type GoalInput } from '../src/components/strandparken/lib/kalorier/model.ts';
import { parseSundhedPath } from '../src/components/strandparken/lib/routes.ts';

const TODAY = '2026-12-23';
const base: GoalInput = { sex: 'female', age: 35, heightCm: 168, weightKg: 75, activity: 'light', loseKg: 4, targetDate: '2027-02-17' }; // 56 days

test('calculate: maintenance from Mifflin-St Jeor, deficit from kg and days', () => {
  const t = calculate(base, TODAY);
  assert.equal(t.maintenance, Math.round((10 * 75 + 6.25 * 168 - 5 * 35 - 161) * 1.375));
  assert.equal(t.days, 56);
  assert.equal(t.kcal, Math.round(t.maintenance - (4 * 7700) / 56));
  assert.equal(t.limited, false);
  assert.equal(t.achievableKg, 4);
});

test('calculate: macros add up to the kcal and dinner gets its share', () => {
  const t = calculate(base, TODAY);
  const sum = t.macros.protein * 4 + t.macros.carbs * 4 + t.macros.fat * 9;
  assert.ok(Math.abs(sum - t.kcal) <= 10);
  assert.equal(t.macros.protein, Math.round(1.8 * 75));
  assert.equal(t.dinner.kcal, Math.round(t.kcal * 0.35));
});

test('calculate: a goal that needs too little food is held at the floor and reports what is reachable', () => {
  const t = calculate({ ...base, loseKg: 20 }, TODAY);
  assert.equal(t.kcal, 1200);
  assert.equal(t.limited, true);
  assert.ok(t.achievableKg < 20 && t.achievableKg > 0);
});

test('calculate: no kg means maintenance; a negative goal eats above it', () => {
  assert.equal(calculate({ ...base, loseKg: 0 }, TODAY).kcal, calculate(base, TODAY).maintenance);
  const gain = calculate({ ...base, loseKg: -3 }, TODAY);
  assert.ok(gain.kcal > gain.maintenance && !gain.limited);
});

test('validate: rejects out-of-range data and a date less than a week away', () => {
  assert.equal(validate(base, TODAY).ok, true);
  assert.equal(validate({ ...base, weightKg: NaN }, TODAY).ok, false);
  assert.equal(validate({ ...base, age: 10 }, TODAY).ok, false);
  assert.equal(validate({ ...base, targetDate: '2026-12-25' }, TODAY).ok, false);
  assert.equal(validate({ ...base, loseKg: 0, targetDate: '2026-12-25' }, TODAY).ok, true);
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
