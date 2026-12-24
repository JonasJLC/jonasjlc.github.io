import { Activity, BatteryMedium, CalendarHeart, Footprints, HeartPulse, Moon, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { SleepDetail, StressDetail } from '../../lib/health/detail';
import { formatNumber, loadText } from '../../lib/health/insights';
import type { ActivityValue } from '../../lib/health/model';
import { axis, smoothPath, STAGES, yAt, type Point } from '../../lib/health/overview';
import { formatMinutes, WEEK_ACTIVE, type Load, type SleepPlan } from '../../lib/health/scores';
import { formatSteps } from '../../lib/health/view';
import { cn } from '../../lib/utils';
import { Icon } from '../../ui/icon';
import type { SheetKey } from './Hero';
import { debtText, stageFill } from './SleepCard';

type Open = (key: SheetKey, from: HTMLElement) => void;

/** A doorway: one number, one small picture of it, and everything else a tap away. */
function Tile({ of, icon, colour, label, value, sub, say, onOpen, children }: { of: SheetKey; icon: LucideIcon; colour: string; label: string; value: string; sub: string; say?: string; onOpen: Open; children?: ReactNode }) {
  return (
    <button
      type="button" aria-label={`${label}: ${say ?? value}. ${sub}. Se detaljer`} onClick={(e) => onOpen(of, e.currentTarget)}
      className="flex min-h-42 min-w-0 flex-col gap-1 rounded-sp-card bg-sp-surface p-4 text-left transition-transform active:scale-98 motion-reduce:transition-none"
    >
      <span aria-hidden="true" className="flex items-center gap-2"><Icon icon={icon} size={18} className={colour} /><span className="sp-small text-sp-muted">{label}</span></span>
      <span aria-hidden="true" className="sp-stat-sm sp-figures">{value}</span>
      <span aria-hidden="true" className="sp-caption text-sp-muted">{sub}</span>
      <span aria-hidden="true" className="mt-auto block pt-2">{children}</span>
    </button>
  );
}

const Meter = ({ value, colour }: { value: number; colour: string }) => (
  <span className="block h-2 rounded-sp-pill bg-sp-track"><span className={cn('block h-full rounded-sp-pill', colour)} style={{ width: `${Math.min(Math.max(value, 0.02), 1) * 100}%` }} /></span>
);

function Spark({ points, zero = false }: { points: readonly Point[]; zero?: boolean }) {
  const xs = points.flatMap((p) => (p.value === null ? [] : [p.value]));
  if (xs.length < 5) // fewer is a stub, not a direction
    return null;
  const a = zero ? { min: 0, max: 100 } : axis(xs, false);
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-11 w-full overflow-visible text-sp-primary" focusable="false">
      <path d={smoothPath(points, a, true)} fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className="stroke-current" />
    </svg>
  );
}

export function SleepTile({ night, plan, onOpen }: { night: SleepDetail; plan: SleepPlan | null; onOpen: Open }) {
  const parts = STAGES.flatMap((s) => { const min = night[s.key]; return min ? [{ key: s.key, min }] : []; });
  const debt = plan?.debt == null ? `Behov ${formatMinutes(night.need ?? plan?.need ?? 480)}` : plan.debt < 15 ? 'Ingen søvngæld' : `${debtText(plan)} i søvngæld`;
  return (
    <Tile of="sleep" icon={Moon} colour="text-sp-viz-sleep" label="Søvn" value={formatMinutes(night.asleep!)} sub={debt} onOpen={onOpen}>
      <span className="flex h-3 gap-0.5">{parts.map((p) => <span key={p.key} className={cn('rounded-sm', stageFill[p.key])} style={{ flexGrow: p.min, flexBasis: 0 }} />)}</span>
    </Tile>
  );
}

