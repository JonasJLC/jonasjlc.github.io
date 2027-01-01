import assert from 'node:assert/strict';
import test from 'node:test';
import type { CalEvent } from '../src/components/strandparken/lib/calendar/model.ts';
import { guessType, titleKey, toConfirm, trainingDay, trainingWeek, workoutType, type Titles } from '../src/components/strandparken/lib/training/model.ts';
import { timeline } from '../src/components/strandparken/lib/uge/model.ts';

const MON = '2027-01-04';
const TUE = '2027-01-05';
const at = (title: string, date: string, from: string, to: string): CalEvent =>
  ({ sourceId: 's', title, start: `${date}T${from}:00.000Z`, end: `${date}T${to}:00.000Z`, allDay: false, color: 'cal-1', shared: false, mine: true, stale: false });
const spin = at('Spinning m. Lars', TUE, '16:00', '17:00'); // 17:00 in Copenhagen
const titles: Titles = { [titleKey('Spinning m. Lars')]: 'cardio' };

test('titles that sound like training', () => {
  const is = { 'Spinning m. Lars': 'cardio', 'Løb 5 km': 'cardio', Løbetur: 'cardio', Intervalløb: 'cardio', Padel: 'cardio', 'Styrke ben': 'strength', 'Træning': 'strength', 'Fodboldtræning': 'cardio', 'Hot Yoga': 'mobility', CrossFit: 'strength' };
  for (const [t, type] of Object.entries(is)) assert.equal(guessType(t), type, t);
  for (const t of ['Forløb med kunde', 'Hundetræning', 'Oplæring', 'Løbende møde', 'Tandlæge', 'Brunch', 'Strækningsanlæg', 'Cykelsmed']) assert.equal(guessType(t), null, t);
});

test('a title is asked about once, and only while it is still to come', () => {
  assert.deepEqual(toConfirm([spin], {}, MON), { title: 'Spinning m. Lars', guess: 'cardio' });
  assert.equal(toConfirm([spin], titles, MON), null);
  assert.equal(toConfirm([spin], { [titleKey(spin.title)]: 'none' }, MON), null);
  assert.equal(toConfirm([spin], {}, '2027-01-06'), null);
});

test('workouts from the watch', () => {
  assert.equal(workoutType({ type: 'strength_training', min: 45 }), 'strength');
  assert.equal(workoutType({ type: 'indoor_cycling', min: 45 }), 'cardio');
  assert.equal(workoutType({ type: 'yoga' }), 'mobility');
  assert.equal(workoutType({ type: 'walking', min: 60 }), null);
  assert.equal(workoutType({ type: 'running', min: 4 }), null, 'too short to be a session');
});

test('the calendar\'s training is done when the watch has one of that type', () => {
  const day = trainingDay(TUE, [spin], titles, { [TUE]: [{ type: 'cycling', start: `${TUE}T17:02`, min: 55 }] }, []);
  assert.deepEqual(day.planned, [{ title: 'Spinning m. Lars', type: 'cardio', time: '17:00', done: true }]);
  assert.equal(day.done.cardio, 1);
  assert.equal(trainingDay(TUE, [spin], titles, { [TUE]: [{ type: 'strength_training', min: 40 }] }, []).planned[0].done, false);
  assert.deepEqual(trainingDay(TUE, [spin], {}, {}, []).planned, [], 'an event nobody has confirmed is not training');
});

test('a watch that only says "other" confirms the event it overlaps', () => {
  const w = (start: string) => ({ [TUE]: [{ type: 'other', start: `${TUE}T${start}`, min: 50 }] });
  assert.equal(trainingDay(TUE, [spin], titles, w('17:05'), []).done.cardio, 1);
  assert.equal(trainingDay(TUE, [spin], titles, w('08:00'), []).done.cardio, 0);
});

test('ticked by hand and seen by the watch is one workout', () => {
  const manual = [{ date: TUE, type: 'cardio' as const }];
  assert.equal(trainingDay(TUE, [], {}, {}, manual).done.cardio, 1);
  const both = trainingDay(TUE, [], {}, { [TUE]: [{ type: 'running', min: 30 }] }, manual);
  assert.deepEqual([both.done.cardio, both.watch.cardio], [1, 1]);
});

test('the week against its goals', () => {
  const week = trainingWeek(MON, TUE, { strength: 2, cardio: 1, mobility: 0 }, [spin], titles, { [MON]: [{ type: 'strength_training', min: 40 }], '2026-12-31': [{ type: 'running', min: 30 }] }, []);
  assert.deepEqual(week.items, [{ type: 'strength', done: 1, goal: 2 }, { type: 'cardio', done: 0, goal: 1 }]);
  assert.deepEqual(week.booked.map((b) => [b.date, b.title]), [[TUE, 'Spinning m. Lars']]);
});

test('the day shows what is booked, and not twice when the watch has it', () => {
  const show = (training: Parameters<typeof timeline>[0]['training'], workouts: { type: string; min: number }[] = []) =>
    timeline({ date: TUE, today: TUE, meals: [], person: 'jonas', dinner: null, training, health: { date: TUE, sources: {}, detail: { training: { workouts } } } as never }).map((e) => [e.label, e.text, e.planned]);
  const p = { title: 'Spinning', type: 'cardio' as const, time: '17:00' };
  assert.deepEqual(show([{ ...p, done: false }]), [['Planlagt · Kalender', 'Spinning', true]]);
  assert.deepEqual(show([{ ...p, done: true }]), [['Træning', 'Spinning', false]]);
  assert.equal(show([{ ...p, done: true }], [{ type: 'cycling', min: 50 }]).length, 1);
});
