import assert from 'node:assert/strict';
import test from 'node:test';
import { headline, insights, weekReport, workoutName, formatNumber } from '../src/components/strandparken/lib/health/insights.ts';
import type { Detail } from '../src/components/strandparken/lib/health/detail.ts';
import type { DayView } from '../src/components/strandparken/lib/health/model.ts';
import { axis, dayLabel, habitLogs, linePath, openingDay, rolling, stageRuns, weekdayLabel } from '../src/components/strandparken/lib/health/overview.ts';
import { patterns } from '../src/components/strandparken/lib/health/patterns.ts';
import {
  bandOf, baseline, clockMinutes, formatClock, formatMinutes, historyOf, load, readSignal, recovery, shiftDate, sleepPlan, strain, strainScore, strainTarget,
} from '../src/components/strandparken/lib/health/scores.ts';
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
  assert.deepEqual([b.mean, b.low, b.high, b.n], [60, 56, 64, 7]);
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
  assert.match(all[0].title, /^3 signaler/);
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
  assert.equal(linePath([1, null, 2].map(p), { min: 0, max: 2 }).match(/M/g)!.length, 2);
  assert.equal(linePath([1, null, 2].map(p), { min: 0, max: 2 }, true).match(/M/g)!.length, 1);
  assert.deepEqual(rolling([1, 2, 3].map(p)).map((x) => x.value), [null, null, 2]);
});

test('stageRuns joins equal steps and fills the night', () => {
  const runs = stageRuns('4422111333');
  assert.deepEqual(runs.map((r) => r.stage), ['awake', 'light', 'deep', 'rem']);
  assert.ok(Math.abs(runs.reduce((a, r) => a + r.width, 0) - 100) < 1e-6);
  assert.deepEqual(stageRuns(undefined), []);
});
