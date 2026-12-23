import type { Tables } from '../../../../lib/supabase/database.types.ts';

export type Staple = Tables<'sp_staples'>;

export const NAME_MAX = 200;
export const DESCRIPTION_MAX = 300;

/** Trimmed, single-spaced, at most 200 characters; `null` when nothing is left. */
export function cleanName(raw: string): string | null {
  const s = raw.trim().replace(/\s+/g, ' ').slice(0, NAME_MAX).trim();
  return s ? s : null;
}

/** Trimmed, single-spaced, at most 300 characters; `null` when empty. */
export function cleanDescription(raw: string): string | null {
  const s = raw.trim().replace(/\s+/g, ' ').slice(0, DESCRIPTION_MAX).trim();
  return s ? s : null;
}

/** Alphabetical by name (Danish collation), so a product is easy to find. */
export const sortStaples = (staples: readonly Staple[]): Staple[] =>
  [...staples].sort((a, b) => a.name.localeCompare(b.name, 'da') || a.created_at.localeCompare(b.created_at));
