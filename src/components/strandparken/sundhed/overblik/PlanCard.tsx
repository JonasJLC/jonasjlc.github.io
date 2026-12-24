import { Check, Moon, Sparkles } from 'lucide-react';
import type { MovePlan } from '../../lib/health/plan';
import { formatClock, formatMinutes, type SleepPlan } from '../../lib/health/scores';
import { cn } from '../../lib/utils';
import { IconDisc, Section } from './parts';
import { workoutIcon } from './TrainingCard';

const words: Record<MovePlan['state'], string> = {
  open: 'Én af dem er nok til at nå dagens mål.',
  reached: 'Dagens mål er nået. Resten er for fornøjelsens skyld.',
  over: 'Du er over dagens mål. Lad kroppen få fri nu.',
  rest: 'Hvile er planen i dag. Du mangler ikke noget.',
};

/** What is left of today: effort with ways to fill it, taken from the person's own training, and when to go to bed. */
export function PlanCard({ move, sleep }: { move: MovePlan | null; sleep: SleepPlan | null }) {
  const bed = sleep?.bedtime ?? null;
  if (!move && bed === null) return null;
  return (
    <Section title="Resten af dagen" className="gap-4">
      {move && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2">
            <p className="sp-small sp-figures flex justify-between text-sp-muted">
              <span>Belastning <span className="font-semibold text-sp-ink">{move.done}</span></span>
              <span>Mål {move.target.low}–{move.target.high}</span>
            </p>
            <div aria-hidden="true" className="relative h-3 rounded-sp-pill bg-sp-track">
              <span className="absolute inset-y-0 rounded-sp-pill bg-sp-viz-strain opacity-30" style={{ left: `${move.target.low}%`, width: `${move.target.high - move.target.low}%` }} />
              <span className="absolute inset-y-0 left-0 rounded-sp-pill bg-sp-viz-strain" style={{ width: `${Math.max(move.done, 3)}%` }} />
            </div>
          </div>
          {move.options.length > 0 && (
            <ul className="flex gap-2">
              {move.options.map((o) => (
                <li key={o.label} className="flex min-w-0 flex-1 flex-col items-start gap-2 rounded-sp-inset bg-sp-viz-strain-tint p-3">
                  <IconDisc icon={workoutIcon(o.type)} className="bg-sp-surface text-sp-viz-strain" />
                  <span className="flex flex-col">
                    <span className="sp-body-strong">{o.label}</span>
                    <span className="sp-small sp-figures text-sp-muted">ca. {formatMinutes(o.minutes)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className={cn('sp-small flex items-center gap-2 text-sp-muted')}>
            {move.state !== 'open' && <IconDisc icon={move.state === 'reached' ? Check : Sparkles} className="bg-sp-viz-high-tint text-sp-viz-high" />}
            {move.state === 'open' && move.options.length === 0 ? 'Der er langt op til målet i dag. Al bevægelse tæller med.' : move.options.length === 1 ? 'Det er nok til at nå dagens mål.' : words[move.state]}
          </p>
        </div>
      )}
      {bed !== null && sleep && (
        <div className={cn('flex items-center gap-3', move && 'border-t border-sp-line-soft pt-4')}>
          <IconDisc icon={Moon} className="bg-sp-viz-sleep-tint text-sp-viz-sleep" />
          <p className="flex min-w-0 flex-1 flex-col">
            <span className="sp-body-strong sp-figures">I seng kl. {formatClock(bed)}</span>
            <span className="sp-small sp-figures text-sp-muted">Giver {formatMinutes(sleep.tonight)} søvn, før du plejer at vågne kl. {formatClock(sleep.wake!)}</span>
          </p>
        </div>
      )}
    </Section>
  );
}
