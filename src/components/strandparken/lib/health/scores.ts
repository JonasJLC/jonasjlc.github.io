// Sundhed's own scores (ADR-10): restitution, belastning and sleep need, worked out from the stored days with fixed rules. No
// AI, no network, no React. Every score compares a person with their own past, never with other people, and says how it was
// made (`parts`), so the detail sheets can show the working.
import { cycleHalf } from './cycle.ts';
import type { DayView } from './model.ts';
import { clamp, mean, median, sd } from './stats.ts';

/** Baselines look back this far and need this many values before they mean anything. */
export const BASELINE_DAYS = 60;
export const BASELINE_MIN = 7;

export const shiftDate = (date: string, n: number): string => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Days by date, for looking back from any day. */
export type History = ReadonlyMap<string, DayView>;
export const historyOf = (days: readonly DayView[]): History => new Map(days.map((d) => [d.date, d]));

/** `n` days ending at `date`, oldest first; a day without data is undefined. */
export const lastDays = (h: History, date: string, n: number): (DayView | undefined)[] =>
  Array.from({ length: n }, (_, i) => h.get(shiftDate(date, i - n + 1)));

/** The values of `get` over the `n` days ending at `date`, without the missing ones. */
export function valuesOf(h: History, date: string, n: number, get: (d: DayView) => number | null | undefined): number[] {
  return lastDays(h, date, n).flatMap((d) => {
    const v = d ? get(d) : null;
    return typeof v === 'number' ? [v] : [];
  });
}

// --- Body signals -------------------------------------------------------------------------------------------------------

export type Signal = 'hrv' | 'rhr' | 'resp' | 'spo2' | 'temp';
export const SIGNALS: readonly Signal[] = ['hrv', 'rhr', 'resp', 'spo2', 'temp'];

export const signalOf = (d: DayView | undefined, s: Signal): number | null => d?.detail?.recovery?.[s] ?? null;

/** Whether the night was measured. Without it a watch still reports a resting pulse, but a higher one, from the waking hours. */
export const nightMeasured = (d: DayView | undefined): boolean =>
  d != null && (d.sleep_score != null || (d.detail?.sleep_detail?.asleep ?? 0) > 0 || d.detail?.recovery?.hrv != null);

/** The signal as compared with the person's normal: only from measured nights, so day and night pulse are never mixed. */
const nightSignal = (d: DayView | undefined, s: Signal): number | null => (nightMeasured(d) ? signalOf(d, s) : null);

/** HRV is skewed: 10 ms matters more at 30 than at 90. It is compared on a log scale, as in the research on HRV-guided training. */
const scale = (s: Signal, v: number) => (s === 'hrv' ? Math.log(v) : v);
const unscale = (s: Signal, v: number) => (s === 'hrv' ? Math.exp(v) : v);
/** The smallest spread that counts as normal, so a very steady person is not told off for one beat. HRV: 0.07 is about 7 %. */
const MIN_SPREAD: Record<Signal, number> = { hrv: 0.07, rhr: 2, resp: 0.4, spo2: 0.8, temp: 0.25 };

export interface Baseline {
  mean: number;
  /** On the scale the signal is compared on: the logarithm for HRV. */
  sd: number;
  low: number;
  high: number;
  n: number;
  /** Set when only nights from the same half of the cycle were used. */
  sameHalf: boolean;
}

/** A cycle has few nights in each half, so those are gathered from further back. */
const HALF_DAYS = 120;

/**
 * The person's normal range before `date` (that day is not part of its own normal). Null until there are enough days. With a
 * known day of the cycle it is the normal for that half of it, so an ordinary second half does not look like a poor recovery.
 */
