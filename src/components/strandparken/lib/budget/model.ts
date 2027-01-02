// The budget engine (ADR-11): profile, goal and weight in; the week's and the day's kcal out. Pure functions, no network and
// no AI. The week is the budget; a day is its share of what is left.
import { activityLevels, bmr, DINNER_SHARE, KCAL_PER_KG, macrosFor, type Activity, type Macros, type Sex } from '../kalorier/model.ts';
import { addDays, mondayOf, weekDays, type IsoDate } from '../madplan/dates.ts';

/** Limits and defaults, with their sources in ADR-11. A person can change the last three within `ranges`. */
export const defaults = {
  /** Least kcal a day, by sex. The person's own minimum can only be higher. */
  minKcal: { female: 1200, male: 1500 } as Record<Sex, number>,
  /** Fastest pace in kg a week. 0.65 kg is a deficit of about 715 kcal a day, inside the recommended 500 to 750. */
  maxLossPace: 0.65,
  maxGainPace: 0.5,
  /** A weight goal may not go below this BMI. */
  minBmi: 18.5,
  /** How far over the normal day a day may go, in percent. */
  ceilingPct: 25,
  /** The part of extra active kcal that counts, in percent: watches often overestimate. */
  activePct: 50,
};
export const ranges = { minKcal: [1200, 4000], ceilingPct: [0, 100], activePct: [0, 100] } as const;

export type Profile = {
  sex: Sex; birthYear: number; heightCm: number; activity: Activity;
  /** The person's own, higher minimum; null uses the default for their sex. */
  minKcal: number | null;
  ceilingPct: number; activePct: number;
};

export const trainingTypes = [{ value: 'strength', label: 'Styrke' }, { value: 'cardio', label: 'Kondi' }, { value: 'mobility', label: 'Yoga' }] as const;
export type TrainingType = (typeof trainingTypes)[number]['value'];
export type TrainingGoals = Record<TrainingType, number>;

/** `paceKg` is kg a week, never negative: the direction follows from start and target. */
export type Goal = { startKg: number; targetKg: number; paceKg: number; startDate: IsoDate; training: TrainingGoals;
  /** Learned from the weight (ADR-18): added to what an ordinary day burns, and when it was last changed by how much. */
  adjustKcal?: number; adjustStep?: number; adjustedOn?: IsoDate | null };
export type Weight = { date: IsoDate; kg: number };

export type Check = { ok: true } | { ok: false; error: string };
const fail = (error: string): Check => ({ ok: false, error });
const inside = (n: number, min: number, max: number) => n >= min && n <= max;

export const minimumFor = (p: Pick<Profile, 'sex' | 'minKcal'>) => Math.max(defaults.minKcal[p.sex], p.minKcal ?? 0);

const kg = (n: number) => n.toLocaleString('da-DK', { maximumFractionDigits: 2 });

export function validate(p: Profile, g: Goal, today: IsoDate): Check {
  const year = Number(today.slice(0, 4));
  if (!Number.isInteger(p.birthYear) || !inside(year - p.birthYear, 18, 99)) return fail('Fødselsåret skal passe til en alder mellem 18 og 99 år.');
  if (!inside(p.heightCm, 120, 230)) return fail('Højden skal være mellem 120 og 230 cm.');
  if (!inside(g.startKg, 35, 300)) return fail('Vægten skal være mellem 35 og 300 kg.');
  if (!inside(g.targetKg, 35, 300)) return fail('Målvægten skal være mellem 35 og 300 kg.');
  const lowest = Math.ceil(defaults.minBmi * (p.heightCm / 100) ** 2 * 10) / 10;
  if (g.targetKg < lowest && g.targetKg < g.startKg) return fail(`Målvægten er for lav til din højde. Den laveste er ${kg(lowest)} kg.`);
  if (g.targetKg !== g.startKg) {
    const max = g.targetKg < g.startKg ? defaults.maxLossPace : defaults.maxGainPace;
    if (!(g.paceKg > 0 && g.paceKg <= max)) return fail(`Tempoet skal være over 0 og højst ${kg(max)} kg om ugen.`);
  }
  if (p.minKcal !== null && !inside(p.minKcal, defaults.minKcal[p.sex], ranges.minKcal[1])) return fail(`Minimum skal være mindst ${defaults.minKcal[p.sex]} kcal om dagen.`);
  if (!inside(p.ceilingPct, ...ranges.ceilingPct) || !inside(p.activePct, ...ranges.activePct)) return fail('Procenterne skal være mellem 0 og 100.');
  return { ok: true };
}

