import type { ReactNode } from 'react';
import type { SleepDetail } from '../../lib/health/detail';
import { clockText, stageRuns, STAGES, type Stage } from '../../lib/health/overview';
import { formatClock, formatMinutes, regularText, type SleepPlan } from '../../lib/health/scores';
import { cn } from '../../lib/utils';
import { Facts, Section } from './parts';

export const stageFill: Record<Stage, string> = { deep: 'bg-sp-viz-deep', rem: 'bg-sp-viz-rem', light: 'bg-sp-viz-light', awake: 'bg-sp-viz-awake' };
const lane: Record<Stage, number> = { awake: 0, rem: 1, light: 2, deep: 3 };

/** The night's stages: where they lay when the source tells (Oura), otherwise how much there was of each (Garmin). */
export function Stages({ night }: { night: SleepDetail }) {
  const parts = STAGES.flatMap((s) => { const min = night[s.key]; return min === undefined || min <= 0 ? [] : [{ ...s, min }]; });
  const total = parts.reduce((a, p) => a + p.min, 0);
  const runs = stageRuns(night.hypno);
  if (parts.length < 2) return null;
  return (
    <div className="flex flex-col gap-3">
      {runs.length > 0 ? (
        <div aria-hidden="true" className="relative h-24">
          {[0, 1, 2, 3].map((l) => <span key={l} className="absolute inset-x-0 border-t border-sp-line-soft" style={{ top: `${l * 25 + 12.5}%` }} />)}
          {runs.map((r) => (
            <span key={r.from} className={cn('absolute rounded-sm', stageFill[r.stage])} style={{ left: `${r.from}%`, width: `${r.width}%`, top: `${lane[r.stage] * 25 + 4}%`, height: '17%' }} />
          ))}
        </div>
      ) : (
        <div aria-hidden="true" className="flex h-5 gap-0.5">
          {parts.map((p) => <span key={p.key} className={cn('rounded-sm', stageFill[p.key])} style={{ flexGrow: p.min, flexBasis: 0 }} />)}
        </div>
      )}
      <ul className="grid grid-cols-2 gap-x-sp-gap gap-y-2.5">
        {parts.map((p) => (
          <li key={p.key} className="flex gap-2">
            <span aria-hidden="true" className={cn('mt-1 size-2.5 shrink-0 rounded-sm', stageFill[p.key])} />
            <span className="flex min-w-0 flex-col">
              <span className="sp-small text-sp-muted">{p.label}, {Math.round((p.min / total) * 100)} %</span>
              <span className="sp-body-strong sp-figures">{formatMinutes(p.min)}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const debtText = (plan: SleepPlan) => (plan.debt === null ? 'Kræver 3 nætter' : plan.debt < 15 ? 'Ingen' : formatMinutes(plan.debt));

/** Last night, and what tonight should look like. */
export function SleepCard({ night, plan, live, more = [] }: { night: SleepDetail; plan: SleepPlan | null; live: boolean; more?: readonly { label: string; value: ReactNode }[] }) {
  const from = clockText(night.start);
  const to = clockText(night.end);
  return (
    <Section title={live ? 'Søvn i nat' : 'Søvn'} aside={from && to ? `${from}–${to}` : undefined}>
      {night.asleep !== undefined && (
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="sp-stat-lg sp-figures">{formatMinutes(night.asleep)}</span>
          {plan && <span className="sp-small text-sp-muted">af {formatMinutes(night.need ?? plan.need)} behov</span>}
        </p>
      )}
      <Stages night={night} />
      {(plan || more.length > 0) && (
        <Facts
          items={!plan ? more : [
            ...(live && plan.bedtime !== null ? [{ label: 'I seng i aften', value: `kl. ${formatClock(plan.bedtime)}` }] : []),
            ...(live ? [{ label: 'Søvn du skal bruge i nat', value: formatMinutes(plan.tonight) }] : []),
            { label: 'Søvngæld, 7 nætter', value: debtText(plan) },
            ...(plan.regular !== null ? [{ label: 'Regelmæssighed', value: `${plan.regular} · ${regularText(plan.regular)}` }] : []),
            ...more,
          ]}
        />
      )}
    </Section>
  );
}