export function baseline(h: History, date: string, s: Signal): Baseline | null {
  const before = shiftDate(date, -1);
  const value = (d: DayView) => { const v = nightSignal(d, s); return v === null || (s === 'hrv' && v <= 0) ? null : scale(s, v); };
  const half = cycleHalf(h, date);
  const same = half ? valuesOf(h, before, HALF_DAYS, (d) => (cycleHalf(h, d.date) === half ? value(d) : null)) : [];
  const sameHalf = same.length >= BASELINE_MIN;
  const xs = sameHalf ? same : valuesOf(h, before, BASELINE_DAYS, value);
  if (xs.length < BASELINE_MIN) return null;
  const m = mean(xs);
  const spread = Math.max(sd(xs), MIN_SPREAD[s]);
  return { mean: unscale(s, m), sd: spread, low: unscale(s, m - spread), high: unscale(s, m + spread), n: xs.length, sameHalf };
}

export const baselineCount = (h: History, date: string, s: Signal): number =>
  valuesOf(h, shiftDate(date, -1), BASELINE_DAYS, (d) => nightSignal(d, s)).length;

export type SignalStatus = 'normal' | 'low' | 'high' | 'calibrating';
export interface SignalReading {
  signal: Signal;
  value: number;
  base: Baseline | null;
  /** Nights measured so far, for "3 af 7 nætter". */
  n: number;
  status: SignalStatus;
  /** How far outside normal, in spreads; 0 inside. */
  z: number;
  /** Outside normal in the direction that costs: low HRV or blood oxygen, high pulse, breathing or temperature. */
  strained: boolean;
}

export function readSignal(h: History, date: string, s: Signal): SignalReading | null {
  const value = nightSignal(h.get(date), s);
  if (value === null) return null;
  const base = baseline(h, date, s);
  const n = baselineCount(h, date, s);
  if (!base) return { signal: s, value, base, n, status: 'calibrating', z: 0, strained: false };
  const z = (scale(s, value) - scale(s, base.mean)) / base.sd;
  const status: SignalStatus = z > 1 ? 'high' : z < -1 ? 'low' : 'normal';
  const strained = s === 'hrv' || s === 'spo2' ? status === 'low' : status === 'high';
  return { signal: s, value, base, n, status, z, strained };
}

export const readSignals = (h: History, date: string): SignalReading[] => SIGNALS.flatMap((s) => readSignal(h, date, s) ?? []);

/** How much each signal says when it is off: warmth and breathing barely move without a reason, blood oxygen is noisy. */
const SIGN_WEIGHT: Record<Signal, number> = { temp: 1.2, resp: 1.2, rhr: 1, hrv: 1, spo2: 0.5 };

export interface BodySigns {
  level: 'none' | 'minor' | 'major';
  /** The signals that pull, the clearest first. */
  from: SignalReading[];
}

/**
 * Signs that the body is under pressure, from all the night's signals together: several small shifts the same way say more than
 * one large one, also when each is still inside its normal range. Needs three signals with a normal. It says that something
 * has moved, never why.
 */
export function bodySigns(h: History, date: string): BodySigns | null {
  const ready = readSignals(h, date).filter((r) => r.base);
  if (ready.length < 3) return null;
  const pull = (r: SignalReading) => Math.min(3, Math.max(0, (r.signal === 'hrv' || r.signal === 'spo2' ? -r.z : r.z) - 0.4)) * SIGN_WEIGHT[r.signal];
  const from = ready.filter((r) => pull(r) >= 0.3).sort((a, b) => pull(b) - pull(a));
  const total = from.reduce((a, r) => a + pull(r), 0);
  return { level: from.length < 2 || total < 2 ? 'none' : total < 4 ? 'minor' : 'major', from };
}

export interface HrvWeek { week: number; low: number; high: number; status: 'low' | 'balanced' | 'high' }

/** The week's average HRV against the last 60 days, half a spread each way. Steadier than one night, so it shows a direction. */
export function hrvWeek(h: History, date: string): HrvWeek | null {
  const logs = (n: number) => valuesOf(h, date, n, (d) => { const v = signalOf(d, 'hrv'); return v ? Math.log(v) : null; });
  const w = logs(7);
  const all = logs(BASELINE_DAYS);
  // Across a cycle the week drifts by itself, so only single nights are judged there (`baseline`).
  if (w.length < 4 || all.length < 21 || cycleHalf(h, date)) return null;
  const m = mean(all);
  const reach = 0.5 * Math.max(sd(all), MIN_SPREAD.hrv);
  const status = mean(w) < m - reach ? 'low' : mean(w) > m + reach ? 'high' : 'balanced';
  return { week: Math.exp(mean(w)), low: Math.exp(m - reach), high: Math.exp(m + reach), status };
}

