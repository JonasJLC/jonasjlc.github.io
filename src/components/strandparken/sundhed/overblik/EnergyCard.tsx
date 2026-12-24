import type { StressDetail } from '../../lib/health/detail';
import { clockText } from '../../lib/health/overview';
import { formatClock, formatMinutes } from '../../lib/health/scores';
import { Facts, Section } from './parts';
import { useScrub } from './use-scrub';

const resilienceText: Record<string, string> = { limited: 'Begrænset', adequate: 'Tilstrækkelig', solid: 'Solid', strong: 'Stærk', exceptional: 'Enestående' };
const x = (minute: number) => (minute / 1440) * 100;
const minutesOf = (clock: string) => Number(clock.slice(11, 13)) * 60 + Number(clock.slice(14, 16));

type Span = { from: number; to: number };

/** Garmin's Body Battery through the day, with the sleep and the workouts that explain its slopes shaded behind it. */
function Curve({ curve, sleep, workouts }: { curve: [number, number][]; sleep: Span | null; workouts: Span[] }) {
  const { active, props } = useScrub(curve.map(([m]) => x(m)), 'Body Battery gennem døgnet', (i) => `kl. ${formatClock(curve[i][0])}: ${curve[i][1]}`);
  const at = curve[active ?? curve.length - 1];
  const line = curve.map(([m, v], i) => `${i ? 'L' : 'M'}${x(m).toFixed(2)} ${100 - v}`).join('');
  const span = (s: Span) => ({ left: `${x(s.from)}%`, width: `${x(Math.min(s.to, 1440)) - x(s.from)}%` });
  return (
    <div className="flex flex-col gap-2">
      <p aria-hidden="true" className="flex items-baseline justify-between gap-3">
        <span className="sp-stat-lg sp-figures">{at[1]}</span>
        <span className="sp-small text-sp-muted">Body Battery kl. {formatClock(at[0])}</span>
      </p>
      <div className="flex gap-2">
        <div {...props} className="sp-scrub relative h-28 min-w-0 flex-1 cursor-crosshair rounded-sp-check">
          {sleep && <span className="absolute inset-y-0 bg-sp-viz-sleep-tint" style={span(sleep)} />}
          {workouts.map((w) => <span key={w.from} className="absolute inset-y-0 bg-sp-viz-strain-tint" style={span(w)} />)}
          {[0, 50, 100].map((t) => <span key={t} className="absolute inset-x-0 border-t border-sp-line-soft" style={{ top: `${100 - t}%` }} />)}
          {active !== null && <span className="absolute inset-y-0 w-px bg-sp-dash" style={{ left: `${x(at[0])}%` }} />}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" focusable="false">
            <path d={line} fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className="stroke-sp-primary" />
          </svg>
          <span className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-sp-primary ring-2 ring-sp-surface" style={{ left: `${x(at[0])}%`, top: `${100 - at[1]}%` }} />
        </div>
        <div aria-hidden="true" className="sp-caption sp-figures relative w-8 text-sp-muted">
          {[0, 50, 100].map((t) => <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${100 - t}%` }}>{t}</span>)}
        </div>
      </div>
      <p aria-hidden="true" className="sp-caption mr-10 flex justify-between text-sp-muted">{['00', '06', '12', '18', '24'].map((t) => <span key={t}>{t}</span>)}</p>
      {(sleep || workouts.length > 0) && (
        <p aria-hidden="true" className="sp-small flex gap-4 text-sp-muted">
          {sleep && <span className="flex items-center gap-2"><span className="h-3 w-5 rounded-sm bg-sp-viz-sleep-tint" />Søvn</span>}
          {workouts.length > 0 && <span className="flex items-center gap-2"><span className="h-3 w-5 rounded-sm bg-sp-viz-strain-tint" />Træning</span>}
        </p>
      )}
    </div>
  );
}

/** Stress and energy: the Body Battery curve from Garmin, stress and recovery time from both, resilience from Oura. */
export function EnergyCard({ stress, wake, start, workouts, date }: {
  stress: StressDetail; date: string;
  /** The night's local start and end, when shared. */
  start?: string; wake?: string;
  workouts: readonly { start?: string; min?: number }[];
}) {
  const curve = stress.curve && stress.curve.length >= 4 ? stress.curve : null;
  const sleep = wake ? { from: start && start.slice(0, 10) === date ? minutesOf(start) : 0, to: minutesOf(wake) } : null;
  const spans = workouts.flatMap((w) => (w.start && w.min ? [{ from: minutesOf(w.start), to: minutesOf(w.start) + w.min }] : []));
  const facts = [
    ...(stress.high !== undefined ? [{ label: 'Høj stress', value: formatMinutes(stress.high) }] : []),
    ...(stress.rest !== undefined ? [{ label: 'I hvile', value: formatMinutes(stress.rest) }] : []),
    ...(stress.charged !== undefined ? [{ label: 'Ladet op', value: `+${stress.charged}` }] : []),
    ...(stress.drained !== undefined ? [{ label: 'Brugt', value: `−${stress.drained}` }] : []),
    ...(!curve && stress.battery_high !== undefined && stress.battery_low !== undefined ? [{ label: 'Body Battery', value: `${stress.battery_low} til ${stress.battery_high}` }] : []),
    ...(stress.resilience && resilienceText[stress.resilience] ? [{ label: 'Modstandskraft', value: resilienceText[stress.resilience] }] : []),
  ];
  if (!curve && facts.length === 0) return null;
  return (
    <Section title="Energi og stress" aside={wake && curve ? `Vågen ${clockText(wake)}` : undefined}>
      {curve && <Curve curve={curve} sleep={sleep} workouts={spans} />}
      <Facts items={facts} />
    </Section>
  );
}
