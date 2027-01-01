import { useMemo, useState } from 'react';
import { targetsFor } from '../lib/budget/model';
import { useCalendar } from '../lib/calendar/use-calendar';
import type { CalEvent } from '../lib/calendar/model';
import { dayTotals, weekFor, type Meal } from '../lib/food/model';
import type { Habit } from '../lib/habits/model';
import { dayCounts } from '../lib/habits/model';
import type { useHabits } from '../lib/habits/use-habits';
import { useIdeas } from '../lib/ideas/use-ideas';
import { addDays, mondayOf, todayIso, type IsoDate } from '../lib/madplan/dates';
import { dishOf, entryOn } from '../lib/madplan/model';
import { usePlan } from '../lib/madplan/use-plan';
import { keyFromPerson, people, type Person } from '../lib/people';
import { useRecipes } from '../lib/recipes/use-recipes';
import { habitPercent, suggestReservations, timeline, weightChange } from '../lib/uge/model';
import { DAYS_BACK, useUge, weekData, type Uge } from '../lib/uge/use-uge';
import { SegmentedControl } from '../ui/segmented-control';
import { DagView, type DayHabit } from './DagView';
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
  const dinners = useMemo(() => {
    if (plan.status !== 'ready') return {};
    return Object.fromEntries(plan.entries.map((e) => [e.date, dishOf(entryOn(plan.entries, e.date)!, recipes.status === 'ready' ? recipes.recipes : [], ideas).title]));
  }, [plan, recipes, ideas]);

  if (!householdId) return <p className="sp-body text-sp-muted">Log ind for at se din uge.</p>;
  return (
    <div className="flex flex-col gap-sp-gap">
      <SegmentedControl aria-label="Person" options={(['camilla', 'jonas'] as const).map((p) => ({ value: p, label: people[p].name }))} value={person} onValueChange={(v) => onPerson(v === 'camilla' ? 'camilla' : 'jonas')} />
      <UgeContent key={person} today={today} me={me} person={person} day={day} uge={uge} habits={habits} events={calendar.state.status === 'ready' ? calendar.state.result.events : []} dinners={dinners} />
    </div>
  );
}

type ContentProps = {
  today: IsoDate; me: Person; person: Person; day: IsoDate | null; uge: Uge;
  habits: Pick<ReturnType<typeof useHabits>, 'state' | 'setDone'>; events: readonly CalEvent[]; dinners: Readonly<Record<IsoDate, string | undefined>>;
};

/** The panel without loading, so the demo can show it with made-up numbers. */
export function UgeContent({ today, me, person, day, uge: { status, data, health, hiddenActive, actions }, habits, events, dinners }: ContentProps) {
  const isOwner = person === me;
  const [monday, setMonday] = useState(mondayOf(today));
  const [sheet, setSheet] = useState<{ date: IsoDate; meal: Meal | null; now: string } | null>(null);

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
  const key = keyFromPerson(person);
  const all = habits.state.status === 'ready' ? habits.state : { habits: [] as Habit[], completions: [] };

  const dayView = (date: IsoDate) => {
    // A day gone by is seen from that day, a coming day from today.
    const budget = week && weekFor(week, date, date < today ? date : today).days.find((d) => d.date === date)!.budget;
    const own = all.habits.filter((h) => (h.owner === key || h.owner === 'both') && (dayCounts([h], all.completions, date, today)?.total ?? 0) > 0);
    const chips = own.map((h): DayHabit => {
      const done = all.completions.some((c) => c.habitId === h.id && c.date === date);
      return { id: h.id, title: h.title, done, onToggle: isOwner && h.tracking === 'manual' ? () => void habits.setDone(h, !done, date) : null };
    });
    const seen = health.find((d) => d.date === date) ?? null;
    return (
      <DagView
        date={date} today={today} firstDate={firstDate} person={person} isOwner={isOwner} eaten={dayTotals(data.meals, person, date)}
        budget={budget} protein={week && targetsFor(week.profile, week.goal, week.weightKg, today).macros.protein} active={week?.active[date] ?? seen?.detail?.training?.active_kcal ?? null}
        entries={timeline({ date, today, meals: data.meals, person, health: seen, dinner: dinners[date] ?? null })} habits={chips}
        reservation={data.reservations.find((r) => r.date === date) ?? null} onReserve={actions.reserve} onLog={() => log(date)} onMeal={(meal) => setSheet({ date, meal, now: meal.time })}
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
          week={week && weekFor(week, monday, today)} habits={key && habitPercent(all.habits, all.completions, key, monday, until)} weight={weightChange(data.weights, until)}
          reservations={data.reservations} suggestions={isOwner && week ? suggestReservations(events, dinners, data.reservations, today) : []}
          onReserve={(r) => void actions.reserve(r)} onLog={() => log(today)} askToShare={isOwner && data.shares === null} onShare={(on) => void actions.share(on)} hiddenActive={!isOwner && hiddenActive}
        />
      )}
      {isOwner && (
        <LogSheet open={sheet !== null} date={sheet?.date ?? today} now={sheet?.now ?? '12:00'} meal={sheet?.meal ?? null} person={person} meals={data.meals} favorites={data.favorites} actions={actions} onClose={() => setSheet(null)} />
      )}
    </>
  );
}
