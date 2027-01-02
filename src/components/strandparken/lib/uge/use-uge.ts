import { useCallback, useEffect, useMemo, useState } from 'react';
import { notify } from '../../ui/toast';
import { currentWeight, validate, type Weight } from '../budget/model';
import { weeklyAdjustment } from '../coach/adjust';
import { loadPlan, loadWeights, saveAdjustment, type Plan } from '../budget/repo';
import { type Favorite, type Food, type Item, type Meal, type WeekData } from '../food/model';
import { deleteFavorite, deleteMeal, deletePot, loadFavorites, loadFoods, loadMeals, loadPots, lookUpBarcode, saveFavorite, saveMeal, savePot, type MealDraft } from '../food/repo';
import type { PhotoMeal } from '../food/photo';
import { readMealPhoto } from '../food/photo-client';
import type { Pot } from '../food/recipe';
import { loadHealth, setSharing } from '../health/repo';
import { toHealthView, type DayView } from '../health/model';
import { useHealth } from '../health/use-health';
import { addDays, mondayOf, type IsoDate } from '../madplan/dates';
import type { Pause } from '../pause/model';
import { loadPauses } from '../pause/repo';
import type { Person } from '../people';
import { titleKey, type Manual, type Titles, type TitleType } from '../training/model';
import { loadManual, loadTitles, saveTitle, setManual } from '../training/repo';
import type { Reservation } from './model';
import { loadPlanSharing, loadReservations, saveReservation } from './repo';

/** Everything is loaded this far back: enough for "recently used", last week, and filling in a forgotten day. */
export const DAYS_BACK = 30;
const FAILED = 'Det lykkedes ikke. Prøv igen.';

/** What the log sheet needs from the network; the demo passes stand-ins. */
export type LogActions = {
  foods: () => Promise<Food[]>;
  lookUp: (code: string) => Promise<{ food: Food; g: number } | null>;
  /** Names and grams from a photo. Throws `PhotoError` with a text for the person. */
  readPhoto: (file: File) => Promise<PhotoMeal>;
  /** The three return false after telling the person that it failed. */
  save: (meal: MealDraft) => Promise<boolean>;
  addFavorite: (name: string, items: Item[]) => Promise<boolean>;
  removeFavorite: (favorite: Favorite) => Promise<boolean>;
  remove: (meal: Meal) => void;
};
/** The other person's week; `week` is null when they do not share or have no goal. */
export type Partner = { person: Person; shares: boolean; week: WeekData | null };
/** What the dinner sheet needs besides. */
export type DinnerActions = LogActions & {
  partner: () => Promise<Partner>;
  pots: () => Promise<Pot[]>;
  /** Null after telling the person that it failed. */
  addPot: (pot: Omit<Pot, 'id'>) => Promise<Pot | null>;
  removePot: (pot: Pot) => Promise<boolean>;
};
export type UgeActions = DinnerActions & { reserve: (r: Reservation) => Promise<boolean>; share: (on: boolean) => Promise<boolean>;
  /** Ticks training for a day, or takes it away. */
  train: (m: Manual, on: boolean) => Promise<boolean>;
  nameTraining: (title: string, type: TitleType) => Promise<boolean>;
};

export type UgeData = {
  plan: Plan | null; weights: Weight[]; meals: Meal[]; favorites: Favorite[]; reservations: Reservation[];
  manual: Manual[];
  pauses: Pause[];
  /** The signed-in person's own answers; empty on the other person's page. */
  titles: Titles;
  /** Does the viewed person share with the other? Null: not asked yet. */
  shares: boolean | null;
};
export type Uge = { status: 'loading' | 'ready' | 'error'; data: UgeData; health: DayView[]; hiddenActive: boolean; actions: UgeActions };

const nothing: UgeData = { plan: null, weights: [], meals: [], favorites: [], reservations: [], manual: [], pauses: [], titles: {}, shares: null };

