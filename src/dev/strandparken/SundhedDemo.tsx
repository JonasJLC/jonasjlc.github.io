import { useMemo, useState } from 'react';
import { emptyForm, isFilled, readForm, type PlanForm } from '../../components/strandparken/lib/budget/form';
import { targetsFor, validate } from '../../components/strandparken/lib/budget/model';
import type { Completion, Habit } from '../../components/strandparken/lib/habits/model';
import type { DayView } from '../../components/strandparken/lib/health/model';
import { gramsOf, sumItems, titleFor, type Food, type Item, type Meal } from '../../components/strandparken/lib/food/model';
import { loadFoods, lookUpBarcode, type MealDraft } from '../../components/strandparken/lib/food/repo';
import type { Recipe } from '../../components/strandparken/lib/recipes/model';
import { GoToList } from '../../components/strandparken/recipes/GoToPanel';
import { RecipeNutrition } from '../../components/strandparken/recipes/RecipeNutrition';
import { titleKey } from '../../components/strandparken/lib/training/model';
import { BudgetCard } from '../../components/strandparken/sundhed/BudgetCard';
import { GoalForm } from '../../components/strandparken/sundhed/GoalForm';
import { UgeContent } from '../../components/strandparken/sundhed/UgePanel';
import { PauseCard } from '../../components/strandparken/sundhed/PauseCard';
import type { Pause } from '../../components/strandparken/lib/pause/model';
import { FremskridtView } from '../../components/strandparken/sundhed/FremskridtView';
import { weekResults, weightSeries } from '../../components/strandparken/lib/fremskridt/model';
import { WeightCard } from '../../components/strandparken/sundhed/WeightCard';
import type { Uge, UgeActions, UgeData } from '../../components/strandparken/lib/uge/use-uge';
import { isFremskridt, isUge, sundhedDay } from '../../components/strandparken/lib/routes';
import { addDays } from '../../components/strandparken/lib/madplan/dates';
import { useRoute } from '../../components/strandparken/lib/use-route';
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
  const [pauses, setPauses] = useState<Pause[]>([]);
  const check = validate(profile, goal, TODAY);
  return (
    <main className="mx-auto flex w-full max-w-sp-column flex-col gap-sp-gap px-sp-page-x pt-sp-top-safe pb-sp-bar-clear">
      <h1 className="sp-title-page">Sundhed</h1>
      {check.ok && <BudgetCard targets={targetsFor(profile, goal, goal.startKg, TODAY)} />}
      <WeightCard weights={[{ date: '2026-12-22', kg: 75.2 }, { date: TODAY, kg: 74.8 }]} current={75} today={TODAY} busy={false} onSave={async () => true} />
      <GoalForm form={form} onChange={setForm} askWeight error={!check.ok && isFilled(form) ? check.error : null} canSave={check.ok} saving={false} onSave={() => undefined} />
      <PauseCard pauses={pauses} today={TODAY} onSave={async (p) => { setPauses((all) => [...all.filter((x) => x.id !== p.id), p]); return true; }} onDelete={async (p) => { setPauses((all) => all.filter((x) => x.id !== p.id)); return true; }} />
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
const meal = (m: MealDraft): Meal => {
  const n = sumItems(m.items);
  return { ...m, portions: m.portions.map((p) => { const k = p.portionG / m.totalG; return { ...p, kcal: n.kcal * k, protein: n.protein * k, carbs: n.carbs * k, fat: n.fat * k }; }) };
};

const line = (position: number, amount: number | null, unit: string | null, name: string) =>
  ({ id: `i${position}`, position, amount, unit, name, note: null, scales: true, food_ref: null, food_g: null }) as unknown as Recipe['ingredients'][number];
const RECIPE = {
  id: 'r', title: 'Spaghetti bolognese', base_servings: 4, archived_at: null,
  ingredients: [
    line(0, 500, 'g', 'hakket oksekød'), line(1, 2, null, 'løg'), line(2, 3, 'fed', 'hvidløg'), line(3, 2, null, 'gulerødder'), line(4, 2, 'dåser', 'hakkede tomater'), line(5, 2, 'spsk', 'olivenolie'),
    line(6, 400, 'g', 'spaghetti'), line(7, 100, 'g', 'parmesan'), line(8, 200, 'g', 'brød'), line(9, 1, null, 'hemmelig sauce'), line(10, null, null, 'salt og friskkværnet peber'),
  ],
} as unknown as Recipe;

const event = (date: string, title: string) => ({ sourceId: 's', title, start: date, end: addDays(date, 1), allDay: true, color: 'cal-4', shared: false, mine: true, stale: false });
const demoHabit = (id: string, title: string, tracking: Habit['tracking']): Habit => ({
  id, title, tracking, owner: 'b', frequency: { kind: 'daily' }, rule: tracking === 'automatic' ? { metric: 'steps', op: '>=', threshold: 10_000 } : null, color: 'sage', icon: null, reminderTime: null, archivedAt: null, createdAt: '2026-12-01T08:00:00Z',
});

/** Sundhed › Ugen and a day, with made-up numbers; what is logged lasts until a refresh. `?uge&andre` is the other person's. */
function UgeDemo({ others }: { others: boolean }) {
  const { path } = useRoute();
  const { profile, goal } = readForm({ ...emptyForm, birthYear: '1990', height: '170', weight: '75', target: '70' }, null, TODAY);
  const big = (d: string, g: number) => meal(draft(d, d, '18:40', 'dinner', [{ ...FOODS[4], g }, { ...FOODS[5], g }]));
  const q = new URLSearchParams(window.location.search);
  const [data, setData] = useState<UgeData>({
    plan: { profile, goal, saved: true }, shares: others ? true : null,
    weights: [{ date: '2026-12-15', kg: 75.4 }, { date: '2026-12-22', kg: 75 }, { date: TODAY, kg: 74.9 }],
    meals: [big('2026-12-21', 560), big('2026-12-22', 690), meal(draft('1', '2026-12-23', '12:10', 'lunch', [{ ...FOODS[2], g: 420 }, { ...FOODS[3], g: 510 }])),
      meal({ ...draft('2', TODAY, '07:45', 'breakfast', [{ ...FOODS[0], g: 250 }, { ...FOODS[1], g: 80 }]) }), meal({ ...draft('3', TODAY, '12:15', 'lunch', [{ ...FOODS[4], g: 180 }, { ...FOODS[5], g: 200 }]), confidence: 'medium' })],
    favorites: [{ id: 'f', name: 'Kylling og ris', items: [{ ...FOODS[4], g: 180 }, { ...FOODS[5], g: 200 }] }, { id: 'w', name: 'Skyr med bær', items: [{ ...FOODS[0], g: 250 }] }],
    reservations: [], manual: [], titles: {},
    // `&pause=2026-12-23,2026-12-27` holds a pause.
    pauses: (q.get('pause') ?? '').split(';').filter(Boolean).map((p, i) => ({ id: String(i), from: p.split(',')[0], to: p.split(',')[1], reason: 'holiday' as const })),
  });
  const [ticks, setTicks] = useState<Completion[]>(['2026-12-21', '2026-12-22', TODAY].map((date) => ({ habitId: 'k', date, completedBy: 'b', source: 'manual' })));
  const actions = useMemo<UgeActions>(() => {
    const change = (fn: (d: UgeData) => Partial<UgeData>) => { setData((d) => ({ ...d, ...fn(d) })); return Promise.resolve(true); };
    return {
      foods: loadFoods, lookUp: lookUpBarcode,
      readPhoto: () => Promise.resolve({ title: 'Kylling med ris og kimchi', ingredients: [{ name: 'kyllingebryst', grams: 150, cooked: true, sure: true }, { name: 'ris', grams: 180, cooked: true, sure: true }, { name: 'kimchi', grams: 40, cooked: false, sure: true }, { name: 'olivenolie', grams: 8, cooked: false, sure: false }] }),
      save: (m) => change((d) => ({ meals: [...d.meals.filter((x) => x.id !== m.id), meal(m)] })),
      addFavorite: (name, items) => change((d) => ({ favorites: [...d.favorites, { id: name, name, items }] })),
      removeFavorite: (f) => change((d) => ({ favorites: d.favorites.filter((x) => x.id !== f.id) })),
      remove: (m) => void change((d) => ({ meals: d.meals.filter((x) => x.id !== m.id) })),
      reserve: (r) => change((d) => ({ reservations: [...d.reservations.filter((x) => x.date !== r.date), r] })),
      train: (m, on) => change((d) => ({ manual: [...d.manual.filter((x) => x.date !== m.date || x.type !== m.type), ...(on ? [m] : [])] })),
      nameTraining: (title, type) => change((d) => ({ titles: { ...d.titles, [titleKey(title)]: type } })),
      partner: () => Promise.resolve({
        person: 'camilla', shares: !new URLSearchParams(window.location.search).has('alene'),
        week: { profile: { ...profile, sex: 'female', heightCm: 168 }, goal: { ...goal, startKg: 66, targetKg: 62 }, weightKg: 66, person: 'camilla', active: {}, reserved: {}, meals: [{ ...meal(draft('c', TODAY, '12:00', 'lunch', [{ ...FOODS[5], g: 700 }])), portions: [{ person: 'camilla', portionG: 700, kcal: 910, protein: 17, carbs: 196, fat: 2 }] }] },
      }),
      pots: () => Promise.resolve([{ id: 'p', name: 'Stor gryde', grams: 1220 }]),
      addPot: (pot) => Promise.resolve({ id: pot.name, ...pot }),
      removePot: () => Promise.resolve(true),
      share: (shares) => change(() => ({ shares })),
    };
  }, []);
  const uge: Uge = { status: 'ready', data, actions, hiddenActive: others, health: useMemo(() => healthFixture(TODAY, 30, 'oura').days, []) };
  const habits = {
    state: { status: 'ready' as const, habits: [demoHabit('k', 'Kreatin', 'manual'), demoHabit('v', 'Vitaminer', 'manual'), demoHabit('s', '10.000 skridt', 'automatic')], completions: ticks },
    setDone: async (h: Habit, done: boolean, date = TODAY) => { setTicks((t) => (done ? [...t, { habitId: h.id, date, completedBy: 'b', source: 'manual' }] : t.filter((c) => c.habitId !== h.id || c.date !== date))); return true; },
  };
  if (isFremskridt(path)) {
    const back = Array.from({ length: 60 }, (_, i) => addDays(TODAY, i - 60));
    const weights = back.filter((_, i) => i % 3 !== 1).map((date, i) => ({ date, kg: Math.round((77 - i * 0.05 + Math.sin(i * 2) * 0.5) * 10) / 10 }));
    const week = { profile, goal, weightKg: 75, meals: back.filter((_, i) => i % 9 !== 4).map((d, i) => big(d, 520 + (i % 5) * 25)), person: 'jonas' as const, active: {}, reserved: {}, pauses: data.pauses };
    const results = weekResults({
      week, goals: goal.training, watch: {}, manual: back.filter((_, i) => i % 3 === 0).map((date, i) => ({ date, type: i % 2 ? 'strength' as const : 'cardio' as const })), who: 'b', pauses: data.pauses,
      habits: [demoHabit('k', 'Kreatin', 'manual')], completions: back.filter((_, i) => i % 4 !== 0).map((date) => ({ habitId: 'k', date, completedBy: 'b', source: 'manual' })),
    }, weights, TODAY);
    return (
      <main className="mx-auto flex w-full max-w-sp-column flex-col gap-sp-gap px-sp-page-x pt-sp-top-safe pb-sp-bar-clear">
        <h1 className="sp-title-page">Sundhed</h1>
        <FremskridtView person="jonas" isOwner={!others} target={goal.targetKg} hidesTraining={others} weight={weightSeries(weights, back[0], TODAY)} weeks={results} />
      </main>
    );
  }
  return (
    <main className="mx-auto flex w-full max-w-sp-column flex-col gap-sp-gap px-sp-page-x pt-sp-top-safe pb-sp-bar-clear">
      <h1 className="sp-title-page">Sundhed</h1>
      <SegmentedControl aria-label="Visning" options={['Dagen', 'Overblik', 'Vaner', 'Mål'].map((l) => ({ value: l, label: l }))} value="Dagen" />
      <UgeContent today={TODAY} me={others ? 'camilla' : 'jonas'} person="jonas" day={isUge(path) ? null : sundhedDay(path) ?? TODAY} uge={uge} habits={habits} events={[event('2026-12-26', 'Julefrokost'), { ...event(TODAY, 'Spinning med Lars'), start: `${TODAY}T16:00:00.000Z`, end: `${TODAY}T17:00:00.000Z`, allDay: false }, { ...event('2026-12-27', 'Crossfit'), start: '2026-12-27T09:00:00.000Z', end: '2026-12-27T10:00:00.000Z', allDay: false }]} dinners={{ [TODAY]: { title: RECIPE.title, recipe: RECIPE, servings: 4 } }} recipes={[RECIPE]} time={q.get('kl') ?? undefined} />
      {q.has('goto') && <GoToList list={data.favorites} onLog={async () => true} onSave={(f) => actions.addFavorite(f.name, f.items)} onDelete={actions.removeFavorite} />}
      {q.has('opskrift') && <RecipeNutrition recipe={RECIPE} onLink={async () => true} onGoTo={async () => true} />}
    </main>
  );
}

/**
 * Sundhed › Overblik with made-up numbers, only in `astro dev`. `?kilde=oura` shows the Oura shape, `?dage=3` a person who has
 * just connected, `?dagur` a watch worn only by day until last night, `?begge` the two side by side, `?maal` the cards of Mål, `?uge` Ugen (`&alene` the other does not share, `&opskrift` a recipe's nutrition, `&goto` the go-to meals, `&kl=16:45` the time the coach goes by), `?andre` the other person's page with only the base metrics shared.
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
  if (q.has('uge')) return <UgeDemo others={others} />;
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
