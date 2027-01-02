import { useEffect, useState } from 'react';
import type { Weight } from '../budget/model';
import { loadPlan, loadWeights } from '../budget/repo';
import { loadMeals } from '../food/repo';
import { toHealthView } from '../health/model';
import { loadHealth } from '../health/repo';
import { addDays, mondayOf, type IsoDate } from '../madplan/dates';
import { loadPauses } from '../pause/repo';
import type { Person } from '../people';
import { loadManual } from '../training/repo';
import { loadPlanSharing, loadReservations } from '../uge/repo';
import { weekData } from '../uge/use-uge';
import { WEEKS, type Progress } from './model';

export type ProgressData = Omit<Progress, 'habits' | 'completions' | 'who'> & { weights: Weight[]; target: number | null; shares: boolean | null; hidesTraining: boolean };
export type ProgressState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: ProgressData };

/** Twelve weeks of one person, loaded when the page opens. The database leaves out what the other person does not share. */
export function useProgress(householdId: string | null, person: Person, today: IsoDate): ProgressState {
  const [state, setState] = useState<ProgressState>({ status: 'loading' });
  useEffect(() => {
    if (!householdId) return;
    let gone = false;
    setState({ status: 'loading' });
    const from = addDays(mondayOf(today), -7 * WEEKS);
    const sunday = addDays(mondayOf(today), -1);
    Promise.all([
      loadPlan(person, today), loadWeights(person, today, 7 * WEEKS + 14), loadMeals(from, sunday), loadReservations(person, from, sunday),
      loadPauses(person, today, 7 * WEEKS + 7), loadManual(person, from, sunday), loadHealth(person, from, sunday), loadPlanSharing(),
    ]).then(([plan, weights, meals, reservations, pauses, manual, rows, shares]) => {
      if (gone) return;
      const { days, hidden } = toHealthView(rows);
      setState({
        status: 'ready',
        data: {
          week: weekData({ plan, weights, meals, reservations, pauses }, days, person, today), weights, pauses, manual,
          goals: plan?.saved ? plan.goal.training : { strength: 0, cardio: 0, mobility: 0 }, target: plan?.saved ? plan.goal.targetKg : null,
          watch: Object.fromEntries(days.flatMap((d) => { const w = d.detail?.training?.workouts; return w ? [[d.date, w]] : []; })),
          shares: shares(person), hidesTraining: hidden.includes('training'),
        },
      });
    }).catch(() => { if (!gone) setState({ status: 'error' }); });
    return () => { gone = true; };
  }, [householdId, person, today]);
  return state;
}
