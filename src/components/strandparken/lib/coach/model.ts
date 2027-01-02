// The coach (ADR-18): finds the one thing that matters most now and says it in fixed words. Pure functions, no AI. At most two
// sentences, always something to do and a number, no praise without a reason, and training is never a way to pay for food.
import type { TrainingType } from '../budget/model.ts';
import { clock, localDate, type CalEvent } from '../calendar/model.ts';
import { addDays, mondayOf, weekdayLong, weekDays, type IsoDate } from '../madplan/dates.ts';
import type { Planned, TrainingWeek } from '../training/model.ts';
import { looksLikeEatingOut } from '../uge/model.ts';

export type Facts = {
  today: IsoDate;
  /** "15:05", Copenhagen. */
  now: string;
  /** Null without a goal. `tomorrow`: an ordinary day's share of what is left, seen from tomorrow; null when a pause begins then. */
  budget: { day: number; left: number; tomorrow: number | null; normal: number } | null;
  /** In a pause nothing is said; `back` is the first day after one. */
  pause: 'on' | 'back' | null;
  /** This week's days in a pause. */
  daysOff: readonly IsoDate[];
  /** The change made today to the budget; null on other days. */
  adjusted: { step: number } | null;
  lastWeek: { eaten: number; total: number; logged: number; habits: number | null; training: TrainingWeek['items'] } | null;
  /** How rested the watch says the person is: Oura's readiness, or Garmin's Body Battery in the morning. */
  rested: { name: string; value: number } | null;
  /** Today's training from the calendar. */
  training: readonly Planned[];
  week: TrainingWeek;
  events: readonly CalEvent[];
  steps: number | null; stepGoal: number | null;
  /** Today's habits that are ticked by hand and are not. */
  habits: readonly string[];
  logged: { breakfast: boolean; lunch: boolean; dinner: boolean };
  /** Madplan's dinner. `portions`: how many ordinary portions fit the day; null when the recipe's calories are not all known. `recipe` false: only a name, which cannot be weighed and logged. */
  dinner: { title: string; recipe: boolean; portions: number | null; kcal: number } | null;
};
export type Message = {
  key: 'welcome' | 'adjusted' | 'monday' | 'morning' | 'dinner' | 'over' | 'plenty' | 'steps' | 'habits' | 'training';
  text: string;
  /** Where in the app the thing is done. */
  page: 'dag' | 'vaner' | 'uge' | null;
};