// --- Restitution --------------------------------------------------------------------------------------------------------

export type Band = 'high' | 'mid' | 'low';
export const bandOf = (score: number): Band => (score >= 67 ? 'high' : score >= 34 ? 'mid' : 'low');

export interface RecoveryPart {
  key: 'hrv' | 'rhr' | 'sleep' | 'resp' | 'temp';
  /** The part on its own, 0 to 100, with the usual day at 62. */
  score: number;
  weight: number;
}
export interface Recovery {
  score: number;
  band: Band;
  parts: RecoveryPart[];
  /** Set while the personal baseline is being built: the score then comes from this single provider number. */
  provisional: 'battery' | 'readiness' | null;
}

/** z → 0–100: a usual day (z = 0) is 62, one spread better is 88, one worse is 27. */
const toScore = (z: number) => 100 / (1 + Math.exp(-(0.5 + 1.5 * z)));

/**
 * Restitution: how ready the body is, from the night's signals against the person's own normal. HRV counts most, then resting
 * pulse and sleep. Breathing and temperature can only pull down, and only when they are clearly above normal. Before there is
 * a baseline for HRV or pulse, Garmin's Body Battery on waking or Oura's readiness stands in, marked as provisional.
 */
export function recovery(h: History, date: string): Recovery | null {
  const day = h.get(date);
  const parts: { key: RecoveryPart['key']; z: number; weight: number }[] = [];
  const hrv = readSignal(h, date, 'hrv');
  const rhr = readSignal(h, date, 'rhr');
  if (hrv?.base) parts.push({ key: 'hrv', z: hrv.z, weight: 0.45 });
  if (rhr?.base) parts.push({ key: 'rhr', z: -rhr.z, weight: 0.25 });
  if (parts.length === 0) {
    const r = day?.detail?.recovery;
    const stand = r?.battery_wake ?? r?.readiness;
    if (stand === undefined) return null;
    const score = clamp(Math.round(stand), 1, 100);
    return { score, band: bandOf(score), parts: [], provisional: r?.battery_wake !== undefined ? 'battery' : 'readiness' };
  }
  if (day?.sleep_score != null) parts.push({ key: 'sleep', z: (day.sleep_score - 77) / 11, weight: 0.3 });
  const resp = readSignal(h, date, 'resp');
  if (resp?.base && resp.z > 1) parts.push({ key: 'resp', z: 1 - resp.z, weight: 0.15 });
  const temp = readSignal(h, date, 'temp');
  if (temp?.base && temp.z > 1) parts.push({ key: 'temp', z: 1 - temp.z, weight: 0.15 });

  const capped = parts.map((p) => ({ ...p, z: clamp(p.z, -2.5, 2.5) }));
  const total = capped.reduce((a, p) => a + p.weight, 0);
  const z = capped.reduce((a, p) => a + p.z * p.weight, 0) / total;
  const score = clamp(Math.round(toScore(z)), 1, 99);
  return { score, band: bandOf(score), provisional: null, parts: capped.map((p) => ({ key: p.key, score: Math.round(toScore(p.z)), weight: p.weight / total })) };
}

// --- Belastning ---------------------------------------------------------------------------------------------------------

export interface Strain {
  score: number;
  /** Raw points before the curve, for comparing days and weeks. */
  points: number;
  /** Share of the points from moderate and hard minutes; the rest is steps. */
  active: number;
}

/**
 * Raw load of a day: a moderate minute is 1 point, a hard minute 2, and 500 steps 1. Both Garmin and Oura measure all three,
 * so the two people's days are built the same way. Null without training data; steps alone would look like rest.
 */
