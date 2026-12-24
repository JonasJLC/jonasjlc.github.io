import { useMemo } from 'react';
import { bandText } from '../../lib/health/insights';
import type { DayView, Metric } from '../../lib/health/model';
import { dayLabel, openingDay, seriesOf, trendMetric } from '../../lib/health/overview';
import { formatClock, formatMinutes, historyOf, recovery, sleepPlan, strain } from '../../lib/health/scores';
import { together } from '../../lib/health/together';
import { people, type Person } from '../../lib/people';
import { cn } from '../../lib/utils';
import { Avatar } from '../../ui/avatar';
import { Section } from './parts';
import { PairChart } from './PairChart';
import { glow, Ring } from './Ring';
import { useTicker } from './use-ticker';
import { sleepWord } from './Hero';

export interface Shared { person: Person; days: readonly DayView[]; hidden: readonly Metric[] }

function Small({ label, value, sub, colour }: { label: string; value: number | null; sub: string; colour: string }) {
  const shown = useTicker(value);
  return (
    <div className="flex items-center gap-2">
      <Ring value={value} colour={colour} width={12} className="w-11 shrink-0"><span className="sp-caption-strong sp-figures">{shown ?? '–'}</span></Ring>
      <span className="flex min-w-0 flex-col"><span className="sp-caption-strong">{label}</span><span className="sp-caption text-sp-hero-muted">{value === null ? 'Ingen data' : sub}</span></span>
    </div>
  );
}

function Half({ side, date }: { side: Shared; date: string }) {
  const h = useMemo(() => historyOf(side.days), [side.days]);
  const shares = (m: Metric) => !side.hidden.includes(m);
  const rec = recovery(h, date);
  const sleep = h.get(date)?.sleep_score ?? null;
  const effort = strain(h, date);
  const big = shares('recovery') ? { value: rec?.score ?? null, colour: glow[rec?.band ?? 'mid'], label: 'Restitution', word: rec ? (rec.provisional ? 'Foreløbig' : bandText[rec.band]) : 'Ingen data' }
    : { value: sleep, colour: glow.sleep, label: 'Søvn', word: sleep === null ? 'Ingen data' : sleepWord(sleep) };
  const shown = useTicker(big.value);
  return (
    <section aria-label={people[side.person].name} className="flex min-w-0 flex-1 flex-col items-center gap-3">
      <h2 className="flex items-center gap-2"><Avatar person={side.person} size={30} decorative /><span className="sp-body-strong">{people[side.person].name}</span></h2>
      <Ring value={big.value} colour={big.colour} width={7} shine className="w-[86%]"><span className="sp-stat-lg sp-figures">{shown ?? '–'}</span></Ring>
      <p className="text-center"><span className="sp-body-strong block">{big.label}</span><span className="sp-caption text-sp-hero-muted">{big.word}</span></p>
      <p className="sr-only">{big.label} {big.value ?? 'ingen data'}</p>
      <div className="flex flex-col gap-2">
        {shares('recovery') && shares('sleep_score') && <Small label="Søvn" value={sleep} sub={sleep === null ? '' : sleepWord(sleep)} colour={glow.sleep} />}
        {shares('training') && <Small label="Belastning" value={effort?.score ?? null} sub="Ud af 100" colour={glow.strain} />}
      </div>
    </section>
  );
}

/** The two side by side (ADR-10): today's rings, one or two sentences about the evening, and the fortnight's sleep. Not a contest: no totals and no winner. */
export function Begge({ sides, today }: { sides: readonly [Shared, Shared]; today: string }) {
  // The same day for both: the oldest of the two openings, so nobody is compared with a day that has not arrived.
  const date = sides.map((s) => openingDay(s.days, today)).sort()[0];
  const live = date === today;
  const data = useMemo(() => sides.map((s) => ({ person: s.person, history: historyOf(s.days), date })), [sides, date]);
  const lines = together(data[0], data[1], live);
  const sleep = data.map((s) => ({ person: s.person, points: seriesOf(s.history, date, 14, trendMetric('sleep_score')) }));
  const beds = data.map((s) => ({ person: s.person, plan: sleepPlan(s.history, date) })).filter((b) => b.plan?.bedtime != null);
  const closed = sides.filter((s) => s.hidden.includes('recovery') || s.hidden.includes('training'));
  return (
    <div className="flex flex-col gap-sp-gap">
      <p className="sp-body-strong text-center">{dayLabel(date, today)}</p>
      <div className="sp-hero-ground flex flex-col gap-5 rounded-sp-card p-4 text-sp-hero-ink shadow-sp-hero">
        <div className="flex gap-3">{sides.map((s) => <Half key={s.person} side={s} date={date} />)}</div>
        {lines.length > 0 && <div className="flex flex-col gap-1.5 text-center">{lines.map((l, i) => <p key={l} className={cn('text-balance', i === 0 ? 'sp-title-group' : 'sp-body text-sp-hero-muted')}>{l}</p>)}</div>}
      </div>
      {live && beds.length > 0 && (
        <Section title="I aften" className="gap-1 pb-2">
          <ul>
            {beds.map((b) => (
              <li key={b.person} className="flex min-h-13 items-center gap-3 border-t border-sp-line-soft first:border-t-0">
                <Avatar person={b.person} size={30} decorative />
                <span className="sp-body flex-1">{people[b.person].name}</span>
                <span className="sp-small sp-figures text-sp-muted">{formatMinutes(b.plan!.tonight)}</span>
                <span className="sp-body-strong sp-figures">kl. {formatClock(b.plan!.bedtime!)}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {sleep.every((s) => s.points.some((p) => p.value !== null)) && <Section title="Søvnscore, 14 dage"><PairChart series={sleep} /></Section>}
      {closed.length > 0 && <p className="sp-small text-sp-muted">Her er kun det, I hver især deler. Under jeres eget overblik kan I slå restitution og træning til for hinanden.</p>}
    </div>
  );
}
