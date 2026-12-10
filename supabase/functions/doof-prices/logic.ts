// Prices a shopping list through the public Doof MCP server (Danish supermarket offers). Only household members can call it
// (guard). No secrets and no model call. The address is a constant, never taken from the request, so the function cannot be
// used to reach any other host. Item names are sent to Doof but are never logged here.
import type { Caller } from '../_shared/guard.ts';
import { HttpError } from '../_shared/http.ts';
import { z } from '../_shared/schema.ts';

export const DOOF_URL = 'https://doof.onrender.com/mcp';
/** Render's free tier cold-starts slowly, so one attempt may take most of a minute. */
export const TIMEOUT_MS = 60_000;
export const MAX_QUANTITY = 1000;

export const Input = z.object({
  items: z.array(z.object({
    name: z.string().trim().min(1).max(160),
    quantity: z.number().gt(0).lte(1000),
    unit: z.string().max(20).nullish(),
  })).min(1).max(60),
  mode: z.enum(['split', 'single', 'mine']).default('split'),
  chain: z.string().max(40).optional(),
  chains: z.array(z.string().max(40)).max(10).optional(),
});
export type PriceInput = z.infer<typeof Input>;

export type Mode = 'split' | 'single' | 'mine';
export type Line = {
  item: string; product: string | null; packs: number | null; priceKr: number | null;
  estimated: boolean; priceSource: string | null; offerValidUntil: string | null; note: string | null;
};
export type OffLine = Line & { chain: string | null; chainSlug: string | null };
export type Store = { chain: string; chainSlug: string; totalKr: number; lines: Line[] };
export type Ranking = { chain: string; chainSlug: string; totalKr: number; itemsOnOffer: number; itemsNotOnOffer: number; itemsWithoutPrice: number };
export type PriceResult = { mode: Mode; totalKr: number; estimatedKr: number; stores: Store[]; notOnOffer: OffLine[]; ranking: Ranking[]; notes: string[] };

export type DoofItem = { name: string; quantity: number; unit: string };
export interface DoofDeps { fetch?: typeof fetch; timeoutMs?: number }

// ---- Units -------------------------------------------------------------------------------------------------------------

const PASS = new Set(['g', 'kg', 'ml', 'dl', 'l', 'stk', 'spsk', 'tsk', 'fed', 'bundt', 'dåse', 'glas', 'pakke', 'pk']);
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Strandparken unit -> Doof unit (Doof accepts g, kg, ml, dl, l, stk, spsk, tsk, fed, bundt, dåse, glas, pakke, pk, antal).
 * Rules: trimmed, lower-cased; known units pass through; `cl` becomes ml (x10); empty, missing or unknown units become
 * `antal` with the quantity as given (a count of things, which is how a bare "2 løg" reads). The quantity is then kept
 * within 1000: g and ml above 1000 become kg and l, dl above 1000 becomes l, anything still above is capped at 1000.
 */
export function mapUnit(unit: string | null | undefined, quantity: number): { quantity: number; unit: string } {
  let u = (unit ?? '').trim().toLowerCase();
  let q = quantity;
  if (u === 'cl') { u = 'ml'; q *= 10; }
  else if (!PASS.has(u)) u = 'antal';
  if (q > MAX_QUANTITY) {
    if (u === 'g') { u = 'kg'; q /= 1000; }
    else if (u === 'ml') { u = 'l'; q /= 1000; }
    else if (u === 'dl') { u = 'l'; q /= 10; }
  }
  q = Math.min(MAX_QUANTITY, round3(q));
  return { quantity: q > 0 ? q : 0.001, unit: u };
}

// ---- Request -----------------------------------------------------------------------------------------------------------

export function buildRequest(input: PriceInput): unknown {
  const args: Record<string, unknown> = {
    items: input.items.map((i) => ({ name: i.name, ...mapUnit(i.unit, i.quantity) })),
    mode: input.mode,
  };
  if (input.mode === 'single' && input.chain) args.chain = input.chain;
  if (input.mode === 'mine' && input.chains?.length) args.chains = input.chains;
  return { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'doof_price_shopping_list', arguments: args } };
}

// ---- Response ----------------------------------------------------------------------------------------------------------

const bad = () => new HttpError(502, 'doof_bad_response');
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** The JSON-RPC message in a body that is either plain JSON or a server-sent-events stream (`data: {...}` lines). */
export function parseRpc(body: string): Record<string, unknown> {
  const tryJson = (s: string): unknown => { try { return JSON.parse(s); } catch { return undefined; } };
  const whole = tryJson(body);
  if (isObj(whole)) return whole;
  const messages = body.split(/\r?\n/)
    .filter((l) => l.startsWith('data:'))
    .map((l) => tryJson(l.slice(5).trim()))
    .filter(isObj);
  const answer = messages.reverse().find((m) => 'result' in m || 'error' in m);
  if (!answer) throw bad();
  return answer;
}

