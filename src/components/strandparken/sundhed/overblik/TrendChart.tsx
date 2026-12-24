import { useId, useMemo } from 'react';
import { axis, smoothPath, rolling, shortLabel, xAt, yAt, type Point, type TrendMetricDef } from '../../lib/health/overview';
import { mean } from '../../lib/health/stats';
import { cn } from '../../lib/utils';
import { trendColour } from './parts';
import { useScrub } from './use-scrub';

const letters = ['S', 'M', 'T', 'O', 'T', 'F', 'L'];
const letterOf = (date: string) => letters[new Date(`${date}T12:00:00Z`).getUTCDay()];
/** Axis labels are short: the unit is in the readout. Minutes are shown as hours. */
const tickText = (m: TrendMetricDef, v: number) =>
  m.key === 'asleep' || m.key === 'stress' ? `${String(Math.round((v / 60) * 10) / 10).replace('.', ',')} t`
    : m.key === 'steps' && v >= 1000 ? `${String(v / 1000).replace('.', ',')}k` : String(Math.round(v * 100) / 100).replace('.', ',').replace('-', '−');

/**
 * One metric over time (ADR-10). Amounts per day are bars from zero, levels are a line; 90 days show the 7-day average so the
 * direction is readable. A shaded band is the person's normal range. The readout above follows the finger, the mouse or the
 * arrow keys, and shows the average otherwise.
 */
export function TrendChart({ points, metric, band }: { points: readonly Point[]; metric: TrendMetricDef; band?: { low: number; high: number } | null }) {
  const n = points.length;
  const gradient = useId();
  const long = n > 31;
  const colour = trendColour(metric.key);
  const shown = useMemo(() => (long ? rolling(points) : points), [points, long]);
  const values = points.flatMap((p) => (p.value === null ? [] : [p.value]));
  const drawn = shown.flatMap((p) => (p.value === null ? [] : [p.value]));
  const xs = useMemo(() => shown.map((_, i) => xAt(i, n)), [shown, n]);
  const say = (i: number) => `${shortLabel(shown[i].date)}: ${shown[i].value === null ? 'ingen data' : metric.format(shown[i].value!)}${long ? ', 7-dages snit' : ''}`;
  const { active, props } = useScrub(xs, `${metric.label}, ${n} dage`, say);

  if (drawn.length === 0) return <p className="sp-small text-sp-muted">Ingen data i perioden.</p>;

  const bars = metric.kind === 'bar' && !long;
  const a = axis([...drawn, ...(band ? [band.low, band.high] : [])], metric.kind === 'bar', metric.key === 'asleep' || metric.key === 'stress' ? 60 : 1);
  const picked = active === null ? null : shown[active];
  const lastValue = shown.reduce((k, p, i) => (p.value === null ? k : i), 0);
  const firstValue = shown.findIndex((p) => p.value !== null);
  const marker = active ?? lastValue;
  const path = bars ? '' : smoothPath(shown, a, n === 7 || long);
  const whole = path.lastIndexOf('M') === 0; // a line with gaps gets no shading under it
  const labels = n === 7 ? null : [0, Math.floor((n - 1) / 2), n - 1];

  return (
    <div className="flex flex-col gap-2">
      <p className="flex items-baseline justify-between gap-3" aria-hidden="true">
        <span className="sp-stat-sm sp-figures">{picked ? (picked.value === null ? 'Ingen data' : metric.format(picked.value)) : metric.format(mean(values))}</span>
        <span className="sp-small text-right text-sp-muted">{picked ? `${shortLabel(picked.date)}${long ? ' · 7-dages snit' : ''}` : `Snit, ${n} dage`}</span>
      </p>
      <div className="flex gap-2">
        <div {...props} className="sp-scrub relative h-36 min-w-0 flex-1 cursor-crosshair rounded-sp-check">
          {a.ticks.map((t) => <span key={t} className="absolute inset-x-0 border-t border-sp-line-soft" style={{ top: `${yAt(t, a)}%` }} />)}
          {band && <span className="absolute inset-x-0 bg-sp-primary-tint" style={{ top: `${yAt(band.high, a)}%`, height: `${yAt(band.low, a) - yAt(band.high, a)}%` }} />}
          {active !== null && <span className="absolute inset-y-0 w-px bg-sp-dash" style={{ left: `${xs[active]}%` }} />}
          {bars ? (
            shown.map((p, i) => p.value !== null && (
              <span
                key={p.date}
                className={cn('absolute bottom-0 rounded-t-sm', colour.bg, active !== null && active !== i && 'opacity-45')}
                style={{ left: `${xs[i] - (n === 7 ? 28 : 35) / n}%`, width: `${(n === 7 ? 56 : 70) / n}%`, height: `${Math.max(100 - yAt(p.value, a), 1.5)}%` }}
              />
            ))
          ) : (
            <>
              <svg key={`${metric.key}-${n}`} viewBox="0 0 100 100" preserveAspectRatio="none" className={cn('absolute inset-0 size-full animate-sp-draw overflow-visible', colour.text)} focusable="false">
                {!band && whole && (
                  <>
                    <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity="0.22" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></linearGradient></defs>
                    <path d={`${path}L${xs[lastValue].toFixed(2)} 100L${xs[firstValue].toFixed(2)} 100Z`} fill={`url(#${gradient})`} />
                  </>
                )}
                <path d={path} fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className="stroke-current" />
              </svg>
              {shown.map((p, i) => p.value !== null && (n === 7 || i === marker) && (
                <span
                  key={p.date}
                  className={cn('absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-sp-surface', colour.bg)}
                  style={{ left: `${xs[i]}%`, top: `${yAt(p.value, a)}%` }}
                />
              ))}
            </>
          )}
        </div>
        <div aria-hidden="true" className="sp-caption sp-figures relative w-8 text-sp-muted">
          {a.ticks.map((t) => <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${yAt(t, a)}%` }}>{tickText(metric, t)}</span>)}
        </div>
      </div>
      <div aria-hidden="true" className="sp-caption mr-10 flex text-sp-muted">
        {labels ? (
          <span className="flex w-full justify-between">{labels.map((i) => <span key={i}>{shortLabel(points[i].date)}</span>)}</span>
        ) : (
          points.map((p) => <span key={p.date} className="flex-1 text-center">{letterOf(p.date)}</span>)
        )}
      </div>
      {band && <p className="sp-small flex items-center gap-2 text-sp-muted"><span className="h-3 w-5 rounded-sm bg-sp-primary-tint" aria-hidden="true" />Dit normale: {metric.format(band.low)} til {metric.format(band.high)}</p>}
    </div>
  );
}
