import { useMemo, useRef, useState } from 'react';
import { cycleLength } from '../../lib/health/cycle';
import { headline, insights, weekReport } from '../../lib/health/insights';
import type { DayView, Metric } from '../../lib/health/model';
import { dayLabel, hasData, missingRecovery, openingDay, seriesOf, trendMetric } from '../../lib/health/overview';
import { patternNights, patterns, type HabitLog } from '../../lib/health/patterns';
import { movePlan } from '../../lib/health/plan';
import {
  activeWeek, BASELINE_MIN, baselineCount, bodySigns, historyOf, load, readSignals, recovery, shiftDate, sleepPlan, strain, strainTarget, type History,
} from '../../lib/health/scores';
import { DetailSheet, type Opened } from './DetailSheet';
import { Hero } from './Hero';
import { InsightCards } from './InsightCards';
import { PatternsCard } from './PatternsCard';
import { PlanCard } from './PlanCard';
import { ActivityTile, CycleTile, EnergyTile, FitnessTile, SleepTile, TrainingTile } from './Tiles';
import { TrendSection } from './TrendSection';
import { Vitals } from './Vitals';
import { WeekCard } from './WeekCard';
import { WeekStrip } from './WeekStrip';

/** The newest VO₂-max within 90 days, and the change over about two months. It moves slowly and is not measured daily. */
function fitness(h: History, date: string) {
  const at = (from: number, to: number) => {
    for (let i = from; i < to; i++) {
      const v = h.get(shiftDate(date, -i))?.detail?.training?.vo2max;
      if (v !== undefined) return v;
    }
    return null;
  };
  const now = at(0, 90);
  const before = at(56, 90);
  return { now, change: now === null || before === null ? null : now - before, points: seriesOf(h, date, 90, trendMetric('vo2max')) };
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
 * Sundhed › Overblik (ADR-10): the day first (one number, one sentence, the plan), then what stands out, then a tile per
 * subject that opens its detail, and at last the long lines. Everything is worked out here from the stored days with fixed
 * rules. What has no data, or is not shared, is left out. Mount with a `key` per person.
 */
export function Overblik({ days, today, hidden, isOwner, name, habits = NO_HABITS }: Props) {
  const h = useMemo(() => historyOf(days), [days]);
  const opening = useMemo(() => openingDay(days, today), [days, today]);
  const [chosen, setChosen] = useState<string | null>(null);
  const date = chosen ?? opening;
  const [sheet, setSheet] = useState<{ of: Opened; open: boolean } | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  const day = h.get(date);
  // Advice for tonight belongs to today only.
  const live = date === today;
  const m = useMemo(() => {
    const rec = recovery(h, date);
    return {
      rec, target: strainTarget(h, date, rec), strain: strain(h, date), signals: readSignals(h, date), signs: bodySigns(h, date), load: load(h, date),
      sleep: sleepPlan(h, date), move: movePlan(h, date, rec), active: activeWeek(h, date), headline: headline(h, date, rec, live), insights: insights(h, date, live),
      week: weekReport(h, date), strainWeek: seriesOf(h, date, 7, trendMetric('strain')), fitness: fitness(h, date),
      nights: Math.max(baselineCount(h, date, 'hrv'), baselineCount(h, date, 'rhr')),
    };
  }, [h, date, live]);
  // Patterns look at the whole history, so they do not change as the reader steps through days.
  const found = useMemo(() => ({ items: patterns(h, today, habits), nights: patternNights(h, today) }), [h, today, habits]);

  const open = (of: Opened, from: HTMLElement) => { opener.current = from; setSheet({ of, open: true }); };
  const shares = (metric: Metric) => !hidden.includes(metric);
  const night = day?.detail?.sleep_detail;
  const stress = day?.detail?.stress;
  const steps = day?.steps ?? null;
  const calibrating = m.rec?.provisional
    ? `${isOwner ? 'Appen lærer dit normale at kende' : 'Appen er ved at lære det normale at kende'}: ${Math.min(m.nights + 1, BASELINE_MIN)} af ${BASELINE_MIN} nætter.`
    : isOwner && !m.rec ? missingRecovery(days) : undefined;

  return (
    <div className="flex flex-col gap-sp-gap">
      <div className="flex flex-col gap-1.5">
        <p aria-live="polite" className="sp-body-strong text-center">{dayLabel(date, today)}</p>
        <WeekStrip history={h} date={date} today={today} onPick={setChosen} />
      </div>
      {chosen === null && date !== today && <p className="sp-small text-center text-sp-muted">Nattens tal er ikke kommet endnu, så her er den seneste dag.</p>}
      {!isOwner && <p className="sp-small text-center text-sp-muted">Teksterne er skrevet til {name}.</p>}
      {!hasData(day) && <p className="sp-body text-center text-sp-muted">Ingen data for dagen.</p>}

      {(shares('sleep_score') || shares('recovery') || shares('training')) && hasData(day) && (
        <Hero
          sleep={shares('sleep_score') ? (day?.sleep_score ?? null) : undefined}
          recovery={shares('recovery') ? m.rec : undefined}
          strain={shares('training') ? m.strain : undefined}
          target={m.target} headline={m.headline} note={calibrating} onOpen={open}
        />
      )}
      {live && <PlanCard move={m.move} sleep={night ? m.sleep : null} />}
      <InsightCards key={date} items={m.insights} />
      {m.signals.length > 0 && <Vitals readings={m.signals} signs={m.signs} onOpen={open} />}
      <div className="grid grid-cols-2 gap-sp-gap-grid empty:hidden [&>:last-child:nth-child(odd)]:col-span-2">
        {night?.asleep !== undefined && <SleepTile night={night} plan={m.sleep} onOpen={open} />}
        {stress && (stress.curve || stress.high !== undefined) && <EnergyTile stress={stress} onOpen={open} />}
        {m.strainWeek.some((p) => p.value !== null) && <TrainingTile week={m.strainWeek} active={m.active} load={m.load} onOpen={open} />}
        {(steps !== null || day?.activity) && <ActivityTile steps={steps} activity={day?.activity ?? null} onOpen={open} />}
        {m.fitness.now !== null && <FitnessTile vo2={m.fitness.now} change={m.fitness.change} points={m.fitness.points} onOpen={open} />}
        {day?.cycle_day != null && <CycleTile day={day.cycle_day} length={cycleLength(h)} onOpen={open} />}
      </div>
      <TrendSection history={h} date={date} />
      {(shares('sleep_score') || shares('recovery')) && <PatternsCard items={found.items} nights={found.nights} withHabits={isOwner} />}
      <WeekCard rows={m.week} />
      <p className="sp-small text-sp-muted">Tallene er regnet ud fra faste regler og er til inspiration, ikke lægelig rådgivning.</p>

      {sheet && <DetailSheet of={sheet.of} open={sheet.open} onClose={() => setSheet({ ...sheet, open: false })} history={h} date={date} today={today} returnTo={() => opener.current} />}
    </div>
  );
}
