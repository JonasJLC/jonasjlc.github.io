import assert from 'node:assert/strict';
import test from 'node:test';
import { headline, insights, weekReport, workoutName, formatNumber } from '../src/components/strandparken/lib/health/insights.ts';
import type { Detail } from '../src/components/strandparken/lib/health/detail.ts';
import type { DayView } from '../src/components/strandparken/lib/health/model.ts';
import { axis, dayLabel, habitLogs, missingRecovery, smoothPath, openingDay, rolling, stageRuns, weekdayLabel } from '../src/components/strandparken/lib/health/overview.ts';
import { patterns } from '../src/components/strandparken/lib/health/patterns.ts';
import {
  activeWeek, bandOf, baseline, bodySigns, hrvWeek, pointsFor, nightMeasured, regularity, regularText, clockMinutes, formatClock, formatMinutes, historyOf, load, readSignal, recovery, shiftDate, sleepPlan, strain, strainScore, strainTarget,
} from '../src/components/strandparken/lib/health/scores.ts';
import { cycleHalf, cycleLength } from '../src/components/strandparken/lib/health/cycle.ts';
import { movePlan } from '../src/components/strandparken/lib/health/plan.ts';
import { together } from '../src/components/strandparken/lib/health/together.ts';
import { syncProblem } from '../src/components/strandparken/lib/health/view.ts';
import { healthFixture } from '../src/dev/strandparken/health-fixture.ts';

const TODAY = '2026-12-24';
const day = (back: number, detail: Detail = {}, extra: Partial<DayView> = {}): DayView => ({ date: shiftDate(TODAY, -back), sources: {}, detail, ...extra });
/** `n` ordinary days before today, then today's own. */
const steady = (n: number, make: (i: number) => Detail, today: Detail, extra: Partial<DayView> = {}) =>
  historyOf([...Array.from({ length: n }, (_, i) => day(n - i, make(n - i), { sleep_score: 78 })), day(0, today, { sleep_score: 78, ...extra })]);
const wave = (i: number, mid: number, by: number) => mid + (i % 2 ? by : -by);

test('baseline: needs 7 earlier nights, leaves today out, and never gets narrower than the smallest spread', () => {
  const six = steady(6, () => ({ recovery: { hrv: 60 } }), { recovery: { hrv: 30 } });
  assert.equal(baseline(six, TODAY, 'hrv'), null);
  assert.equal(readSignal(six, TODAY, 'hrv')!.status, 'calibrating');
  const b = baseline(steady(7, () => ({ recovery: { hrv: 60 } }), { recovery: { hrv: 30 } }), TODAY, 'hrv')!;
  assert.deepEqual([b.mean, b.low, b.high, b.n].map(Math.round), [60, 56, 64, 7]);
});

test('readSignal: only the costly direction is strained', () => {
  const h = steady(10, () => ({ recovery: { hrv: 60, rhr: 50 } }), { recovery: { hrv: 80, rhr: 40 } });
  assert.deepEqual(['hrv', 'rhr'].map((s) => { const r = readSignal(h, TODAY, s as 'hrv')!; return [r.status, r.strained]; }), [['high', false], ['low', false]]);
  const worse = steady(10, () => ({ recovery: { hrv: 60, rhr: 50 } }), { recovery: { hrv: 40, rhr: 60 } });
  assert.equal(readSignal(worse, TODAY, 'hrv')!.strained && readSignal(worse, TODAY, 'rhr')!.strained, true);
});

test('recovery: an ordinary night is in the middle, a better one higher, a worse one lower', () => {
  const at = (hrv: number, rhr: number) => recovery(steady(20, (i) => ({ recovery: { hrv: wave(i, 60, 6), rhr: wave(i, 50, 2) } }), { recovery: { hrv, rhr } }), TODAY)!;
  assert.ok(Math.abs(at(60, 50).score - 62) <= 4);
  assert.equal(at(72, 46).band, 'high');
  assert.equal(at(46, 55).band, 'low');
  assert.ok(Math.abs(at(60, 50).parts.reduce((a, p) => a + p.weight, 0) - 1) < 1e-9);
  assert.deepEqual([33, 34, 66, 67].map(bandOf), ['low', 'mid', 'mid', 'high']);
});

