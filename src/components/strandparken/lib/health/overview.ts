// What Sundhed › Overblik draws, worked out without React: which day to open on, the metrics the trend chart can show, chart
// geometry in percent, and the bridge from habits to patterns.
import type { Completion, Habit } from '../habits/model.ts';
import type { DayView } from './model.ts';
import { formatNumber, signalText } from './insights.ts';
import type { HabitLog } from './patterns.ts';
import { baseline, formatClock, formatMinutes, recovery, shiftDate, signalOf, SIGNALS, strain, type History, type Signal } from './scores.ts';
import { mean } from './stats.ts';
import { formatSteps } from './view.ts';

// --- Days ---------------------------------------------------------------------------------------------------------------

const nightOf = (d: DayView | undefined) => d?.sleep_score ?? signalOf(d, 'hrv') ?? signalOf(d, 'rhr') ?? d?.detail?.sleep_detail?.asleep ?? null;
export const hasData = (d: DayView | undefined): boolean => !!d && (nightOf(d) !== null || d.steps != null || d.activity != null || d.cycle_day != null || !!d.detail);

/**
 * The day the overview opens on: today once last night has arrived, otherwise the newest day in the past week with a night.
 * Someone who shares no nights opens on the newest day with anything at all.
 */
export function openingDay(days: readonly DayView[], today: string): string {
  const recent = days.filter((d) => d.date <= today && d.date > shiftDate(today, -7));
  return (recent.filter((d) => nightOf(d) !== null).at(-1) ?? recent.filter(hasData).at(-1))?.date ?? today;
}

const longDate = new Intl.DateTimeFormat('da-DK', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const noon = (date: string) => new Date(`${date}T12:00:00Z`);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "I dag", "I går" or "Mandag den 21. december". */
export function dayLabel(date: string, today: string): string {
  if (date === today) return 'I dag';
  if (date === shiftDate(today, -1)) return 'I går';
  return capital(longDate.format(noon(date)));
}
const weekday = new Intl.DateTimeFormat('da-DK', { weekday: 'long', timeZone: 'UTC' });
/** "I dag", "I går" or "Mandag", for something in the past week. */
export const weekdayLabel = (date: string, today: string): string =>
  date > shiftDate(today, -2) || date <= shiftDate(today, -7) ? dayLabel(date, today) : capital(weekday.format(noon(date)));
export const shortLabel = (date: string) => shortDate.format(noon(date));

// --- Trend metrics --------------------------------------------------------------------------------------------------------

export type TrendKey = 'recovery' | 'sleep_score' | 'asleep' | 'strain' | 'steps' | 'activity' | 'vo2max' | 'stress' | Signal;
export interface TrendMetricDef {
  key: TrendKey;
  label: string;
  /** Bars start at zero and suit amounts per day; lines suit levels. */
  kind: 'bar' | 'line';
  get: (h: History, date: string) => number | null;
  format: (v: number) => string;
  signal?: Signal;
}

const whole = (v: number) => String(Math.round(v));
const signalMetric = (s: Signal): TrendMetricDef => ({
  key: s, label: signalText[s].label, kind: 'line', signal: s,
  get: (h, d) => signalOf(h.get(d), s),
  format: (v) => `${formatNumber(v, signalText[s].digits, s === 'temp')} ${signalText[s].unit}`,
});

export const TREND_METRICS: readonly TrendMetricDef[] = [
  { key: 'recovery', label: 'Restitution', kind: 'line', get: (h, d) => { const r = recovery(h, d); return r && !r.provisional ? r.score : null; }, format: whole },
  { key: 'sleep_score', label: 'Søvnscore', kind: 'line', get: (h, d) => h.get(d)?.sleep_score ?? null, format: whole },
  { key: 'asleep', label: 'Søvnlængde', kind: 'bar', get: (h, d) => h.get(d)?.detail?.sleep_detail?.asleep ?? null, format: formatMinutes },
  { key: 'strain', label: 'Belastning', kind: 'bar', get: (h, d) => strain(h, d)?.score ?? null, format: whole },
  ...SIGNALS.map(signalMetric),
  { key: 'stress', label: 'Høj stress', kind: 'bar', get: (h, d) => h.get(d)?.detail?.stress?.high ?? null, format: formatMinutes },
  { key: 'steps', label: 'Skridt', kind: 'bar', get: (h, d) => h.get(d)?.steps ?? null, format: formatSteps },
  { key: 'activity', label: 'Aktivitetsmål', kind: 'bar', get: (h, d) => { const p = h.get(d)?.activity?.progress; return p == null ? null : p * 100; }, format: (v) => `${Math.round(v)} %` },
  { key: 'vo2max', label: 'VO₂-max', kind: 'line', get: (h, d) => h.get(d)?.detail?.training?.vo2max ?? null, format: (v) => formatNumber(v, 1) },
];
export const trendMetric = (key: TrendKey): TrendMetricDef => TREND_METRICS.find((m) => m.key === key)!;

/** The metrics with at least two values in the 90 days up to `date`. */
export const availableTrends = (h: History, date: string): TrendMetricDef[] =>
  TREND_METRICS.filter((m) => {
    let n = 0;
    for (let i = 0; i < 90 && n < 2; i++) if (m.get(h, shiftDate(date, -i)) !== null) n++;
    return n >= 2;
  });

export interface Point { date: string; value: number | null }
export const seriesOf = (h: History, date: string, n: number, m: TrendMetricDef): Point[] =>
  Array.from({ length: n }, (_, i) => { const d = shiftDate(date, i - n + 1); return { date: d, value: m.get(h, d) }; });

/** The normal range to shade behind a body signal. */
export const bandFor = (h: History, date: string, m: TrendMetricDef): { low: number; high: number } | null => {
  const b = m.signal ? baseline(h, date, m.signal) : null;
  return b && { low: b.low, high: b.high };
};

/** The average of the 7 days ending at each point; null where fewer than 3 of them have a value. */
export function rolling(points: readonly Point[]): Point[] {
  return points.map((p, i) => {
    const xs = points.slice(Math.max(0, i - 6), i + 1).flatMap((q) => (q.value === null ? [] : [q.value]));
    return { date: p.date, value: xs.length < 3 ? null : mean(xs) };
  });
}

// --- Chart geometry -------------------------------------------------------------------------------------------------------

/** A round axis around the values, with 3 to 5 ticks. `zero` anchors it at 0, for bars; `unit` 60 rounds minutes to hours. */
export function axis(values: readonly number[], zero: boolean, unit = 1): { min: number; max: number; ticks: number[] } {
  const lo = zero ? 0 : Math.min(...values);
  const hi = Math.max(...values, lo);
  const span = hi - lo || Math.max(Math.abs(hi) * 0.1, 1);
  const raw = span / 3 / unit;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw)! * unit;
  const min = Math.floor(lo / step + 1e-9) * step;
  let max = Math.ceil(hi / step - 1e-9) * step;
  if (max === min) max = min + step;
  const ticks = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Number((min + i * step).toPrecision(10)));
  return { min, max, ticks };
}

