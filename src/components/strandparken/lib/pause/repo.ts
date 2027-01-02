import { getClient } from '../auth';
import { addDays, type IsoDate } from '../madplan/dates';
import { keyFromPerson, type Person } from '../people';
import { PAUSE_BACK, pauseReasons, type Pause } from './model';

/** The pauses the loaded weeks can touch, and those to come. */
export async function loadPauses(person: Person, today: IsoDate, back = PAUSE_BACK + 7): Promise<Pause[]> {
  const c = await getClient();
  const { data, error } = await c.from('sp_pauses').select('id, from_date, to_date, reason').eq('person', keyFromPerson(person)).gte('to_date', addDays(today, -back)).order('from_date');
  if (error) throw error;
  return data.map((r) => ({ id: r.id, from: r.from_date, to: r.to_date, reason: pauseReasons.find((x) => x.value === r.reason)?.value ?? 'other' }));
}

export async function savePause(householdId: string, person: Person, p: Pause): Promise<void> {
  const c = await getClient();
  const { error } = await c.from('sp_pauses').upsert({ id: p.id, household_id: householdId, person: keyFromPerson(person), from_date: p.from, to_date: p.to, reason: p.reason });
  if (error) throw error;
}

export async function deletePause(id: string): Promise<void> {
  const c = await getClient();
  const { error } = await c.from('sp_pauses').delete().eq('id', id);
  if (error) throw error;
}
