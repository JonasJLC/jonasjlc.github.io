import { useCallback, useEffect, useState } from 'react';
import { isNetworkError } from '../shopping/repo';
import type { Staple } from './model';
import { addStaple, deleteStaple, loadStaples, updateStaple, type StaplePatch } from './repo';

export type StaplesState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; staples: Staple[] };

const upsert = (list: Staple[], row: Staple) => (list.some((s) => s.id === row.id) ? list.map((s) => (s.id === row.id ? row : s)) : [...list, row]);

/**
 * The household's faste varer. Changes go to the database first and show once saved; each returns whether it went through.
 * Reloads when the app comes back to the front, so a change from the other phone shows up.
 */
export function useStaples(householdId: string | null) {
  const [state, setState] = useState<StaplesState>({ status: 'loading' });
  const [offline, setOffline] = useState(false);

  const reload = useCallback(async () => {
    if (!householdId) return;
    try {
      setState({ status: 'ready', staples: await loadStaples() });
      setOffline(false);
    } catch (e) {
      if (isNetworkError(e)) setOffline(true);
      setState((s) => (s.status === 'ready' ? s : { status: 'error' }));
    }
  }, [householdId]);

  useEffect(() => {
    void reload();
    const go = () => void reload();
    const visible = () => document.visibilityState === 'visible' && go();
    window.addEventListener('online', go);
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.removeEventListener('online', go);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [reload]);

  const apply = useCallback(async (send: () => Promise<Staple | void>, change: (list: Staple[], row: Staple | void) => Staple[]) => {
    try {
      const row = await send();
      setState((s) => (s.status === 'ready' ? { status: 'ready', staples: change(s.staples, row) } : s));
      setOffline(false);
      return true;
    } catch (e) {
      if (isNetworkError(e)) setOffline(true);
      return false;
    }
  }, []);

  const add = useCallback((staple: StaplePatch) =>
    householdId ? apply(() => addStaple(householdId, staple), (l, r) => (r ? upsert(l, r) : l)) : Promise.resolve(false), [householdId, apply]);

  const update = useCallback((id: string, patch: StaplePatch) =>
    apply(() => updateStaple(id, patch), (l, r) => (r ? upsert(l, r) : l)), [apply]);

  const remove = useCallback((id: string) =>
    apply(() => deleteStaple(id), (l) => l.filter((s) => s.id !== id)), [apply]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    void reload();
  }, [reload]);

  return { state, offline, add, update, remove, retry };
}
