import { getClient } from '../auth';
import type { TrainingType } from '../budget/model';
import type { IsoDate } from '../madplan/dates';
import { keyFromPerson, type Person } from '../people';
import { titleKey, type Manual, type Titles, type TitleType } from './model';

export async function loadManual(person: Person, from: IsoDate, to: IsoDate): Promise<Manual[]> {
  const c = await getClient();
  const { data, error } = await c.from('sp_workouts').select('date, type').eq('person', keyFromPerson(person)).gte('date', from).lte('date', to);
  if (error) throw error;
  return data.map((r) => ({ date: r.date, type: r.type as TrainingType }));
}

export async function setManual(householdId: string, person: Person, { date, type }: Manual, on: boolean): Promise<void> {
  const c = await getClient();
  const row = { household_id: householdId, person: keyFromPerson(person), date, type };
  const { error } = on
    ? await c.from('sp_workouts').upsert(row, { onConflict: 'household_id,person,date,type', ignoreDuplicates: true })
    : await c.from('sp_workouts').delete().match(row);
  if (error) throw error;
}

/** The signed-in person's own answers; the database shows nobody else's, since a title can come from a private calendar. */
export async function loadTitles(): Promise<Titles> {
  const c = await getClient();
  const { data, error } = await c.from('sp_training_titles').select('title, type');
  if (error) throw error;
  return Object.fromEntries(data.map((r) => [r.title, r.type as TitleType]));
}

export async function saveTitle(householdId: string, person: Person, title: string, type: TitleType): Promise<void> {
  const c = await getClient();
  const { error } = await c.from('sp_training_titles').upsert({ household_id: householdId, person: keyFromPerson(person), title: titleKey(title), type }, { onConflict: 'household_id,person,title' });
  if (error) throw error;
}
