// Recipe ideas from Valdemarsro for a set of ingredients. Fetches the site's own search page through the hardened fetch
// and reads the result cards. No model call and no secrets: only household members can call it (guard). A chosen result is
// then imported through `recipe-import` like any other link, so nothing is saved until the person saves the draft.
import type { Caller } from '../_shared/guard.ts';
import { z } from '../_shared/schema.ts';
import { fetchPage, type FetchDeps } from '../_shared/fetch.ts';

const SITE = 'https://www.valdemarsro.dk/';
export const MAX_RESULTS = 24;

export const Input = z.object({ ingredients: z.array(z.string().trim().min(1).max(40)).min(1).max(6) });
export type SearchInput = z.infer<typeof Input>;
export type Hit = { title: string; url: string; image: string | null };

const decode = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .trim();

/** Only addresses on the site itself are passed on, so a changed page cannot point the import elsewhere. */
const onSite = (u: string | undefined): string | null => {
  if (!u) return null;
  try {
    const url = new URL(u, SITE);
    return url.protocol === 'https:' && url.hostname === 'www.valdemarsro.dk' ? url.toString() : null;
  } catch { return null; }
};

/** The result cards (`post-list-item`) of a Valdemarsro search page, without duplicates. */
export function parseResults(html: string): Hit[] {
  const seen = new Set<string>();
  const hits: Hit[] = [];
  for (const card of html.split(/<div class="post-list-item\b/).slice(1)) {
    const link = /<span class="post-list-item-title"[^>]*>\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(card);
    if (!link) continue;
    const url = onSite(decode(link[1]));
    const title = decode(link[2].replace(/<[^>]+>/g, ''));
    if (!url || !title || seen.has(url)) continue;
    seen.add(url);
    hits.push({ title, url, image: onSite(/data-src="([^"]+)"/.exec(card)?.[1]) ?? onSite(/<img src="([^"]+)"/.exec(card)?.[1]) });
    if (hits.length === MAX_RESULTS) break;
  }
  return hits;
}

/** Up to 24 recipes whose page matches every ingredient. Throws the fetch errors (`blocked`, `fetch_failed`, …). */
export async function searchRecipes(_caller: Caller, input: SearchInput, deps: { web?: FetchDeps } = {}): Promise<{ results: Hit[] }> {
  const query = input.ingredients.map((i) => i.replace(/\s+/g, ' ')).join(' ');
  const page = await fetchPage(`${SITE}?s=${encodeURIComponent(query)}`, deps.web);
  return { results: parseResults(page.html) };
}
