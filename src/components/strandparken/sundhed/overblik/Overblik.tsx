import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { headline, insights, recentWorkouts, weekReport, formatNumber } from '../../lib/health/insights';
import type { DayView, Metric } from '../../lib/health/model';
import { dayLabel, hasData, openingDay, seriesOf, trendMetric } from '../../lib/health/overview';
import { patternNights, patterns, type HabitLog } from '../../lib/health/patterns';
import {
  BASELINE_MIN, baselineCount, historyOf, load, readSignals, recovery, shiftDate, sleepPlan, strain, strainTarget, type History, type Signal,
} from '../../lib/health/scores';
import { todayTiles } from '../../lib/health/view';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { Sheet } from '../../ui/sheet';
import { MetricTile } from '../MetricTile';
import { BodySignals } from './BodySignals';
import { DetailSheet, type Opened } from './DetailSheet';
import { EnergyCard } from './EnergyCard';
import { InsightList } from './InsightList';
import { Facts, Section } from './parts';
import { PatternsCard } from './PatternsCard';
import { ScoreRings } from './ScoreRings';
import { SleepCard } from './SleepCard';
import { TrainingCard } from './TrainingCard';
import { TrendSection } from './TrendSection';
import { WeekCard } from './WeekCard';

/** The newest value within 90 days, and the change over about two months. Fitness moves slowly and is not measured daily. */
function fitness(h: History, date: string) {
  const at = (from: number, to: number, key: 'vo2max' | 'fitness_age') => {
    for (let i = from; i < to; i++) {
      const v = h.get(shiftDate(date, -i))?.detail?.training?.[key];
      if (v !== undefined) return v;
    }
    return null;
  };
  return { vo2: at(0, 90, 'vo2max'), before: at(56, 90, 'vo2max'), age: at(0, 90, 'fitness_age') };
}

const NO_HABITS: readonly HabitLog[] = [];

type Props = {
  days: readonly DayView[];
  today: string;
  /** Groups the owner keeps private; their sections are simply not there. */
  hidden: readonly Metric[];
  isOwner: boolean;
  /** Whose numbers these are. */
  name: string;
  /** The viewer's own habits; empty when looking at the other person. */
  habits?: readonly HabitLog[];
};

/**
 * Sundhed › Overblik (ADR-10): one day in full, with the history that explains it. Everything is worked out here from the
 * stored days with fixed rules. A section without data, or that is not shared, is left out. Mount with a `key` per person.
 */
