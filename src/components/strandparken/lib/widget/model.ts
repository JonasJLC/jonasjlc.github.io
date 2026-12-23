// The key a phone's "I dag" widget signs its requests with. Made in the browser; only the SHA-256 goes to the database, so the
// key can be shown once and never read back. The format is checked again by supabase/functions/widget-today/logic.ts.
export interface WidgetKey {
  id: string;
  label: string;
  created_at: string;
  last_used_at: string | null;
}

export const LABEL_MAX = 60;

/** `spw_` and 32 random bytes in base64url. */
export function newKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return `spw_${btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

export async function hashKey(key: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Trimmed, single-spaced, at most 60 characters; "iPhone" when nothing is left. */
export const cleanLabel = (raw: string) => raw.trim().replace(/\s+/g, ' ').slice(0, LABEL_MAX).trim() || 'iPhone';
