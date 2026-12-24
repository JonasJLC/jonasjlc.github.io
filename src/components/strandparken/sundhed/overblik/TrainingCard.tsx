import { Bike, Dumbbell, Footprints, HeartPulse, Waves, type LucideIcon } from 'lucide-react';
import type { Workout } from '../../lib/health/detail';
import { formatNumber, loadText, workoutName } from '../../lib/health/insights';
import { trendMetric, weekdayLabel, type Point } from '../../lib/health/overview';
import { formatMinutes, WEEK_ACTIVE, type Load } from '../../lib/health/scores';
import { CardRow } from '../../ui/card';
import { IconDisc, Section } from './parts';
import { TrendChart } from './TrendChart';

export const workoutIcon = (type: string): LucideIcon =>
  /strength|weight|crossfit|hiit/.test(type) ? Dumbbell : /cycl|bik|spin/.test(type) ? Bike : /swim|row|water/.test(type) ? Waves : /run|walk|hik|trail/.test(type) ? Footprints : HeartPulse;

const meta = (w: Workout & { date: string }, today: string) =>
  [
    weekdayLabel(w.date, today),
    w.min !== undefined && formatMinutes(w.min),
    w.distance !== undefined && w.distance >= 100 && `${formatNumber(w.distance / 1000, 1)} km`,
    w.hr !== undefined && `puls ${w.hr}`,
  ].filter(Boolean).join(' · ');

const SHOWN = 4;

/** The week's effort: how it compares with the month, one bar per day, and the latest workouts. */
export function TrainingCard({ week, load, active, workouts, today }: { active: number | null; week: readonly Point[]; load: Load | null; workouts: readonly (Workout & { date: string })[]; today: string }) {
  return (
    <Section title="Træning, 7 dage" aside={load ? loadText[load.status].label : undefined}>
      {load && <p className="sp-small text-sp-muted">{loadText[load.status].text}</p>}
      {active !== null && (
        <div className="flex flex-col gap-2">
          <p className="sp-small sp-figures flex justify-between gap-3 text-sp-muted"><span><span className="font-semibold text-sp-ink">{active}</span> aktive minutter</span><span>WHO: mindst {WEEK_ACTIVE}</span></p>
          <div aria-hidden="true" className="h-2.5 rounded-sp-pill bg-sp-track"><span className="block h-full rounded-sp-pill bg-sp-viz-strain" style={{ width: `${Math.min(active / WEEK_ACTIVE, 1) * 100}%` }} /></div>
          <p className="sp-small text-sp-muted">Hårde minutter tæller dobbelt.</p>
        </div>
      )}
      <TrendChart points={week} metric={trendMetric('strain')} />
      {workouts.length > 0 && (
        <ul aria-label="Seneste træninger">
          {workouts.slice(0, SHOWN).map((w, i) => (
            <CardRow key={`${w.start ?? w.date}-${i}`} className="py-2.5 first:border-t last:pb-0">
              <li className="flex items-center gap-3">
                <IconDisc icon={workoutIcon(w.type)} className="bg-sp-viz-strain-tint text-sp-viz-strain" />
                <span className="min-w-0 flex-1">
                  <span className="sp-body-strong block">{workoutName(w.type)}</span>
                  <span className="sp-small sp-figures block text-sp-muted">{meta(w, today)}</span>
                </span>
                {w.kcal !== undefined && <span className="sp-small sp-figures shrink-0 text-sp-muted">{w.kcal} kcal</span>}
              </li>
            </CardRow>
          ))}
        </ul>
      )}
    </Section>
  );
}
