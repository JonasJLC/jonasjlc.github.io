import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyForm, fromOldGoal, readForm, toForm } from '../src/components/strandparken/lib/budget/form.ts';
import { currentWeight, expectedActive, planWeek, targetsFor, validate, type DayInput, type Goal, type Profile, type WeekRules } from '../src/components/strandparken/lib/budget/model.ts';

const TODAY = '2027-01-14'; // a Thursday
const [MON, TUE, WED, THU, FRI, SAT, SUN] = ['11', '12', '13', '14', '15', '16', '17'].map((d) => `2027-01-${d}`);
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

const rules: WeekRules = { day: 1800, min: 1200, ceilingPct: 25, activePct: 50, expectedActive: 300 };
const week = (inputs: Record<string, DayInput>, today = TODAY, r = rules) => planWeek(r, inputs, today);

test('planWeek: what is left is shared between the days that are left', () => {
  const w = week({ [MON]: { eaten: 2000 }, [TUE]: { eaten: 1900 }, [WED]: { eaten: 1900 }, [THU]: { eaten: 900 } });
  assert.equal(w.total, 12600);
  assert.equal(w.left, 12600 - 6700);
  const share = (12600 - 5800) / 4;
  assert.deepEqual(w.days.slice(3).map((d) => d.budget), [share, share, share, share]);
  assert.equal(w.leftToday, share - 900, 'eating today does not move the budget of today');
  assert.deepEqual(w.days.map((d) => d.status), ['past', 'past', 'past', 'today', 'coming', 'coming', 'coming']);
});

test('planWeek: a day nobody logged is an ordinary day, not an empty one', () => {
  const w = week({});
  assert.equal(w.left, 1800 * 4);
  assert.equal(w.days[3].budget, 1800);
  assert.equal(w.days[0].eaten, null);
});

test('planWeek: a reservation moves kcal to its day and keeps the week', () => {
  const w = week({ [SAT]: { eaten: null, reserved: 400 } });
  assert.deepEqual(w.days.slice(3).map((d) => d.budget), [1700, 1700, 2100, 1700]);
  assert.equal(w.days.slice(3).reduce((s, d) => s + d.budget, 0), 7200);
  assert.equal(w.days[5].reserved, 400);
});

test('planWeek: minimum and ceiling hold the share', () => {
  const over = week({ [MON]: { eaten: 4000 }, [TUE]: { eaten: 4000 }, [WED]: { eaten: 3000 } });
  assert.deepEqual([over.days[3].budget, over.days[3].clamped], [1200, 'min']);
  const under = week({ [MON]: { eaten: 500 }, [TUE]: { eaten: 500 }, [WED]: { eaten: 500 } });
  assert.deepEqual([under.days[3].budget, under.days[3].clamped], [2250, 'max']);
  assert.ok(week({ [MON]: { eaten: 9000 }, [TUE]: { eaten: 9000 } }).left < 0, 'an overrun is shown, not hidden');
});

test('planWeek: Monday starts over and Sunday is the last share', () => {
  assert.equal(week({ [SUN]: { eaten: 9000 } }, '2027-01-18').days[0].budget, 1800);
  assert.equal(week({ [MON]: { eaten: 1800 } }, SUN).days[6].budget, 1800);
});

test('planWeek: only part of the activity beyond the expected counts', () => {
  const base = { [MON]: { eaten: 1800, active: 700 }, [TUE]: { eaten: 1800, active: 100 }, [WED]: { eaten: 1800, active: 300 } };
  const w = week({ ...base, [THU]: { eaten: null, active: 50 } });
  assert.equal(w.credit, 100, '400 over, 200 under, and a quiet morning does not count against today');
  assert.equal(w.days[4].budget, 1825);
  assert.equal(week({ [MON]: { eaten: 1800, active: 0 } }).credit, 0, 'a quiet week never costs anything');
  assert.equal(week(base, TODAY, { ...rules, activePct: 0 }).credit, 0);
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
