import { Check } from 'lucide-react';
import { type TrainingType, trainingTypes } from '../lib/budget/model';
import { weekdayLong } from '../lib/madplan/dates';
import { trainingLabel, type TitleType, type TrainingWeek } from '../lib/training/model';
import { cn } from '../lib/utils';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Chip } from '../ui/chip';
import { Icon } from '../ui/icon';

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Styrke 1/2": the week's training against its goals, and what is booked. */
export function TrainingCard({ week, current, isOwner, hidden }: { week: TrainingWeek; current: boolean; isOwner: boolean; /** The name of someone who does not share their training. */ hidden: string | null }) {
  return (
    <Card className="flex flex-col gap-2">
      <h3 className="sp-title-group">Træning</h3>
      {hidden ? <p className="sp-small text-sp-muted">{hidden} deler ikke sin træning.</p>
        : week.items.length === 0 ? <p className="sp-small text-sp-muted">{isOwner ? <><a className="underline" href="#sundhed/maal">Sæt et træningsmål</a> for at følge ugen.</> : 'Ingen endnu.'}</p>
        : (
          <ul className="flex flex-wrap gap-x-5 gap-y-1">
            {week.items.map(({ type, done, goal }) => (
              <li key={type} className="flex items-center gap-1.5">
                <span className="sp-body">{trainingLabel(type)}</span>
                <span className="sp-body-strong sp-figures"><span className="sr-only">: </span>{done}{goal > 0 && <><span aria-hidden>/</span><span className="sr-only"> af </span>{goal}</>}</span>
                {goal > 0 && done >= goal && <><Icon icon={Check} size={16} className="text-sp-primary" /><span className="sr-only">nået</span></>}
              </li>
            ))}
          </ul>
        )}
      {current && week.booked.map((b) => (
        <p key={`${b.date}-${b.time}-${b.title}`} className="sp-small break-words text-sp-muted">{capital(weekdayLong(b.date))}{b.time && ` kl. ${b.time.replace(':', '.')}`}: {b.title}</p>
      ))}
    </Card>
  );
}

/** Asked once per title, and remembered. The guess is first. */
export function ConfirmTraining({ title, guess, onAnswer }: { title: string; guess: TrainingType; onAnswer: (type: TitleType) => void }) {
  const order = [guess, ...trainingTypes.map((t) => t.value).filter((t) => t !== guess)];
  return (
    <Card className="flex flex-col gap-2">
      <p className="sp-body break-words">Er <strong className="sp-body-strong">{title}</strong> i kalenderen træning? Jeg husker svaret.</p>
      <div className="flex flex-wrap gap-2">
        {order.map((t, i) => <Button key={t} inCard variant={i === 0 ? 'primary' : 'outline'} onClick={() => onAnswer(t)}>{trainingLabel(t)}</Button>)}
        <Button variant="quiet" onClick={() => onAnswer('none')}>Ikke træning</Button>
      </div>
    </Card>
  );
}

/** The day's training as chips. What the watch recorded is on and cannot be turned off here. */
export function TrainingChips({ done, watch, onToggle }: { done: Record<TrainingType, number>; watch: Record<TrainingType, number>; /** Null when it is not one's own day. */ onToggle: ((type: TrainingType, on: boolean) => void) | null }) {
  return (
    <section aria-label="Træning" className="flex flex-col gap-2">
      <h3 className="sp-title-group">Træning</h3>
      <div className="flex flex-wrap gap-2">
        {trainingTypes.map(({ value: t, label }) => (
          <Chip key={t} selected={done[t] > 0} aria-disabled={watch[t] > 0 || undefined} disabled={!onToggle} className={cn('gap-1.5', watch[t] > 0 && 'pointer-events-none')} onClick={() => watch[t] === 0 && onToggle?.(t, done[t] === 0)}>
            {done[t] > 0 && <Icon icon={Check} size={16} />}{label}{watch[t] > 0 && ' · fra uret'}
          </Chip>
        ))}
      </div>
    </section>
  );
}