test('recovery: breathing and temperature only count when clearly raised, and only pull down', () => {
  const at = (resp: number) => recovery(steady(20, () => ({ recovery: { hrv: 60, rhr: 50, resp: 14 } }), { recovery: { hrv: 60, rhr: 50, resp } }), TODAY)!;
  assert.equal(at(12).score, at(14).score);
  assert.ok(at(16).score < at(14).score);
});

test('recovery: before a baseline the provider number stands in and says so; with nothing there is no score', () => {
  const h = (d: Detail) => historyOf([day(0, d)]);
  assert.deepEqual(recovery(h({ recovery: { hrv: 60, battery_wake: 81 } }), TODAY), { score: 81, band: 'high', parts: [], provisional: 'battery' });
  assert.equal(recovery(h({ recovery: { hrv: 60, readiness: 50 } }), TODAY)!.provisional, 'readiness');
  assert.equal(recovery(h({ recovery: { hrv: 60 } }), TODAY), null);
  assert.equal(recovery(historyOf([]), TODAY), null);
});

test('strain: hard minutes count double, the curve flattens, and steps alone give no score', () => {
  const s = (detail: Detail, steps?: number) => strain(historyOf([day(0, detail, { steps })]), TODAY);
  assert.equal(s({}, 9000), null);
  assert.equal(s({ training: { moderate: 20, vigorous: 10 } }, 5000)!.points, 50);
  assert.ok(strainScore(30) - strainScore(0) > strainScore(180) - strainScore(150));
  assert.ok(strainScore(10_000) <= 100);
});

test('strainTarget follows recovery and is a sensible range', () => {
  const h = steady(28, () => ({ training: { moderate: 40, vigorous: 10 } }), {});
  const t = (score: number) => strainTarget(h, TODAY, { score, band: bandOf(score), parts: [], provisional: null })!;
  assert.ok(t(20).high < t(60).low + 20 && t(20).low < t(60).low && t(60).low < t(95).low);
  assert.equal(strainTarget(h, TODAY, null), null);
});

test('load: this week against the month, only with enough days', () => {
  const h = (week: number, n = 28) => historyOf(Array.from({ length: n }, (_, i) => day(i, { training: { moderate: i < 7 ? week : 40, vigorous: 0 } })));
  assert.equal(load(h(40), TODAY)!.status, 'steady');
  assert.equal(load(h(100), TODAY)!.status, 'high');
  assert.equal(load(h(10), TODAY)!.status, 'low');
  assert.equal(load(h(40, 10), TODAY), null);
});

test('clock times average across midnight', () => {
  assert.deepEqual(['2026-12-23T23:30', '2026-12-24T00:30', undefined].map(clockMinutes), [-30, 30, null]);
  assert.deepEqual([formatClock(-30), formatClock(1440), formatMinutes(445), formatMinutes(60), formatMinutes(45)], ['23.30', '00.00', '7 t 25 min', '1 t', '45 min']);
});

test('sleepPlan: debt, bedtime, and no double counting on top of a provider need', () => {
  const night = (need?: number): Detail => ({ sleep_detail: { asleep: 420, awake: 20, start: `${TODAY}T00:00`, end: `${TODAY}T07:20`, ...(need ? { need } : {}) } });
  const own = sleepPlan(steady(7, () => night(), night()), TODAY)!;
  assert.deepEqual([own.need, own.debt, own.nights, own.tonight, own.wake, own.bedtime], [480, 420, 7, 525, 440, -105]);
  assert.equal(sleepPlan(steady(7, () => night(480), night(480)), TODAY)!.tonight, 480);
  assert.equal(sleepPlan(historyOf([day(0, night())]), TODAY)!.debt, null);
  assert.equal(sleepPlan(historyOf([day(0)]), TODAY), null);
});

