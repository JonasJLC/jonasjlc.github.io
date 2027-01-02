import { weekResults, WEEKS, weightSeries } from '../lib/fremskridt/model';
import { useProgress } from '../lib/fremskridt/use-progress';
import type { useHabits } from '../lib/habits/use-habits';
import { addDays, mondayOf, todayIso } from '../lib/madplan/dates';
import { keyFromPerson, people, type Person } from '../lib/people';
import { SegmentedControl } from '../ui/segmented-control';
import { FremskridtView } from './FremskridtView';

/** Loads Fremskridt for either person. */
export function FremskridtPanel({ householdId, me, person, onPerson, habits }: { householdId: string | null; me: Person; person: Person; onPerson: (p: Person) => void; habits: ReturnType<typeof useHabits> }) {
  const today = todayIso();
  const state = useProgress(householdId, person, today);
  if (!householdId) return <p className="sp-body text-sp-muted">Log ind for at se dine fremskridt.</p>;
  const name = people[person].name;
  const list = habits.state.status === 'ready' ? habits.state : { habits: [], completions: [] };
  return (
    <div className="flex flex-col gap-sp-gap">
      <SegmentedControl aria-label="Person" options={(['camilla', 'jonas'] as const).map((p) => ({ value: p, label: people[p].name }))} value={person} onValueChange={(v) => onPerson(v === 'camilla' ? 'camilla' : 'jonas')} />
      {state.status === 'error' ? <p role="alert" className="sp-body text-sp-danger">Fremskridt kunne ikke hentes. Genindlæs siden og prøv igen.</p>
        : state.status === 'loading' ? <div aria-busy="true" aria-label="Henter fremskridt" className="h-60 rounded-sp-card bg-sp-surface" />
        : person !== me && !state.data.shares ? <p className="sp-body text-sp-muted">{name} deler ikke sin mad, vægt og sit mål med dig endnu. {name} kan slå det til i Sundhed på sin egen telefon.</p>
        : (
          <FremskridtView
            person={person} isOwner={person === me} target={state.data.target} hidesTraining={person !== me && state.data.hidesTraining}
            weight={weightSeries(state.data.weights, addDays(mondayOf(today), -7 * WEEKS), today)}
            weeks={weekResults({ ...state.data, habits: list.habits, completions: list.completions, who: keyFromPerson(person) }, state.data.weights, today)}
          />
        )}
    </div>
  );
}