export function strainPoints(d: DayView | undefined): { points: number; active: number } | null {
  const t = d?.detail?.training;
  if (!t || (t.moderate === undefined && t.vigorous === undefined)) return null;
  const active = (t.moderate ?? 0) + 2 * (t.vigorous ?? 0);
  const points = active + (d?.steps ?? 0) / 500;
  return { points, active: points === 0 ? 0 : active / points };
}

/** 0 to 100 on a curve that flattens: the first half hour moves it a lot, the third hour very little. */
export const strainScore = (points: number): number => Math.round(100 * (1 - Math.exp(-points / 65)));

/** The points a score stands for: the curve the other way. */
export const pointsFor = (score: number): number => -65 * Math.log(1 - Math.min(score, 99) / 100);

export function strain(h: History, date: string): Strain | null {
  const p = strainPoints(h.get(date));
  return p && { score: strainScore(p.points), ...p };
}

/** The range to aim for today: the person's usual strain, moved up on a good recovery and down on a poor one. */
export function strainTarget(h: History, date: string, rec: Recovery | null): { low: number; high: number } | null {
  if (!rec) return null;
  const usual = valuesOf(h, shiftDate(date, -1), 28, (d) => { const p = strainPoints(d); return p && strainScore(p.points); });
  const centre = clamp((usual.length >= BASELINE_MIN ? mean(usual) : 40) * (0.35 + 1.05 * (rec.score / 100)), 15, 85);
  return { low: Math.round((centre - 10) / 5) * 5, high: Math.round((centre + 10) / 5) * 5 };
}

export type LoadStatus = 'low' | 'steady' | 'building' | 'high';
export interface Load {
  /** Average points per day over the last 7 and 28 days. */
  week: number;
  month: number;
  ratio: number;
  status: LoadStatus;
}

/** This week against the last four. Needs 14 measured days, 4 of them in the last week, and a month that is not near zero. */
export function load(h: History, date: string): Load | null {
  const points = (n: number) => valuesOf(h, date, n, (d) => strainPoints(d)?.points);
  const w = points(7);
  const m = points(28);
  if (w.length < 4 || m.length < 14 || mean(m) < 5) return null;
  const ratio = mean(w) / mean(m);
  const status: LoadStatus = ratio < 0.8 ? 'low' : ratio <= 1.15 ? 'steady' : ratio <= 1.45 ? 'building' : 'high';
  return { week: mean(w), month: mean(m), ratio, status };
}

/** The World Health Organization's advice for adults: 150 to 300 moderate minutes a week, where a hard minute counts double. */
export const WEEK_ACTIVE = 150;
/** Active minutes over the last 7 days, hard ones counted twice. Null with fewer than 4 measured days. */
export function activeWeek(h: History, date: string): number | null {
  const xs = valuesOf(h, date, 7, (d) => { const t = d.detail?.training; return t && (t.moderate !== undefined || t.vigorous !== undefined) ? (t.moderate ?? 0) + 2 * (t.vigorous ?? 0) : null; });
  return xs.length < 4 ? null : Math.round(xs.reduce((a, b) => a + b, 0));
}

// --- Sleep --------------------------------------------------------------------------------------------------------------

/** Used when the provider gives no need of its own. */
export const DEFAULT_NEED = 480;

/** Minutes from midnight for a clock time; evenings are negative, so 23.30 is −30 and nights can be averaged. */
export function clockMinutes(clock: string | undefined): number | null {
  if (!clock) return null;
  const m = Number(clock.slice(11, 13)) * 60 + Number(clock.slice(14, 16));
  if (!Number.isFinite(m)) return null;
  return m >= 15 * 60 ? m - 1440 : m;
}

