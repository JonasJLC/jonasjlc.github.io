// Training against the week's goals (ADR-15), without network or React: which calendar events are training, which workouts from
// the watch count as what, and how far the week is. It never turns training into food.
import { type TrainingGoals, type TrainingType, trainingTypes } from '../budget/model.ts';
import { clock, covers, localDate, type CalEvent } from '../calendar/model.ts';
import type { Workout } from '../health/detail.ts';
import { weekDays, type IsoDate } from '../madplan/dates.ts';

/** What a person has said an event title is. `none`: not their training. */
export type TitleType = TrainingType | 'none';
export type Titles = Readonly<Record<string, TitleType | undefined>>;
/** Training a person ticked themselves, for when the watch was not on. One of a type a day. */
export type Manual = { date: IsoDate; type: TrainingType };
/** Workouts from the watch by date. A date that is left out has no watch data. */
export type Watch = Readonly<Record<IsoDate, readonly Workout[] | undefined>>;

export const trainingLabel = (t: TrainingType) => trainingTypes.find((x) => x.value === t)!.label;
export const titleKey = (title: string) => title.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('da').slice(0, 200);

// Word starts and ends are spelled out, since \b does not know æ, ø and å: "løb" must not be found in "forløb".
const words: [TrainingType, RegExp][] = [
  ['mobility', /yoga|pilates|mobilitet|stræk(?:ning)?(?!\p{L})|stretch/u],
  ['cardio', /spinning|(?<!\p{L})løb(?!\p{L}*(?:sdag|ende))|(?:tempo|interval|langture?|morgen|trail|park)løb|(?<!\p{L})run(?!\p{L})|maraton|cykl(?:ing|e|etur)(?!\p{L})|cardio|kondi|svøm|padel|(?<!bord)tennis|badminton|fodbold|håndbold|roning|zumba|(?<!\p{L})hiit|hyrox/u],
  ['strength', /styrke|crossfit|fitness|vægt(?:træning|løft)|body\s?pump|kettlebell|functional|(?<!\p{L})gym(?!\p{L})|(?<!hunde|hvalpe)træning(?!\p{L})|(?<!\p{L})træne(?!\p{L})/u],
];
/** The most likely type of an event, or null when nothing in its title sounds like training. */
export const guessType = (title: string): TrainingType | null => words.find(([, re]) => re.test(titleKey(title)))?.[0] ?? null;

/** Oura and Garmin name activities differently; walks, golf and housework are not training here. Null: counts as nothing by itself. */
const watchTypes: [TrainingType, RegExp][] = [
  ['mobility', /yoga|pilates|stretch|mobility/], ['strength', /strength|weight|crossfit|hiit|functional/],
  ['cardio', /run|cycl|bik|spin|swim|row|padel|tennis|badminton|soccer|football|handball|squash|ellip|cardio|ski|danc|stair|box/],
];
const MIN_MINUTES = 10;
export function workoutType(w: Workout): TrainingType | null {
  if (w.min !== undefined && w.min < MIN_MINUTES) return null;
  return watchTypes.find(([, re]) => re.test(w.type.toLowerCase()))?.[0] ?? null;
}

const dateOf = (e: CalEvent): IsoDate => (e.allDay ? e.start : localDate(e.start));
/** The event is counted once, on the day it starts. */
const startsOn = (e: CalEvent, date: IsoDate) => covers(e, date) && dateOf(e) === date;
const typeOf = (e: CalEvent, titles: Titles): TrainingType | null => { const t = titles[titleKey(e.title)]; return t && t !== 'none' ? t : null; };

/** The first event from `today` on that sounds like training and has not been answered for. */
export function toConfirm(events: readonly CalEvent[], titles: Titles, today: IsoDate): { title: string; guess: TrainingType } | null {
  for (const e of [...events].sort((a, b) => a.start.localeCompare(b.start))) {
    const guess = guessType(e.title);
    if (guess && dateOf(e) >= today && titles[titleKey(e.title)] === undefined) return { title: e.title, guess };
  }
  return null;
}

