import assert from 'node:assert/strict';
import test from 'node:test';
import { expectedActive, targetsFor, type Goal, type Profile } from '../src/components/strandparken/lib/budget/model.ts';
import { weeklyAdjustment } from '../src/components/strandparken/lib/coach/adjust.ts';
import { coach, type Facts } from '../src/components/strandparken/lib/coach/model.ts';
import type { Meal, WeekData } from '../src/components/strandparken/lib/food/model.ts';
import { addDays } from '../src/components/strandparken/lib/madplan/dates.ts';
import type { Pause } from '../src/components/strandparken/lib/pause/model.ts';

// 2027-01-11 is a Monday, 2027-01-13 a Wednesday.
const MONDAY = '2027-01-11';
const WEDNESDAY = '2027-01-13';
const facts = (over: Partial<Facts> = {}): Facts => ({
  today: WEDNESDAY, now: '12:00', budget: { day: 2000, left: 800, tomorrow: 1950, normal: 2000 }, pause: null, daysOff: [], adjusted: null, lastWeek: null, rested: null,
  training: [], week: { items: [], booked: [] }, events: [], steps: null, stepGoal: null, habits: [], logged: { breakfast: true, lunch: true, dinner: false }, dinner: null, ...over,
});
const say = (over: Partial<Facts>) => coach(facts(over))?.text ?? null;

test('nothing is said when nothing matters', () => assert.equal(say({}), null));

test('the morning has the budget, how rested, and the training', () => {
  const spin = { title: 'Spinning', type: 'cardio' as const, time: '17:00', done: false };
  assert.equal(say({ now: '07:30', rested: { name: 'readiness', value: 82 }, training: [spin] }), '2.000 kcal i dag, og readiness er 82. Spinning kl. 17.00 står i kalenderen.');
  assert.equal(say({ now: '07:30', rested: { name: 'Body Battery', value: 41 }, training: [spin] }), '2.000 kcal i dag, og Body Battery er 41. Tag Spinning kl. 17.00 i roligt tempo.');
  assert.equal(say({ now: '07:30' }), '2.000 kcal i dag. Log morgenmaden, når du har spist.');
});

test('Monday sums up the week before, and an adjustment goes first', () => {
  const lastWeek = { eaten: 13900, total: 14000, logged: 7, habits: 86, training: [{ type: 'strength' as const, done: 1, goal: 2 }] };
  const week = { items: [{ type: 'strength' as const, done: 0, goal: 2 }], booked: [] };
  assert.equal(say({ today: MONDAY, now: '08:00', lastWeek, week }), 'Sidste uge: 13.900 af 14.000 kcal, 1/2 styrkepas og 86 % af vanerne. Denne uge: 2.000 kcal om dagen og 2 styrkepas.');
  assert.equal(say({ today: MONDAY, now: '08:00', lastWeek, week, adjusted: { step: -80 } }), 'Vægten ligger højere, end din log siger, så budgettet er sat ned med 80 kcal om dagen. Spis 2.000 kcal på en normal dag fra nu af.');
  assert.equal(coach(facts({ today: MONDAY, now: '08:00', lastWeek: { ...lastWeek, logged: 0 } }))?.key, 'morning');
});

test('before dinner comes the portion, until it is logged', () => {
  const dinner = { title: 'Lasagne', recipe: true, portions: 1.2, kcal: 640 };
  assert.equal(say({ now: '16:45', dinner }), 'Tag 1,2 portioner Lasagne, ca. 640 kcal. Der er 800 kcal tilbage i dag.');
  assert.equal(say({ now: '15:00', dinner }), null);
  assert.equal(say({ now: '16:45', dinner, logged: { breakfast: true, lunch: true, dinner: true } }), null);
  assert.equal(say({ now: '16:45', dinner: { ...dinner, portions: null } }), 'Vej Lasagne, når retten er færdig, og få din portion. Der er 800 kcal tilbage i dag.');
  assert.equal(say({ now: '16:45', dinner: { ...dinner, recipe: false, portions: null } }), null);
});

test('over the budget, much left, steps and habits, one at a time and in that order', () => {
  const steps = { steps: 2400, stepGoal: 10000 };
  const over = { day: 2000, left: -250, tomorrow: 1890, normal: 2000 };
  assert.equal(say({ now: '15:00', ...steps, budget: over, habits: ['Kreatin'] }), 'Du er 250 kcal over i dag. Hold dig på 1.890 kcal i morgen, så passer ugen.');
  assert.match(say({ today: '2027-01-17', budget: over })!, /Ugen starter forfra i morgen med 2\.000 kcal/);
  assert.equal(say({ now: '15:00', budget: { ...over, left: 1200 } }), '1.200 kcal er tilbage, og kun aftensmaden mangler. Spis et mellemmåltid på ca. 300 kcal nu.');
  assert.equal(say({ now: '15:00', ...steps, habits: ['Kreatin'] }), 'Du er 3.000 skridt bagud. En gåtur på 30 minutter giver ca. 3.000.');
  assert.equal(say({ now: '15:00', steps: 5000, stepGoal: 10000, habits: ['Kreatin', 'Vitaminer'] }), '2 vaner mangler i dag: Kreatin og Vitaminer. Kryds af, når de er klaret.');
});

