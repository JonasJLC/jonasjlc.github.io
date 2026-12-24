import type { Outcome, Pattern } from '../../lib/health/patterns';
import { MIN_SIDE } from '../../lib/health/patterns';
import { cn } from '../../lib/utils';
import { CardRow } from '../../ui/card';
import { Section } from './parts';

const outcomeText: Record<Outcome, { label: string; unit: string }> = {
  recovery: { label: 'Restitution dagen efter', unit: '' },
  sleep_score: { label: 'Søvnscore natten efter', unit: '' },
  hrv: { label: 'HRV natten efter', unit: ' ms' },
};

function Row({ p }: { p: Pattern }) {
  const { label, unit } = outcomeText[p.outcome];
  const top = Math.max(p.withMean, p.withoutMean, p.outcome === 'hrv' ? 0 : 100);
  const side = (name: string, value: number, n: number, colour: string) => (
    <div className="sp-small flex items-center gap-2">
      <span className="w-11 text-sp-muted">{name}</span>
      <span aria-hidden="true" className="h-2.5 min-w-0 flex-1"><span className={cn('block h-full rounded-r-sm', colour)} style={{ width: `${(value / top) * 100}%` }} /></span>
      <span className="sp-figures w-12 text-right font-semibold">{Math.round(value)}{unit}</span>
      <span className="sp-figures w-14 text-right text-sp-muted">{n} dage</span>
    </div>
  );
  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="sp-body-strong">{p.factor}</h3>
        <span className="sp-body-strong sp-figures shrink-0">{p.diff > 0 ? '+' : '−'}{Math.abs(Math.round(p.withMean) - Math.round(p.withoutMean))}{unit}</span>
      </div>
      <p className="sp-small text-sp-muted">{label}</p>
      {side('Med', p.withMean, p.withN, p.good === null ? 'bg-sp-viz-strain' : p.good ? 'bg-sp-viz-high' : 'bg-sp-viz-low')}
      {side('Uden', p.withoutMean, p.withoutN, 'bg-sp-dash')}
      {p.good === null && <p className="sp-small text-sp-muted">Helt normalt: kroppen bruger natten på at komme sig.</p>}
    </li>
  );
}

/** Which everyday things go together with better or worse nights, in this person's own data (patterns.ts). */
export function PatternsCard({ items, nights, withHabits }: { items: readonly Pattern[]; nights: number; withHabits: boolean }) {
  const needed = 2 * MIN_SIDE;
  return (
    <Section title="Det hænger sammen" className="gap-2">
      {items.length === 0 ? (
        <p className="sp-small text-sp-muted">
          {nights < needed
            ? `Appen leder efter vaner, der går igen før gode og dårlige nætter. Det kræver mindst ${needed} nætter, og der er ${nights} indtil nu.`
            : 'Ingen tydelige sammenhænge endnu. Kun forskelle, der er klare og går igen, bliver vist.'}
          {withHabits && ' Kryds dine vaner af under Vaner, så bliver de også holdt op mod dine nætter.'}
        </p>
      ) : (
        <>
          <ul>{items.map((p) => <CardRow key={p.key} className="py-3 first:pt-1"><Row p={p} /></CardRow>)}</ul>
          <p className="sp-small text-sp-muted">Set over de seneste fire måneder. Det viser, hvad der følges ad, ikke hvad der er årsagen.</p>
        </>
      )}
    </Section>
  );
}
