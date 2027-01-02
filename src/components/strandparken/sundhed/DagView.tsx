import { Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { num } from '../lib/budget/form';
import { confidenceLabels, mealLabel, type Meal, type Nutrition } from '../lib/food/model';
import { addDays, longDate, mondayOf, type IsoDate } from '../lib/madplan/dates';
import { pauseLabel, type Pause } from '../lib/pause/model';
import type { Person } from '../lib/people';
import { sundhedDagHref, sundhedUgeHref } from '../lib/routes';
import { MAX_RESERVED, type Reservation, type TimelineEntry } from '../lib/uge/model';
import { cn } from '../lib/utils';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Chip } from '../ui/chip';
import { Icon } from '../ui/icon';
import type { TrainingType } from '../lib/budget/model';
import type { TrainingDay } from '../lib/training/model';
import { Labelled } from './GoalForm';
import { TrainingChips } from './TrainingCard';

const whole = (n: number) => Math.round(n).toLocaleString('da-DK');

export type DayHabit = { id: string; title: string; done: boolean; /** Null when it cannot be ticked here. */ onToggle: (() => void) | null };

type Props = {
  date: IsoDate; today: IsoDate; firstDate: IsoDate; person: Person; isOwner: boolean;
  eaten: Nutrition | null;
  /** Set on a day in a pause, which has no budget. */
  pause: Pause | null;
  /** The day's whole budget; null without a goal and in a pause. */
  budget: number | null; protein: number | null; active: number | null;
  entries: readonly TimelineEntry[]; habits: readonly DayHabit[];
  reservation: Reservation | null;
  onReserve: (r: Reservation) => Promise<boolean>; onLog: () => void; onMeal: (m: Meal) => void;
  /** Logs Madplan's dinner; null when it is not a recipe or not today. */
  onDinner: (() => void) | null;
  /** Null on a coming day, and when it is not shared. */
  training: TrainingDay | null; onTrain: ((type: TrainingType, on: boolean) => void) | null;
};

/** One day as a timeline (concept B): the night, meals, workouts and what is still planned. */
export function DagView({ date, today, firstDate, person, isOwner, pause, eaten, budget, protein, active, entries, habits, reservation, onReserve, onLog, onMeal, onDinner, training, onTrain }: Props) {
  const kcal = eaten?.kcal ?? 0;
  const left = budget === null ? null : budget - kcal;
  const last = addDays(mondayOf(today), 6);
  const step = (d: IsoDate) => { window.location.replace(sundhedDagHref(d, person)); };
  const title = longDate(date);
  return (
    <div className="flex flex-col gap-sp-gap">
      <a href={sundhedUgeHref(person)} className="sp-button-sm inline-flex min-h-sp-target items-center gap-1 self-start text-sp-primary"><Icon icon={ChevronLeft} />Ugen</a>
      <div className="flex items-center justify-between gap-2">
        <Button variant="icon" aria-label="Dagen før" disabled={date <= firstDate} onClick={() => step(addDays(date, -1))}><Icon icon={ChevronLeft} /></Button>
        <h2 className="sp-title-section text-center" aria-live="polite">{title.charAt(0).toUpperCase() + title.slice(1)}</h2>
        <Button variant="icon" aria-label="Dagen efter" disabled={date >= last} onClick={() => step(addDays(date, 1))}><Icon icon={ChevronRight} /></Button>
      </div>

      {pause && <p className="sp-body rounded-sp-row bg-sp-primary-tint px-4 py-3 text-sp-primary">Pause · {pauseLabel(pause.reason)}. Intet budget i dag.</p>}
      <div className="grid grid-cols-3 gap-2">
        {left === null ? <Stat label="Spist" value={whole(kcal)} /> : date > today ? <Stat label="Budget" value={whole(budget!)} /> : <Stat label={left < 0 ? 'Over' : 'Tilbage'} value={whole(Math.abs(left))} />}
        <Stat label="Protein (g)" value={protein === null ? whole(eaten?.protein ?? 0) : `${whole(eaten?.protein ?? 0)}/${protein}`} />
        <Stat label="Aktiv (kcal)" value={active === null ? '–' : whole(active)} />
      </div>

      {isOwner && date <= today && <Button onClick={onLog}><Icon icon={Plus} />Log måltid</Button>}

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
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card className="flex flex-col gap-1 px-3">
      <span className="sp-caption text-sp-muted">{label}</span>
      <span className="sp-title-section sp-figures">{value}</span>
    </Card>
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
