import { Check, ChevronRight, Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { num } from '../lib/budget/form';
import { kcalOf } from '../lib/food/goto';
import { confidenceLabels, mealLabel, type Favorite, type Meal, type Nutrition } from '../lib/food/model';
import { longDate, type IsoDate } from '../lib/madplan/dates';
import { pauseEnd, pauseLabel, type Pause } from '../lib/pause/model';
import type { Person } from '../lib/people';
import { goToHref, sundhedDagHref, sundhedUgeHref } from '../lib/routes';
import { MAX_RESERVED, type Reservation, type TimelineEntry } from '../lib/uge/model';
import { cn } from '../lib/utils';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Chip } from '../ui/chip';
import { Icon } from '../ui/icon';
import type { TrainingType } from '../lib/budget/model';
import type { TrainingDay } from '../lib/training/model';
import { ProgressBar } from '../ui/progress-bar';
import { DayStrip, type StripDay } from './DayStrip';
import { Labelled } from './GoalForm';
import { TrainingChips } from './TrainingCard';

const whole = (n: number) => Math.round(n).toLocaleString('da-DK');
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export type DayHabit = { id: string; title: string; done: boolean; /** Null when it cannot be ticked here. */ onToggle: (() => void) | null };

type Props = {
  date: IsoDate; today: IsoDate; person: Person; isOwner: boolean;
  eaten: Nutrition | null;
  /** Set on a day in a pause, which has no budget. */
  pause: Pause | null;
  /** The day's whole budget; null without a goal and in a pause. */
  budget: number | null; /** The goal's kcal for any day; the budget differs only by what was set aside. */ normal: number | null; protein: number | null; active: number | null;
  /** The days of the same week. */
  strip: readonly StripDay[];
  /** What is said or asked today: above the timeline, and last on the page. */
  notes?: ReactNode; after?: ReactNode;
  /** Logged with one tap. */
  goTo: readonly Favorite[]; onGoTo: (f: Favorite) => void;
  entries: readonly TimelineEntry[]; habits: readonly DayHabit[];
  reservation: Reservation | null;
  onReserve: (r: Reservation) => Promise<boolean>; onLog: () => void; onMeal: (m: Meal) => void;
  /** Logs Madplan's dinner; null when it is not a recipe or not today. */
  onDinner: (() => void) | null;
  /** Null on a coming day, and when it is not shared. */
  training: TrainingDay | null; onTrain: ((type: TrainingType, on: boolean) => void) | null;
};