/** The weight the budget uses: the mean of the last 7 days' weigh-ins, else the newest one, else the goal's start weight. */
export function currentWeight(weights: readonly Weight[], g: Pick<Goal, 'startKg'>, today: IsoDate): number {
  const past = weights.filter((w) => w.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  const recent = past.filter((w) => w.date > addDays(today, -7));
  if (recent.length > 0) return recent.reduce((s, w) => s + w.kg, 0) / recent.length;
  return past.at(-1)?.kg ?? g.startKg;
}

export type Targets = {
  /** Kcal burned on an ordinary day. */
  maintenance: number;
  /** An ordinary day's budget. The week is seven of these. */
  day: number;
  week: number;
  min: number;
  /** True when the minimum stopped the pace the goal asks for. */
  limited: boolean;
  /** Kg a week the budget gives: negative for a loss, 0 when the goal is reached or is to keep the weight. */
  paceKg: number;
  /** Whole weeks to the target at that pace; null when it is reached or cannot be. */
  weeksLeft: number | null;
  macros: Macros;
  dinner: Macros & { kcal: number };
};

/** Mifflin-St Jeor times activity, moved by the pace (7,700 kcal a kg). Needs `validate` to pass first. */
export function targetsFor(p: Profile, g: Goal, weightKg: number, today: IsoDate): Targets {
  const age = Number(today.slice(0, 4)) - p.birthYear;
  const base = bmr({ sex: p.sex, age, heightCm: p.heightCm, weightKg });
  const maintenance = Math.round(base * factorOf(p.activity)) + (g.adjustKcal ?? 0);
  const direction = Math.sign(g.targetKg - g.startKg);
  const left = (g.targetKg - weightKg) * direction;
  const active = direction !== 0 && left > 0;
  const wanted = active ? Math.round(maintenance + (direction * g.paceKg * KCAL_PER_KG) / 7) : maintenance;
  const min = minimumFor(p);
  const day = Math.max(wanted, min);
  const paceKg = active ? Math.round((((day - maintenance) * 7) / KCAL_PER_KG) * 100) / 100 : 0;
  const macros = macrosFor(day, weightKg);
  const share = (n: number) => Math.round(n * DINNER_SHARE);
  return {
    maintenance, day, week: day * 7, min, limited: day !== wanted, paceKg,
    weeksLeft: active && paceKg * direction > 0 ? Math.ceil(left / Math.abs(paceKg)) : null,
    macros, dinner: { kcal: share(day), protein: share(macros.protein), carbs: share(macros.carbs), fat: share(macros.fat) },
  };
}

const factorOf = (a: Activity) => activityLevels.find((l) => l.value === a)?.factor ?? 1.2;

/** The active kcal the activity level already counts on an ordinary day: everything above a day sitting down. */
export function expectedActive(p: Profile, weightKg: number, today: IsoDate): number {
  const age = Number(today.slice(0, 4)) - p.birthYear;
  return bmr({ sex: p.sex, age, heightCm: p.heightCm, weightKg }) * (factorOf(p.activity) - 1.2);
}

/** What is known about one day. `eaten` null means nothing was logged; `active` null means no watch data. */
export type DayInput = { eaten: number | null; reserved?: number; active?: number | null; /** In a pause (ADR-19): outside every budget. */ paused?: boolean };
export type DayBudget = {
  date: IsoDate; status: 'past' | 'today' | 'coming';
  eaten: number | null; reserved: number;
  /** What the day may hold, its own reservation included. */
  budget: number;
  /** The minimum or the ceiling decided the budget. */
  clamped: 'min' | 'max' | null;
  /** In a pause: no budget, and what was eaten does not count. */
  paused: boolean;
};
export type WeekPlan = {
  monday: IsoDate;
  /** The week's kcal, with the credit for extra activity. With a pause in the week: of the days around today that are not paused. */
  total: number;
  credit: number;
  /** Total minus what has been eaten; a past day without a log counts as an ordinary day. */
  left: number;
  /** Today's budget minus what has been eaten today. Null outside the current week and in a pause. */
  leftToday: number | null;
  days: DayBudget[];
};

export type WeekRules = {
  /** An ordinary day's budget. */
  day: number; min: number; ceilingPct: number; activePct: number;
  /** From `expectedActive`. */
  expectedActive: number;
};

/**
 * The week from Monday to Sunday seen from `today`. A day's budget is what is left of the week, after what was eaten on the
 * days before it and the reservations still to come, shared equally between the days that are left. The minimum and the
 * ceiling hold that share; a reservation is added on top. What has been eaten today does not move today's own budget.
 * A pause splits the week: the days before and after it each have a budget of their own, so the first day back starts afresh.
 */
export function planWeek(rules: WeekRules, inputs: Readonly<Record<IsoDate, DayInput | undefined>>, today: IsoDate, monday: IsoDate = mondayOf(today)): WeekPlan {
  const dates = weekDays(monday);
  const ceiling = Math.max(rules.min, Math.round(rules.day * (1 + rules.ceilingPct / 100)));
  const eatenOn = (d: IsoDate) => inputs[d]?.eaten ?? (d < today ? rules.day : 0);
  const reservedOn = (d: IsoDate) => inputs[d]?.reserved ?? 0;

  // Only activity beyond what the activity level already counts gives extra kcal, and quiet days weigh against active
  // ones. Today counts only once it is past the expected, since the day is not over.
  const extraUntil = (run: readonly IsoDate[], last: IsoDate) => {
    const sum = run.filter((d) => d <= last && d <= today).reduce((s, d) => {
      const active = inputs[d]?.active;
      if (active === null || active === undefined) return s;
      const extra = active - rules.expectedActive;
      return s + (d === today ? Math.max(0, extra) : extra);
    }, 0);
    return Math.round((Math.max(0, sum) * rules.activePct) / 100);
  };

  /** The unpaused days in a row around a day. */
  const isPaused = (d: IsoDate) => inputs[d]?.paused === true;
  const runOf = (date: IsoDate): IsoDate[] => {
    const at = dates.indexOf(date);
    let from = at;
    let to = at;
    while (from > 0 && !isPaused(dates[from - 1])) from--;
    while (to < 6 && !isPaused(dates[to + 1])) to++;
    return dates.slice(from, to + 1);
  };

  const shareFrom = (run: readonly IsoDate[], i: number): Pick<DayBudget, 'budget' | 'clamped'> => {
    const ahead = run.slice(i);
    const eatenBefore = run.slice(0, i).reduce((s, d) => s + eatenOn(d), 0);
    const reserved = ahead.reduce((s, d) => s + reservedOn(d), 0);
    const share = Math.round((rules.day * run.length + extraUntil(run, run[i]) - eatenBefore - reserved) / ahead.length);
    if (share < rules.min) return { budget: rules.min, clamped: 'min' };
    if (share > ceiling) return { budget: ceiling, clamped: 'max' };
    return { budget: share, clamped: null };
  };

  // Coming days all get the share as it looks from today, so the seven bars agree with each other.
  const days = dates.map((date): DayBudget => {
    const day = { date, status: date < today ? 'past' as const : date === today ? 'today' as const : 'coming' as const, eaten: inputs[date]?.eaten ?? null };
    if (isPaused(date)) return { ...day, reserved: 0, budget: 0, clamped: null, paused: true };
    const run = runOf(date);
    const now = run.findIndex((d) => d >= today);
    const s = shareFrom(run, now >= 0 ? Math.min(run.indexOf(date), now) : run.indexOf(date));
    return { ...day, reserved: reservedOn(date), budget: s.budget + reservedOn(date), clamped: s.clamped, paused: false };
  });
  const current = days.find((d) => d.date === today && !d.paused);
  // What counts: the days around today, or every unpaused day of a week gone by.
  const counted = current ? runOf(today) : dates.includes(today) ? [] : dates.filter((d) => !isPaused(d));
  const credit = counted.filter((d) => d === counted.at(-1) || !counted.includes(addDays(d, 1))).reduce((s, last) => s + extraUntil(runOf(last), last), 0);
  const total = rules.day * counted.length + credit;
  return {
    monday, total, credit, left: total - counted.reduce((s, d) => s + eatenOn(d), 0),
    leftToday: current ? current.budget - (current.eaten ?? 0) : null, days,
  };
}
