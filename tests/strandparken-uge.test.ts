import assert from 'node:assert/strict';
import test from 'node:test';
import type { CalEvent } from '../src/components/strandparken/lib/calendar/model.ts';
import type { Meal } from '../src/components/strandparken/lib/food/model.ts';
import type { Habit } from '../src/components/strandparken/lib/habits/model.ts';
import { habitPercent, looksLikeEatingOut, suggestReservations, timeline, weekRange, weightChange } from '../src/components/strandparken/lib/uge/model.ts';

const event = (title: string, start: string, end: string, allDay = false): CalEvent => ({ sourceId: 's', title, start, end, allDay, color: 'cal-1', shared: false, mine: true, stale: false });

test('titles that look like a party or a dinner out', () => {
  for (const t of ['Mormors fødselsdag', 'Sommerfest på kontoret', 'Middag hos Anna', 'Fest', 'Julefrokost', 'Ude at spise', 'Spise ude med Bo']) assert.equal(looksLikeEatingOut(t), true, t);
  for (const t of ['Eftermiddag med mor', 'Formiddagskaffe', 'Festival', 'Tandlæge', 'Styrkehold']) assert.equal(looksLikeEatingOut(t), false, t);
});

test('one suggestion per day, from today to Sunday, until it is decided', () => {
  const thu = '2027-01-14';
  const events = [
    event('Fest', '2027-01-13T18:00:00Z', '2027-01-13T22:00:00Z'), event('Fødselsdag', '2027-01-16', '2027-01-17', true),
    event('Middag', '2027-01-16T17:00:00Z', '2027-01-16T20:00:00Z'), event('Fest', '2027-01-18T18:00:00Z', '2027-01-18T20:00:00Z'),
  ];
  const dinners = { '2027-01-15': 'Ude at spise', '2027-01-17': 'Lasagne' };
  assert.deepEqual(suggestReservations(events, dinners, [], thu).map((r) => [r.date, r.reason]), [['2027-01-15', 'Ude at spise'], ['2027-01-16', 'Fødselsdag']]);
  const decided = [{ date: '2027-01-15', kcal: 0, reason: 'x' }, { date: '2027-01-16', kcal: 400, reason: 'x' }];
  assert.deepEqual(suggestReservations(events, dinners, decided, thu), []);
  // A party past midnight belongs to the evening it starts.
  assert.deepEqual(suggestReservations([event('Fest', '2027-01-14T19:00:00Z', '2027-01-15T01:00:00Z')], {}, [], thu).map((r) => r.date), [thu]);
});

test('habits in percent count own and shared ones up to today', () => {
  const habit = (id: string, owner: Habit['owner']): Habit => ({ id, owner, title: id, tracking: 'manual', frequency: { kind: 'daily' }, rule: null, color: 'sage', icon: null, reminderTime: null, archivedAt: null, createdAt: '2026-12-01T08:00:00Z' });
  const done = (habitId: string, date: string) => ({ habitId, date, completedBy: 'b' as const, source: 'manual' as const });
  const habits = [habit('x', 'b'), habit('y', 'both'), habit('z', 'a')];
  assert.equal(habitPercent(habits, [done('x', '2027-01-11'), done('y', '2027-01-12'), done('z', '2027-01-12')], 'b', '2027-01-11', '2027-01-12'), 50);
  assert.equal(habitPercent([], [], 'b', '2027-01-11', '2027-01-12'), null);
});

test('the weight compares two 7-day means', () => {
  const w = [{ date: '2027-01-02', kg: 75 }, { date: '2027-01-06', kg: 74.8 }, { date: '2027-01-09', kg: 74.4 }, { date: '2027-01-14', kg: 74.6 }];
  assert.equal(weightChange(w, '2027-01-14'), -0.4);
  assert.equal(weightChange(w.slice(2), '2027-01-14'), null);
});

test('the week as text', () => {
  assert.equal(weekRange('2027-01-11'), '11.–17. januar');
  assert.equal(weekRange('2026-12-28'), '28. december – 3. januar');
});

test('the day in the order it happens; the planned dinner goes when one is logged', () => {
  const n = { kcal: 340, protein: 30, carbs: 1, fat: 1 };
  const meal = (time: string, type: Meal['type'], person: 'jonas' | 'camilla' = 'jonas'): Meal => ({ id: time, date: '2027-01-14', time, type, source: 'search', title: 'Skyr', confidence: 'high', recipeId: null, totalG: 100, items: [], portions: [{ person, portionG: 100, ...n }] });
  const health = { date: '2027-01-14', sleep_score: 82, sources: { sleep_score: 'oura' as const }, detail: { sleep_detail: { asleep: 460, end: '2027-01-14T07:05' }, recovery: { readiness: 81 }, training: { workouts: [{ type: 'strength_training', start: '2027-01-14T17:30', min: 55 }] } } };
  const input = { date: '2027-01-14', today: '2027-01-14', person: 'jonas' as const, health, dinner: 'Pasta' };
  const day = timeline({ ...input, meals: [meal('12:15', 'lunch'), meal('07:45', 'breakfast'), meal('10:00', 'snack', 'camilla')] });
  assert.deepEqual(day.map((e) => [e.time, e.kind, e.text]), [
    ['07:05', 'sleep', 'Søvn 7 t 40 m · søvnscore 82 · readiness 81'], ['07:45', 'meal', 'Skyr · 340 kcal · 30 g protein'],
    ['12:15', 'meal', 'Skyr · 340 kcal · 30 g protein'], ['17:30', 'workout', 'Styrke · 55 min'], ['18:30', 'dinner', 'Pasta'],
  ]);
  assert.equal(timeline({ ...input, meals: [meal('19:00', 'dinner')] }).some((e) => e.kind === 'dinner'), false);
  assert.deepEqual(timeline({ ...input, today: '2027-01-15', health: null, meals: [] }), []);
});