/** One day: which one it is, what is left of its budget, and what happened in the order it happened. Sundhed opens here on today. */
export function DagView({ date, today, person, isOwner, pause, eaten, budget, normal, protein, active, strip, notes, after, goTo, onGoTo, entries, habits, reservation, onReserve, onLog, onMeal, onDinner, training, onTrain }: Props) {
  const kcal = eaten?.kcal ?? 0;
  const title = longDate(date);
  const extra = reservation && reservation.kcal > 0 ? reservation : null;
  const moved = budget !== null && normal !== null ? normal + (extra?.kcal ?? 0) - budget : 0;
  return (
    <div className="flex flex-col gap-sp-gap">
      <div className="flex min-h-sp-target items-center justify-between gap-2">
        <h2 className="sp-title-section" aria-live="polite">{date === today ? 'I dag, ' : ''}{date === today ? title : capital(title)}</h2>
        <a href={date === today ? sundhedUgeHref(person) : sundhedDagHref(today, person)} className="sp-button-sm inline-flex min-h-sp-target shrink-0 items-center text-sp-primary">{date === today ? 'Hele ugen' : 'Til i dag'}</a>
      </div>
      <DayStrip days={strip} selected={date} today={today} person={person} />

      <Card className="flex flex-col gap-3">
        {pause ? (
          <p className="flex flex-col gap-1"><span className="sp-title-page">{pauseLabel(pause.reason)}</span><span className="sp-body text-sp-muted">Pause til og med {pauseEnd(pause)}. Intet budget så længe.</span></p>
        ) : budget === null ? (
          <>
            <p><span className="sp-stat-lg sp-figures">{whole(kcal)}</span> <span className="sp-body text-sp-muted">kcal spist</span></p>
            {isOwner && <p className="sp-body"><a className="underline" href="#sundhed/maal">Sæt et mål</a> for at få et dagsbudget.</p>}
          </>
        ) : (
          <>
            <p>
              <span className="sp-stat-lg sp-figures">{whole(date > today ? budget : Math.abs(budget - kcal))}</span>{' '}
              <span className="sp-body text-sp-muted">{date > today ? 'kcal til dagen' : `kcal ${kcal > budget ? 'over' : 'tilbage af'} ${whole(budget)}`}</span>
            </p>
            {date <= today && <ProgressBar value={Math.round(kcal)} max={budget} label="Spist" valueText={`${whole(kcal)} af ${whole(budget)} kcal`} />}
          </>
        )}
        <dl className="grid grid-cols-3 gap-2">
          <Stat label="Spist" value={`${whole(kcal)} kcal`} />
          <Stat label="Protein" value={protein === null ? `${whole(eaten?.protein ?? 0)} g` : `${whole(eaten?.protein ?? 0)}/${protein} g`} />
          <Stat label="Aktiv" value={active === null ? '–' : `${whole(active)} kcal`} />
        </dl>
        {extra && <p className="sp-caption text-sp-muted">{whole(extra.kcal)} kcal ekstra er sat af til {extra.reason}.</p>}
        {moved > 0 && <p className="sp-caption text-sp-muted">Dit mål er {whole(normal!)} kcal. {whole(moved)} kcal er flyttet til en anden dag i ugen.</p>}
      </Card>

      {isOwner && date <= today && <Button onClick={onLog}><Icon icon={Plus} />Log måltid</Button>}
      {isOwner && date <= today && goTo.length > 0 && (
        <section aria-label="Go-to-måltider" className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="sp-title-group">Go-to</h3>
            <a href={goToHref} className="sp-button-sm inline-flex min-h-sp-target items-center text-sp-primary">Se alle</a>
          </div>
          <div className="-mx-sp-page-x sp-chip-scroll flex gap-2 overflow-x-auto px-sp-page-x">
            {goTo.map((f) => <Button key={f.id} variant="outline" aria-label={`Log 1 portion ${f.name}, ${whole(kcalOf(f))} kcal`} onClick={() => onGoTo(f)}><Icon icon={Plus} size={16} />{f.name} · {whole(kcalOf(f))}</Button>)}
          </div>
        </section>
      )}
      {notes}

      <Card>
        {entries.length === 0 ? <p className="sp-body text-sp-muted">{date > today ? 'Intet er planlagt endnu.' : 'Intet er logget.'}</p> : (
          <ol aria-label="Dagen" className="flex flex-col">
            {entries.map((e, i) => <Entry key={e.key} entry={e} last={i === entries.length - 1} onOpen={e.meal ? (isOwner ? () => onMeal(e.meal!) : null) : e.kind === 'dinner' ? onDinner : null} />)}
          </ol>
        )}
      </Card>

      {training && <TrainingChips done={training.done} watch={training.watch} onToggle={onTrain} />}

      {habits.length > 0 && (
        <section aria-label="Vaner" className="flex flex-col gap-2">
          <h3 className="sp-title-group">Vaner</h3>
          <div className="flex flex-wrap gap-2">
            {habits.map((h) => (
              <Chip key={h.id} selected={h.done} disabled={!h.onToggle} className="gap-1.5" onClick={() => h.onToggle?.()}>{h.done && <Icon icon={Check} size={16} />}{h.title}</Chip>
            ))}
          </div>
        </section>
      )}

      {isOwner && !pause && date >= today && <ReserveForm key={`${date}-${reservation?.kcal ?? 0}`} date={date} reservation={reservation} onReserve={onReserve} />}
      {date !== today && <a href={sundhedUgeHref(person)} className="sp-button-sm inline-flex min-h-sp-target items-center gap-1 self-start text-sp-primary">Se hele ugen<Icon icon={ChevronRight} /></a>}
      {after}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <dt className="sp-caption text-sp-muted">{label}</dt>
      <dd className="sp-body-strong sp-figures">{value}</dd>
    </div>
  );
}

