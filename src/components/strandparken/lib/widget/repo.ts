import { getClient } from '../auth';
import { cleanLabel, hashKey, newKey, type WidgetKey } from './model';

const columns = 'id, label, created_at, last_used_at';

/** The signed-in person's own keys (row-level security does the filtering), newest first. */
export async function loadWidgetKeys(): Promise<WidgetKey[]> {
  const c = await getClient();
  const { data, error } = await c.from('sp_widget_keys').select(columns).order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}

/** Makes a key and stores its hash. The returned `key` is the only copy. */
export async function createWidgetKey(householdId: string, label: string): Promise<{ key: string; row: WidgetKey }> {
  const c = await getClient();
  const key = newKey();
  const { data, error } = await c
    .from('sp_widget_keys')
    .insert({ household_id: householdId, label: cleanLabel(label), key_hash: await hashKey(key) })
    .select(columns)
    .single();
  if (error) throw error;
  return { key, row: data };
}

/** The phone using this key stops getting data at its next refresh. */
export async function revokeWidgetKey(id: string): Promise<void> {
  const c = await getClient();
  const { error } = await c.from('sp_widget_keys').delete().eq('id', id);
  if (error) throw error;
}
