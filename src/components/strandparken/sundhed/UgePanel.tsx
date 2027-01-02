import { useEffect, useMemo, useState } from 'react';
import { targetsFor } from '../lib/budget/model';
import { useCalendar } from '../lib/calendar/use-calendar';
import type { CalEvent } from '../lib/calendar/model';
import { coach, type Facts } from '../lib/coach/model';
import { dayTotals, portionOf, weekFor, type Food, type Meal } from '../lib/food/model';
import { dayLeft, foodMap, isShared, linesFor, perPerson, suggestPortions } from '../lib/food/recipe';
import type { Habit } from '../lib/habits/model';
import { dayCounts } from '../lib/habits/model';
import type { useHabits } from '../lib/habits/use-habits';
import { useIdeas } from '../lib/ideas/use-ideas';
import { addDays, mondayOf, todayIso, weekDays, type IsoDate } from '../lib/madplan/dates';
import { defaultServings, dishOf, entryOn } from '../lib/madplan/model';
import { usePlan } from '../lib/madplan/use-plan';
import { justBack, pauseOn } from '../lib/pause/model';
import { keyFromPerson, people, type Person } from '../lib/people';
import type { Recipe } from '../lib/recipes/model';
import { useRecipes } from '../lib/recipes/use-recipes';
import { habitPercent, suggestReservations, timeline, weightChange } from '../lib/uge/model';
import { DAYS_BACK, useUge, weekData, type Uge } from '../lib/uge/use-uge';
import { SegmentedControl } from '../ui/segmented-control';
import { goalsIn, toConfirm, trainingDay, trainingWeek, type Watch } from '../lib/training/model';
import { DagView, type DayHabit } from './DagView';
import { DinnerSheet, type Dinner } from './DinnerSheet';
import { LogSheet } from './LogSheet';
import { UgeView } from './UgeView';

const clock = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Copenhagen', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());

type Props = {
  householdId: string | null; me: Person; person: Person; onPerson: (p: Person) => void;
  /** The day to show in detail; null shows the week. */
  day: IsoDate | null;
  habits: ReturnType<typeof useHabits>;
};

/** Sundhed › Ugen and a day's details (ADR-13), for either person. */
export function UgePanel({ householdId, me, person, onPerson, day, habits }: Props) {
  const today = todayIso();
  const uge = useUge(householdId, person, me, today);
  const calendar = useCalendar(householdId);
  const { state: plan } = usePlan(householdId, mondayOf(today), addDays(mondayOf(today), 6));
  const { state: recipes } = useRecipes();
  const { ideas } = useIdeas();
  const list = useMemo(() => (recipes.status === 'ready' ? recipes.recipes.filter((r) => !r.archived_at) : []), [recipes]);
  const dinners = useMemo<Planned>(() => {
    if (plan.status !== 'ready') return {};
    const all = recipes.status === 'ready' ? recipes.recipes : [];
    return Object.fromEntries(plan.entries.map((e) => {
      const { title, recipe } = dishOf(entryOn(plan.entries, e.date)!, all, ideas);
      return [e.date, { title, recipe, servings: e.servings }];
    }));
  }, [plan, recipes, ideas]);

  if (!householdId) return <p className="sp-body text-sp-muted">Log ind for at se din uge.</p>;
  return (
    <div className="flex flex-col gap-sp-gap">
      <SegmentedControl aria-label="Person" options={(['camilla', 'jonas'] as const).map((p) => ({ value: p, label: people[p].name }))} value={person} onValueChange={(v) => onPerson(v === 'camilla' ? 'camilla' : 'jonas')} />
      <UgeContent key={person} today={today} me={me} person={person} day={day} uge={uge} habits={habits} events={calendar.state.status === 'ready' ? calendar.state.result.events : []} dinners={dinners} recipes={list} />
    </div>
  );
}

/** Madplan's dinners by date. */
type Planned = Readonly<Record<IsoDate, { title: string; recipe: Recipe | null; servings: number | null } | undefined>>;

