import { useMemo, useState } from 'react';
import { availableTrends, bandFor, seriesOf, type TrendKey } from '../../lib/health/overview';
import type { History } from '../../lib/health/scores';
import { Chip } from '../../ui/chip';
import { SegmentedControl } from '../../ui/segmented-control';
import { Section } from './parts';
import { TrendChart } from './TrendChart';

const RANGES = [{ value: '7', label: '7 dage' }, { value: '30', label: '30 dage' }, { value: '90', label: '90 dage' }] as const;

/** Any number over a week, a month or three. */
export function TrendSection({ history, date }: { history: History; date: string }) {
  const metrics = useMemo(() => availableTrends(history, date), [history, date]);
  const [key, setKey] = useState<TrendKey>('recovery');
  // Someone new has a handful of days: a month would be mostly empty.
  const [range, setRange] = useState(() => (history.size > 10 ? '30' : '7'));
  const metric = metrics.find((m) => m.key === key) ?? metrics[0];
  const points = useMemo(() => (metric ? seriesOf(history, date, Number(range), metric) : []), [history, date, range, metric]);
  if (!metric) return null;
  return (
    <Section title="Udvikling">
      <SegmentedControl aria-label="Periode" options={RANGES} value={range} onValueChange={setRange} />
      <div role="group" aria-label="Vælg tal" className="sp-chip-scroll -mx-sp-pad-card flex gap-2 overflow-x-auto px-sp-pad-card">
        {metrics.map((m) => (
          <Chip key={m.key} selected={m.key === metric.key} className={m.key === metric.key ? undefined : 'bg-sp-bg'} onClick={() => setKey(m.key)}>{m.label}</Chip>
        ))}
      </div>
      <TrendChart key={`${metric.key}-${range}`} points={points} metric={metric} band={bandFor(history, date, metric)} />
    </Section>
  );
}
