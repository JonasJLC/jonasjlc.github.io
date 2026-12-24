import { useMemo } from 'react';
import type { DayView } from '../../components/strandparken/lib/health/model';
import { Overblik } from '../../components/strandparken/sundhed/overblik/Overblik';
import { healthFixture } from './health-fixture';

const TODAY = '2026-12-24';

/**
 * Sundhed › Overblik with made-up numbers, only in `astro dev`. `?kilde=oura` shows the Oura shape, `?dage=3` a person who has
 * just connected, `?andre` the other person's page with only the base metrics shared.
 */
export default function SundhedDemo() {
  const q = new URLSearchParams(window.location.search);
  const source = q.get('kilde') === 'oura' ? 'oura' : 'garmin';
  const count = Number(q.get('dage') ?? 180);
  const others = q.has('andre');
  const { days, habits } = useMemo(() => {
    const f = healthFixture(TODAY, 180, source);
    const bare = (d: DayView): DayView => ({ date: d.date, sources: d.sources, sleep_score: d.sleep_score, steps: d.steps, activity: d.activity });
    return {
      days: f.days.slice(-count).map((d) => (others ? bare(d) : d)),
      habits: others ? [] : [{ id: 'demo', title: 'Skærmfri aften', since: f.days[0].date, dates: f.habit }],
    };
  }, [source, count, others]);
  return (
    <main className="mx-auto flex w-full max-w-sp-column flex-col gap-sp-gap px-sp-page-x pt-sp-top-safe pb-sp-bar-clear">
      <h1 className="sp-title-page">Sundhed</h1>
      <Overblik days={days} today={TODAY} hidden={others ? ['sleep_detail', 'recovery', 'training', 'stress', 'cycle_day'] : []} isOwner={!others} name="Camilla" habits={habits} />
    </main>
  );
}
