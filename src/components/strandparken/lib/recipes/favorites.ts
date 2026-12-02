import { useCallback, useSyncExternalStore } from 'react';

// Favourites are kept per household in localStorage (this device). Storage can be missing or full (private window), so every call is guarded.

const key = (householdId: string) => `strandparken:recipes:favorites:${householdId}`;
const EMPTY: ReadonlySet<string> = new Set();

const cache = new Map<string, ReadonlySet<string>>();
const listeners = new Set<() => void>();

function read(householdId: string): ReadonlySet<string> {
  try {
    const raw = localStorage.getItem(key(householdId));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return EMPTY;
  }
}

function snapshot(householdId: string | null): ReadonlySet<string> {
  if (!householdId) return EMPTY;
  let set = cache.get(householdId);
  if (!set) {
    set = read(householdId);
    cache.set(householdId, set);
  }
  return set;
}

function toggle(householdId: string, recipeId: string) {
  const next = new Set(snapshot(householdId));
  if (!next.delete(recipeId)) next.add(recipeId);
  cache.set(householdId, next);
  try {
    localStorage.setItem(key(householdId), JSON.stringify([...next]));
  } catch {
    /* no storage: the mark works for this session only */
  }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** The favourite recipe ids and a toggle. Shared between the list and the recipe page. */
export function useFavorites(householdId: string | null) {
  const favorites = useSyncExternalStore(subscribe, () => snapshot(householdId), () => EMPTY);
  const toggleFavorite = useCallback((recipeId: string) => { if (householdId) toggle(householdId, recipeId); }, [householdId]);
  return { favorites, toggleFavorite };
}