/** One person's weeks. The database leaves out what the other person does not share. */
export function useUge(householdId: string | null, person: Person, me: Person, today: IsoDate): Uge {
  const [state, setState] = useState<{ status: Uge['status']; data: UgeData }>({ status: 'loading', data: nothing });
  const health = useHealth(householdId, person, DAYS_BACK + 1);
  const from = addDays(today, -DAYS_BACK);
  const patch = useCallback((fn: (d: UgeData) => Partial<UgeData>) => setState((s) => ({ ...s, data: { ...s.data, ...fn(s.data) } })), []);

  useEffect(() => {
    if (!householdId) return;
    let gone = false;
    setState({ status: 'loading', data: nothing });
    Promise.all([
      loadPlan(person, today), loadWeights(person, today), loadMeals(from, today), person === me ? loadFavorites(person) : [],
      loadReservations(person, from, addDays(mondayOf(today), 6)), loadPlanSharing(),
      loadManual(person, from, today), person === me ? loadTitles() : {}, loadPauses(person, today),
    ]).then(([plan, weights, meals, favorites, reservations, shares, manual, titles, pauses]) => {
      if (!gone) setState({ status: 'ready', data: { plan, weights, meals, favorites, reservations, manual, titles, pauses, shares: shares(person) } });
    }).catch(() => { if (!gone) setState({ status: 'error', data: nothing }); });
    return () => { gone = true; };
  }, [householdId, person, me, today, from]);

  const actions = useMemo<UgeActions>(() => {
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
    const reloadMeals = async () => { const meals = await loadMeals(from, today); patch(() => ({ meals })); };
    return {
      foods: loadFoods,
      lookUp: lookUpBarcode,
      readPhoto: readMealPhoto,
      save: async (meal) => {
        if (!(await attempt(() => saveMeal(meal), 'Måltidet er gemt.'))) return false;
        // It is saved even if the list cannot be read again, so the sheet must not offer to save it once more.
        await attempt(reloadMeals);
        return true;
      },
      addFavorite: (name, items) => attempt(async () => {
        const f = await saveFavorite(householdId!, me, name, items);
        patch((d) => ({ favorites: [...d.favorites, f].sort((a, b) => a.name.localeCompare(b.name, 'da')) }));
      }, 'Gemt som go-to-måltid.'),
      removeFavorite: (f) => attempt(async () => {
        await deleteFavorite(f.id);
        patch((d) => ({ favorites: d.favorites.filter((x) => x.id !== f.id) }));
      }, 'Go-to-måltidet er slettet.'),
      remove: (meal) => void attempt(async () => {
        await deleteMeal(meal.id);
        patch((d) => ({ meals: d.meals.filter((m) => m.id !== meal.id) }));
        notify('Måltidet er slettet.', { onUndo: () => void attempt(async () => { await saveMeal(meal); await reloadMeals(); }) });
      }),
      partner: async () => {
        const other: Person = me === 'jonas' ? 'camilla' : 'jonas';
        if ((await loadPlanSharing())(other) !== true) return { person: other, shares: false, week: null };
        const [plan, weights, meals, reservations, pauses, rows] = await Promise.all([
          loadPlan(other, today), loadWeights(other, today), loadMeals(from, today), loadReservations(other, from, addDays(mondayOf(today), 6)), loadPauses(other, today),
          loadHealth(other, from, today),
        ]);
        return { person: other, shares: true, week: weekData({ plan, weights, meals, reservations, pauses }, toHealthView(rows).days, other, today) };
      },
      pots: loadPots,
      addPot: async (pot) => {
        let saved: Pot | null = null;
        await attempt(async () => { saved = await savePot(householdId!, pot); });
        return saved;
      },
      removePot: (pot) => attempt(() => deletePot(pot.id), 'Gryden er slettet.'),
      reserve: (r) => attempt(async () => {
        await saveReservation(householdId!, me, r);
        patch((d) => ({ reservations: [...d.reservations.filter((x) => x.date !== r.date), r] }));
      }, r.kcal > 0 ? `${r.kcal} kcal er sat af.` : undefined),
      train: (m, on) => attempt(async () => {
        await setManual(householdId!, me, m, on);
        patch((d) => ({ manual: [...d.manual.filter((x) => x.date !== m.date || x.type !== m.type), ...(on ? [m] : [])] }));
      }),
      nameTraining: (title, type) => attempt(async () => {
        await saveTitle(householdId!, me, title, type);
        patch((d) => ({ titles: { ...d.titles, [titleKey(title)]: type } }));
      }),
      share: (on) => attempt(async () => {
        await setSharing(householdId!, me, 'plan', on);
        patch(() => ({ shares: on }));
      }, on ? 'Delingen er slået til.' : undefined),
    };
  }, [householdId, me, today, from, patch]);

  // Once a week, on the person's own phone, when the watch data is there too.
  const healthReady = health.status === 'ready';
  useEffect(() => {
    if (person !== me || state.status !== 'ready' || !healthReady) return;
    const week = weekData(state.data, health.days, person, today);
    const change = week && weeklyAdjustment(week, state.data.weights, today);
    if (!change) return;
    saveAdjustment(person, change.step, change.total, today, mondayOf(today)).then((saved) => {
      if (saved) patch((d) => ({ plan: d.plan && { ...d.plan, goal: { ...d.plan.goal, adjustKcal: change.total, adjustStep: change.step, adjustedOn: today } } }));
    }).catch(() => { /* the next visit tries again */ });
  }, [person, me, state, healthReady, health.days, today, patch]);

  return { ...state, health: health.days, hiddenActive: health.hidden.includes('training'), actions };
}

/** What the budget is worked out from, or null without a saved, valid goal. */
export function weekData(d: Pick<UgeData, 'plan' | 'weights' | 'meals' | 'reservations' | 'pauses'>, health: readonly DayView[], person: Person, today: IsoDate): WeekData | null {
  if (!d.plan?.saved || !validate(d.plan.profile, d.plan.goal, today).ok) return null;
  return {
    profile: d.plan.profile, goal: d.plan.goal, weightKg: currentWeight(d.weights, d.plan.goal, today), meals: d.meals, person,
    active: Object.fromEntries(health.flatMap((h) => { const k = h.detail?.training?.active_kcal; return k === undefined ? [] : [[h.date, k]]; })),
    reserved: Object.fromEntries(d.reservations.map((r) => [r.date, r.kcal])), pauses: d.pauses,
  };
}
