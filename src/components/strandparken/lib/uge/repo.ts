import { getClient } from '../auth';
import { loadSharing } from '../health/repo';
import type { IsoDate } from '../madplan/dates';
import { keyFromPerson, type Person } from '../people';
import type { Reservation } from './model';

/** Also the declined ones (0 kcal), so they are not suggested again. */
export async function loadReservations(person: Person, from: IsoDate, to: IsoDate): Promise<Reservation[]> {
  const c = await getClient();
  const { data, error } = await c.from('sp_kcal_reservations').select('date, kcal, reason').eq('person', keyFromPerson(person)).gte('date', from).lte('date', to);
  if (error) throw error;
  return data;
}

export async function saveReservation(householdId: string, person: Person, r: Reservation): Promise<void> {
  const c = await getClient();
  const { error } = await c.from('sp_kcal_reservations').upsert({ household_id: householdId, person: keyFromPerson(person), ...r }, { onConflict: 'household_id,person,date' });
  if (error) throw error;
}

/** Whether a person shares food, weight and goal with the other. Null: they have not been asked yet. */
export async function loadPlanSharing(): Promise<(person: Person) => boolean | null> {
  const rows = (await loadSharing()).filter((r) => r.metric === 'plan');
  return (person) => rows.find((r) => r.person === keyFromPerson(person))?.shared ?? null;
}
