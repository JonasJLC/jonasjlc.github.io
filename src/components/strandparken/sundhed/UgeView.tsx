import { ChevronLeft, ChevronRight, PartyPopper } from 'lucide-react';
import type { ReactNode } from 'react';
import type { DayBudget, WeekPlan } from '../lib/budget/model';
import { addDays, isoWeek, mondayOf, weekdayLong, type IsoDate } from '../lib/madplan/dates';
import { people, type Person } from '../lib/people';
import { sundhedDagHref, sundhedFremskridtHref } from '../lib/routes';
import type { TrainingType } from '../lib/budget/model';
import type { TitleType, TrainingWeek } from '../lib/training/model';
import { weekRange, type Reservation } from '../lib/uge/model';
import { cn } from '../lib/utils';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Icon } from '../ui/icon';
import { ConfirmTraining, TrainingCard } from './TrainingCard';

const whole = (n: number) => Math.round(n).toLocaleString('da-DK');
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('da-DK', { minimumFractionDigits: 1 })} kg`;

type Props = {
  today: IsoDate; person: Person; isOwner: boolean;
  monday: IsoDate; onMonday: (monday: IsoDate) => void; firstMonday: IsoDate;
  week: WeekPlan | null;
  habits: number | null; weight: number | null;
  reservations: readonly Reservation[]; suggestions: readonly Reservation[];
  onReserve: (r: Reservation) => void;
  /** The other person does not share their training. */
  hiddenActive: boolean;
  training: TrainingWeek;
  /** A calendar title that sounds like training and has not been answered for. */
  ask: { title: string; guess: TrainingType } | null; onAnswer: (title: string, type: TitleType) => void;
};

/** The seven days together: how they went on average, and what can be planned for. Opened from a day. */
export function UgeView({ today, person, isOwner, monday, onMonday, firstMonday, week, habits, weight, reservations, suggestions, onReserve, hiddenActive, training, ask, onAnswer }: Props) {
  const current = monday === mondayOf(today);
  const planned = reservations.filter((r) => r.kcal > 0 && r.date >= monday && r.date <= addDays(monday, 6)).sort((a, b) => a.date.localeCompare(b.date));
  const suggestion = suggestions[0];
  const on = week?.days.filter((d) => !d.paused) ?? [];
  const allPaused = week !== null && on.length === 0;
  const somePaused = on.length < 7;
  // Today is not over, so it would pull the mean down.
  const done = on.filter((d) => d.status === 'past' && d.eaten !== null);
  const mean = done.length === 0 ? null : done.reduce((s, d) => s + d.eaten!, 0) / done.length;
  return (
    <div className="flex flex-col gap-sp-gap">
      <a href={sundhedDagHref(today, person)} className="sp-button-sm inline-flex min-h-sp-target items-center gap-1 self-start text-sp-primary"><Icon icon={ChevronLeft} />I dag</a>
      <div className="flex items-center justify-between gap-2">
        <Button variant="icon" aria-label="Ugen før" disabled={monday <= firstMonday} onClick={() => onMonday(addDays(monday, -7))}><Icon icon={ChevronLeft} /></Button>
        <h2 className="sp-body text-sp-muted" aria-live="polite">Uge {isoWeek(monday)} · {weekRange(monday)}</h2>
        <Button variant="icon" aria-label="Ugen efter" disabled={current} onClick={() => onMonday(addDays(monday, 7))}><Icon icon={ChevronRight} /></Button>
      </div>

      <Card className="flex flex-col gap-4">
        {week ? (
          <>
            {allPaused ? <p className="sp-title-page">Pause</p> : (
              <p>
                <span className="sp-stat-lg sp-figures">{whole(mean ?? week.total / on.length)}</span>{' '}
                <span className="sp-body text-sp-muted">{mean === null ? 'kcal om dagen er målet' : `kcal om dagen i snit · mål ${whole(week.total / on.length)}`}</span>
              </p>
            )}
            <Bars week={week} person={person} />
            {mean !== null && <p className="sp-caption text-sp-muted">Regnet på {done.length} {done.length === 1 ? 'dag' : 'dage'} med log{current ? ' før i dag' : ''}.</p>}
            {somePaused && !allPaused && <p className="sp-caption text-sp-muted">Dage i pause tæller ikke med.</p>}
          </>
        ) : isOwner ? (
          <p className="sp-body"><a className="underline" href="#sundhed/maal">Sæt et mål</a> for at få et dagsbudget.</p>
        ) : (
          <p className="sp-body">{people[person].name} har ikke sat et mål endnu.</p>
        )}
      </Card>

      {isOwner && suggestion && <SuggestCard suggestion={suggestion} onReserve={onReserve} />}
      {planned.map((r) => (
        <a key={r.date} href={sundhedDagHref(r.date, person)} className="flex min-h-sp-target items-center gap-3 rounded-sp-row bg-sp-cal-4-tint px-4 py-2 text-sp-cal-4-ink">
          <Icon icon={PartyPopper} size={20} />
          <span className="sp-body">{capital(weekdayLong(r.date))}: {r.reason} · {whole(r.kcal)} kcal sat af</span>
        </a>
      ))}

      <TrainingCard week={training} current={current} isOwner={isOwner} hidden={hiddenActive ? people[person].name : null} />
      {isOwner && current && ask && <ConfirmTraining title={ask.title} guess={ask.guess} onAnswer={(type) => onAnswer(ask.title, type)} />}

      <div className="grid grid-cols-2 gap-sp-gap">
        <Tile label="Vaner">{habits === null ? null : `${habits} %`}</Tile>
        <Tile label="Vægt, 7 dages snit" empty="Kræver vejninger i to uger">{weight === null ? null : signed(weight)}</Tile>
      </div>

      <a href={sundhedFremskridtHref(person)} className="sp-button-sm inline-flex min-h-sp-target items-center gap-1 self-start text-sp-primary">Se fremskridt<Icon icon={ChevronRight} /></a>

    </div>
  );
}

/** A day that looks like a party: should extra kcal be set aside? */
export function SuggestCard({ suggestion, onReserve }: { suggestion: Reservation; onReserve: (r: Reservation) => void }) {
  return (
    <Card className="flex flex-col gap-2">
      <p className="sp-body"><strong className="sp-body-strong">{capital(weekdayLong(suggestion.date))}: {suggestion.reason}.</strong> Sæt {suggestion.kcal} kcal ekstra af? De andre dage får lidt mindre.</p>
      <div className="flex gap-2">
        <Button inCard onClick={() => onReserve(suggestion)}>Sæt af</Button>
        <Button variant="quiet" onClick={() => onReserve({ ...suggestion, kcal: 0 })}>Nej tak</Button>
      </div>
    </Card>
  );
}

/** Shown to the owner until they have said yes or no. */
export function ShareCard({ other, onShare }: { other: string; onShare: (on: boolean) => void }) {
  return (
    <Card className="flex flex-col gap-2">
      <p className="sp-body">Må {other} se din mad, din vægt og dit mål? I kan kun se hinandens dage, når I hver især har sagt ja.</p>
      <div className="flex gap-2">
        <Button inCard onClick={() => onShare(true)}>Ja, del</Button>
        <Button variant="quiet" onClick={() => onShare(false)}>Nej tak</Button>
      </div>
      <p className="sp-caption text-sp-muted">Det kan ændres under Overblik.</p>
    </Card>
  );
}

function Tile({ label, empty = 'Ingen endnu', children }: { label: string; empty?: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-1">
      <span className="sp-small text-sp-muted">{label}</span>
      {children === null ? <span className="sp-small text-sp-muted">{empty}</span> : <span className="sp-stat-sm sp-figures">{children}</span>}
    </Card>
  );
}

const describe = (d: DayBudget) => {
  if (d.paused) return d.eaten === null ? 'pause' : `pause, spist ${whole(d.eaten)} kcal`;
  const reserved = d.reserved > 0 ? `, heraf ${whole(d.reserved)} sat af` : '';
  if (d.status === 'past') return d.eaten === null ? 'intet logget' : `spist ${whole(d.eaten)} kcal`;
  if (d.status === 'today') return `i dag, spist ${whole(d.eaten ?? 0)} af ${whole(d.budget)} kcal${reserved}`;
  return `${whole(d.budget)} kcal planlagt${reserved}`;
};

/** Filled is eaten, dashed is planned. Every day is a link to its details. */
function Bars({ week, person }: { week: WeekPlan; person: Person }) {
  const top = Math.max(1, ...week.days.map((d) => Math.max(d.budget, d.eaten ?? 0)));
  const height = (kcal: number) => ({ height: `${(kcal / top) * 100}%` });
  return (
    <ul aria-label="Ugens dage" className="grid grid-cols-7 gap-1.5">
      {week.days.map((d) => (
        <li key={d.date}>
          <a href={sundhedDagHref(d.date, person)} aria-label={`${capital(weekdayLong(d.date))}: ${describe(d)}`} className={cn('flex flex-col items-center gap-1.5 rounded-sp-inset pb-1', d.status === 'today' && 'bg-sp-primary-tint')}>
            <span aria-hidden className="relative block h-36 w-full">
              {!d.paused && (d.status !== 'past' || d.eaten === null) && (
                <span style={height(d.budget)} className={cn('absolute inset-x-0 bottom-0 rounded-t-sp-inset border border-dashed', d.reserved > 0 ? 'border-sp-cal-4 bg-sp-cal-4-tint' : 'border-sp-dash', d.status === 'past' && 'opacity-45')} />
              )}
              {d.eaten !== null && d.eaten > 0 && <span style={height(d.eaten)} className={cn('absolute inset-x-0 bottom-0 rounded-t-sp-inset', d.paused ? 'bg-sp-dash' : 'bg-sp-primary')} />}
              {d.paused && !d.eaten && <span className="absolute inset-x-0 bottom-0 border-b border-sp-dash" />}
            </span>
            <span aria-hidden className={d.status === 'today' ? 'sp-caption-strong text-sp-primary' : 'sp-caption text-sp-muted'}>{d.status === 'today' ? 'I dag' : capital(weekdayLong(d.date).slice(0, 3))}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