test('insights: two signals off become one warning, first in the list', () => {
  const h = steady(20, () => ({ recovery: { hrv: 60, rhr: 50, resp: 14 } }), { recovery: { hrv: 45, rhr: 58, resp: 16 } });
  const all = insights(h, TODAY);
  assert.equal(all[0].id, 'signals-off');
  assert.match(all[0].title, /^Tydelige tegn/);
  assert.ok(!all.some((i) => i.id === 'hrv-low' || i.id === 'rhr-high'));
});

test('insights: a steady person with one beat more is left in peace', () => {
  const h = steady(20, () => ({ recovery: { hrv: 60, rhr: 48 } }), { recovery: { hrv: 60, rhr: 50 } });
  assert.deepEqual(insights(h, TODAY).filter((i) => i.tone === 'watch'), []);
});

test('insights: an earlier day gets no advice for tonight', () => {
  const { days } = healthFixture(TODAY, 120, 'oura');
  const h = historyOf(days);
  for (const d of days.slice(-40)) {
    const text = [...insights(h, d.date, false), headline(h, d.date, recovery(h, d.date), false)].map((i) => `${i?.title} ${i?.text}`).join(' ');
    assert.doesNotMatch(text, /i aften|i morgen|Sigt efter|undefined|NaN/);
  }
});

test('headline: a low recovery asks for less, and never talks about training that is not shared', () => {
  const h = steady(20, () => ({ recovery: { hrv: 60, rhr: 50 } }), { recovery: { hrv: 45, rhr: 58 } });
  const alone = headline(h, TODAY, recovery(h, TODAY))!;
  assert.equal(alone.title, 'Tag den med ro');
  assert.doesNotMatch(alone.text, /belastning/i);
  const training = { training: { moderate: 30, vigorous: 0 } };
  const both = steady(20, () => ({ recovery: { hrv: 60, rhr: 50 }, ...training }), { recovery: { hrv: 45, rhr: 58 }, training: { moderate: 5, vigorous: 0 } });
  assert.match(headline(both, TODAY, recovery(both, TODAY))!.text, /Hold belastningen under/);
});

test('nothing at all: every part answers with nothing instead of failing', () => {
  const h = historyOf([]);
  assert.deepEqual([insights(h, TODAY), weekReport(h, TODAY), patterns(h, TODAY), headline(h, TODAY, null)], [[], [], [], null]);
});

test('patterns: finds the habit that helps, calls hard days neutral, and shows one effort pattern at most', () => {
  const { days, habit } = healthFixture(TODAY, 120);
  const found = patterns(historyOf(days), TODAY, [{ id: 'x', title: 'Stræk ud', since: days[0].date, dates: habit }]);
  assert.equal(found.find((p) => p.key === 'habit:x')?.good, true);
  const effort = found.filter((p) => ['steps', 'strain', 'workout'].includes(p.key));
  assert.ok(effort.length <= 1 && effort.every((p) => p.good !== false));
});

test('patterns: habits ticked at random almost never show up', () => {
  const { days } = healthFixture(TODAY, 120);
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const logs = Array.from({ length: 200 }, (_, i) => ({ id: String(i), title: 'x', since: days[0].date, dates: new Set(days.filter(() => random() < 0.4).map((d) => d.date)) }));
  const chance = patterns(historyOf(days), TODAY, logs, 999).filter((p) => p.key.startsWith('habit:')).length;
  assert.ok(chance <= 10, `${chance} of 200`);
});

