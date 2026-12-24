import { axis, shortLabel, smoothPath, xAt, yAt, type Point } from '../../lib/health/overview';
import { people, type Person } from '../../lib/people';
import { cn } from '../../lib/utils';
import { useScrub } from './use-scrub';

const mark: Record<Person, { text: string; bg: string }> = { jonas: { text: 'text-sp-jonas', bg: 'bg-sp-jonas' }, camilla: { text: 'text-sp-camilla', bg: 'bg-sp-camilla' } };

/** The same number for both people in their own colours. Reading a day gives both values at once. */
export function PairChart({ series }: { series: readonly { person: Person; points: readonly Point[] }[] }) {
  const n = series[0].points.length;
  const dates = series[0].points.map((p) => p.date);
  const a = axis(series.flatMap((s) => s.points.flatMap((p) => (p.value === null ? [] : [p.value]))), false);
  const value = (s: (typeof series)[number], i: number) => (s.points[i].value === null ? 'ingen data' : String(s.points[i].value));
  const { active, props } = useScrub(dates.map((_, i) => xAt(i, n)), 'Søvnscore for jer begge', (i) => `${shortLabel(dates[i])}: ${series.map((s) => `${people[s.person].name} ${value(s, i)}`).join(', ')}`);
  const at = active ?? n - 1;
  return (
    <div className="flex flex-col gap-2.5">
      <p aria-hidden="true" className="sp-small flex flex-wrap items-center gap-x-4 gap-y-1">
        {series.map((s) => (
          <span key={s.person} className="flex items-center gap-2"><span className={cn('h-1 w-4 rounded-sp-pill', mark[s.person].bg)} /><span className="text-sp-muted">{people[s.person].name}</span><span className="sp-figures font-semibold">{s.points[at].value ?? '–'}</span></span>
        ))}
        <span className="ml-auto text-sp-muted">{shortLabel(dates[at])}</span>
      </p>
      <div className="flex gap-2">
        <div {...props} className="sp-scrub relative h-36 min-w-0 flex-1 cursor-crosshair rounded-sp-check">
          {a.ticks.map((t) => <span key={t} className="absolute inset-x-0 border-t border-sp-line-soft" style={{ top: `${yAt(t, a)}%` }} />)}
          <span className="absolute inset-y-0 w-px bg-sp-dash" style={{ left: `${xAt(at, n)}%` }} />
          {series.map((s) => (
            <svg key={s.person} viewBox="0 0 100 100" preserveAspectRatio="none" className={cn('absolute inset-0 size-full animate-sp-draw overflow-visible', mark[s.person].text)} focusable="false">
              <path d={smoothPath(s.points, a)} fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className="stroke-current" />
            </svg>
          ))}
          {series.map((s) => s.points[at].value !== null && (
            <span key={s.person} className={cn('absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-sp-surface', mark[s.person].bg)} style={{ left: `${xAt(at, n)}%`, top: `${yAt(s.points[at].value!, a)}%` }} />
          ))}
        </div>
        <div aria-hidden="true" className="sp-caption sp-figures relative w-8 text-sp-muted">{a.ticks.map((t) => <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${yAt(t, a)}%` }}>{t}</span>)}</div>
      </div>
      <p aria-hidden="true" className="sp-caption mr-10 flex justify-between text-sp-muted"><span>{shortLabel(dates[0])}</span><span>{shortLabel(dates[n - 1])}</span></p>
    </div>
  );
}
