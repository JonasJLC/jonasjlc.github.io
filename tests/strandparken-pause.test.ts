import assert from 'node:assert/strict';
import test from 'node:test';
import { planWeek, type DayInput, type WeekRules } from '../src/components/strandparken/lib/budget/model.ts';
import { coach, type Facts } from '../src/components/strandparken/lib/coach/model.ts';
import { addDays, weekDays } from '../src/components/strandparken/lib/madplan/dates.ts';
import { endedPause, justBack, pauseError, pauseOn, pausePeriod, type Pause } from '../src/components/strandparken/lib/pause/model.ts';
import { goalsIn } from '../src/components/strandparken/lib/training/model.ts';
import { habitPercent } from '../src/components/strandparken/lib/uge/model.ts';

// 2027-01-11 is a Monday.
const MONDAY = '2027-01-11';
const day = (n: number) => addDays(MONDAY, n);
const pause = (from: string, to: string, id = 'p'): Pause => ({ id, from, to, reason: 'holiday' });
const rules: WeekRules = { day: 2000, min: 1500, ceilingPct: 25, activePct: 50, expectedActive: 300 };
const week = (pauses: Pause[], eaten: Record<string, number>, today: string) =>
  planWeek(rules, Object.fromEntries(weekDays(MONDAY).map((d): [string, DayInput] => [d, { eaten: eaten[d] ?? null, paused: pauseOn(pauses, d) !== null }])), today, MONDAY);

test('the first day back starts afresh, whatever was eaten before and during the pause', () => {
  const w = week([pause(day(1), day(3))], { [day(0)]: 4000, [day(2)]: 5000 }, day(4));
  assert.deepEqual(w.days.map((d) => d.budget), [2000, 0, 0, 0, 2000, 2000, 2000]);
  assert.deepEqual([w.total, w.left, w.leftToday], [6000, 6000, 2000]);
});

test('before a pause the days that are left share their own budget', () => {
  const w = week([pause(day(3), day(9))], { [day(0)]: 2400 }, day(1));
  assert.deepEqual(w.days.map((d) => d.budget), [2000, 1800, 1800, 0, 0, 0, 0]);
  assert.deepEqual([w.total, w.left], [6000, 3600]);
});

test('in a pause there is no budget, and a past week counts its other days', () => {
  const p = [pause(day(2), day(3))];
  const inside = week(p, { [day(0)]: 2100 }, day(2));
  assert.deepEqual([inside.total, inside.left, inside.leftToday], [0, 0, null]);
  const past = week(p, { [day(0)]: 2100, [day(2)]: 9000 }, day(8));
  assert.deepEqual([past.total, past.left], [10000, -100]);
});

test('extra activity counts only in its own part of the week', () => {
  const inputs = Object.fromEntries(weekDays(MONDAY).map((d): [string, DayInput] => [d, { eaten: null, active: d <= day(4) ? 700 : null, paused: d === day(2) }]));
  assert.equal(planWeek(rules, inputs, day(4), MONDAY).credit, 400);
  assert.equal(planWeek(rules, inputs, day(9), MONDAY).credit, 800);
});

test('a new pause is checked', () => {
  const today = day(2);
  assert.equal(pauseError(day(2), day(5), [], today), null);
  assert.equal(pauseError(day(2), '', [], today), 'Vælg en første og en sidste dag.');
  assert.match(pauseError(day(5), day(4), [], today)!, /efter/);
  assert.match(pauseError(day(0), day(1), [], today)!, /gået/);
  assert.match(pauseError(addDays(today, -30), day(5), [], today)!, /29 dage/);
  assert.match(pauseError(day(2), addDays(today, 400), [], today)!, /et år/);
  assert.match(pauseError(day(5), day(8), [pause(day(8), day(9))], today)!, /allerede/);
});

test('ending a pause gives today back, and a pause from today is removed', () => {
  const ended = endedPause(pause(day(0), day(6)), day(3))!;
  assert.equal(ended.to, day(2));
  assert.ok(justBack([ended], day(3)) && !justBack([ended], day(4)));
  assert.equal(endedPause(pause(day(3), day(6)), day(3)), null);
  assert.equal(pausePeriod(pause('2026-12-24', '2027-01-03')), '24. december til 3. januar');
});

test('the coach is quiet in a pause and says welcome back once, before anything else', () => {
  const facts: Facts = {
    today: MONDAY, now: '08:00', budget: { day: 2000, left: 2000, tomorrow: 2000, normal: 2000 }, pause: 'on', daysOff: [], adjusted: null, lastWeek: null, rested: null, training: [],
    week: { items: [], booked: [] }, events: [], steps: 0, stepGoal: 10000, habits: ['Kreatin'], logged: { breakfast: false, lunch: false, dinner: false }, dinner: null,
  };
  for (const now of ['08:00', '15:00', '17:00', '21:30']) {
    assert.equal(coach({ ...facts, now }), null);
    assert.equal(coach({ ...facts, now, pause: 'back' })?.text, 'Velkommen tilbage. Din uge starter forfra i dag med 2.000 kcal om dagen, så log dit første måltid.');
  }
  assert.match(coach({ ...facts, pause: null, now: '12:00', budget: { day: 2000, left: -300, tomorrow: null, normal: 2000 } })!.text, /pause fra i morgen/);
});

test('training goals shrink with the days, and habits missed in a pause do not count', () => {
  const goals = { strength: 2, cardio: 3, mobility: 0 };
  assert.deepEqual(goalsIn(goals, 7), goals);
  assert.deepEqual(goalsIn(goals, 4), { strength: 1, cardio: 2, mobility: 0 });
  assert.deepEqual(goalsIn(goals, 0), { strength: 0, cardio: 0, mobility: 0 });
  const habit = { id: 'k', title: 'K', tracking: 'manual' as const, owner: 'b' as const, frequency: { kind: 'daily' as const }, rule: null, color: 'sage', icon: null, reminderTime: null, archivedAt: null, createdAt: '2026-12-01T08:00:00Z' };
  const done = [{ habitId: 'k', date: day(0), completedBy: 'b' as const, source: 'manual' as const }];
  assert.equal(habitPercent([habit] as never, done as never, 'b', MONDAY, day(3)), 25);
  assert.equal(habitPercent([habit] as never, done as never, 'b', MONDAY, day(3), [pause(day(1), day(3))]), 100);
});