test('missing training gets the first free evening, and never for what is booked', () => {
  const week = { items: [{ type: 'strength' as const, done: 1, goal: 2 }], booked: [] };
  const event = (date: string, from: string, to: string) => ({ sourceId: 's', title: 'Møde', start: `${date}T${from}:00Z`, end: `${date}T${to}:00Z`, allDay: false, color: 'cal-1', shared: false, mine: true, stale: false });
  const busy = [event(WEDNESDAY, '16:00', '18:00')];
  assert.equal(say({ week, events: busy }), 'Du har nået 1 af 2 styrkepas. Torsdag er ledig, så læg 1 styrkepas dér.');
  assert.equal(say({ week }), 'Du har nået 1 af 2 styrkepas. Læg 1 ind senest søndag.');
  assert.equal(say({ week: { ...week, booked: [{ title: 'Styrke', type: 'strength', time: '17:00', done: false, date: '2027-01-15' }] } }), null);
  assert.equal(say({ today: '2027-01-12', week }), null);
});

test('every message has a number and at most two sentences, and never ties training to food', () => {
  const week = { items: [{ type: 'cardio' as const, done: 0, goal: 2 }], booked: [] };
  const all = [say({ now: '07:30' }), say({ budget: { day: 2000, left: -900, tomorrow: 1700, normal: 2000 }, week }), say({ week }), say({ now: '15:00', steps: 0, stepGoal: 10000 }), say({ now: '15:00', habits: ['A', 'B', 'C', 'D'] })];
  for (const t of all) {
    assert.ok(t && /\d/.test(t), String(t));
    assert.ok(t.replace(/\d\.\d|ca\.|kl\./g, '').split(/[.!?](?:\s|$)/).filter(Boolean).length <= 2, t);
  }
  assert.doesNotMatch(all[1]!, /træn|pas\b(?<!passer)|gåtur/);
});

// ---- The weekly adjustment

const profile: Profile = { sex: 'male', birthYear: 1990, heightCm: 180, activity: 'light', minKcal: null, ceilingPct: 25, activePct: 50 };
const goal: Goal = { startKg: 85, targetKg: 78, paceKg: 0.5, startDate: '2026-12-01', training: { strength: 0, cardio: 0, mobility: 0 } };
const maintenance = targetsFor(profile, goal, 84, MONDAY).maintenance;
const meal = (date: string, kcal: number): Meal => ({ id: date, date, time: '12:00', type: 'lunch', source: 'search', title: 'x', confidence: 'high', recipeId: null, totalG: 100, items: [], portions: [{ person: 'jonas', portionG: 100, kcal, protein: 0, carbs: 0, fat: 0 }] });
/** Three weeks of weigh-ins moving `perWeek` kg a week, and every day eaten `balance` from what is burned. */
const run = (perWeek: number, balance: number, over: { goal?: Partial<Goal>; logged?: number; active?: number; weighEvery?: number; profile?: Partial<Profile>; pauses?: Pause[] } = {}) => {
  const dates = Array.from({ length: 21 }, (_, i) => addDays(MONDAY, i - 21));
  const weights = dates.filter((_, i) => i % (over.weighEvery ?? 1) === 0).map((date) => ({ date, kg: 84 + (perWeek * (dates.indexOf(date) - 10)) / 7 }));
  const week: WeekData = {
    profile: { ...profile, ...over.profile }, goal: { ...goal, ...over.goal }, weightKg: 84, person: 'jonas', reserved: {}, pauses: over.pauses,
    active: over.active === undefined ? {} : Object.fromEntries(dates.map((d) => [d, over.active])),
    meals: dates.slice(3, 17).slice(0, over.logged ?? 14).map((d) => meal(d, maintenance + balance)),
  };
  return weeklyAdjustment(week, weights, MONDAY);
};

test('the weight does as the log says: nothing is changed', () => {
  assert.equal(run(-0.5, -550), null);
  assert.equal(run(-0.3, -550), null); // inside what water alone can do
  // Eating more than the budget and not losing is not a reason to lower it.
  assert.equal(run(0, 0), null);
});

test('a steady difference moves the budget half of the way, at most 100 kcal at a time', () => {
  assert.deepEqual(run(-0.25, -550), { step: -100, total: -100 }); // about 275 kcal off, half is over the cap
  assert.deepEqual(run(-0.79, -550), { step: 100, total: 100 });
  assert.deepEqual(run(-0.24, -550, { goal: { adjustKcal: -380, adjustedOn: addDays(MONDAY, -14) } })?.total ?? null, null); // already counted in what is burned
  assert.deepEqual(run(0.5, -550, { goal: { adjustKcal: -350 } }), { step: -50, total: -400 });
});

test('too little to go by, a change two weeks ago or less, or the minimum: nothing is changed', () => {
  assert.equal(run(0, -550, { logged: 9 }), null);
  assert.equal(run(0, -550, { weighEvery: 4 }), null);
  assert.equal(run(0, -550, { goal: { adjustedOn: addDays(MONDAY, -7) } }), null);
  assert.equal(run(0, -550, { profile: { minKcal: 2500 } }), null);
});

test('weigh-ins and meals in a pause are left out, and nothing changes in one or on the day after', () => {
  const pause = (from: number, to: number): Pause[] => [{ id: 'p', from: addDays(MONDAY, from), to: addDays(MONDAY, to), reason: 'holiday' }];
  assert.notEqual(run(0, -550), null);
  assert.equal(run(0, -550, { pauses: pause(-5, -3) })?.step, -100); // 4 weigh-ins are left in the last week
  assert.equal(run(0, -550, { pauses: pause(-7, -3) }), null); // and here only 2
  assert.equal(run(0, -550, { pauses: pause(-14, -8) }), null); // 7 of the 14 days with food are left
  assert.equal(run(0, -550, { pauses: pause(0, 3) }), null);
  assert.equal(run(0, -550, { pauses: pause(-1, -1) }), null);
});

test('active days count as burned, in the part the person has chosen', () => {
  const usual = expectedActive(profile, 84, MONDAY);
  assert.equal(run(-0.9, -550, { active: usual + 900 }), null); // 450 kcal a day more burned explains it
  assert.notEqual(run(-0.9, -550), null);
});
