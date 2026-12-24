// The sentences on Sundhed: fixed rules over the scores (scores.ts), never a model (ADR-10, Oura agreement §4). Each rule says
// what was seen, in the person's own numbers, and at most one thing to do about it. Nothing here is a diagnosis.
import { cycleHalf } from './cycle.ts';
import type { DayView } from './model.ts';
import {
  activeWeek, bandOf, bodySigns, hrvWeek, WEEK_ACTIVE, formatClock, formatMinutes, lastDays, load, readSignal, recovery, shiftDate, signalOf, sleepPlan,
  strain, strainPoints, strainScore, strainTarget, valuesOf, type History, type LoadStatus, type Recovery, type RecoveryPart, type Signal,
} from './scores.ts';
import { mean, median } from './stats.ts';

export type Tone = 'good' | 'watch' | 'info';
export type Topic = 'recovery' | 'sleep' | 'strain' | 'signals' | 'energy';
export interface Insight {
  id: string;
  tone: Tone;
  topic: Topic;
  title: string;
  text: string;
  priority: number;
}

export const signalText: Record<Signal, { label: string; unit: string; digits: number }> = {
  hrv: { label: 'HRV', unit: 'ms', digits: 0 },
  rhr: { label: 'Hvilepuls', unit: 'slag/min', digits: 0 },
  resp: { label: 'Vejrtrækning', unit: 'pr. min', digits: 1 },
  spo2: { label: 'Iltmætning', unit: '%', digits: 0 },
  temp: { label: 'Temperatur', unit: '°C', digits: 1 },
};

/** Danish decimals; a temperature deviation always carries its sign. */
export function formatNumber(v: number, digits = 0, signed = false): string {
  const s = Math.abs(v).toFixed(digits).replace('.', ',');
  const zero = Number(Math.abs(v).toFixed(digits)) === 0;
  return `${v < 0 && !zero ? '−' : signed && !zero ? '+' : ''}${s}`;
}
export const formatSignal = (s: Signal, v: number) => formatNumber(v, signalText[s].digits, s === 'temp');

export const bandText: Record<ReturnType<typeof bandOf>, string> = { high: 'Høj', mid: 'Middel', low: 'Lav' };
export const loadText: Record<LoadStatus, { label: string; text: string }> = {
  low: { label: 'Under dit niveau', text: 'Den seneste uge har været roligere end din måned. Godt som pause, men formen falder, hvis det varer ved.' },
  steady: { label: 'Vedligeholder', text: 'Ugen ligger på niveau med din måned. Det holder formen, hvor den er.' },
  building: { label: 'Bygger op', text: 'Ugen ligger lidt over din måned. Det er sådan, formen vokser.' },
  high: { label: 'Stor stigning', text: 'Ugen ligger langt over din måned. Læg en rolig dag ind, så kroppen når at følge med.' },
};

/** The one sentence under the rings: what kind of day it is, or, looking back (`live` false), what kind of day it was. */
export function headline(h: History, date: string, rec: Recovery | null, live = true): { title: string; text: string } | null {
  if (!rec) return null;
  if (!live) {
    const was = strain(h, date)?.score;
    return {
      title: { high: 'Kroppen var klar', mid: 'En almindelig dag', low: 'En tung dag' }[rec.band],
      text: `Restitutionen var ${bandText[rec.band].toLowerCase()}${was === undefined ? '.' : `, og belastningen endte på ${was}.`}`,
    };
  }
  const target = strainTarget(h, date, rec);
  const done = strain(h, date)?.score ?? null;
  // Someone who shares restitution but not training should not get advice built on training.
  const aim = target && done !== null
    ? done > target.high ? ` Du er på ${done} og dermed over dagens mål på ${target.low}–${target.high}.`
      : rec.band === 'low' ? ` Hold belastningen under ${target.high}. Du er på ${done}.`
      : done >= target.low ? ` Du er på ${done} og har ramt dagens mål på ${target.low}–${target.high}.`
        : ` Sigt efter en belastning på ${target.low}–${target.high}. Du er på ${done}.`
    : '';
  const lead = {
    high: { title: 'Kroppen er klar', text: 'Restitutionen er høj, så det er en god dag at presse på.' },
    mid: { title: 'En almindelig dag', text: 'Restitutionen er i midten. Bevæg dig, men gem de hårdeste pas.' },
    low: { title: 'Tag den med ro', text: 'Restitutionen er lav. Let bevægelse og en tidlig aften giver mest i dag.' },
  }[rec.band];
  return { title: lead.title, text: lead.text + aim };
}

