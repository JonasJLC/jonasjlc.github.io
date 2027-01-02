// What Sundhed › Ugen and a day's details show beyond the budget itself (ADR-13), without network or React: suggestions to
// set kcal aside, the week's habits as a percentage, how the weight moves, and the day as a timeline.
import type { Weight } from '../budget/model.ts';
import { covers, localDate, type CalEvent } from '../calendar/model.ts';
import { portionOf, type Meal } from '../food/model.ts';
import { dayCounts, type Completion, type Habit } from '../habits/model.ts';
import { workoutName } from '../health/insights.ts';
import { sourceNames, type DayView } from '../health/model.ts';
import { addDays, dayOfMonth, mondayOf, weekDays, type IsoDate } from '../madplan/dates.ts';
import { pauseOn, type Pause } from '../pause/model.ts';
import type { Person } from '../people.ts';
import type { Planned } from '../training/model.ts';

export type Reservation = { date: IsoDate; kcal: number; reason: string };

/** What a suggestion sets aside; it can be changed on the day. */
export const SUGGESTED_KCAL = 400;
export const MAX_RESERVED = 3000;

// A word that stands alone or ends a compound ("sommerfest"), but not "eftermiddag" or "festival".
const party = /(fest|fødselsdag|bryllup|konfirmation|barnedåb|julefrokost|påskefrokost|nytårsaften|juleaften|reception|brunch|restaurant|tapas)(?!\p{L})|(?<!for|efter)middag(?!\p{L})|spise(r)? ude|ude at spise/iu;
export const looksLikeEatingOut = (title: string) => party.test(title);

/**
 * The days from `today` to Sunday with a party or a dinner out that nothing has been decided for, one per day. Madplan's "Ude
 * at spise" counts like a calendar event.
 */
export function suggestReservations(events: readonly CalEvent[], dinners: Readonly<Record<IsoDate, string | undefined>>, reservations: readonly Reservation[], today: IsoDate): Reservation[] {
  return weekDays(mondayOf(today)).filter((d) => d >= today && !reservations.some((r) => r.date === d)).flatMap((date) => {
    const event = events.find((e) => covers(e, date) && (e.allDay || localDate(e.start) === date) && looksLikeEatingOut(e.title));
    const reason = event?.title ?? (looksLikeEatingOut(dinners[date] ?? '') ? dinners[date] : undefined);
    return reason ? [{ date, kcal: SUGGESTED_KCAL, reason: reason.slice(0, 120) }] : [];
  });
}

/** Done over due for one person's own and shared habits from Monday to `today`, in percent. Null when nothing was due. Days in a pause are left out. */
export function habitPercent(habits: Habit[], cs: Completion[], who: 'a' | 'b', monday: IsoDate, today: IsoDate, pauses: readonly Pause[] = []): number | null {
  const own = habits.filter((h) => h.owner === who || h.owner === 'both');
  const days = weekDays(monday).filter((d) => !pauseOn(pauses, d)).map((d) => dayCounts(own, cs, d, today)).filter((c) => c !== null);
  const total = days.reduce((s, c) => s + c.total, 0);
  return total === 0 ? null : Math.round((days.reduce((s, c) => s + c.done, 0) / total) * 100);
}

/** The mean of the 7 days up to `today` against the 7 days before. Null until both have a weigh-in. */
export function weightChange(weights: readonly Weight[], today: IsoDate): number | null {
  const mean = (from: IsoDate, to: IsoDate) => {
    const w = weights.filter((x) => x.date > from && x.date <= to);
    return w.length === 0 ? null : w.reduce((s, x) => s + x.kg, 0) / w.length;
  };
  const now = mean(addDays(today, -7), today);
  const before = mean(addDays(today, -14), addDays(today, -7));
  return now === null || before === null ? null : Math.round((now - before) * 10) / 10;
}

