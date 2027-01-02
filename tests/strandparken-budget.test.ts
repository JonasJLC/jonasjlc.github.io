import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyForm, fromOldGoal, readForm, toForm } from '../src/components/strandparken/lib/budget/form.ts';
import { currentWeight, expectedActive, planWeek, targetsFor, validate, type DayInput, type Goal, type Profile, type WeekRules } from '../src/components/strandparken/lib/budget/model.ts';

const TODAY = '2027-01-14'; // a Thursday
const [MON, , WED, THU, , SAT, SUN] = ['11', '12', '13', '14', '15', '16', '17'].map((d) => `2027-01-${d}`);
const training = { strength: 2, cardio: 2, mobility: 0 };
const profile: Profile = { sex: 'female', birthYear: 1992, heightCm: 168, activity: 'light', minKcal: null, ceilingPct: 25, activePct: 50 };
const goal: Goal = { startKg: 75, targetKg: 70, paceKg: 0.5, startDate: MON, training };
const maintenance = Math.round((750 + 1050 - 175 - 161) * 1.375);

test('targets: the week is seven normal days, moved by the pace', () => {
  const t = targetsFor(profile, goal, 75, TODAY);
  assert.equal(t.maintenance, maintenance);
  assert.equal(t.day, maintenance - 550);
  assert.equal(t.week, t.day * 7);
  assert.equal(t.paceKg, -0.5);
  assert.equal(t.weeksLeft, 10);
  assert.equal(t.limited, false);
});

test('targets: never under the minimum, and the slower pace is reported', () => {
  const t = targetsFor({ ...profile, activity: 'sedentary' }, { ...goal, paceKg: 0.65 }, 75, TODAY);
  assert.equal(t.day, 1200);
  assert.equal(t.limited, true);
  assert.ok(t.paceKg > -0.65 && t.paceKg < 0);
  assert.equal(targetsFor({ ...profile, minKcal: 1700 }, goal, 75, TODAY).day, 1700);
  assert.equal(targetsFor({ ...profile, minKcal: 2500 }, goal, 75, TODAY).weeksLeft, null);
});

test('targets: a reached or flat goal gives maintenance, a gain gives more', () => {
  assert.equal(targetsFor(profile, goal, 69.9, TODAY).paceKg, 0);
  assert.equal(targetsFor(profile, { ...goal, targetKg: 75, paceKg: 0 }, 75, TODAY).day, maintenance);
  const gain = targetsFor(profile, { ...goal, targetKg: 78, paceKg: 0.25 }, 75, TODAY);
  assert.equal(gain.day, maintenance + 275);
  assert.equal(gain.weeksLeft, 12);
});

test('validate: pace, target and minimum have limits', () => {
  assert.equal(validate(profile, goal, TODAY).ok, true);
  const bad = (p: Partial<Profile>, g: Partial<Goal>) => assert.equal(validate({ ...profile, ...p }, { ...goal, ...g }, TODAY).ok, false, JSON.stringify([p, g]));
  bad({}, { paceKg: 0.7 }); bad({}, { paceKg: 0 }); bad({}, { paceKg: NaN }); bad({}, { targetKg: 52 }); bad({}, { targetKg: NaN });
  bad({}, { targetKg: 80, paceKg: 0.6 }); bad({ birthYear: 2012 }, {}); bad({ minKcal: 1000 }, {}); bad({ ceilingPct: NaN }, {});
  bad({ sex: 'male', minKcal: 1400 }, {});
});

test('currentWeight: 7-day mean, else the newest, else the start', () => {
  assert.equal(currentWeight([{ date: '2027-01-05', kg: 90 }, { date: MON, kg: 74 }, { date: TODAY, kg: 73 }], goal, TODAY), 73.5);
  assert.equal(currentWeight([{ date: '2026-12-01', kg: 74.2 }], goal, TODAY), 74.2);
  assert.equal(currentWeight([], goal, TODAY), 75);
});

const rules: WeekRules = { day: 1800, min: 1200 };
const week = (inputs: Record<string, DayInput>, today = TODAY) => planWeek(rules, inputs, today);

test('planWeek: every day has the goal, whatever was eaten on the others', () => {
  const w = week({ [MON]: { eaten: 4000 }, [WED]: { eaten: 39 }, [THU]: { eaten: 900 } });
  assert.deepEqual(w.days.map((d) => d.budget), Array(7).fill(1800));
  assert.deepEqual([w.total, w.leftToday], [12600, 900]);
  assert.deepEqual(w.days.map((d) => d.status), ['past', 'past', 'past', 'today', 'coming', 'coming', 'coming']);
  assert.equal(w.days[1].eaten, null);
});

test('planWeek: kcal set aside come from the other days, and the week stays the same', () => {
  const w = week({ [SAT]: { eaten: null, reserved: 600 } });
  assert.deepEqual(w.days.map((d) => d.budget), [1700, 1700, 1700, 1700, 1700, 2400, 1700]);
  assert.equal(w.days.reduce((s, d) => s + d.budget, 0), w.total);
  assert.equal(w.days[5].reserved, 600);
  // Never below the minimum.
  assert.equal(week({ [SAT]: { eaten: null, reserved: 3000 }, [SUN]: { eaten: null, reserved: 3000 } }).days[3].budget, 1200);
});

test('expectedActive: nothing for a sedentary profile', () => {
  assert.equal(expectedActive({ ...profile, activity: 'sedentary' }, 75, TODAY), 0);
  assert.ok(Math.abs(expectedActive(profile, 75, TODAY) - 1464 * 0.175) < 0.01);
});

test('form: reads commas, keeps the start for the same target, starts over for a new one', () => {
  const f = { ...toForm(profile, goal, 72.34), pace: '0,25' };
  assert.equal(f.weight, '72,3');
  assert.deepEqual([readForm(f, goal, TODAY).goal.startKg, readForm(f, goal, TODAY).goal.paceKg], [75, 0.25]);
  const next = readForm({ ...f, target: '68' }, goal, TODAY).goal;
  assert.deepEqual([next.startKg, next.startDate], [72.3, TODAY]);
  const empty = readForm(emptyForm, null, TODAY);
  assert.equal(validate(empty.profile, empty.goal, TODAY).ok, false);
});

test('form: an older goal becomes a target weight and a pace inside the limits', () => {
  const old = { activity: 'moderate', age: 35, created_at: '', created_by: null, height_cm: 168, household_id: '', id: '', lose_kg: 4, person: 'a', sex: 'female', target_date: '2027-02-17', updated_at: '2026-12-23T10:00:00Z', weight_kg: 75 };
  const r = fromOldGoal(old, TODAY);
  assert.deepEqual([r.goal.targetKg, r.goal.paceKg, r.profile.birthYear, r.profile.activity], [71, 0.5, 1991, 'moderate']);
  assert.equal(fromOldGoal({ ...old, lose_kg: 20 }, TODAY).goal.paceKg, 0.65);
  assert.equal(validate(r.profile, r.goal, TODAY).ok, true);
});