const toLine = (v: unknown): Line | null => {
  if (!isObj(v)) return null;
  const item = str(v.item);
  if (item === null) return null;
  return {
    item, product: str(v.product), packs: num(v.packs), priceKr: num(v.price_kr), estimated: v.estimated === true,
    priceSource: str(v.price_source), offerValidUntil: str(v.offer_valid_until), note: str(v.note),
  };
};

const toOffLine = (v: unknown): OffLine | null => {
  const line = toLine(v);
  if (!line || !isObj(v)) return null;
  // Doof gives the chain's display name; a slug only if it ever sends one.
  return { ...line, chain: str(v.chain), chainSlug: str(v.chain_slug) };
};

/** The tool result inside a JSON-RPC message, mapped to the camelCase contract. Missing or odd fields fall back to empty. */
export function parseResult(message: Record<string, unknown>, requested: Mode): PriceResult {
  if (!isObj(message.result) || (message.error ?? null) !== null) throw bad();
  const result = message.result;
  if (result.isError === true) throw bad();
  let raw: unknown = result.structuredContent;
  const first = arr(result.content)[0];
  if (isObj(first) && typeof first.text === 'string') {
    try { raw = JSON.parse(first.text); } catch { if (!isObj(raw)) throw bad(); }
  }
  if (!isObj(raw) || !Array.isArray(raw.stores) && !Array.isArray(raw.not_on_offer)) throw bad();

  const stores: Store[] = [];
  for (const s of arr(raw.stores)) {
    if (!isObj(s)) continue;
    const chain = str(s.chain);
    if (chain === null) continue;
    stores.push({
      chain, chainSlug: str(s.chain_slug) ?? '', totalKr: num(s.total_kr) ?? 0,
      lines: arr(s.lines).map(toLine).filter((l): l is Line => l !== null),
    });
  }
  const ranking: Ranking[] = [];
  for (const r of arr(raw.single_store_ranking)) {
    if (!isObj(r)) continue;
    const chain = str(r.chain);
    if (chain === null) continue;
    ranking.push({
      chain, chainSlug: str(r.chain_slug) ?? '', totalKr: num(r.total_kr) ?? 0, itemsOnOffer: num(r.items_on_offer) ?? 0,
      itemsNotOnOffer: num(r.items_not_on_offer) ?? 0, itemsWithoutPrice: num(r.items_without_price) ?? 0,
    });
  }
  const mode = raw.mode === 'split' || raw.mode === 'single' || raw.mode === 'mine' ? raw.mode : requested;
  return {
    mode, totalKr: num(raw.total_kr) ?? 0, estimatedKr: num(raw.estimated_kr) ?? 0, stores,
    // Doof's `not_on_offer` holds full lines: items with a normal (non-offer) price and items with no price at all.
    notOnOffer: arr(raw.not_on_offer).map(toOffLine).filter((l): l is OffLine => l !== null),
    ranking, notes: arr(raw.notes).filter((n): n is string => typeof n === 'string'),
  };
}

// ---- Transport ---------------------------------------------------------------------------------------------------------

class Retryable extends Error {}

async function attempt(doFetch: typeof fetch, body: string, timeoutMs: number): Promise<string> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await doFetch(DOOF_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body,
      signal: ctl.signal,
    });
    if (res.status >= 500) { await res.body?.cancel(); throw new Retryable(); }
    if (!res.ok) { await res.body?.cancel(); throw bad(); }
    return await res.text();
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new Retryable(); // network error, timeout (abort) or a body that broke off
  } finally {
    clearTimeout(timer);
  }
}

export async function priceList(_caller: Caller, input: PriceInput, deps: DoofDeps = {}): Promise<PriceResult> {
  const doFetch = deps.fetch ?? fetch;
  const timeoutMs = deps.timeoutMs ?? TIMEOUT_MS;
  const body = JSON.stringify(buildRequest(input));
  let text: string | undefined;
  for (let n = 0; n < 2 && text === undefined; n++) {
    try { text = await attempt(doFetch, body, timeoutMs); }
    catch (e) {
      if (!(e instanceof Retryable)) throw e;
      if (n === 1) throw new HttpError(502, 'doof_unavailable');
    }
  }
  return parseResult(parseRpc(text ?? ''), input.mode);
}