export function EnergyTile({ stress, onOpen }: { stress: StressDetail; onOpen: Open }) {
  const curve = stress.curve && stress.curve.length >= 4 ? stress.curve : null;
  if (curve) {
    const day = Array.from({ length: 96 }, (_, i): Point => ({ date: String(i), value: null }));
    for (const [m, v] of curve) day[Math.min(95, Math.floor(m / 15))].value = v;
    return <Tile of="energy" icon={BatteryMedium} colour="text-sp-primary" label="Energi" value={String(curve.at(-1)![1])} sub="Body Battery" onOpen={onOpen}><Spark points={day} zero /></Tile>;
  }
  const high = stress.high ?? 0;
  const rest = stress.rest ?? 0;
  return (
    <Tile of="energy" icon={BatteryMedium} colour="text-sp-primary" label="Stress" value={formatMinutes(high)} sub={`${formatMinutes(rest)} i hvile`} say={`${formatMinutes(high)} med høj stress`} onOpen={onOpen}>
      <span className="flex h-3 gap-0.5"><span className="rounded-sm bg-sp-viz-low" style={{ flexGrow: Math.max(high, 1), flexBasis: 0 }} /><span className="rounded-sm bg-sp-viz-high" style={{ flexGrow: Math.max(rest, 1), flexBasis: 0 }} /></span>
    </Tile>
  );
}

export function TrainingTile({ week, active, load, onOpen }: { week: readonly Point[]; active: number | null; load: Load | null; onOpen: Open }) {
  return (
    <Tile of="training" icon={HeartPulse} colour="text-sp-viz-strain" label="Ugens træning" value={active === null ? '–' : `${active} min`} sub={load ? loadText[load.status].label : `Mindst ${WEEK_ACTIVE} om ugen`} onOpen={onOpen}>
      <span className="flex h-11 items-end gap-1">
        {week.map((p, i) => <span key={p.date} className={cn('flex-1 rounded-t-sm', p.value === null ? 'h-0.5 bg-sp-track' : i === week.length - 1 ? 'bg-sp-viz-strain' : 'bg-sp-viz-strain opacity-45')} style={p.value === null ? undefined : { height: `${Math.max(100 - yAt(p.value, { min: 0, max: 100 }), 4)}%` }} />)}
      </span>
    </Tile>
  );
}

export function ActivityTile({ steps, activity, onOpen }: { steps: number | null; activity: ActivityValue | null; onOpen: Open }) {
  const pct = activity ? Math.round(activity.progress * 100) : null;
  return (
    <Tile of="activity" icon={Footprints} colour="text-sp-viz-strain" label={steps === null ? 'Aktivitet' : 'Skridt'} value={steps === null ? `${pct ?? 0} %` : formatSteps(steps)} sub={pct === null ? 'I alt på dagen' : `${pct} % af dagens mål`} onOpen={onOpen}>
      {activity && <Meter value={activity.progress} colour="bg-sp-viz-strain" />}
    </Tile>
  );
}

export function FitnessTile({ vo2, change, points, onOpen }: { vo2: number; change: number | null; points: readonly Point[]; onOpen: Open }) {
  return (
    <Tile of="fitness" icon={Activity} colour="text-sp-primary" label="Kondition" value={formatNumber(vo2, 1)} sub={change === null || Math.abs(change) < 0.1 ? 'VO₂-max' : `VO₂-max, ${formatNumber(change, 1, true)} på to mdr.`} onOpen={onOpen}>
      <Spark points={points} />
    </Tile>
  );
}

export function CycleTile({ day, length, onOpen }: { day: number; length: number; onOpen: Open }) {
  return (
    <Tile of="cycle" icon={CalendarHeart} colour="text-sp-viz-rem" label="Cyklus" value={`Dag ${day}`} sub={day > length ? 'Længere end normalt' : `af cirka ${length}`} onOpen={onOpen}>
      <span className="relative block h-3 rounded-sp-pill bg-sp-track">
        <span className="absolute inset-y-0 right-0 w-1/2 rounded-r-sp-pill bg-sp-viz-rem opacity-25" />
        <span className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-sp-viz-rem ring-2 ring-sp-surface" style={{ left: `${Math.min(Math.max(day / length, 0.05), 0.95) * 100}%` }} />
      </span>
    </Tile>
  );
}