export function Overblik({ days, today, hidden, isOwner, name, habits = NO_HABITS }: Props) {
  const h = useMemo(() => historyOf(days), [days]);
  const opening = useMemo(() => openingDay(days, today), [days, today]);
  const [chosen, setChosen] = useState<string | null>(null);
  const date = chosen ?? opening;
  const [sheet, setSheet] = useState<{ of: Opened; open: boolean } | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  const first = useMemo(() => days.find(hasData)?.date ?? today, [days, today]);
  const day = h.get(date);
  // Advice for tonight belongs to today only.
  const live = date === today;
  const m = useMemo(() => {
    const rec = recovery(h, date);
    return {
      rec, target: strainTarget(h, date, rec), strain: strain(h, date), signals: readSignals(h, date), load: load(h, date), plan: sleepPlan(h, date),
      headline: headline(h, date, rec, live), insights: insights(h, date, live), week: weekReport(h, date), workouts: recentWorkouts(h, date),
      strainWeek: seriesOf(h, date, 7, trendMetric('strain')), fitness: fitness(h, date),
      nights: Math.max(baselineCount(h, date, 'hrv'), baselineCount(h, date, 'rhr')),
    };
  }, [h, date, live]);
  // Patterns look at the whole history, so they do not change as the reader steps through days.
  const found = useMemo(() => ({ items: patterns(h, today, habits), nights: patternNights(h, today) }), [h, today, habits]);

  const open = (of: Opened, from: HTMLElement) => { opener.current = from; setSheet({ of, open: true }); };
  const shares = (metric: Metric) => !hidden.includes(metric);
  const tiles = todayTiles(day ?? null, hidden, isOwner, days.some((d) => d.cycle_day != null)).filter((t) => t.key !== 'sleep');
  const night = day?.detail?.sleep_detail;
  const stress = day?.detail?.stress;
  const calibrating = m.rec?.provisional
    ? `${isOwner ? 'Appen lærer dit normale at kende' : 'Appen er ved at lære det normale at kende'}: ${Math.min(m.nights + 1, BASELINE_MIN)} af ${BASELINE_MIN} nætter.`
    : undefined;
  const fit = m.fitness;

  return (
    <div className="flex flex-col gap-sp-gap">
      <div className="flex items-center justify-between gap-2">
        <Button variant="icon" aria-label="Dagen før" disabled={date <= first} onClick={() => setChosen(shiftDate(date, -1))}><Icon icon={ChevronLeft} /></Button>
        <p aria-live="polite" className="sp-body-strong text-center">{dayLabel(date, today)}</p>
        <Button variant="icon" aria-label="Dagen efter" disabled={date >= today} onClick={() => setChosen(shiftDate(date, 1))}><Icon icon={ChevronRight} /></Button>
      </div>
      {chosen === null && date !== today && <p className="sp-small text-center text-sp-muted">Nattens tal er ikke kommet endnu, så her er den seneste dag.</p>}

      {!isOwner && <p className="sp-small text-center text-sp-muted">Teksterne er skrevet til {name}.</p>}

      {(shares('sleep_score') || shares('recovery') || shares('training')) && (
        <ScoreRings
          sleep={shares('sleep_score') ? (day?.sleep_score ?? null) : undefined}
          recovery={shares('recovery') ? m.rec : undefined}
          strain={shares('training') ? m.strain : undefined}
          target={m.target} headline={m.headline} note={calibrating} onOpen={open}
        />
      )}
      <InsightList key={date} items={m.insights} />
      {tiles.length > 0 && (
        <div className="grid grid-cols-2 gap-sp-gap">
          {tiles.map((t, i) => <MetricTile key={t.key} tile={t} wide={i === tiles.length - 1 && i % 2 === 0} />)}
        </div>
      )}
      {night?.asleep !== undefined && <SleepCard night={night} plan={m.plan} live={live} />}
      {m.signals.length > 0 && <BodySignals readings={m.signals} onOpen={(s: Signal, from) => open(s, from)} />}
      {stress && <EnergyCard stress={stress} date={date} start={night?.start} wake={night?.end} workouts={day?.detail?.training?.workouts ?? []} />}
      {(m.strainWeek.some((p) => p.value !== null) || m.workouts.length > 0) && <TrainingCard week={m.strainWeek} load={m.load} workouts={m.workouts} today={today} />}
      <TrendSection history={h} date={date} />
      <WeekCard rows={m.week} />
      {(shares('sleep_score') || shares('recovery')) && <PatternsCard items={found.items} nights={found.nights} withHabits={isOwner} />}
      {(fit.vo2 !== null || fit.age !== null) && (
        <Section title="Kondition">
          {fit.vo2 !== null && (
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span className="sp-stat-lg sp-figures">{formatNumber(fit.vo2, 1)}</span>
              <span className="sp-small text-sp-muted">
                VO₂-max{fit.before !== null && Math.abs(fit.vo2 - fit.before) >= 0.1 ? `, ${formatNumber(fit.vo2 - fit.before, 1, true)} på to måneder` : ''}
              </span>
            </p>
          )}
          <p className="sp-small text-sp-muted">Hvor meget ilt kroppen kan bruge under hårdt arbejde. Den flytter sig over uger, og intervaller og lange rolige ture løfter den mest.</p>
          {fit.age !== null && <Facts items={[{ label: 'Konditionsalder', value: `${fit.age} år` }]} />}
        </Section>
      )}
      <p className="sp-small text-sp-muted">Tallene er regnet ud fra faste regler og er til inspiration, ikke lægelig rådgivning.</p>

      <Sheet open={sheet?.open ?? false} onOpenChange={(o) => { if (!o) setSheet((s) => s && { ...s, open: false }); }}>
        {sheet && <DetailSheet of={sheet.of} history={h} date={date} today={today} returnTo={() => opener.current} />}
      </Sheet>
    </div>
  );
}