const months = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december'];
/** "11.–17. januar", "28. december – 3. januar". */
export function weekRange(monday: IsoDate): string {
  const sunday = addDays(monday, 6);
  const month = (d: IsoDate) => months[Number(d.slice(5, 7)) - 1];
  return month(monday) === month(sunday)
    ? `${dayOfMonth(monday)}.–${dayOfMonth(sunday)}. ${month(sunday)}`
    : `${dayOfMonth(monday)}. ${month(monday)} – ${dayOfMonth(sunday)}. ${month(sunday)}`;
}

export type TimelineEntry = {
  key: string;
  /** "07:05". */
  time: string;
  kind: 'sleep' | 'meal' | 'workout' | 'dinner' | 'coach';
  label: string; text: string;
  /** Not happened yet: drawn dashed. */
  planned: boolean;
  meal?: Meal;
};

const DINNER_TIME = '18:30';
const whole = (n: number) => Math.round(n).toLocaleString('da-DK');
const hours = (min: number) => `${Math.floor(min / 60)} t ${Math.round(min % 60)} m`;

/** The day in the order it happens: the night, meals, workouts from the watch, and Madplan's dinner until one is logged. */
export function timeline({ date, today, meals, person, health, dinner, training = [], coach = [] }: {
  date: IsoDate; today: IsoDate; meals: readonly Meal[]; person: Person; health: DayView | null; dinner: string | null; /** The calendar's training this day. */ training?: readonly Planned[];
  /** What the coach says today, with the time. */ coach?: readonly { time: string; text: string }[];
}): TimelineEntry[] {
  const out: TimelineEntry[] = [];
  const sleep = health?.detail?.sleep_detail;
  const night = [
    sleep?.asleep ? `Søvn ${hours(sleep.asleep)}` : null,
    health?.sleep_score != null ? `søvnscore ${Math.round(health.sleep_score)}` : null,
    health?.detail?.recovery?.readiness !== undefined ? `readiness ${Math.round(health.detail.recovery.readiness)}` : null,
  ].filter((t) => t !== null).join(' · ');
  const source = health?.sources.sleep_score;
  if (night) out.push({ key: 'sleep', time: sleep?.end?.slice(11, 16) ?? '07:00', kind: 'sleep', label: source ? sourceNames[source] : 'Nat', text: night.charAt(0).toUpperCase() + night.slice(1), planned: false });

  for (const m of meals) {
    const p = m.date === date ? portionOf(m, person) : null;
    if (p) out.push({ key: m.id, time: m.time, kind: 'meal', label: '', text: `${m.title} · ${whole(p.kcal)} kcal · ${whole(p.protein)} g protein`, planned: false, meal: m });
  }
  for (const [i, w] of (health?.detail?.training?.workouts ?? []).entries()) {
    out.push({
      key: `w${i}`, time: w.start?.slice(11, 16) ?? '12:00', kind: 'workout', label: 'Træning', planned: false,
      text: [workoutName(w.type), w.min ? `${Math.round(w.min)} min` : null, w.kcal ? `${whole(w.kcal)} kcal` : null].filter((t) => t !== null).join(' · '),
    });
  }
  // What the watch recorded stands for itself; the calendar's line is for what is not done yet, or was ticked by hand.
  for (const [i, p] of training.entries()) {
    if (p.done && out.some((e) => e.kind === 'workout')) continue;
    out.push({ key: `t${i}`, time: p.time ?? '12:00', kind: 'workout', label: p.done ? 'Træning' : date < today ? 'Kalender · ikke registreret' : 'Planlagt · Kalender', text: p.title, planned: !p.done });
  }
  for (const [i, c] of coach.entries()) out.push({ key: `c${i}`, time: c.time, kind: 'coach', label: 'Coach', text: c.text, planned: false });
  const eaten = out.some((e) => e.meal?.type === 'dinner');
  if (dinner && date >= today && !eaten) out.push({ key: 'dinner', time: DINNER_TIME, kind: 'dinner', label: 'Planlagt · Madplan', text: dinner, planned: true });
  return out.sort((a, b) => a.time.localeCompare(b.time));
}
