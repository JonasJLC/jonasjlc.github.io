import { useMemo, useState } from 'react';
import { emptyForm, isFilled, readForm, type PlanForm } from '../../components/strandparken/lib/budget/form';
import { targetsFor, validate } from '../../components/strandparken/lib/budget/model';
import type { DayView } from '../../components/strandparken/lib/health/model';
import { BudgetCard } from '../../components/strandparken/sundhed/BudgetCard';
import { GoalForm } from '../../components/strandparken/sundhed/GoalForm';
import { WeightCard } from '../../components/strandparken/sundhed/WeightCard';
import { Begge, type Shared } from '../../components/strandparken/sundhed/overblik/Begge';
import { Overblik } from '../../components/strandparken/sundhed/overblik/Overblik';
import { healthFixture } from './health-fixture';

let BOTH: [Shared, Shared] | null = null;
const TODAY = '2026-12-24';

/** The cards of Sundhed › Mål with a made-up person; nothing is saved. */
function MaalDemo() {
  const [form, setForm] = useState<PlanForm>({ ...emptyForm, birthYear: '1990', height: '170', weight: '75', target: '70' });
  const { profile, goal } = readForm(form, null, TODAY);
  const check = validate(profile, goal, TODAY);
  return (
    <main className="mx-auto flex w-full max-w-sp-column flex-col gap-sp-gap px-sp-page-x pt-sp-top-safe pb-sp-bar-clear">
      <h1 className="sp-title-page">Sundhed</h1>
      {check.ok && <BudgetCard targets={targetsFor(profile, goal, goal.startKg, TODAY)} />}
      <WeightCard weights={[{ date: '2026-12-22', kg: 75.2 }, { date: TODAY, kg: 74.8 }]} current={75} today={TODAY} busy={false} onSave={async () => true} />
      <GoalForm form={form} onChange={setForm} askWeight error={!check.ok && isFilled(form) ? check.error : null} canSave={check.ok} saving={false} onSave={() => undefined} />
    </main>
  );
}

/**
 * Sundhed › Overblik with made-up numbers, only in `astro dev`. `?kilde=oura` shows the Oura shape, `?dage=3` a person who has
 * just connected, `?dagur` a watch worn only by day until last night, `?begge` the two side by side, `?maal` the cards of Mål, `?andre` the other person's page with only the base metrics shared.
 */
export default function SundhedDemo() {
  const q = new URLSearchParams(window.location.search);
  const source = q.get('kilde') === 'oura' ? 'oura' : 'garmin';
  const count = Number(q.get('dage') ?? 180);
  const others = q.has('andre');
  const { days, habits } = useMemo(() => {
    const f = healthFixture(TODAY, 180, source);
    const bare = (d: DayView): DayView => ({ date: d.date, sources: d.sources, sleep_score: d.sleep_score, steps: d.steps, activity: d.activity });
    // A watch that is only worn by day, until last night.
    const awake = (d: DayView): DayView => (d.date === TODAY ? d : { ...d, sleep_score: null, detail: { ...d.detail, sleep_detail: undefined, recovery: { rhr: d.detail?.recovery?.rhr } } });
    const shape = others ? bare : q.has('dagur') ? awake : (d: DayView) => d;
    return {
      days: f.days.slice(-count).map(shape),
      habits: others ? [] : [{ id: 'demo', title: 'Skærmfri aften', since: f.days[0].date, dates: f.habit }],
    };
  }, [source, count, others]);
  if (q.has('maal')) return <MaalDemo />;
  if (q.has('begge')) {
    const side = (person: 'jonas' | 'camilla', from: 'garmin' | 'oura') => ({ person, days: healthFixture(TODAY, 180, from).days, hidden: [] });
    return (
      <main className="mx-auto flex w-full max-w-sp-column flex-col gap-sp-gap px-sp-page-x pt-sp-top-safe pb-sp-bar-clear">
        <h1 className="sp-title-page">Sundhed</h1>
        <Begge sides={BOTH ?? (BOTH = [side('jonas', 'garmin'), side('camilla', 'oura')])} today={TODAY} />
      </main>
    );
  }
  return (
    <main className="mx-auto flex w-full max-w-sp-column flex-col gap-sp-gap px-sp-page-x pt-sp-top-safe pb-sp-bar-clear">
      <h1 className="sp-title-page">Sundhed</h1>
      <Overblik days={days} today={TODAY} hidden={others ? ['sleep_detail', 'recovery', 'training', 'stress', 'cycle_day'] : []} isOwner={!others} name="Camilla" habits={habits} />
    </main>
  );
}