/** The parts of the restitution score, as a label and inside a sentence. */
export const partText: Record<RecoveryPart['key'], { label: string; inline: string }> = {
  hrv: { label: 'HRV', inline: 'HRV' },
  rhr: { label: 'Hvilepuls', inline: 'hvilepulsen' },
  sleep: { label: 'Søvn', inline: 'søvnen' },
  resp: { label: 'Vejrtrækning', inline: 'vejrtrækningen' },
  temp: { label: 'Temperatur', inline: 'temperaturen' },
};

/** The combined reading of the body signals (`bodySigns`). */
export const signsText = { none: 'Ingen tegn på pres', minor: 'Små tegn på pres', major: 'Tydelige tegn på pres' } as const;

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} og ${xs.at(-1)}`);

function streak(h: History, date: string, ok: (d: DayView | undefined) => boolean): number {
  let n = 0;
  while (n < 60 && ok(h.get(shiftDate(date, -n)))) n++;
  return n;
}

/** Everything worth saying about `date`, most important first. `live` is false for an earlier day: no advice for tonight. */
export function insights(h: History, date: string, live = true): Insight[] {
  const out: Insight[] = [];
  const add = (i: Insight) => out.push(i);
  const rec = recovery(h, date);
  const plan = h.get(date)?.detail?.sleep_detail ? sleepPlan(h, date) : null;

  // Several body signals off at once: the pattern that often comes before feeling ill, or after a hard or short night.
  const signs = bodySigns(h, date);
  if (signs && signs.level !== 'none') {
    const off = signs.from;
    add({
      id: 'signals-off', tone: 'watch', topic: 'signals', priority: 100,
      title: signsText[signs.level],
      text: `${list(off.map((s, i) => `${i > 0 && s.signal !== 'hrv' ? signalText[s.signal].label.toLowerCase() : signalText[s.signal].label} ${formatSignal(s.signal, s.value)} (normalt ${formatSignal(s.signal, s.base!.mean)})`))}. Kroppen har flyttet sig, men tallene kan ikke sige hvorfor: træning, alkohol, stress og begyndende sygdom ligner hinanden.${live ? ' Tag det roligt, og se om det retter sig i morgen.' : ''}`,
    });
  } else {
    const hrv = readSignal(h, date, 'hrv');
    const rhr = readSignal(h, date, 'rhr');
    if (hrv?.base && hrv.z >= 1.2) {
      add({ id: 'hrv-high', tone: 'good', topic: 'recovery', priority: 48, title: 'HRV over dit normale', text: `${formatSignal('hrv', hrv.value)} ms mod normalt ${formatSignal('hrv', hrv.base.mean)}. Kroppen er godt restitueret.` });
    } else if (hrv?.base && hrv.strained) {
      add({ id: 'hrv-low', tone: 'watch', topic: 'recovery', priority: 70, title: 'HRV under dit normale', text: `${formatSignal('hrv', hrv.value)} ms mod normalt ${formatSignal('hrv', hrv.base.mean)}. En enkelt nat betyder lidt, men hold øje, hvis det fortsætter.` });
    }
    if (rhr?.base && rhr.z >= 1.5) {
      add({ id: 'rhr-high', tone: 'watch', topic: 'recovery', priority: 68, title: 'Hvilepulsen er forhøjet', text: `${rhr.value} slag i minuttet mod normalt ${formatSignal('rhr', rhr.base.mean)}. Sen mad, alkohol, stress og hård træning løfter den typisk.` });
    }
  }

  // What moved today's restitution the most, so the number is never a riddle.
  if (rec && !rec.provisional) {
    const sorted = [...rec.parts].sort((a, b) => b.score - a.score);
    const up = sorted.filter((p) => p.score >= 70).slice(0, 2).map((p) => partText[p.key].inline);
    const down = sorted.filter((p) => p.score <= 45).reverse().slice(0, 2).map((p) => partText[p.key].inline);
    const say = [up.length > 0 && `${capital(list(up))} trækker op`, down.length > 0 && `${up.length > 0 ? list(down) : capital(list(down))} trækker ned`].filter((x) => x !== false);
    if (say.length > 0) {
      add({ id: 'drivers', tone: 'info', topic: 'recovery', priority: 44, title: up.length > 0 && down.length > 0 ? 'Restitutionen trækkes to veje' : up.length > 0 ? 'Det løfter din restitution' : 'Det holder restitutionen nede', text: `${say.join(', mens ')}.` });
    }
  }

  // Three nights in a row on the same side of normal says more than one bad night.
  const below = streak(h, date, (d) => { const s = d && readSignal(h, d.date, 'hrv'); return !!s?.base && s.value < s.base.mean - 0.5 * s.base.sd; });
  if (below >= 3) add({ id: 'hrv-slide', tone: 'watch', topic: 'recovery', priority: 82, title: `HRV har været lav ${below} nætter i træk`, text: 'Kroppen arbejder på noget. En rolig dag og en time mere i seng er den hurtigste vej tilbage.' });

  const trend = hrvWeek(h, date);
  if (below < 3 && trend?.status === 'low') {
    add({ id: 'hrv-week-low', tone: 'watch', topic: 'recovery', priority: 64, title: 'HRV-ugen ligger lavt', text: `Snittet over 7 nætter er ${Math.round(trend.week)} ms, og dit normale er ${Math.round(trend.low)}–${Math.round(trend.high)}. Det siger mere end en enkelt nat: skru lidt ned, til det vender.` });
  } else if (trend?.status === 'high' && rec?.band !== 'low') {
    add({ id: 'hrv-week-high', tone: 'good', topic: 'recovery', priority: 41, title: 'HRV-ugen ligger højt', text: `Snittet over 7 nætter er ${Math.round(trend.week)} ms mod normalt ${Math.round(trend.low)}–${Math.round(trend.high)}. Kroppen svarer godt på det, du gør.` });
  }

  // Yesterday's effort against today's readiness.
  const yesterday = strain(h, shiftDate(date, -1));
  if (yesterday && rec && !rec.provisional && yesterday.score >= 70) {
    if (rec.band === 'high') add({ id: 'absorbed', tone: 'good', topic: 'strain', priority: 60, title: 'Gårsdagen blev tålt godt', text: `Belastningen var ${yesterday.score} dagen før, og restitutionen er alligevel ${rec.score}. Formen er med dig.` });
    if (rec.band === 'low') add({ id: 'not-absorbed', tone: 'watch', topic: 'strain', priority: 78, title: 'Gårsdagen sidder stadig i kroppen', text: `Belastningen var ${yesterday.score} dagen før, og restitutionen er nede på ${rec.score}.${live ? ' Gem næste hårde pas til i morgen.' : ''}` });
  }
  const l = load(h, date);
  if (l?.status === 'high') add({ id: 'load-high', tone: 'watch', topic: 'strain', priority: 74, title: 'Belastningen stiger hurtigt', text: `De seneste 7 dage ligger ${Math.round((l.ratio - 1) * 100)} % over din måned. ${loadText.high.text.split('. ')[1]}` });
  if (l?.status === 'building') add({ id: 'load-building', tone: 'good', topic: 'strain', priority: 35, title: 'Du bygger form', text: `De seneste 7 dage ligger ${Math.round((l.ratio - 1) * 100)} % over din måned, i et tempo kroppen kan følge.` });

  if (plan) {
    if (plan.debt !== null && plan.debt >= 180) {
      add({
        id: 'sleep-debt', tone: 'watch', topic: 'sleep', priority: 72, title: `Du mangler ${formatMinutes(plan.debt)} søvn`,
        text: `Det er lagt sammen over de seneste ${plan.nights} nætter.${!live ? '' : plan.bedtime !== null ? ` I seng ${formatClock(plan.bedtime)} i aften henter noget af det ind.` : ' Et par tidlige aftener henter det bedre end én lang morgen.'}`,
      });
    } else if (plan.debt !== null && plan.debt >= 60) {
      add({ id: 'sleep-short', tone: 'info', topic: 'sleep', priority: 43, title: 'Lidt søvn at hente', text: `Du er ${formatMinutes(plan.debt)} bagud over de seneste ${plan.nights} nætter.${live && plan.bedtime !== null ? ` I seng ${formatClock(plan.bedtime)} i aften er nok til at holde trit.` : ''}` });
    } else if (plan.debt === 0 && plan.nights >= 5) {
      add({ id: 'sleep-paid', tone: 'good', topic: 'sleep', priority: 40, title: 'Ingen søvngæld', text: `Du har fået den søvn, du har brug for, set over de seneste ${plan.nights} nætter.` });
    }
    if (plan.regular !== null && plan.regular < 80) {
      add({ id: 'irregular', tone: 'watch', topic: 'sleep', priority: 55, title: 'Sengetiderne svinger', text: `Regelmæssigheden er ${plan.regular} af 100 over to uger. I store studier hænger faste tider tættere sammen med godt helbred end antallet af timer. Begynd med at stå op på samme tid.` });
    } else if (plan.regular !== null && plan.regular >= 90) {
      add({ id: 'regular', tone: 'good', topic: 'sleep', priority: 30, title: 'Meget stabil søvnrytme', text: `Regelmæssigheden er ${plan.regular} af 100. Det er en af de bedste ting, du kan gøre for din søvn.` });
    }
  }

  // The best night in a while, only when there is a "while" to compare with.
  const score = h.get(date)?.sleep_score ?? null;
  const earlier = valuesOf(h, shiftDate(date, -1), 30, (d) => d.sleep_score);
  if (score !== null && earlier.length >= 10 && score > Math.max(...earlier)) {
    add({ id: 'best-sleep', tone: 'good', topic: 'sleep', priority: 65, title: 'Din bedste nat i en måned', text: `Søvnscore ${score}. Den tidligere bedste var ${Math.max(...earlier)}.` });
  }
  const deep = h.get(date)?.detail?.sleep_detail?.deep;
  const usualDeep = valuesOf(h, shiftDate(date, -1), 30, (d) => d.detail?.sleep_detail?.deep);
  if (deep !== undefined && usualDeep.length >= 10 && deep < 0.6 * median(usualDeep)) {
    add({ id: 'little-deep', tone: 'info', topic: 'sleep', priority: 45, title: 'Lidt dyb søvn', text: `${formatMinutes(deep)} mod normalt ${formatMinutes(median(usualDeep))}. Den dybe søvn ligger først på natten og er følsom over for sen mad, alkohol og varme.` });
  }

  const s = h.get(date)?.detail?.stress;
  const usualHigh = valuesOf(h, shiftDate(date, -1), 30, (d) => d.detail?.stress?.high);
  if (s?.high !== undefined && usualHigh.length >= 10 && s.high >= 60 && s.high > 1.6 * mean(usualHigh)) {
    add({ id: 'stress-high', tone: 'watch', topic: 'energy', priority: 58, title: 'Mere stress end normalt', text: `${formatMinutes(s.high)} med høj stress mod normalt ${formatMinutes(mean(usualHigh))}.${live ? ' Ti rolige minutter nu kan ses på kurven.' : ''}` });
  }

  const active = activeWeek(h, date);
  if (active !== null && active >= 2 * WEEK_ACTIVE) {
    add({ id: 'active-double', tone: 'good', topic: 'strain', priority: 33, title: `${active} aktive minutter på en uge`, text: 'Det er over det dobbelte af WHO’s minimum på 150, hvor hårde minutter tæller dobbelt.' });
  } else if (active !== null && active < WEEK_ACTIVE) {
    add({ id: 'active-short', tone: 'info', topic: 'strain', priority: 46, title: `${WEEK_ACTIVE - active} minutter til ugens minimum`, text: `Du har ${active} aktive minutter på 7 dage. WHO anbefaler mindst 150, og hårde minutter tæller dobbelt.` });
  }

  const goal = streak(h, date, (d) => (d?.activity?.progress ?? 0) >= 1);
  if (goal >= 3) add({ id: 'goal-streak', tone: 'good', topic: 'strain', priority: 38, title: `Aktivitetsmålet nået ${goal} dage i træk`, text: 'Den slags jævnhed flytter mere end enkelte store dage.' });

  // Slow changes in fitness: this fortnight against the one two months back.
  const pulse = (end: string) => valuesOf(h, end, 14, (d) => signalOf(d, 'rhr'));
  const now = pulse(date);
  const then = pulse(shiftDate(date, -56));
  if (now.length >= 8 && then.length >= 8 && mean(then) - mean(now) >= 2) {
    add({ id: 'rhr-trend', tone: 'good', topic: 'recovery', priority: 42, title: 'Hvilepulsen falder', text: `Fra ${Math.round(mean(then))} til ${Math.round(mean(now))} slag i minuttet på to måneder. Det er et tegn på bedre kondition.` });
  }

  return out.sort((a, b) => b.priority - a.priority);
}

// --- Week -----------------------------------------------------------------------------------------------------------------

export interface WeekRow {
  key: 'recovery' | 'sleep_score' | 'asleep' | 'strain' | 'steps' | 'hrv' | 'rhr';
  label: string;
  now: number;
  before: number;
  /** Whether the change is for the better; null when it is too small to matter or has no good direction. */
  better: boolean | null;
}

/** The last 7 days against the 7 before, for every number with at least 4 days in both. */
export function weekReport(h: History, date: string): WeekRow[] {
  const prior = shiftDate(date, -7);
  const score = (d: DayView) => { const r = recovery(h, d.date); return r && !r.provisional ? r.score : null; };
  const rows: { key: WeekRow['key']; label: string; get: (d: DayView) => number | null | undefined; min: number; up: boolean | null }[] = [
    { key: 'recovery', label: 'Restitution', get: score, min: 3, up: true },
    { key: 'sleep_score', label: 'Søvnscore', get: (d) => d.sleep_score, min: 2, up: true },
    { key: 'asleep', label: 'Søvn pr. nat', get: (d) => d.detail?.sleep_detail?.asleep, min: 10, up: true },
    { key: 'strain', label: 'Belastning', get: (d) => { const p = strainPoints(d); return p && strainScore(p.points); }, min: 3, up: null },
    { key: 'steps', label: 'Skridt pr. dag', get: (d) => d.steps, min: 300, up: true },
    { key: 'hrv', label: 'HRV', get: (d) => signalOf(d, 'hrv'), min: 2, up: true },
    { key: 'rhr', label: 'Hvilepuls', get: (d) => signalOf(d, 'rhr'), min: 1, up: false },
  ];
  return rows.flatMap((r) => {
    const a = valuesOf(h, date, 7, r.get);
    const b = valuesOf(h, prior, 7, r.get);
    if (a.length < 4 || b.length < 4) return [];
    const now = mean(a);
    const before = mean(b);
    // From one half of a cycle to the other these two move by themselves.
    const moved = (r.key === 'hrv' || r.key === 'rhr') && cycleHalf(h, date) !== cycleHalf(h, prior);
    const better = moved || r.up === null || Math.abs(now - before) < r.min ? null : now > before === r.up;
    return [{ key: r.key, label: r.label, now, before, better }];
  });
}

// --- Workouts -------------------------------------------------------------------------------------------------------------

const workoutNames: [RegExp, string][] = [
  [/trail_run/, 'Trailløb'], [/treadmill/, 'Løbebånd'], [/run/, 'Løb'], [/indoor_cycl|spin/, 'Indendørs cykling'], [/cycl|bik/, 'Cykling'],
  [/strength|weight|crossfit|hiit/, 'Styrke'], [/open_water|swim/, 'Svømning'], [/walk/, 'Gåtur'], [/hik/, 'Vandretur'], [/yoga/, 'Yoga'],
  [/pilates/, 'Pilates'], [/row/, 'Roning'], [/padel/, 'Padel'], [/tennis/, 'Tennis'], [/soccer|football/, 'Fodbold'], [/ski|snowboard/, 'Ski'],
  [/dan/, 'Dans'], [/ellip/, 'Crosstrainer'], [/golf/, 'Golf'], [/housework|garden|yard/, 'Husarbejde'],
];
export const workoutName = (type: string): string => workoutNames.find(([re]) => re.test(type))?.[1] ?? 'Træning';

/** Workouts of the last `n` days, newest first. */
export const recentWorkouts = (h: History, date: string, n = 7) =>
  lastDays(h, date, n).flatMap((d) => (d?.detail?.training?.workouts ?? []).map((w) => ({ ...w, date: d!.date })))
    .sort((a, b) => (b.start ?? b.date).localeCompare(a.start ?? a.date));