type ContentProps = {
  today: IsoDate; me: Person; person: Person; day: IsoDate | null; uge: Uge;
  habits: Pick<ReturnType<typeof useHabits>, 'state' | 'setDone'>; events: readonly CalEvent[]; dinners: Planned; recipes: readonly Recipe[];
  /** The time of day, for the demo. */
  time?: string;
};

/** The panel without loading, so the demo can show it with made-up numbers. */
export function UgeContent({ today, me, person, day, uge: { status, data, health, hiddenActive, actions }, habits, events, dinners, recipes, time }: ContentProps) {
  const isOwner = person === me;
  const [monday, setMonday] = useState(mondayOf(today));
  const [sheet, setSheet] = useState<{ date: IsoDate; meal: Meal | null; now: string } | null>(null);
  const [dinner, setDinner] = useState<Dinner | null>(null);
  const now = time ?? clock();
  // The food table is only fetched when the coach has a portion to work out.
  const needsFoods = isOwner && status === 'ready' && now >= '16:00' && Boolean(dinners[today]?.recipe);
  const [foods, setFoods] = useState<Food[]>([]);
  useEffect(() => {
    if (!needsFoods) return;
    let gone = false;
    actions.foods().then((f) => { if (!gone) setFoods(f); }).catch(() => { /* the coach then says nothing about the portion */ });
    return () => { gone = true; };
  }, [needsFoods, actions]);

  if (status === 'error') return <p role="alert" className="sp-body text-sp-danger">Ugen kunne ikke hentes. Genindlæs siden og prøv igen.</p>;
  if (status === 'loading') return <div aria-busy="true" aria-label="Henter ugen" className="h-60 rounded-sp-card bg-sp-surface" />;
  if (!isOwner && !data.shares) {
    const name = people[person].name;
    return <p className="sp-body text-sp-muted">{name} deler ikke sin mad, vægt og sit mål med dig endnu. {name} kan slå det til i Sundhed på sin egen telefon.</p>;
  }

  const firstDate = addDays(today, -DAYS_BACK + 1);
  const firstMonday = addDays(mondayOf(addDays(firstDate, 6)), 0); // the first week that is loaded from its Monday
  const week = weekData(data, health, person, today);
  const log = (date: IsoDate) => setSheet({ date, meal: null, now: clock() });
  const cook = (recipe: Recipe, date: IsoDate, type: Meal['type'], time: string) =>
    setDinner({ date, type, time, recipe, servings: (dinners[date]?.recipe?.id === recipe.id ? dinners[date]?.servings : null) ?? defaultServings, meal: null });
  const openMeal = (date: IsoDate, meal: Meal) => (isShared(meal) ? setDinner({ date, type: meal.type, time: meal.time, meal }) : setSheet({ date, meal, now: meal.time }));
  const titles = Object.fromEntries(Object.entries(dinners).map(([d, p]) => [d, p?.title]));
  const planned = (date: IsoDate) => dinners[date]?.recipe ?? null;
  // The events are the signed-in person's own calendars, so they say nothing about the other's training.
  const booked = isOwner ? events : [];
  const watch: Watch = Object.fromEntries(health.flatMap((h) => { const w = h.detail?.training?.workouts; return w ? [[h.date, w]] : []; }));
  const goals = data.plan?.saved ? data.plan.goal.training : { strength: 0, cardio: 0, mobility: 0 };
  const hidesTraining = !isOwner && hiddenActive;
  const key = keyFromPerson(person);
  const all = habits.state.status === 'ready' ? habits.state : { habits: [] as Habit[], completions: [] };

  const pause = pauseOn(data.pauses, today);
  const trainingFrom = (from: IsoDate, until: IsoDate) => trainingWeek(from, until, goalsIn(goals, pause && from === mondayOf(today) ? 0 : weekDays(from).filter((d) => !pauseOn(data.pauses, d)).length), booked, data.titles, watch, data.manual);

  const facts = (): Facts => {
    const ordinary = week && targetsFor(week.profile, week.goal, week.weightKg, today).day;
    const day = week && dayLeft(week, today, today);
    const tomorrow = addDays(today, 1);
    const mine = all.habits.filter((h) => h.owner === key || h.owner === 'both');
    const has = (type: Meal['type']) => data.meals.some((m) => m.date === today && m.type === type && portionOf(m, person));
    const seen = health.find((d) => d.date === today);
    const recovery = seen?.detail?.recovery;
    const last = addDays(mondayOf(today), -7);
    const sunday = addDays(last, 6);
    const before = week && weekFor(week, last, sunday);
    const tonight = dinners[today];
    const servings = tonight?.servings ?? defaultServings;
    const dish = tonight?.recipe && foods.length > 0 ? perPerson(linesFor(tonight.recipe, servings, foodMap(foods)), servings) : null;
    // One portion as 100 "grams", so the same rule as the dinner sheet's gives the number of portions.
    const share = dish && day && dish.missing.length === 0 && dish.nutrition.kcal > 0 ? suggestPortions(servings * 100, servings * dish.nutrition.kcal, [{ person, day }], servings)[person] / 100 : null;
    return {
      today, now, pause: pause ? 'on' : justBack(data.pauses, today) ? 'back' : null, daysOff: weekDays(mondayOf(today)).filter((d) => pauseOn(data.pauses, d)),
      budget: week && day && ordinary !== null ? { day: day.budget, left: day.left, normal: ordinary, tomorrow: pauseOn(data.pauses, tomorrow) ? null : mondayOf(tomorrow) === tomorrow ? ordinary : weekFor(week, tomorrow).days.find((d) => d.date === tomorrow)!.budget } : null,
      adjusted: week?.goal.adjustedOn === today && week.goal.adjustStep ? { step: week.goal.adjustStep } : null,
      lastWeek: before && last >= firstMonday && !before.days.some((d) => d.paused) ? {
        eaten: before.days.reduce((s, d) => s + (d.eaten ?? 0), 0), total: before.total, logged: before.days.filter((d) => d.eaten !== null).length,
        habits: key && habitPercent(all.habits, all.completions, key, last, sunday), training: trainingFrom(last, sunday).items,
      } : null,
      rested: recovery?.readiness !== undefined ? { name: 'readiness', value: recovery.readiness } : recovery?.battery_wake !== undefined ? { name: 'Body Battery', value: recovery.battery_wake } : null,
      training: trainingDay(today, booked, data.titles, watch, data.manual).planned, week: trainingFrom(mondayOf(today), today), events: booked,
      steps: seen?.steps ?? null, stepGoal: mine.find((h) => h.rule?.metric === 'steps')?.rule?.threshold ?? null,
      habits: mine.filter((h) => h.tracking === 'manual' && (dayCounts([h], all.completions, today, today)?.total ?? 0) > 0 && !all.completions.some((c) => c.habitId === h.id && c.date === today)).map((h) => h.title),
      logged: { breakfast: has('breakfast'), lunch: has('lunch'), dinner: has('dinner') },
      dinner: tonight ? { title: tonight.title, recipe: tonight.recipe !== null, portions: share, kcal: share && dish ? share * dish.nutrition.kcal : 0 } : null,
    };
  };
  // It speaks to the person themselves, so the other's page has none.
  const known = isOwner ? facts() : null;
  const message = known && coach(known);
  const said = () => {
    if (!known) return [];
    const first = now >= '05:00' ? coach({ ...known, now: '07:00' }) : null;
    const fromMorning = first && ['welcome', 'adjusted', 'monday', 'morning'].includes(first.key) ? first : null;
    return [...(fromMorning ? [{ time: '07:00', text: fromMorning.text }] : []), ...(message && message.key !== fromMorning?.key && message.key !== 'morning' ? [{ time: now, text: message.text }] : [])];
  };

  const dayView = (date: IsoDate) => {
    // A day gone by is seen from that day, a coming day from today.
    const off = pauseOn(data.pauses, date);
    const budget = week && !off ? weekFor(week, date, date < today ? date : today).days.find((d) => d.date === date)!.budget : null;
    const own = all.habits.filter((h) => (h.owner === key || h.owner === 'both') && (dayCounts([h], all.completions, date, today)?.total ?? 0) > 0);
    const chips = own.map((h): DayHabit => {
      const done = all.completions.some((c) => c.habitId === h.id && c.date === date);
      return { id: h.id, title: h.title, done, onToggle: isOwner && h.tracking === 'manual' ? () => void habits.setDone(h, !done, date) : null };
    });
    const seen = health.find((d) => d.date === date) ?? null;
    const training = trainingDay(date, booked, data.titles, watch, data.manual);
    return (
      <DagView
        date={date} today={today} firstDate={firstDate} person={person} isOwner={isOwner} eaten={dayTotals(data.meals, person, date)}
        budget={budget} pause={off} protein={week && !off ? targetsFor(week.profile, week.goal, week.weightKg, today).macros.protein : null} active={week?.active[date] ?? seen?.detail?.training?.active_kcal ?? null}
        entries={timeline({ date, today, meals: data.meals, person, health: seen, dinner: titles[date] ?? null, training: training.planned, coach: date === today ? said() : [] })} habits={chips}
        reservation={data.reservations.find((r) => r.date === date) ?? null} onReserve={actions.reserve} onLog={() => log(date)} onMeal={(meal) => openMeal(date, meal)}
        training={date > today || hidesTraining ? null : training} onTrain={isOwner ? (type, on) => void actions.train({ date, type }, on) : null}
        onDinner={isOwner && date === today && planned(date) ? () => cook(planned(date)!, date, 'dinner', clock()) : null}
      />
    );
  };

  // An old or mistyped address outside what is loaded shows the week instead.
  const shown = day && day >= firstDate && day <= addDays(mondayOf(today), 6) ? day : null;
  const until = monday === mondayOf(today) ? today : addDays(monday, 6);
  return (
    <>
      {shown ? dayView(shown) : (
        <UgeView
          today={today} person={person} isOwner={isOwner} monday={monday} onMonday={setMonday} firstMonday={firstMonday}
          week={week && weekFor(week, monday, today)} habits={key && habitPercent(all.habits, all.completions, key, monday, until, data.pauses)} weight={weightChange(data.weights, until)}
          reservations={data.reservations} suggestions={isOwner && week ? suggestReservations(events, titles, data.reservations, today).filter((r) => !pauseOn(data.pauses, r.date)) : []}
          onReserve={(r) => void actions.reserve(r)} onLog={() => log(today)} askToShare={isOwner && data.shares === null} onShare={(on) => void actions.share(on)}
          coach={message} training={trainingFrom(monday, today)} pause={pause} ask={pause ? null : toConfirm(booked, data.titles, today)} onAnswer={(title, type) => void actions.nameTraining(title, type)}
          hiddenActive={!isOwner && hiddenActive}
        />
      )}
      {isOwner && <DinnerSheet dinner={dinner} today={today} me={me} week={week} actions={actions} onClose={() => setDinner(null)} />}
      {isOwner && (
        <LogSheet open={sheet !== null} date={sheet?.date ?? today} now={sheet?.now ?? '12:00'} meal={sheet?.meal ?? null} person={person} meals={data.meals} favorites={data.favorites} actions={actions} onClose={() => setSheet(null)}
          recipes={sheet && planned(sheet.date) ? [planned(sheet.date)!, ...recipes.filter((r) => r.id !== planned(sheet.date)!.id)] : recipes} onRecipe={(r, type, time) => { setSheet(null); cook(r, sheet!.date, type, time); }} />
      )}
    </>
  );
}