/** 23.30 from −30. */
export function formatClock(minutesFromMidnight: number): string {
  const m = ((Math.round(minutesFromMidnight) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}.${String(m % 60).padStart(2, '0')}`;
}

/** 7 t 25 min. */
export function formatMinutes(min: number): string {
  const m = Math.round(Math.abs(min));
  const h = Math.floor(m / 60);
  if (h === 0) return `${m} min`;
  return m % 60 === 0 ? `${h} t` : `${h} t ${m % 60} min`;
}

const sleptOf = (d: DayView | undefined): number | null => {
  const s = d?.detail?.sleep_detail;
  return s?.asleep === undefined ? null : s.asleep + (s.nap ?? 0);
};

export interface SleepPlan {
  /** What the person needs on an ordinary night. */
  need: number;
  /** Missing sleep over the last 7 measured nights, never below 0. Null with fewer than 3 nights. */
  debt: number | null;
  nights: number;
  /** Tonight: need, a part of the debt when the need is our own, and a little after a hard day. */
  tonight: number;
  /** When to be in bed to get it before the usual wake time. */
  bedtime: number | null;
  wake: number | null;
  /** Regularity over 14 days, 0 to 100 (`regularity`). */
  regular: number | null;
}

/**
 * How alike the nights are: the share of the day that is asleep or awake at the same time as the day before, from −100 to 100
 * where 100 is the same times every night and 0 is chance. This is the Sleep Regularity Index worked out from bed and wake times only; waking up at
 * night is not in it, so it lies a little above the index in studies (Windred et al. 2024, median 81).
 */
export function regularity(h: History, date: string): number | null {
  const nights = lastDays(h, date, 14).map((d) => {
    const s = d?.detail?.sleep_detail;
    const a = clockMinutes(s?.start);
    const b = clockMinutes(s?.end);
    return a === null || b === null || b <= a ? null : { a, b };
  });
  const same: number[] = [];
  for (let i = 1; i < nights.length; i++) {
    const [x, y] = [nights[i - 1], nights[i]];
    if (!x || !y) continue;
    const both = Math.max(0, Math.min(x.b, y.b) - Math.max(x.a, y.a));
    same.push(1 - (x.b - x.a + y.b - y.a - 2 * both) / 1440);
  }
  return same.length < 5 ? null : Math.round(clamp(200 * mean(same) - 100, 0, 100));
}
export const regularText = (r: number): string => (r >= 90 ? 'Meget stabil' : r >= 80 ? 'Stabil' : 'Svingende');

const isWeekend = (date: string) => { const d = new Date(`${date}T12:00:00Z`).getUTCDay(); return d === 0 || d === 6; };

export function sleepPlan(h: History, date: string): SleepPlan | null {
  const slept = valuesOf(h, date, 7, sleptOf);
  if (slept.length === 0) return null;
  const given = valuesOf(h, date, 7, (d) => d.detail?.sleep_detail?.need);
  const need = given.length > 0 ? median(given) : DEFAULT_NEED;
  const debt = slept.length >= 3 ? Math.max(0, Math.round(slept.reduce((a, s) => a + need - s, 0))) : null;
  const s = strain(h, date)?.score ?? 0;
  // Garmin's own need already looks at the nights before, so the debt is not added on top of it.
  const catchUp = given.length > 0 ? 0 : Math.min(45, (debt ?? 0) * 0.25);
  const tonight = Math.round((need + catchUp + (s >= 85 ? 30 : s >= 70 ? 15 : 0)) / 5) * 5;

  // Wake time from the same kind of morning (working day or weekend) as tomorrow, or from all of them.
  const tomorrow = shiftDate(date, 1);
  const wakes = lastDays(h, date, 21).flatMap((d) => {
    const m = clockMinutes(d?.detail?.sleep_detail?.end);
    return d && m !== null ? [{ m, same: isWeekend(d.date) === isWeekend(tomorrow) }] : [];
  });
  const alike = wakes.filter((w) => w.same);
  const chosen = (alike.length >= 3 ? alike : wakes).map((w) => w.m);
  const wake = chosen.length >= 3 ? median(chosen) : null;
  const restless = valuesOf(h, date, 14, (d) => {
    const x = d.detail?.sleep_detail;
    return x?.awake === undefined ? null : x.awake + (x.latency ?? 0);
  });
  const extra = restless.length > 0 ? clamp(median(restless), 10, 60) : 20;
  const bedtime = wake === null ? null : Math.round((wake - tonight - extra) / 5) * 5;

  return { need, debt, nights: slept.length, tonight, bedtime, wake, regular: regularity(h, date) };
}
