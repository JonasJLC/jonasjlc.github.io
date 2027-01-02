// The health widget's numbers: kcal left today, steps, habits and the next thing to do. Only the key's own person, and only
// when the widget asks with `?sundhed`. No model call: watch data never goes to an AI.

export interface ProfileRow { sex: string; birth_year: number; height_cm: number | string; activity: string; min_kcal: number | null; ceiling_pct: number; active_pct: number }
export interface GoalRow { start_kg: number | string; target_kg: number | string; pace_kg: number | string; adjust_kcal?: number }
export interface HabitRow { id: string; title: string; tracking: string; frequency: string; per_week_count: number | null; weekdays: number[] | null; rule: unknown }
export interface DailyRow { date: string; source: string; steps: number | null; detail: unknown }
/** Everything from Monday to today, for one person. */
export interface HealthRows {
  profile: ProfileRow | null;
  goal: GoalRow | null;
  /** Newest first. */
  weights: { date: string; kg: number | string }[];
  meals: { date: string; type: string; kcal: number | string }[];
  /** The whole week, also the days to come. */
  reserved: { date: string; kcal: number }[];
  daily: DailyRow[];
  habits: HabitRow[];
  completions: { habit_id: string; date: string }[];
  /** What the person has said calendar titles are. */
  titles: { title: string; type: string }[];
  /** Pauses that touch this week (ADR-19). */
  pauses?: { from_date: string; to_date: string }[];
}

export interface HealthSummary {
  /** In a pause there is no budget and no goal. */
  paused: boolean;
  /** Kcal left of today's budget, negative when over. Null without a goal and in a pause. */
  left: number | null;
  budget: number | null;
  steps: number | null;
  /** From the person's step habit. */
  stepGoal: number | null;
  habits: { title: string; done: boolean }[];
  /** `page` is the address in the app. Null: nothing left to do. */
  next: { text: string; page: string } | null;
}

const DAY = 86_400_000;
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
/** 0 = Monday. */
const weekday = (d: string) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7;
export const mondayOf = (d: string) => addDays(d, -weekday(d));
export const sundayOf = (d: string) => addDays(mondayOf(d), 6);

const factors: Record<string, number> = { sedentary: 1.2, light: 1.375, moderate: 1.55, high: 1.725 };

/** The same source for a day as in the app: Oura before Garmin. */
const inOrder = (rows: readonly DailyRow[], date: string) => rows.filter((r) => r.date === date).sort((a, b) => (a.source === 'oura' ? 0 : 1) - (b.source === 'oura' ? 0 : 1));
const activeKcal = (r: DailyRow): number | null => {
  const t = (r.detail as { training?: { active_kcal?: unknown } } | null)?.training;
  return t ? (typeof t.active_kcal === 'number' ? t.active_kcal : null) : null;
};
const hasTraining = (r: DailyRow) => typeof (r.detail as { training?: unknown } | null)?.training === 'object';

const isPaused = (h: Pick<HealthRows, 'pauses'>, d: string) => (h.pauses ?? []).some((p) => p.from_date <= d && d <= p.to_date);

/**
 * Today's budget, as `targetsFor` and `planWeek` in src/components/strandparken/lib/budget/model.ts work it out. Deno cannot
 * bundle files from `src/`, so this is a copy of the part for today; tests/strandparken-widget.test.mjs compares the two.
 */
export function budgetToday(h: Pick<HealthRows, 'profile' | 'goal' | 'weights' | 'meals' | 'reserved' | 'daily' | 'pauses'>, today: string): { budget: number; left: number } | null {
  const { profile: p, goal: g } = h;
  if (!p || !g || isPaused(h, today)) return null;
  const past = h.weights.filter((w) => w.date <= today).sort((a, b) => b.date.localeCompare(a.date));
  const recent = past.filter((w) => w.date > addDays(today, -7));
  const kg = recent.length ? recent.reduce((s, w) => s + Number(w.kg), 0) / recent.length : Number(past[0]?.kg ?? g.start_kg);

  const male = p.sex === 'male';
  const rest = 10 * kg + 6.25 * Number(p.height_cm) - 5 * (Number(today.slice(0, 4)) - p.birth_year) + (male ? 5 : -161);
  const factor = factors[p.activity] ?? factors.light;
  const maintenance = Math.round(rest * factor) + (g.adjust_kcal ?? 0);
  const direction = Math.sign(Number(g.target_kg) - Number(g.start_kg));
  const active = direction !== 0 && (Number(g.target_kg) - kg) * direction > 0;
  const min = Math.max(male ? 1500 : 1200, p.min_kcal ?? 0);
  const day = Math.max(active ? Math.round(maintenance + (direction * Number(g.pace_kg) * 7700) / 7) : maintenance, min);

  const monday = mondayOf(today);
  // A pause splits the week, so only the unpaused days in a row around today count.
  const past7 = Array.from({ length: weekday(today) + 1 }, (_, i) => addDays(monday, i));
  const dates = past7.slice(past7.findLastIndex((d) => isPaused(h, d)) + 1);
  const eaten = (d: string) => { const m = h.meals.filter((x) => x.date === d); return m.length ? m.reduce((s, x) => s + Number(x.kcal), 0) : null; };
  const reserved = (d: string) => h.reserved.find((r) => r.date === d)?.kcal ?? 0;
  const expected = rest * (factor - 1.2);
  const extra = dates.reduce((s, d) => {
    const row = inOrder(h.daily, d).find(hasTraining);
    const kcal = row ? activeKcal(row) : null;
    return kcal === null ? s : s + (d === today ? Math.max(0, kcal - expected) : kcal - expected);
  }, 0);
  const credit = Math.round((Math.max(0, extra) * p.active_pct) / 100);
  const before = dates.slice(0, -1).reduce((s, d) => s + (eaten(d) ?? day), 0);
  const coming = Array.from({ length: 7 - weekday(today) }, (_, i) => addDays(today, i));
  const stop = coming.findIndex((d) => isPaused(h, d));
  const ahead = stop < 0 ? coming : coming.slice(0, stop);
  const share = Math.round((day * (dates.length - 1 + ahead.length) + credit - before - ahead.reduce((s, d) => s + reserved(d), 0)) / ahead.length);
  const ceiling = Math.max(min, Math.round(day * (1 + p.ceiling_pct / 100)));
  const budget = Math.min(ceiling, Math.max(min, share)) + reserved(today);
  return { budget, left: budget - (eaten(today) ?? 0) };
}