test('habitLogs: only manual habits, and only the viewer’s own ticks', () => {
  const habit = (id: string, owner: 'a' | 'b' | 'both', tracking: 'manual' | 'automatic' = 'manual') => ({ id, owner, tracking, title: id, createdAt: '2026-11-01T08:00:00Z' }) as never;
  const tick = (habitId: string, completedBy: 'a' | 'b', date: string) => ({ habitId, completedBy, date, source: 'manual' }) as never;
  const logs = habitLogs([habit('mine', 'b'), habit('shared', 'both'), habit('hers', 'a'), habit('auto', 'b', 'automatic')], [tick('shared', 'a', '2026-12-01'), tick('shared', 'b', '2026-12-02')], 'b');
  assert.deepEqual(logs.map((l) => [l.id, [...l.dates]]), [['mine', []], ['shared', ['2026-12-02']]]);
});

test('weekReport: a lower resting pulse is better; a small change has no verdict', () => {
  const h = historyOf(Array.from({ length: 14 }, (_, i) => day(i, { recovery: { rhr: i < 7 ? 48 : 52, hrv: i < 7 ? 60 : 61 } })));
  assert.deepEqual(weekReport(h, TODAY).map((r) => [r.key, r.better]), [['hrv', null], ['rhr', true]]);
});

test('openingDay: today once the night is in, otherwise the newest night within a week', () => {
  const steps = day(0, {}, { steps: 200 });
  assert.equal(openingDay([day(1, {}, { sleep_score: 80 }), steps], TODAY), shiftDate(TODAY, -1));
  assert.equal(openingDay([day(1, {}, { sleep_score: 80 }), day(0, {}, { sleep_score: 70 })], TODAY), TODAY);
  assert.equal(openingDay([steps], TODAY), TODAY);
  assert.equal(openingDay([day(20, {}, { sleep_score: 80 })], TODAY), TODAY);
});

test('labels', () => {
  assert.deepEqual([dayLabel(TODAY, TODAY), dayLabel('2026-12-23', TODAY), weekdayLabel('2026-12-22', TODAY)], ['I dag', 'I går', 'Tirsdag']);
  assert.deepEqual([formatNumber(-0.04, 1, true), formatNumber(-0.3, 1, true), formatNumber(0.3, 1, true)], ['0,0', '−0,3', '+0,3']);
  assert.deepEqual(['trail_running', 'lap_swimming', 'noget_nyt'].map(workoutName), ['Trailløb', 'Svømning', 'Træning']);
});

test('chart geometry: round ticks, gaps in the line, a rolling mean that needs three values', () => {
  assert.deepEqual(axis([12, 88], true).ticks, [0, 50, 100]);
  assert.deepEqual(axis([430, 480], true, 60).ticks, [0, 300, 600]);
  assert.ok(axis([50, 50], false).max > axis([50, 50], false).min);
  const p = (value: number | null, i: number) => ({ date: shiftDate(TODAY, i), value });
  assert.equal(smoothPath([1, null, 2].map(p), { min: 0, max: 2 }).match(/M/g)!.length, 2);
  assert.equal(smoothPath([1, null, 2].map(p), { min: 0, max: 2 }, true).match(/M/g)!.length, 1);
  assert.deepEqual(rolling([1, 2, 3].map(p)).map((x) => x.value), [null, null, 2]);
});

test('stageRuns joins equal steps and fills the night', () => {
  const runs = stageRuns('4422111333');
  assert.deepEqual(runs.map((r) => r.stage), ['awake', 'light', 'deep', 'rem']);
  assert.ok(Math.abs(runs.reduce((a, r) => a + r.width, 0) - 100) < 1e-6);
  assert.deepEqual(stageRuns(undefined), []);
});

test('cycle: nights are held up against the same half, and only when the day is known', () => {
  // Second half: lower HRV and higher pulse every time, which is ordinary for this person.
  const cycle = (i: number) => ((((-i + 19) % 28) + 28) % 28) + 1;
  const make = (known: boolean) => historyOf(Array.from({ length: 120 }, (_, i) => {
    const late = cycle(i) > 14;
    return day(i, { recovery: { hrv: wave(i, late ? 48 : 60, 1), rhr: wave(i, late ? 54 : 50, 1) } }, { sleep_score: 78, ...(known ? { cycle_day: cycle(i) } : {}) });
  }));
  const known = make(true);
  assert.equal(cycleLength(known), 28);
  assert.equal(cycleHalf(known, TODAY), 'second');
  assert.equal(baseline(known, TODAY, 'hrv')!.sameHalf, true);
  assert.equal(readSignal(known, TODAY, 'rhr')!.status, 'normal');
  assert.ok(recovery(known, TODAY)!.score > recovery(make(false), TODAY)!.score + 10);
  assert.equal(hrvWeek(known, TODAY), null);
  assert.equal(cycleHalf(make(false), TODAY), null);
  assert.equal(cycleHalf(historyOf([day(0, {}, { cycle_day: 60 })]), TODAY), null);
});

