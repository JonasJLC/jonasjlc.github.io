import { ChevronRight } from 'lucide-react';
import { formatSignal, signalText } from '../../lib/health/insights';
import { BASELINE_MIN, type Signal, type SignalReading } from '../../lib/health/scores';
import { clamp } from '../../lib/health/stats';
import { cn } from '../../lib/utils';
import { CardRow } from '../../ui/card';
import { Icon } from '../../ui/icon';
import { Section } from './parts';

const REACH = 3; // the bar shows this many spreads to each side

export const statusText = (r: SignalReading): string =>
  r.status === 'calibrating' ? `${Math.min(r.n + 1, BASELINE_MIN)} af ${BASELINE_MIN} nætter` : r.status === 'normal' ? 'Normal' : r.status === 'high' ? 'Over dit normale' : 'Under dit normale';

/** The night's five body signals, each against the person's own normal range. A row opens the signal's history. */
export function BodySignals({ readings, onOpen }: { readings: readonly SignalReading[]; onOpen: (s: Signal, from: HTMLElement) => void }) {
  const ready = readings.filter((r) => r.base);
  const outside = ready.filter((r) => r.status !== 'normal').length;
  const aside = ready.length === 0 ? 'Lærer dit normale' : outside === 0 ? 'Alt ligger normalt' : `${ready.length - outside} af ${ready.length} normale`;
  return (
    <Section title="Kroppens signaler" aside={aside} className="gap-1 pb-2">
      <ul>
        {readings.map((r) => (
          <CardRow key={r.signal}>
            <li>
              <button
                type="button"
                aria-label={`${signalText[r.signal].label}: ${formatSignal(r.signal, r.value)} ${signalText[r.signal].unit}, ${statusText(r).toLowerCase()}. Se udvikling`}
                onClick={(e) => onOpen(r.signal, e.currentTarget)}
                className="flex min-h-15 w-full items-center gap-3 rounded-sp-check text-left active:bg-sp-track"
              >
                <span aria-hidden="true" className="flex w-[38%] flex-col">
                  <span className="sp-body-strong">{signalText[r.signal].label}</span>
                  <span className="sp-caption text-sp-muted">{statusText(r)}</span>
                </span>
                <span aria-hidden="true" className="relative h-2 min-w-0 flex-1 rounded-sp-pill bg-sp-track">
                  {r.base ? (
                    <>
                      <span className="absolute inset-y-0 rounded-sp-pill bg-sp-primary-soft opacity-60" style={{ left: `${(REACH - 1) / (2 * REACH) * 100}%`, width: `${100 / REACH}%` }} />
                      <span
                        className={cn('absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-sp-surface', r.strained ? 'bg-sp-viz-low' : 'bg-sp-primary')}
                        style={{ left: `${clamp(50 + (r.z / REACH) * 50, 3, 97)}%` }}
                      />
                    </>
                  ) : (
                    <span className="absolute inset-y-0 left-0 rounded-sp-pill bg-sp-primary-soft" style={{ width: `${Math.min((r.n + 1) / BASELINE_MIN, 1) * 100}%` }} />
                  )}
                </span>
                <span aria-hidden="true" className="flex w-[22%] flex-col items-end">
                  <span className="sp-body-strong sp-figures">{formatSignal(r.signal, r.value)}</span>
                  <span className="sp-caption text-sp-muted">{signalText[r.signal].unit}</span>
                </span>
                <Icon icon={ChevronRight} size={16} className="-ml-1 shrink-0 text-sp-muted" />
              </button>
            </li>
          </CardRow>
        ))}
      </ul>
    </Section>
  );
}