/** Today's habits: due today, or a weekly one that is not reached yet. What is left comes first. */
export function habitsToday(h: Pick<HealthRows, 'habits' | 'completions'>, today: string): { title: string; done: boolean; manual: boolean }[] {
  return h.habits.flatMap((x) => {
    const days = new Set(h.completions.filter((c) => c.habit_id === x.id).map((c) => c.date));
    const done = days.has(today);
    const due = x.frequency === 'daily' || (x.frequency === 'weekdays' ? (x.weekdays ?? []).includes(weekday(today) + 1) : days.size < (x.per_week_count ?? 1));
    return due || done ? [{ title: x.title, done, manual: x.tracking !== 'automatic' }] : [];
  }).sort((a, b) => Number(a.done) - Number(b.done));
}

const calendarDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit' });
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Copenhagen', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const titleKey = (t: string) => t.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('da').slice(0, 200);
const mealWindows = [['breakfast', '05:00', '10:30', 'Log morgenmad'], ['lunch', '11:30', '14:30', 'Log frokost'], ['dinner', '17:30', '21:30', 'Log aftensmad']] as const;
const SOON = 3 * 60 * 60_000;

type Event = { title: string; start: string; end: string; allDay: boolean };

/** One thing to do now: training that is near, then the meal of the hour, then habits, then the steps that are missing. */
export function nextAction(now: Date, events: readonly Event[], h: HealthRows, steps: number | null, stepGoal: number | null): HealthSummary['next'] {
  const today = calendarDay.format(now);
  const time = clock.format(now);
  const day = `#sundhed/dag/${today}`;
  const isTraining = (t: string) => h.titles.some((x) => x.title === titleKey(t) && x.type !== 'none');
  const training = events.find((e) => !e.allDay && isTraining(e.title) && Date.parse(e.start) > now.getTime() && Date.parse(e.start) - now.getTime() <= SOON);
  const paused = isPaused(h, today);
  if (training && !paused) return { text: `${training.title} kl. ${clock.format(new Date(training.start)).replace(':', '.')}`, page: day };
  const meal = h.goal && !paused && mealWindows.find(([type, from, to]) => time >= from && time < to && !h.meals.some((m) => m.date === today && m.type === type));
  if (meal) return { text: meal[3], page: day };
  const habit = habitsToday(h, today).find((x) => x.manual && !x.done);
  if (habit) return { text: `Kryds af: ${habit.title}`, page: '#sundhed/vaner' };
  if (!paused && time >= '15:00' && steps !== null && stepGoal !== null && steps < stepGoal) return { text: `${Math.round(stepGoal - steps).toLocaleString('da-DK')} skridt mere`, page: day };
  return null;
}

const MAX_HABITS = 6;
export function healthSummary(now: Date, events: readonly Event[], h: HealthRows): HealthSummary {
  const today = calendarDay.format(now);
  const b = budgetToday(h, today);
  const steps = inOrder(h.daily, today).find((r) => r.steps !== null)?.steps ?? null;
  const rule = h.habits.map((x) => x.rule as { metric?: string; threshold?: number } | null).find((r) => r?.metric === 'steps');
  const stepGoal = typeof rule?.threshold === 'number' ? rule.threshold : null;
  return {
    paused: isPaused(h, today), left: b && Math.round(b.left), budget: b && Math.round(b.budget), steps, stepGoal,
    habits: habitsToday(h, today).slice(0, MAX_HABITS).map(({ title, done }) => ({ title, done })),
    next: nextAction(now, events, h, steps, stepGoal),
  };
}