/** Percent from the top. */
export const yAt = (v: number, a: { min: number; max: number }) => 100 - ((v - a.min) / (a.max - a.min)) * 100;
/** Percent from the left, in the middle of the point's own column, so bars and lines share an axis. */
export const xAt = (i: number, n: number) => ((i + 0.5) / n) * 100;

/** An SVG path in a 100 × 100 box. A missing day breaks the line, unless `bridge`. */
export function linePath(points: readonly Point[], a: { min: number; max: number }, bridge = false): string {
  let open = false;
  return points.flatMap((p, i) => {
    if (p.value === null) { open = open && bridge; return []; }
    const at = `${xAt(i, points.length).toFixed(2)} ${yAt(p.value, a).toFixed(2)}`;
    const cmd = open ? `L${at}` : `M${at}`;
    open = true;
    return [cmd];
  }).join('');
}

// --- Sleep stages ---------------------------------------------------------------------------------------------------------

export type Stage = 'deep' | 'rem' | 'light' | 'awake';
/** Fixed order, so a stage always has the same place and colour. */
export const STAGES: readonly { key: Stage; label: string }[] = [
  { key: 'deep', label: 'Dyb' }, { key: 'rem', label: 'REM' }, { key: 'light', label: 'Let' }, { key: 'awake', label: 'Vågen' },
];
const phase: Record<string, Stage> = { 1: 'deep', 2: 'light', 3: 'rem', 4: 'awake' };

/** Oura's night in 5-minute steps, joined into runs: where each starts and how long it is, in percent of the night. */
export function stageRuns(hypno: string | undefined): { stage: Stage; from: number; width: number }[] {
  if (!hypno) return [];
  const runs: { stage: Stage; from: number; width: number }[] = [];
  const unit = 100 / hypno.length;
  [...hypno].forEach((c, i) => {
    const stage = phase[c];
    if (!stage) return;
    const last = runs.at(-1);
    if (last && last.stage === stage && Math.abs(last.from + last.width - i * unit) < 1e-6) last.width += unit;
    else runs.push({ stage, from: i * unit, width: unit });
  });
  return runs;
}

/** 23.05 from a stored local clock time. */
export const clockText = (clock: string | undefined): string | null => (clock ? formatClock(Number(clock.slice(11, 13)) * 60 + Number(clock.slice(14, 16))) : null);

// --- Habits ----------------------------------------------------------------------------------------------------------------

/** The person's own ticks as factors for the patterns. Automatic habits only repeat the health data, so they are left out. */
export function habitLogs(habits: readonly Habit[], completions: readonly Completion[], me: 'a' | 'b'): HabitLog[] {
  return habits
    .filter((h) => h.tracking === 'manual' && (h.owner === me || h.owner === 'both'))
    .map((h) => ({
      id: h.id, title: h.title, since: h.createdAt.slice(0, 10),
      dates: new Set(completions.filter((c) => c.habitId === h.id && c.completedBy === me).map((c) => c.date)),
    }));
}
