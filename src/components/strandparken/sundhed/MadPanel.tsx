import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { currentWeight, targetsFor, validate, type Weight } from '../lib/budget/model';
import { loadPlan, loadWeights, type Plan } from '../lib/budget/repo';
import { confidenceLabels, dayTotals, mealLabel, portionOf, weekFor, type ActiveKcal, type Favorite, type Meal } from '../lib/food/model';
import { deleteFavorite, deleteMeal, loadFavorites, loadFoods, loadMeals, lookUpBarcode, saveFavorite, saveMeal } from '../lib/food/repo';
import { addDays, longDate, todayIso, type IsoDate } from '../lib/madplan/dates';
import type { Person } from '../lib/people';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardRow } from '../ui/card';
import { Icon } from '../ui/icon';
import { notify } from '../ui/toast';
import { LogSheet, type LogActions } from './LogSheet';

/** Meals this far back are loaded: enough for "recently used" and for going back and filling in a forgotten day. */
const DAYS_BACK = 30;
const FAILED = 'Det lykkedes ikke. Prøv igen.';
const clock = () => new Intl.DateTimeFormat('da-DK', { timeZone: 'Europe/Copenhagen', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date()).replace('.', ':');

/** Sundhed "Mad" (ADR-12): what is left of the day, the day's meals, and the sheet that logs them. */
export function MadPanel({ householdId, person, active }: { householdId: string | null; person: Person; active: ActiveKcal }) {
  const today = todayIso();
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [weights, setWeights] = useState<Weight[]>([]);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [favorites, setFavorites] = useState<Favorite[]>([]);

  const reloadMeals = useCallback(async () => setMeals(await loadMeals(addDays(today, -DAYS_BACK), today)), [today]);

  useEffect(() => {
    if (!householdId) return;
    let gone = false;
    setStatus('loading');
    Promise.all([loadPlan(person, today), loadWeights(person, today), loadMeals(addDays(today, -DAYS_BACK), today), loadFavorites(person)]).then(([p, w, m, f]) => {
      if (gone) return;
      setPlan(p);
      setWeights(w);
      setMeals(m);
      setFavorites(f);
      setStatus('ready');
    }).catch(() => { if (!gone) setStatus('error'); });
    return () => { gone = true; };
  }, [householdId, person, today]);

  const actions = useMemo<LogActions>(() => {
    const attempt = async (work: () => Promise<void>, done?: string) => {
      try {
        await work();
        if (done) notify(done);
        return true;
      } catch {
        notify(FAILED);
        return false;
      }
    };
    return {
      foods: loadFoods,
      lookUp: lookUpBarcode,
      save: async (meal) => {
        if (!(await attempt(() => saveMeal(meal), 'Måltidet er gemt.'))) return false;
        // It is saved even if the list cannot be read again, so the sheet must not offer to save it once more.
        await attempt(reloadMeals);
        return true;
      },
      addFavorite: (name, items) => attempt(async () => {
        const f = await saveFavorite(householdId!, person, name, items);
        setFavorites((all) => [...all, f].sort((a, b) => a.name.localeCompare(b.name, 'da')));
      }, 'Gemt som favorit.'),
      removeFavorite: (f) => attempt(async () => {
        await deleteFavorite(f.id);
        setFavorites((all) => all.filter((x) => x.id !== f.id));
      }, 'Favoritten er slettet.'),
      remove: (meal) => void attempt(async () => {
        await deleteMeal(meal.id);
        setMeals((all) => all.filter((m) => m.id !== meal.id));
        notify('Måltidet er slettet.', { onUndo: () => void attempt(async () => { await saveMeal(meal); await reloadMeals(); }) });
      }),
    };
  }, [householdId, person, reloadMeals]);

  if (!householdId) return <p className="sp-body text-sp-muted">Log ind for at logge mad.</p>;
  if (status === 'error') return <p role="alert" className="sp-body text-sp-danger">Kunne ikke hente din mad. Genindlæs siden og prøv igen.</p>;
  if (status === 'loading') return <div aria-busy="true" aria-label="Henter mad" className="h-60 rounded-sp-card bg-sp-surface" />;
  return <MadDay today={today} person={person} plan={plan} weights={weights} meals={meals} favorites={favorites} active={active} actions={actions} />;
}

const whole = (n: number) => Math.round(n).toLocaleString('da-DK');

type DayProps = {
  today: IsoDate; person: Person; plan: Plan | null; weights: readonly Weight[]; meals: readonly Meal[]; favorites: readonly Favorite[];
  active: ActiveKcal; actions: LogActions;
};

/** The panel without loading, so the demo can show it with made-up meals. */
export function MadDay({ today, person, plan, weights, meals, favorites, active, actions }: DayProps) {
  const [date, setDate] = useState(today);
  const [sheet, setSheet] = useState<{ meal: Meal | null; now: string } | null>(null);
  const mine = meals.filter((m) => m.date === date && portionOf(m, person));
  const eaten = dayTotals(meals, person, date);

  // The budget needs a saved goal; without one the meals can still be logged.
  const usable = plan?.saved && validate(plan.profile, plan.goal, today).ok ? plan : null;
  const weightKg = usable ? currentWeight(weights, usable.goal, date) : 0;
  const week = usable && weekFor(usable.profile, usable.goal, weightKg, meals, person, active, date);
  const protein = usable && targetsFor(usable.profile, usable.goal, weightKg, date).macros.protein;
  const left = week?.leftToday ?? null;

  return (
    <div className="flex flex-col gap-sp-gap">
      <div className="flex items-center justify-between gap-2">
        <Button variant="icon" aria-label="Dagen før" disabled={date <= addDays(today, -DAYS_BACK + 1)} onClick={() => setDate(addDays(date, -1))}><Icon icon={ChevronLeft} /></Button>
        <h2 className="sp-title-group" aria-live="polite">{date === today ? 'I dag' : date === addDays(today, -1) ? 'I går' : longDate(date)}</h2>
        <Button variant="icon" aria-label="Dagen efter" disabled={date >= today} onClick={() => setDate(addDays(date, 1))}><Icon icon={ChevronRight} /></Button>
      </div>

      <Card className="flex flex-col gap-1" aria-live="polite">
        {left === null ? (
          <>
            <p className="sp-title-page">{whole(eaten?.kcal ?? 0)} kcal</p>
            <p className="sp-body">{whole(eaten?.protein ?? 0)} g protein</p>
            <p className="sp-caption text-sp-muted"><a className="underline" href="#sundhed/maal">Sæt et mål</a> for at se, hvad der er tilbage.</p>
          </>
        ) : (
          <>
            <p className="sp-title-page">{whole(Math.abs(left))} kcal {left < 0 ? 'over' : 'tilbage'}</p>
            <p className="sp-body">Protein {whole(eaten?.protein ?? 0)} af {protein} g</p>
            <p className="sp-caption text-sp-muted">Spist {whole(eaten?.kcal ?? 0)} af {whole(left + (eaten?.kcal ?? 0))} kcal. Ugen har {whole(week!.left)} kcal tilbage.</p>
          </>
        )}
      </Card>

      <Button onClick={() => setSheet({ meal: null, now: clock() })}><Icon icon={Plus} />Log måltid</Button>

      {mine.length === 0 ? (
        <p className="sp-body text-sp-muted">Ingen måltider er logget {date === today ? 'i dag' : 'den dag'}.</p>
      ) : (
        <Card className="py-0">
          <ul aria-label="Måltider">
            {mine.map((m) => {
              const p = portionOf(m, person)!;
              return (
                <CardRow key={m.id}>
                  <button type="button" className="flex w-full items-center gap-3 py-3 text-left active:bg-sp-track" onClick={() => setSheet({ meal: m, now: m.time })}>
                    <span className="min-w-0 flex-1">
                      <span className="sp-caption block text-sp-muted">{m.time} · {mealLabel(m.type)}</span>
                      <span className="sp-body block break-words">{m.title}</span>
                      {m.confidence !== 'high' && <Badge className="mt-1">Sikkerhed: {confidenceLabels[m.confidence]}</Badge>}
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="sp-body-strong block">{whole(p.kcal)} kcal</span>
                      <span className="sp-caption block text-sp-muted">{whole(p.protein)} g protein</span>
                    </span>
                  </button>
                </CardRow>
              );
            })}
          </ul>
        </Card>
      )}

      <LogSheet open={sheet !== null} date={date} now={sheet?.now ?? '12:00'} meal={sheet?.meal ?? null} person={person} meals={meals} favorites={favorites} actions={actions} onClose={() => setSheet(null)} />
    </div>
  );
}
