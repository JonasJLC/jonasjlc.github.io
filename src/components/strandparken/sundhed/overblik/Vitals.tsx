import { formatSignal, signalText, signsText } from '../../lib/health/insights';
import { BASELINE_MIN, type BodySigns, type Signal, type SignalReading } from '../../lib/health/scores';
import { clamp } from '../../lib/health/stats';
import { cn } from '../../lib/utils';
import { Section } from './parts';

const REACH = 3; // spreads from the middle to the top and bottom

export const statusText = (r: SignalReading): string =>
  r.status === 'calibrating' ? `${Math.min(r.n + 1, BASELINE_MIN)} af ${BASELINE_MIN} nætter` : r.status === 'normal' ? 'Normal' : r.status === 'high' ? 'Over dit normale' : 'Under dit normale';

const short: Record<Signal, string> = { hrv: 'HRV', rhr: 'Puls', resp: 'Åndedrag', spo2: 'Ilt', temp: 'Temp.' };

/**
 * The night's body signals on one scale: the shaded middle is the person's own normal for each, so the odd one out is seen at
 * once. The line above weighs them together. A column opens the signal's history.
 */
export function Vitals({ readings, signs, onOpen }: { readings: readonly SignalReading[]; signs: BodySigns | null; onOpen: (s: Signal, from: HTMLElement) => void }) {
  const learning = readings.every((r) => !r.base);
  const phase = readings.some((r) => r.base?.sameHalf);
  return (
    <Section title="Kroppens signaler" aside={signs ? signsText[signs.level] : learning ? 'Lærer dit normale' : undefined}>
      <div className="relative flex gap-1.5">
        {!learning && <span aria-hidden="true" className="absolute inset-x-0 top-12 h-12 rounded-sp-check bg-sp-primary-tint" />}
        {readings.map((r) => (
          <button
            key={r.signal} type="button" onClick={(e) => onOpen(r.signal, e.currentTarget)}
            aria-label={`${signalText[r.signal].label}: ${formatSignal(r.signal, r.value)} ${signalText[r.signal].unit}, ${statusText(r).toLowerCase()}. Se udvikling`}
            className="relative flex min-w-0 flex-1 flex-col items-center rounded-sp-check active:bg-sp-track"
          >
            <span aria-hidden="true" className={cn('relative block w-full', learning ? 'h-16' : 'h-36')}>
              <span className="absolute inset-y-1 left-1/2 w-px -translate-x-1/2 bg-sp-line" />
              {r.base ? (
                <span
                  className={cn('absolute left-1/2 size-4.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-3 ring-sp-surface', r.strained ? 'bg-sp-viz-low' : 'bg-sp-primary')}
                  style={{ top: `${clamp(50 - (r.z / REACH) * 50, 7, 93)}%` }}
                />
              ) : (
                <span className="sp-caption absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-sp-surface py-1 text-sp-muted">{Math.min(r.n + 1, BASELINE_MIN)}/{BASELINE_MIN}</span>
              )}
            </span>
            <span aria-hidden="true" className="sp-body-strong sp-figures mt-1">{formatSignal(r.signal, r.value)}</span>
            <span aria-hidden="true" className="sp-caption text-sp-muted">{short[r.signal]}</span>
          </button>
        ))}
      </div>
      {!learning && (
        <p className="sp-small flex items-center gap-2 text-sp-muted">
          <span aria-hidden="true" className="h-3 w-5 shrink-0 rounded-sm bg-sp-primary-tint" />
          {phase ? 'Dit normale i denne halvdel af din cyklus' : 'Dit normale'}
        </p>
      )}
    </Section>
  );
}
