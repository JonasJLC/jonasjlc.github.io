import { ChevronLeft, ChevronRight, PartyPopper, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Message } from '../lib/coach/model';
import type { DayBudget, WeekPlan } from '../lib/budget/model';
import { addDays, isoWeek, mondayOf, weekdayLong, type IsoDate } from '../lib/madplan/dates';
import { pauseEnd, pauseLabel, type Pause } from '../lib/pause/model';
import { people, type Person } from '../lib/people';
import { sundhedDagHref, sundhedFremskridtHref } from '../lib/routes';
import type { TrainingType } from '../lib/budget/model';
import type { TitleType, TrainingWeek } from '../lib/training/model';
import { weekRange, type Reservation } from '../lib/uge/model';
import { cn } from '../lib/utils';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Icon } from '../ui/icon';
import { CoachCard } from './CoachCard';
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
  onReserve: (r: Reservation) => void; onLog: () => void;
  /** Shown to the owner until they have said yes or no. */
  askToShare: boolean; onShare: (on: boolean) => void;
  /** The other person's watch numbers are not shared, so the week can look a little smaller than on their own phone. */
  hiddenActive: boolean;
  training: TrainingWeek;
  /** The pause today is in. */
  pause: Pause | null;
  /** What the coach says now; null when there is nothing to say. */
  coach: Message | null;
  /** A calendar title that sounds like training and has not been answered for. */
  ask: { title: string; guess: TrainingType } | null; onAnswer: (title: string, type: TitleType) => void;
};

/** Sundhed › Ugen: what is left of the week, its seven days, and what can be planned for (concept A). */
export function UgeView({ today, person, isOwner, monday, onMonday, firstMonday, week, habits, weight, reservations, suggestions, onReserve, onLog, askToShare, onShare, hiddenActive, training, ask, onAnswer, coach, pause }: Props) {
  const current = monday === mondayOf(today);
  const other = people[person === 'jonas' ? 'camilla' : 'jonas'].name;
  const planned = reservations.filter((r) => r.kcal > 0 && r.date >= monday && r.date <= addDays(monday, 6)).sort((a, b) => a.date.localeCompare(b.date));
  const suggestion = suggestions[0];
  const eaten = week?.days.reduce((s, d) => s + (d.paused ? 0 : d.eaten ?? 0), 0) ?? 0;
  const allPaused = week?.days.every((d) => d.paused) ?? false;
  const somePaused = week?.days.some((d) => d.paused) ?? false;
  const missing = week?.days.filter((d) => d.status === 'past' && d.eaten === null && !d.paused).length ?? 0;
  return (
    <div className="flex flex-col gap-sp-gap">
      <div className="flex items-center justify-between gap-2">
        <Button variant="icon" aria-label="Ugen før" disabled={monday <= firstMonday} onClick={() => onMonday(addDays(monday, -7))}><Icon icon={ChevronLeft} /></Button>
        <h2 className="sp-body text-sp-muted" aria-live="polite">Uge {isoWeek(monday)} · {weekRange(monday)}</h2>
        <Button variant="icon" aria-label="Ugen efter" disabled={current} onClick={() => onMonday(addDays(monday, 7))}><Icon icon={ChevronRight} /></Button>
      </div>

      <Card className="flex flex-col gap-4">
        {week ? (
          <>
            {current && pause ? (
              <p className="flex flex-col gap-1">
                <span className="sp-title-page">{pauseLabel(pause.reason)}</span>
                <span className="sp-body text-sp-muted">Pause til og med {pauseEnd(pause)}. Intet budget så længe.</span>
              </p>
            ) : allPaused ? <p className="sp-title-page">Pause</p> : <p>
              <span className="sp-stat-lg sp-figures">{whole(current ? Math.abs(week.left) : eaten)}</span>{' '}
              <span className="sp-body text-sp-muted">kcal {!current ? 'spist af' : week.left < 0 ? 'over' : 'tilbage af'} {whole(week.total)}</span>
            </p>}
            <Bars week={week} person={person} />
            {missing > 0 && <p className="sp-caption text-sp-muted">{missing === 1 ? '1 dag' : `${missing} dage`} uden log{current ? ' tæller som en normal dag' : ''}.</p>}
            {week.credit > 0 && <p className="sp-caption text-sp-muted">{whole(week.credit)} kcal er lagt til for ekstra aktivitet.</p>}
            {somePaused && !allPaused && !(current && pause) && <p className="sp-caption text-sp-muted">Dage i pause tæller ikke med.</p>}
            {hiddenActive && <p className="sp-caption text-sp-muted">{people[person].name} deler ikke sin træning, så ekstra aktivitet er ikke talt med.</p>}
          </>
        ) : isOwner ? (
          <p className="sp-body"><a className="underline" href="#sundhed/maal">Sæt et mål</a> for at få et ugebudget.</p>
        ) : (
          <p className="sp-body">{people[person].name} har ikke sat et mål endnu.</p>
        )}
      </Card>

      {current && coach && <CoachCard message={coach} today={today} />}

      {isOwner && current && <Button onClick={onLog}><Icon icon={Plus} />Log måltid</Button>}

      {isOwner && suggestion && (
        <Card className="flex flex-col gap-2">
          <p className="sp-body"><strong className="sp-body-strong">{capital(weekdayLong(suggestion.date))}: {suggestion.reason}.</strong> Sæt {suggestion.kcal} kcal ekstra af? De andre dage får lidt mindre.</p>
          <div className="flex gap-2">
            <Button inCard onClick={() => onReserve(suggestion)}>Sæt af</Button>
            <Button variant="quiet" onClick={() => onReserve({ ...suggestion, kcal: 0 })}>Nej tak</Button>
          </div>
        </Card>
      )}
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

      {askToShare && (
        <Card className="flex flex-col gap-2">
          <p className="sp-body">Må {other} se din mad, din vægt og dit mål? I kan kun se hinandens uge, når I hver især har sagt ja.</p>
          <div className="flex gap-2">
            <Button inCard onClick={() => onShare(true)}>Ja, del</Button>
            <Button variant="quiet" onClick={() => onShare(false)}>Nej tak</Button>
          </div>
          <p className="sp-caption text-sp-muted">Det kan ændres under Overblik.</p>
        </Card>
      )}
    </div>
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
          <a href={sundhedDagHref(d.date, person)} aria-label={`${capital(weekdayLong(d.date))}: ${describe(d)}`} className="flex flex-col items-center gap-1.5">
            <span aria-hidden className="relative block h-36 w-full">
              {!d.paused && (d.status !== 'past' || d.eaten === null) && (
                <span style={height(d.budget)} className={cn('absolute inset-x-0 bottom-0 rounded-t-sp-inset border border-dashed', d.reserved > 0 ? 'border-sp-cal-4 bg-sp-cal-4-tint' : 'border-sp-dash', d.status === 'past' && 'opacity-45')} />
              )}
              {d.eaten !== null && d.eaten > 0 && <span style={height(d.eaten)} className={cn('absolute inset-x-0 bottom-0 rounded-t-sp-inset', d.paused ? 'bg-sp-dash' : d.status === 'today' ? 'bg-sp-cal-2' : 'bg-sp-primary')} />}
              {d.paused && !d.eaten && <span className="absolute inset-x-0 bottom-0 border-b border-sp-dash" />}
            </span>
            <span aria-hidden className={cn('inline-flex size-7 items-center justify-center rounded-full', d.status === 'today' ? 'sp-caption-strong bg-sp-primary-tint text-sp-primary' : 'sp-caption text-sp-muted')}>{weekdayLong(d.date).charAt(0).toUpperCase()}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