const whole = (n: number) => Math.round(n).toLocaleString('da-DK');
const passes: Record<TrainingType, string> = { strength: 'styrkepas', cardio: 'kondipas', mobility: 'yogapas' };
const list = (words: readonly string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} og ${words.at(-1)}`);
const hours = (t: string) => Number(t.slice(0, 2)) + Number(t.slice(3, 5)) / 60;
const at = (t: string | null) => (t ? ` kl. ${t.replace(':', '.')}` : '');

const LOW_REST = 60;
const STEPS_BEHIND = 2000;
const STEPS_A_MINUTE = 100;
const OVER = 100;
const PLENTY = 1000;

/** One message the whole day, and the week starts here. */
function welcome({ pause, budget }: Facts): Message | null {
  if (pause !== 'back' || !budget) return null;
  return { key: 'welcome', page: 'dag', text: `Velkommen tilbage. Din uge starter forfra i dag med ${whole(budget.normal)} kcal om dagen, så log dit første måltid.` };
}

function adjusted({ adjusted: a, budget }: Facts): Message | null {
  if (!a || !budget) return null;
  const why = a.step < 0 ? 'Vægten ligger højere, end din log siger' : 'Vægten ligger lavere, end din log siger';
  return { key: 'adjusted', page: 'uge', text: `${why}, så budgettet er sat ${a.step < 0 ? 'ned' : 'op'} med ${Math.abs(a.step)} kcal om dagen. Spis ${whole(budget.normal)} kcal på en normal dag fra nu af.` };
}

function monday({ today, now, lastWeek: w, budget, week }: Facts): Message | null {
  if (today !== mondayOf(today) || now < '05:00' || now >= '12:00' || !w || !budget || w.logged === 0) return null;
  const parts = [`${whole(w.eaten)} af ${whole(w.total)} kcal${w.logged < 7 ? ` på ${w.logged} ${w.logged === 1 ? 'logget dag' : 'loggede dage'}` : ''}`,
    ...w.training.filter((t) => t.goal > 0).map((t) => `${t.done}/${t.goal} ${passes[t.type]}`), ...(w.habits === null ? [] : [`${w.habits} % af vanerne`])];
  const goals = week.items.filter((t) => t.goal > 0).map((t) => `${t.goal} ${passes[t.type]}`);
  return { key: 'monday', page: 'uge', text: `Sidste uge: ${list(parts)}. Denne uge: ${list([`${whole(budget.normal)} kcal om dagen`, ...goals])}.` };
}

function morning({ now, budget, rested, training }: Facts): Message | null {
  if (now < '05:00' || now >= '11:00' || !budget) return null;
  const next = training.find((t) => !t.done);
  const tired = rested !== null && rested.value < LOW_REST;
  const state = `${whole(budget.day)} kcal i dag${rested ? `, og ${rested.name} er ${Math.round(rested.value)}` : ''}.`;
  const todo = next
    ? tired ? `Tag ${next.title}${at(next.time)} i roligt tempo.` : `${next.title}${at(next.time)} står i kalenderen.`
    : tired ? 'Gå i seng 30 minutter tidligere i aften.' : 'Log morgenmaden, når du har spist.';
  return { key: 'morning', page: 'dag', text: `${state} ${todo}` };
}

function dinner({ now, budget, dinner: d, logged }: Facts): Message | null {
  if (now < '16:30' || now >= '20:30' || !d || !budget || logged.dinner || !d.recipe) return null;
  const left = `Der er ${whole(Math.max(0, budget.left))} kcal tilbage i dag.`;
  if (d.portions === null) return { key: 'dinner', page: 'dag', text: `Vej ${d.title}, når retten er færdig, og få din portion. ${left}` };
  const n = d.portions.toLocaleString('da-DK', { maximumFractionDigits: 1 });
  return { key: 'dinner', page: 'dag', text: `Tag ${n} ${d.portions === 1 ? 'portion' : 'portioner'} ${d.title}, ca. ${whole(d.kcal)} kcal. ${left}` };
}

function over({ today, now, budget }: Facts): Message | null {
  if (!budget || budget.left > -OVER || now < '11:00') return null;
  const sunday = today === addDays(mondayOf(today), 6);
  if (budget.tomorrow === null) return { key: 'over', page: 'uge', text: `Du er ${whole(-budget.left)} kcal over i dag. Hold pause fra i morgen, og start forfra bagefter.` };
  return { key: 'over', page: 'uge', text: `Du er ${whole(-budget.left)} kcal over i dag. ${sunday ? `Ugen starter forfra i morgen med ${whole(budget.normal)} kcal om dagen.` : `Hold dig på ${whole(budget.tomorrow)} kcal i morgen, så passer ugen.`}` };
}

/** Much left with one meal to go: eating too little is not the plan either. */
function plenty({ now, budget, logged }: Facts): Message | null {
  if (!budget || now < '15:00' || now >= '20:30' || logged.dinner || !logged.lunch || budget.left < PLENTY) return null;
  return { key: 'plenty', page: 'dag', text: `${whole(budget.left)} kcal er tilbage, og kun aftensmaden mangler. Spis et mellemmåltid på ca. ${whole(Math.round((budget.left * 0.25) / 50) * 50)} kcal nu.` };
}

function steps({ now, steps: n, stepGoal }: Facts): Message | null {
  if (n === null || stepGoal === null || now < '14:00' || now >= '21:00') return null;
  // An even day between 8 and 21.
  const behind = Math.round((stepGoal * Math.min(1, (hours(now) - 8) / 13) - n) / 100) * 100;
  if (behind < STEPS_BEHIND) return null;
  const minutes = Math.min(60, Math.ceil(behind / STEPS_A_MINUTE / 5) * 5);
  return { key: 'steps', page: null, text: `Du er ${whole(behind)} skridt bagud. En gåtur på ${minutes} minutter giver ca. ${whole(minutes * STEPS_A_MINUTE)}.` };
}

function habits({ now, habits: h }: Facts): Message | null {
  if (h.length === 0 || now < '14:00') return null;
  const names = h.length > 3 ? `${h.slice(0, 2).join(', ')} og ${h.length - 2} mere` : list(h);
  return { key: 'habits', page: 'vaner', text: `${h.length} ${h.length === 1 ? 'vane mangler' : 'vaner mangler'} i dag: ${names}. Kryds af, når ${h.length === 1 ? 'den' : 'de'} er klaret.` };
}

/** True when nothing is in the calendar between 16 and 21. */
function freeEvening(events: readonly CalEvent[], date: IsoDate): boolean {
  return !events.some((e) => (e.allDay ? e.start <= date && date < e.end && looksLikeEatingOut(e.title)
    : localDate(e.start) === date && clock(e.start) < '21.00' && (localDate(e.end) > date || clock(e.end) > '16.00')));
}

function trainingLeft({ today, now, week, events, daysOff }: Facts): Message | null {
  const days = weekDays(mondayOf(today)).filter((d) => !daysOff.includes(d) && (d > today || (d === today && now < '16:00')));
  // Early in the week there is time enough.
  if (today < addDays(mondayOf(today), 2) || days.length === 0) return null;
  const short = week.items.map((t) => ({ ...t, missing: t.goal - t.done - week.booked.filter((b) => b.type === t.type).length })).filter((t) => t.missing > 0).sort((a, b) => b.missing - a.missing)[0];
  if (!short) return null;
  const state = `Du har nået ${short.done} af ${short.goal} ${passes[short.type]}.`;
  // Without events it is not known whether a calendar is connected, so no day is called free.
  const free = events.length > 0 ? days.find((d) => freeEvening(events, d) && !week.booked.some((b) => b.date === d)) : undefined;
  return { key: 'training', page: 'uge', text: free ? `${state} ${free === today ? 'I aften' : weekdayLong(free).replace(/^./, (c) => c.toUpperCase())} er ledig, så læg 1 ${passes[short.type]} dér.` : `${state} Læg ${short.missing} ind senest søndag.` };
}

/** The most important message now, or null when nothing needs saying. */
export function coach(f: Facts): Message | null {
  if (f.pause === 'on') return null;
  for (const rule of [welcome, adjusted, monday, morning, dinner, over, plenty, steps, habits, trainingLeft]) {
    const m = rule(f);
    if (m) return m;
  }
  return null;
}
