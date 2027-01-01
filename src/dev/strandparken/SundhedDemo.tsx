import { useMemo, useState } from 'react';
import { emptyForm, isFilled, readForm, type PlanForm } from '../../components/strandparken/lib/budget/form';
import { targetsFor, validate } from '../../components/strandparken/lib/budget/model';
import type { DayView } from '../../components/strandparken/lib/health/model';
import { gramsOf, sumItems, titleFor, type Favorite, type Food, type Item, type Meal } from '../../components/strandparken/lib/food/model';
import { loadFoods, lookUpBarcode, type MealDraft } from '../../components/strandparken/lib/food/repo';
import { BudgetCard } from '../../components/strandparken/sundhed/BudgetCard';
import { GoalForm } from '../../components/strandparken/sundhed/GoalForm';
import type { LogActions } from '../../components/strandparken/sundhed/LogSheet';
import { MadDay } from '../../components/strandparken/sundhed/MadPanel';
import { WeightCard } from '../../components/strandparken/sundhed/WeightCard';
import { Begge, type Shared } from '../../components/strandparken/sundhed/overblik/Begge';
import { Overblik } from '../../components/strandparken/sundhed/overblik/Overblik';
import { SegmentedControl } from '../../components/strandparken/ui/segmented-control';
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

const food = (ref: string, name: string, kcal: number, protein: number, carbs: number, fat: number): Food => ({ ref, name, kcal, protein, carbs, fat });
// Made-up numbers, not Frida's.
const FOODS = [
  food('frida:1', 'Skyr, naturel', 60, 11, 4, 0.2), food('frida:2', 'Blåbær, rå', 50, 0.7, 11, 0.5), food('frida:3', 'Rugbrød, fuldkorn', 210, 6, 40, 2),
  food('frida:4', 'Æg, høne, kogt', 140, 12.5, 1, 10), food('frida:5', 'Kyllingebryst, stegt', 150, 30, 0, 3), food('frida:6', 'Ris, kogt', 130, 2.5, 28, 0.3),
];
const draft = (id: string, date: string, time: string, type: Meal['type'], items: Item[]): MealDraft => ({
  id, date, time, type, source: 'search', title: titleFor(items), confidence: 'high', recipeId: null, totalG: gramsOf(items), items, portions: [{ person: 'jonas', portionG: gramsOf(items) }],
});
const meal = (m: MealDraft): Meal => ({ ...m, portions: [{ person: 'jonas', portionG: m.totalG, ...sumItems(m.items) }] });

/** Sundhed › Mad with made-up foods; what is logged lasts until a refresh. */
function MadDemo() {
  const [meals, setMeals] = useState<Meal[]>([
    meal(draft('1', '2026-12-23', '12:10', 'lunch', [{ ...FOODS[2], g: 120 }, { ...FOODS[3], g: 110 }])),
    meal(draft('2', TODAY, '07:40', 'breakfast', [{ ...FOODS[0], g: 250 }, { ...FOODS[1], g: 80 }])),
  ]);
  const [favorites, setFavorites] = useState<Favorite[]>([{ id: 'f', name: 'Kylling og ris', items: [{ ...FOODS[4], g: 180 }, { ...FOODS[5], g: 200 }] }]);
  const actions = useMemo<LogActions>(() => ({
    foods: loadFoods,
    lookUp: lookUpBarcode,
    save: async (m) => { setMeals((all) => [...all.filter((x) => x.id !== m.id), meal(m)].sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))); return true; },
    addFavorite: async (name, items) => { setFavorites((all) => [...all, { id: name, name, items }]); return true; },
    removeFavorite: async (f) => { setFavorites((all) => all.filter((x) => x.id !== f.id)); return true; },
    remove: (m) => setMeals((all) => all.filter((x) => x.id !== m.id)),
  }), []);
  const { profile, goal } = readForm({ ...emptyForm, birthYear: '1990', height: '170', weight: '75', target: '70' }, null, TODAY);
  return (
    <main className="mx-auto flex w-full max-w-sp-column flex-col gap-sp-gap px-sp-page-x pt-sp-top-safe pb-sp-bar-clear">
      <h1 className="sp-title-page">Sundhed</h1>
      <SegmentedControl aria-label="Visning" options={['Overblik', 'Mad', 'Vaner', 'Mål'].map((l) => ({ value: l, label: l }))} value="Mad" />
      <MadDay today={TODAY} person="jonas" plan={{ profile, goal, saved: true }} weights={[]} meals={meals} favorites={favorites} active={{}} actions={actions} />
    </main>
  );
}

/**
 * Sundhed › Overblik with made-up numbers, only in `astro dev`. `?kilde=oura` shows the Oura shape, `?dage=3` a person who has
 * just connected, `?dagur` a watch worn only by day until last night, `?begge` the two side by side, `?maal` the cards of Mål, `?mad` Mad, `?andre` the other person's page with only the base metrics shared.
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
  if (q.has('mad')) return <MadDemo />;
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