/** Minutes after midnight of "2026-12-24T08:10" or "08.10". */
const minutes = (t: string) => { const [h, m] = t.slice(-5).split(/[:.]/).map(Number); return h * 60 + m; };
/** A watch that only says "workout" still confirms the event it overlaps, with some room for starting early or late. */
const SLACK = 30;
const overlaps = (w: Workout, e: CalEvent) => {
  if (e.allDay) return true;
  if (!w.start) return false;
  const from = minutes(w.start);
  const start = minutes(clock(e.start));
  const end = start + (Date.parse(e.end) - Date.parse(e.start)) / 60_000;
  return from <= end + SLACK && from + (w.min ?? 0) >= start - SLACK;
};
const isVague = (w: Workout) => (w.min === undefined || w.min >= MIN_MINUTES) && workoutType(w) === null && /^(other|workout|training|uncategorized|unknown|indoor)/i.test(w.type);

export type Planned = { title: string; type: TrainingType; time: string | null; done: boolean };
export type TrainingDay = { /** How many of each type were done. */ done: TrainingGoals; /** What the watch itself recorded, so it cannot be ticked off. */ watch: TrainingGoals; planned: Planned[] };
const none = (): TrainingGoals => ({ strength: 0, cardio: 0, mobility: 0 });

/** One day: workouts from the watch, what the person ticked, and the calendar's training with a mark when it is done. */
export function trainingDay(date: IsoDate, events: readonly CalEvent[], titles: Titles, watch: Watch, manual: readonly Manual[]): TrainingDay {
  const workouts = watch[date] ?? [];
  const booked = events.flatMap((e) => { const type = startsOn(e, date) ? typeOf(e, titles) : null; return type ? [{ e, type }] : []; }).sort((a, b) => a.e.start.localeCompare(b.e.start));
  const fromWatch = none();
  for (const w of workouts) { const t = workoutType(w); if (t) fromWatch[t]++; }
  const vague = workouts.filter(isVague);
  for (const { e, type } of booked) {
    const i = vague.findIndex((w) => overlaps(w, e));
    if (i >= 0) { fromWatch[type]++; vague.splice(i, 1); }
  }
  const done = none();
  // A ticked workout that the watch also has is the same one.
  for (const { value: t } of trainingTypes) done[t] = Math.max(fromWatch[t], manual.some((m) => m.date === date && m.type === t) ? 1 : 0);
  const left = { ...done };
  const planned = booked.map(({ e, type }): Planned => ({ title: e.title, type, time: e.allDay ? null : clock(e.start).replace('.', ':'), done: left[type]-- > 0 }));
  return { done, watch: fromWatch, planned };
}

export type TrainingWeek = { items: { type: TrainingType; done: number; goal: number }[]; /** Booked from today on and not done. */ booked: (Planned & { date: IsoDate })[] };

/** The week's goals when only some of its days count: 2 times a week is 1 in a week with a pause of four days. */
export const goalsIn = (goals: TrainingGoals, days: number): TrainingGoals =>
  (days >= 7 ? goals : { strength: Math.round((goals.strength * days) / 7), cardio: Math.round((goals.cardio * days) / 7), mobility: Math.round((goals.mobility * days) / 7) });

/** The week against its goals. A type without a goal is shown only when it was done. */
export function trainingWeek(monday: IsoDate, today: IsoDate, goals: TrainingGoals, events: readonly CalEvent[], titles: Titles, watch: Watch, manual: readonly Manual[]): TrainingWeek {
  const days = weekDays(monday).map((date) => ({ date, ...trainingDay(date, events, titles, watch, manual) }));
  return {
    items: trainingTypes.map(({ value: type }) => ({ type, goal: goals[type], done: days.reduce((s, d) => s + d.done[type], 0) })).filter((i) => i.goal > 0 || i.done > 0),
    booked: days.filter((d) => d.date >= today).flatMap((d) => d.planned.filter((p) => !p.done).map((p) => ({ ...p, date: d.date }))),
  };
}
