import { getClient } from '../auth';

export class SearchError extends Error {}
export type SearchHit = { title: string; url: string; image: string | null };

/** Valdemarsro recipes that match every ingredient (edge function `recipe-search`). */
export async function searchValdemarsro(ingredients: string[]): Promise<SearchHit[]> {
  const c = await getClient();
  const { data, error } = await c.functions.invoke('recipe-search', { body: { ingredients } });
  if (error) throw new SearchError('Søgningen lykkedes ikke. Prøv igen om lidt.');
  return (data as { results: SearchHit[] }).results;
}

/** Common dinner ingredients to pick from; the field takes anything else. */
export const COMMON_INGREDIENTS = ['oksekød', 'svinekød', 'kylling', 'laks', 'fisk', 'ris', 'pasta', 'kartofler', 'kartofler', 'linser', 'æg', 'bønner', 'tomat', 'løg', 'kål', 'gulerødder'].filter((v, i, a) => a.indexOf(v) === i);