test('bodySigns: several small shifts the same way count, one alone does not', () => {
  const at = (r: { hrv: number; rhr: number; resp: number }) => bodySigns(steady(20, () => ({ recovery: { hrv: 60, rhr: 50, resp: 14 } }), { recovery: r }), TODAY)!.level;
  assert.equal(at({ hrv: 60, rhr: 50, resp: 14 }), 'none');
  assert.equal(at({ hrv: 45, rhr: 50, resp: 14 }), 'none');
  assert.equal(at({ hrv: 54, rhr: 52.6, resp: 14.4 }), 'minor');
  assert.equal(at({ hrv: 45, rhr: 58, resp: 16 }), 'major');
  assert.equal(at({ hrv: 80, rhr: 42, resp: 12 }), 'none');
  assert.equal(bodySigns(steady(3, () => ({ recovery: { hrv: 60, rhr: 50, resp: 14 } }), { recovery: { hrv: 40, rhr: 60, resp: 16 } }), TODAY), null);
});

test('hrvWeek: the week moves against the last two months', () => {
  const h = (week: number) => historyOf(Array.from({ length: 60 }, (_, i) => day(i, { recovery: { hrv: wave(i, i < 7 ? week : 60, 3) } })));
  assert.deepEqual([45, 60, 80].map((w) => hrvWeek(h(w), TODAY)!.status), ['low', 'balanced', 'high']);
  assert.equal(hrvWeek(historyOf([day(0, { recovery: { hrv: 60 } })]), TODAY), null);
});

test('regularity: the same times give 100, swinging times less, few nights nothing', () => {
  const h = (n: number, late: (i: number) => number) => historyOf(Array.from({ length: n }, (_, i) => {
    const at = (hour: number) => `${shiftDate(TODAY, -i)}T0${hour}:00`;
    return day(i, { sleep_detail: { asleep: 420, start: at(late(i)), end: at(7 + late(i)) } });
  }));
  assert.equal(regularity(h(14, () => 0), TODAY), 100);
  // Two hours apart every other night: 4 of 48 half hours differ at each end, 1 - 240/1440 of the day is alike.
  assert.equal(regularity(h(14, (i) => (i % 2 ? 2 : 0)), TODAY), 67);
  assert.equal(regularity(h(4, () => 0), TODAY), null);
  assert.deepEqual([90, 80, 79].map(regularText), ['Meget stabil', 'Stabil', 'Svingende']);
});

test('activeWeek: hard minutes count twice, and it takes 4 measured days', () => {
  const h = (n: number) => historyOf(Array.from({ length: n }, (_, i) => day(i, { training: { moderate: 10, vigorous: 5 } })));
  assert.deepEqual([activeWeek(h(7), TODAY), activeWeek(h(4), TODAY), activeWeek(h(3), TODAY)], [140, 80, null]);
});

test('pointsFor is strainScore the other way', () => {
  for (const p of [10, 40, 120]) assert.ok(Math.abs(pointsFor(strainScore(p)) - p) < 3);
});

