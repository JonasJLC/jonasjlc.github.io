import { getClient } from '../auth';
import type { Staple } from './model';

export type StaplePatch = { name: string; description: string | null };

export async function loadStaples(): Promise<Staple[]> {
  const c = await getClient();
  const { data, error } = await c.from('sp_staples').select('*').order('name');
  if (error) throw error;
  return data;
}

export async function addStaple(householdId: string, staple: StaplePatch): Promise<Staple> {
  const c = await getClient();
  const { data, error } = await c.from('sp_staples').insert({ household_id: householdId, ...staple }).select().single();
  if (error) throw error;
  return data;
}

export async function updateStaple(id: string, patch: StaplePatch): Promise<Staple> {
  const c = await getClient();
  const { data, error } = await c.from('sp_staples').update(patch).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

export async function deleteStaple(id: string): Promise<void> {
  const c = await getClient();
  const { error } = await c.from('sp_staples').delete().eq('id', id);
  if (error) throw error;
}