const dots = { sleep: 'bg-sp-dash', meal: 'bg-sp-primary', workout: 'bg-sp-cal-2', coach: 'bg-sp-cal-4', dinner: '' } as const;

function Entry({ entry: e, last, onOpen }: { entry: TimelineEntry; last: boolean; onOpen: (() => void) | null }) {
  const label = e.meal ? mealLabel(e.meal.type) + (e.meal.source === 'photo' ? ' · foto' : '') : e.label;
  const body = (
    <>
      <span className="flex min-h-6 items-center justify-between gap-2">
        <span className="sp-caption text-sp-muted">{e.time.replace(':', '.')} · {label}</span>
        {e.meal && <Badge tone={e.meal.confidence === 'high' ? 'positive' : 'neutral'}><span className="sr-only">Sikkerhed: </span>{confidenceLabels[e.meal.confidence]}</Badge>}
      </span>
      <span className="sp-body block break-words">{e.text}</span>
      {e.kind === 'dinner' && onOpen && <span className="sp-button-sm block pt-1 text-sp-primary">Vej og log</span>}
    </>
  );
  return (
    <li className="flex gap-3">
      <span aria-hidden className="flex flex-col items-center">
        <span className={cn('mt-1.5 size-3 shrink-0 rounded-full', e.planned ? 'border border-dashed border-sp-dash' : dots[e.kind])} />
        {!last && <span className="w-px flex-1 bg-sp-line" />}
      </span>
      {onOpen
        ? <button type="button" className="min-w-0 flex-1 pb-4 text-left active:opacity-60" onClick={onOpen}>{body}</button>
        : <div className="min-w-0 flex-1 pb-4">{body}</div>}
    </li>
  );
}

/** Extra kcal for the day. 0 takes it away again. */
function ReserveForm({ date, reservation, onReserve }: { date: IsoDate; reservation: Reservation | null; onReserve: (r: Reservation) => Promise<boolean> }) {
  const has = reservation && reservation.kcal > 0 ? reservation : null;
  const [kcal, setKcal] = useState(has ? String(has.kcal) : '');
  const [reason, setReason] = useState(has?.reason ?? '');
  const [busy, setBusy] = useState(false);
  const n = Math.round(num(kcal));
  const ok = n >= 0 && n <= MAX_RESERVED && (n > 0 || has !== null);
  const input = 'sp-input h-sp-target w-full rounded-sp-pill bg-sp-bg px-4 text-sp-ink';
  return (
    <Card>
      <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); if (!ok || busy) return; setBusy(true); void onReserve({ date, kcal: n, reason: reason.trim() || 'Ekstra' }).finally(() => setBusy(false)); }}>
        <h3 className="sp-title-group">Sæt ekstra af</h3>
        <p className="sp-caption text-sp-muted">Til en fest eller en middag ude. Ugens andre dage får lidt mindre. {has && 'Skriv 0 for at fjerne det igen.'}</p>
        <div className="grid grid-cols-2 gap-2">
          <Labelled label="Ekstra (kcal)"><input className={input} inputMode="numeric" autoComplete="off" placeholder="400" value={kcal} onChange={(e) => setKcal(e.target.value)} /></Labelled>
          <Labelled label="Anledning"><input className={input} maxLength={120} autoComplete="off" placeholder="Fødselsdag" value={reason} onChange={(e) => setReason(e.target.value)} /></Labelled>
        </div>
        <Button type="submit" variant="outline" inCard disabled={!ok || busy}>Gem</Button>
      </form>
    </Card>
  );
}
