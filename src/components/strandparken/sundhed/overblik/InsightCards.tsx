import { Activity, BatteryMedium, HeartPulse, Moon, Thermometer, type LucideIcon } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { Insight, Tone, Topic } from '../../lib/health/insights';
import { cn } from '../../lib/utils';
import { IconDisc } from './parts';

const icons: Record<Topic, LucideIcon> = { recovery: HeartPulse, sleep: Moon, strain: Activity, signals: Thermometer, energy: BatteryMedium };
const tones: Record<Tone, { icon: string; word: string }> = {
  good: { icon: 'bg-sp-viz-high-tint text-sp-viz-high', word: 'Godt' },
  watch: { icon: 'bg-sp-viz-mid-tint text-sp-viz-mid', word: 'Hold øje' },
  info: { icon: 'bg-sp-primary-tint text-sp-primary', word: 'Værd at vide' },
};

/** What the numbers say, most important first: cards to swipe through, with the edge of the next one showing. */
export function InsightCards({ items }: { items: readonly Insight[] }) {
  const id = useId();
  const row = useRef<HTMLUListElement>(null);
  const [at, setAt] = useState(0);
  if (items.length === 0) return null;
  const one = items.length === 1;
  const onScroll = () => {
    const box = row.current!;
    const cards = [...box.children] as HTMLElement[];
    const end = box.scrollLeft + box.clientWidth >= box.scrollWidth - 4;
    setAt(end ? cards.length - 1 : cards.findIndex((c) => c.offsetLeft + c.offsetWidth / 2 > box.scrollLeft));
  };
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-3">
        <h2 id={id} className="sp-title-group">Værd at lægge mærke til</h2>
        {!one && <span aria-hidden="true" className="flex gap-1.5">{items.map((i, k) => <span key={i.id} className={cn('h-1.5 rounded-sp-pill transition-[width] duration-200', k === at ? 'w-4 bg-sp-primary' : 'w-1.5 bg-sp-dash opacity-60')} />)}</span>}
      </div>
      <ul ref={row} onScroll={onScroll} tabIndex={one ? undefined : 0} aria-labelledby={id} className="sp-snap-row relative -mx-sp-page-x flex scroll-px-5 gap-2.5 overflow-x-auto px-sp-page-x">
        {items.map((i) => (
          <li key={i.id} className={cn('flex shrink-0 snap-start gap-3 rounded-sp-card bg-sp-surface p-sp-pad-card', one ? 'w-full' : 'w-[87%]')}>
            <IconDisc icon={icons[i.topic]} className={tones[i.tone].icon} />
            <div className="flex min-w-0 flex-col gap-1">
              <h3 className="sp-body-strong text-balance"><span className="sr-only">{tones[i.tone].word}: </span>{i.title}</h3>
              <p className="sp-small text-pretty text-sp-muted">{i.text}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
