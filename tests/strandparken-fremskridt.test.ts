import assert from 'node:assert/strict';
import test from 'node:test';
import { targetsFor, type Goal, type Profile } from '../src/components/strandparken/lib/budget/model.ts';
import type { Meal, WeekData } from '../src/components/strandparken/lib/food/model.ts';
import { weekResults, weightSeries, type Progress } from '../src/components/strandparken/lib/fremskridt/model.ts';
import { addDays } from '../src/components/strandparken/lib/madplan/dates.ts';
import { isFremskridt, parseSundhedPath, sundhedFremskridtHref } from '../src/components/strandparken/lib/routes.ts';

// A Wednesday; the week before starts on 2027-01-04.
const TODAY = '2027-01-13';
const LAST = '2027-01-04';
const profile: Profile = { sex: 'male', birthYear: 1990, heightCm: 180, activity: 'light', minKcal: null, ceilingPct: 25, activePct: 50 };
const goal: Goal = { startKg: 84, targetKg: 78, paceKg: 0.5, startDate: '2026-12-01', training: { strength: 2, cardio: 0, mobility: 0 } };
const normal = targetsFor(profile, goal, 84, TODAY).day;
const meal = (date: string, kcal: number): Meal => ({ id: date, date, time: '12:00', type: 'lunch', source: 'search', title: 'x', confidence: 'high', recipeId: null, totalG: 100, items: [], portions: [{ person: 'jonas', portionG: 100, kcal, protein: 0, carbs: 0, fat: 0 }] });
const progress = (kcal: number[], over: Partial<Progress> = {}, g = goal): Progress => {
  const pauses = over.pauses ?? [];
  const week: WeekData = { profile, goal: g, weightKg: 84, person: 'jonas', active: {}, reserved: {}, pauses, meals: kcal.map((k, i) => meal(addDays(LAST, i), k)) };
  return { week, goals: g.training, watch: {}, manual: [], habits: [], completions: [], who: 'b', pauses, ...over };
};
const week = (kcal: number[], over?: Partial<Progress>, g?: Goal) => weekResults(progress(kcal, over, g), [{ date: LAST, kg: 84 }], TODAY);

test('the weight line is the mean of 7 days, with the weigh-ins kept', () => {
  const s = weightSeries([{ date: '2027-01-01', kg: 80 }, { date: '2027-01-03', kg: 82 }, { date: '2027-01-12', kg: 79 }], '2027-01-01', TODAY);
  assert.equal(s.length, 12);
  assert.deepEqual(s[2], { date: '2027-01-03', raw: 82, mean: 81 });
  assert.deepEqual(s[7], { date: '2027-01-08', raw: null, mean: 82 });
  assert.equal(s[9].mean, null);
  assert.deepEqual(weightSeries([{ date: '2026-01-01', kg: 80 }], '2027-01-01', TODAY), []);
});

test('a week keeps its budget within 3 percent', () => {
  const [w] = week(Array(7).fill(normal + 20));
  assert.deepEqual([w.monday, w.budget?.kept, w.budget?.total], [LAST, true, normal * 7]);
  assert.equal(week(Array(7).fill(normal * 1.05))[0].budget?.kept, false);
  assert.equal(week(Array(7).fill(normal * 0.8))[0].budget?.kept, true);
});

test('to gain weight is to eat enough', () => {
  const gain = { ...goal, targetKg: 90 };
  const day = targetsFor(profile, gain, 84, TODAY).day;
  assert.equal(week(Array(7).fill(day * 0.9), {}, gain)[0].budget?.kept, false);
  assert.equal(week(Array(7).fill(day * 1.1), {}, gain)[0].budget?.kept, true);
});

test('too few logged days say nothing about the budget, and a pause needs fewer', () => {
  const manual = [{ date: LAST, type: 'strength' as const }];
  assert.equal(week(Array(4).fill(normal), { manual })[0].budget, null);
  const pauses = [{ id: 'p', from: addDays(LAST, 3), to: addDays(LAST, 6), reason: 'holiday' as const }];
  const [w] = week(Array(3).fill(normal), { manual, pauses });
  assert.equal(w.budget?.total, normal * 3);
  assert.deepEqual(w.training, [{ type: 'strength', done: 1, goal: 1 }]);
});

test('weeks run from the newest finished one to the first with anything in it', () => {
  const manual = [{ date: addDays(LAST, -14), type: 'strength' as const }, { date: TODAY, type: 'strength' as const }];
  assert.deepEqual(week([], { manual }).map((w) => w.monday), [LAST, addDays(LAST, -7), addDays(LAST, -14)]);
  assert.deepEqual(week([]), []);
});

test('the page belongs to Ugen and keeps the person', () => {
  assert.equal(sundhedFremskridtHref('camilla'), '#sundhed/fremskridt/camilla');
  assert.ok(isFremskridt(['fremskridt']) && !isFremskridt(['uge']));
  assert.deepEqual(parseSundhedPath(['fremskridt', 'camilla']), { tab: 'uge', person: 'camilla' });
});
