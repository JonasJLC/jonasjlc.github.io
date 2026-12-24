import type { LucideIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import type { Band } from '../../lib/health/scores';
import type { TrendKey } from '../../lib/health/overview';
import { cn } from '../../lib/utils';
import { Card } from '../../ui/card';
import { Icon } from '../../ui/icon';

/** One subject on the overview: a white card that is a labelled region, with an optional fact at the right of its title. */
export function Section({ title, aside, children, className }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <Card className={cn('flex flex-col gap-3.5', className)}>
        <div className="flex items-baseline justify-between gap-3">
          <h2 id={id} className="sp-title-group">{title}</h2>
          {aside && <p className="sp-small sp-figures text-right text-sp-muted">{aside}</p>}
        </div>
        {children}
      </Card>
    </section>
  );
}

/** Label over value, for the small facts under a chart. */
export function Facts({ items }: { items: readonly { label: string; value: ReactNode }[] }) {
  if (items.length === 0) return null;
  return (
    <dl className="grid grid-cols-2 gap-x-sp-gap gap-y-3 border-t border-sp-line-soft pt-3.5">
      {items.map((i) => (
        <div key={i.label} className="flex min-w-0 flex-col">
          <dt className="sp-small text-sp-muted">{i.label}</dt>
          <dd className="sp-body-strong sp-figures">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export const IconDisc = ({ icon, className }: { icon: LucideIcon; className: string }) => (
  <span className={cn('inline-flex size-9 shrink-0 items-center justify-center rounded-full', className)}>
    <Icon icon={icon} size={18} />
  </span>
);

// Whole class names, so Tailwind can see them.
export const bandColour: Record<Band, { stroke: string; bg: string; disc: string }> = {
  high: { stroke: 'stroke-sp-viz-high', bg: 'bg-sp-viz-high', disc: 'bg-sp-viz-high-tint text-sp-viz-high' },
  mid: { stroke: 'stroke-sp-viz-mid', bg: 'bg-sp-viz-mid', disc: 'bg-sp-viz-mid-tint text-sp-viz-mid' },
  low: { stroke: 'stroke-sp-viz-low', bg: 'bg-sp-viz-low', disc: 'bg-sp-viz-low-tint text-sp-viz-low' },
};

type Mark = { stroke: string; bg: string };
const sleep: Mark = { stroke: 'stroke-sp-viz-sleep', bg: 'bg-sp-viz-sleep' };
const effort: Mark = { stroke: 'stroke-sp-viz-strain', bg: 'bg-sp-viz-strain' };
const body: Mark = { stroke: 'stroke-sp-primary', bg: 'bg-sp-primary' };
/** Colour follows the subject everywhere: sleep, effort, and the body's own signals. */
export const trendColour = (key: TrendKey): Mark =>
  key === 'sleep_score' || key === 'asleep' ? sleep : key === 'strain' || key === 'steps' || key === 'activity' || key === 'vo2max' ? effort : body;