test('movePlan: suggests the person’s own training on an open day, and rest on a poor one', () => {
  const h = (hrv: number, moderate: number) => steady(28, (i) => ({
    recovery: { hrv: 60, rhr: 50 }, training: i % 3 ? { moderate: 20, vigorous: 0, workouts: [] } : { moderate: 20, vigorous: 30, workouts: [{ type: 'running', min: 40 }] },
  }), { recovery: { hrv, rhr: 50 }, training: { moderate, vigorous: 0 } });
  const plan = (hrv: number, moderate: number) => { const x = h(hrv, moderate); return movePlan(x, TODAY, recovery(x, TODAY)); };
  const open = plan(60, 0)!;
  assert.equal(open.state, 'open');
  assert.deepEqual(open.options.map((o) => o.label), ['Løb', 'Gåtur']);
  assert.ok(open.options[0].minutes < open.options[1].minutes);
  assert.ok(open.options.every((o) => o.minutes >= 10 && o.minutes <= 120));
  assert.equal(plan(60, 300)!.state, 'over');
  const poor = plan(30, 20)!;
  assert.ok(poor.state !== 'open' || poor.options.every((o) => o.label === 'Gåtur'));
  assert.equal(movePlan(h(60, 0), TODAY, null), null);
});

test('together: one sentence that fits both, and advice for tonight only on the day itself', () => {
  const side = (person: 'jonas' | 'camilla', hrv: number, wake: string) => ({
    person, date: TODAY,
    history: steady(20, () => ({ recovery: { hrv: 60, rhr: 50 }, sleep_detail: { asleep: 450, start: `${TODAY}T00:00`, end: `${TODAY}T${wake}` } }), { recovery: { hrv, rhr: hrv < 50 ? 60 : 50 }, sleep_detail: { asleep: 450, start: `${TODAY}T00:00`, end: `${TODAY}T${wake}` } }),
  });
  const mixed = together(side('jonas', 40, '07:00'), side('camilla', 60, '07:00'), true);
  assert.match(mixed[0], /^Camilla har mest overskud i dag, så Jonas/);
  assert.match(mixed[1], /passer jer begge/);
  assert.match(together(side('jonas', 40, '07:00'), side('camilla', 40, '07:00'), true)[0], /begge slidte/);
  assert.match(together(side('jonas', 60, '08:30'), side('camilla', 60, '06:00'), true).at(-1)!, /^Camilla skal i seng først/);
  assert.equal(together(side('jonas', 40, '07:00'), side('camilla', 60, '07:00'), false).length, 1);
  assert.deepEqual(together({ person: 'jonas', date: TODAY, history: historyOf([]) }, side('camilla', 60, '07:00'), true), []);
});

test('an empty ring says whether the numbers are on their way or the night was not measured', () => {
  assert.match(missingRecovery([day(0)].map((d) => ({ ...d, detail: null }))), /ikke hentet endnu/);
  assert.match(missingRecovery([day(0, { training: { moderate: 10 } })]), /registrerer din søvn/);
});

test('syncProblem names the source and what to do', () => {
  const s = (lastError: string | null) => [{ person: 'jonas' as const, source: 'garmin' as const, connectedAt: '', lastSyncedAt: null, lastError, stepGoal: null }];
  assert.equal(syncProblem(s(null)), null);
  assert.match(syncProblem(s('upstream'))!, /^Garmin svarede ikke/);
  assert.match(syncProblem(s('reconnect'))!, /forbindes igen/);
});

test('a resting pulse from days without a measured night gives no score and is no part of the normal', () => {
  const awake = (i: number) => day(i, { recovery: { rhr: 55 }, training: { moderate: 20 } });
  const h = historyOf([...Array.from({ length: 40 }, (_, i) => awake(i + 1)), day(0, { recovery: { hrv: 60, rhr: 45, battery_wake: 70 } }, { sleep_score: 90 })]);
  assert.equal(nightMeasured(h.get(shiftDate(TODAY, -1))), false);
  assert.equal(recovery(h, shiftDate(TODAY, -1)), null);
  assert.equal(readSignal(h, TODAY, 'rhr')!.status, 'calibrating');
  assert.deepEqual(recovery(h, TODAY), { score: 70, band: 'high', parts: [], provisional: 'battery' });
});
