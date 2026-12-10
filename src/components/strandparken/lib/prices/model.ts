/**
 * Pricing of shopping lists and recipes (edge function `doof-prices`). Pure functions, no I/O and no React/Supabase,
 * so tests can run them directly. Every function is total: odd data gives an empty or neutral result, never a throw.
 */
import { canonicalName, canonicalUnit, mass, volume, type ShoppingRow } from '../shopping/model.ts';
import { scaleIngredient } from '../recipes/scale.ts';
import type { Recipe } from '../recipes/model.ts';

// ---------------------------------------------------------------------------------------------------------------
// Types

/** Valid chain slugs with Danish display names. */
export const CHAINS: readonly { slug: string; name: string }[] = [
  { slug: 'abc-lavpris', name: 'ABC Lavpris' }, { slug: 'bilka', name: 'Bilka' }, { slug: 'foetex', name: 'Føtex' },
  { slug: 'kvickly', name: 'Kvickly' }, { slug: 'let-koeb', name: 'Let-Køb' }, { slug: 'lidl', name: 'Lidl' },
  { slug: 'loevbjerg', name: 'Løvbjerg' }, { slug: 'meny', name: 'Meny' }, { slug: 'min-koebmand', name: 'Min Købmand' },
  { slug: 'netto', name: 'Netto' }, { slug: 'rema', name: 'Rema 1000' }, { slug: 'spar', name: 'Spar' }, { slug: 'superbrugsen', name: 'SuperBrugsen' },
];

export type PriceMode = 'split' | 'single' | 'mine';
export type DoofItem = { name: string; quantity: number; unit: string };

export type PriceLine = {
  item: string;
  product: string | null;
  packs: number | null;
  priceKr: number | null;
  estimated: boolean;
  priceSource: string | null;
  offerValidUntil: string | null;
  note: string | null;
};
export type LooseLine = PriceLine & { chain: string | null; chainSlug: string | null };
export type StorePrices = { chain: string; chainSlug: string; totalKr: number; lines: PriceLine[] };
export type RankingEntry = {
  chain: string; chainSlug: string; totalKr: number; itemsOnOffer: number; itemsNotOnOffer: number; itemsWithoutPrice: number;
};
export type PriceResult = {
  mode: string;
  totalKr: number;
  estimatedKr: number;
  stores: StorePrices[];
  /** Normal-price lines (priced) and unknown items (no price), as full lines. */
  notOnOffer: LooseLine[];
  ranking: RankingEntry[];
  notes: string[];
};

/** Most items one request may carry. */
export const MAX_ITEMS = 60;

// ---------------------------------------------------------------------------------------------------------------
// Items from shopping rows

export type ItemsResult = { items: DoofItem[]; truncated: boolean; skipped: number };

type Family = 'mass' | 'volume' | 'other';
const familyOf = (unit: string): Family => (unit in mass ? 'mass' : unit in volume ? 'volume' : 'other');

/** Sums amounts of one name, per unit family (g/kg together, ml/cl/dl/l together, every other unit by itself). */
function sumParts(parts: readonly { amount: number | null; unit: string | null }[]): { quantity: number; unit: string }[] {
  const sums = new Map<string, { quantity: number; unit: string }>();
  let anyAmount = false;
  for (const p of parts) {
    if (p.amount === null || !Number.isFinite(p.amount) || !(p.amount > 0)) continue;
    anyAmount = true;
    const u = canonicalUnit(p.unit);
    const fam = familyOf(u);
    const key = fam === 'other' ? `o:${u}` : fam;
    const factor = fam === 'mass' ? mass[u as keyof typeof mass] : fam === 'volume' ? volume[u as keyof typeof volume] : 1;
    const unit = fam === 'mass' ? 'g' : fam === 'volume' ? 'ml' : u;
    const cur = sums.get(key) ?? { quantity: 0, unit };
    cur.quantity += p.amount * factor;
    sums.set(key, cur);
  }
  if (!anyAmount) return [{ quantity: 1, unit: '' }];
  return [...sums.values()].map((s) => ({ quantity: Math.round(s.quantity * 1000) / 1000, unit: s.unit }));
}

/** Items for the active rows only; rows of one name are merged per unit family, a missing amount counts as 1. */
export function itemsFromRows(rows: readonly ShoppingRow[], max: number = MAX_ITEMS): ItemsResult {
  const byName = new Map<string, { amount: number | null; unit: string | null }[]>();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || row.status !== 'active') continue;
    const name = canonicalName(String(row.canonical_name || row.name || ''));
    if (!name) continue;
    const parts = byName.get(name) ?? [];
    parts.push({ amount: row.amount, unit: row.unit });
    byName.set(name, parts);
  }
  const all: DoofItem[] = [];
  for (const [name, parts] of byName) for (const s of sumParts(parts)) all.push({ name, quantity: s.quantity, unit: s.unit });
  const cap = Math.max(0, max);
  return { items: all.slice(0, cap), truncated: all.length > cap, skipped: Math.max(0, all.length - cap) };
}

// ---------------------------------------------------------------------------------------------------------------
// Items from a recipe

/** Basics nobody prices: matched on the whole canonical name or on its last word ("sort peber", "havsalt"). */
export const PANTRY: readonly string[] = [
  'salt', 'peber', 'sort peber', 'hvid peber', 'olie', 'olivenolie', 'rapsolie', 'solsikkeolie', 'vand', 'kogende vand', 'isterninger',
  'krydderier', 'krydderi', 'paprika pulver', 'karry', 'kanel', 'spidskommen', 'oregano', 'timian', 'laurbærblade', 'laurbær',
  'cayennepeber', 'chilipulver', 'chiliflager', 'muskat', 'gurkemeje', 'koriander pulver', 'sukker', 'eddike', 'bouillon', 'fond',
  'hvidløgspulver', 'løgpulver', 'røget paprika', 'paprikapulver', 'tørret basilikum', 'tørret oregano', 'tørret timian',
];
const pantryLastWords = new Set(['salt', 'peber', 'olie', 'krydderi', 'krydderier', 'vand']);

export function isPantry(name: string): boolean {
  const n = canonicalName(String(name ?? ''));
  if (!n) return false;
  if (PANTRY.includes(n)) return true;
  const words = n.split(' ');
  return pantryLastWords.has(words[words.length - 1]) || /(salt|peber)$/.test(n);
}

export function itemsFromRecipe(recipe: Pick<Recipe, 'base_servings' | 'ingredients'> | null | undefined, servings: number, max: number = MAX_ITEMS): ItemsResult {
  const base = recipe && recipe.base_servings > 0 ? recipe.base_servings : 4;
  const persons = Number.isFinite(servings) && servings > 0 ? servings : base;
  const rows: { amount: number | null; unit: string | null; name: string }[] = [];
  for (const i of recipe?.ingredients ?? []) {
    const name = canonicalName(String(i?.name ?? ''));
    if (!name || isPantry(name)) continue;
    const amount = scaleIngredient({ amount: i.amount, unit: i.unit, name, scales: i.scales }, base, persons);
    rows.push({ amount, unit: i.unit, name });
  }
  const byName = new Map<string, { amount: number | null; unit: string | null }[]>();
  for (const r of rows) byName.set(r.name, [...(byName.get(r.name) ?? []), r]);
  const all: DoofItem[] = [];
  for (const [name, parts] of byName) for (const s of sumParts(parts)) all.push({ name, quantity: s.quantity, unit: s.unit });
  const cap = Math.max(0, max);
  return { items: all.slice(0, cap), truncated: all.length > cap, skipped: Math.max(0, all.length - cap) };
}

// ---------------------------------------------------------------------------------------------------------------
// Reading a result

export type Match = { line: PriceLine; chain: string };

const hasPrice = (l: PriceLine) => typeof l.priceKr === 'number' && Number.isFinite(l.priceKr);

const keyOf = (item: unknown) => canonicalName(String(item ?? ''));

/** Every priced line of a result by canonical name (cheapest wins), from store lines and from `notOnOffer` normal-price lines. */
function pricedMap(result: PriceResult | null | undefined): Map<string, Match> {
  const matches = new Map<string, Match>();
  const add = (line: PriceLine | null | undefined, chain: string) => {
    if (!line || typeof line.item !== 'string' || !hasPrice(line)) return;
    const key = keyOf(line.item);
    const cur = matches.get(key);
    if (!cur || (line.priceKr as number) < (cur.line.priceKr as number)) matches.set(key, { line, chain });
  };
  for (const store of result?.stores ?? []) for (const line of store?.lines ?? []) add(line, store.chain);
  for (const line of result?.notOnOffer ?? []) add(line, line?.chain ?? '');
  return matches;
}

/** Canonical name → its cheapest priced line and chain, plus the names without any price (unknown items or absent). */
export function matchPrices(result: PriceResult | null | undefined, names: readonly string[]): { matches: Map<string, Match>; unpriced: string[] } {
  const matches = pricedMap(result);
  const unpriced: string[] = [];
  const seen = new Set<string>();
  for (const n of names ?? []) {
    const key = keyOf(n);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (!matches.has(key)) unpriced.push(key);
  }
  return { matches, unpriced };
}

export type Summary = {
  totalKr: number;
  estimatedKr: number;
  hasEstimates: boolean;
  pricedCount: number;
  unpricedCount: number;
  cheapestSingleStore: RankingEntry | null;
  validUntilEarliest: string | null;
};

export function summarise(result: PriceResult | null | undefined): Summary {
  const num = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? n : 0);
  const priced = pricedMap(result);
  const all = new Set<string>(priced.keys());
  let earliest: string | null = null;
  const seeDate = (l: PriceLine | null | undefined) => {
    const d = l?.offerValidUntil;
    if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d) && (!earliest || d.slice(0, 10) < earliest)) earliest = d.slice(0, 10);
  };
  for (const store of result?.stores ?? []) for (const line of store?.lines ?? []) { if (line) { all.add(keyOf(line.item)); seeDate(line); } }
  for (const line of result?.notOnOffer ?? []) { if (line) { all.add(keyOf(line.item)); seeDate(line); } }
  all.delete('');
  const estimatedKr = num(result?.estimatedKr);
  return {
    totalKr: num(result?.totalKr),
    estimatedKr,
    hasEstimates: estimatedKr > 0 || [...priced.values()].some((m) => m.line.estimated),
    pricedCount: priced.size,
    unpricedCount: all.size - priced.size,
    cheapestSingleStore: result?.ranking?.[0] ?? null,
    validUntilEarliest: earliest,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Formatting

/** 39.95 → "39,95 kr", 40 → "40 kr", 1234.5 → "1.234,50 kr". */
export function formatKr(n: number | null | undefined): string {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '';
  const rounded = Math.round(n * 100) / 100;
  const whole = Number.isInteger(rounded);
  const text = rounded.toLocaleString('da-DK', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
  return `${text} kr`;
}

const months = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.'];
/** "2026-12-13" → "13. dec."; anything else → "". */
export function formatDay(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ''));
  if (!m) return '';
  const month = months[Number(m[2]) - 1];
  return month ? `${Number(m[3])}. ${month}` : '';
}

/** Short Danish note under a price: "tilbud til 13. dec.", "normalpris", "ca. 39,95 kr" for estimates. */
export function describeLine(line: PriceLine | null | undefined): string {
  if (!line) return '';
  const price = hasPrice(line) ? formatKr(line.priceKr) : '';
  if (!price) return line.note ?? 'ingen pris';
  if (line.estimated) return `ca. ${price}`;
  if (line.priceSource === 'normal_price') return 'normalpris';
  if (line.offerValidUntil) {
    const day = formatDay(line.offerValidUntil);
    return day ? `tilbud til ${day}` : 'tilbud';
  }
  if (line.priceSource === 'offer') return 'tilbud';
  return 'normalpris';
}

// ---------------------------------------------------------------------------------------------------------------
// Cache key

export const localDate = (d: Date = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export type PriceOptions = { mode: PriceMode; chain?: string; chains?: string[] };

/** Same request on the same local day → same key. */
export function cacheKey(items: readonly DoofItem[], opts: PriceOptions, date: string = localDate()): string {
  return JSON.stringify({ items, mode: opts.mode, chain: opts.chain ?? null, chains: opts.chains ?? null, date });
}

// ---------------------------------------------------------------------------------------------------------------
// Response validation

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const rec = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

function parseLine(l: unknown): PriceLine | null {
  const lo = rec(l);
  if (!lo || typeof lo.item !== 'string') return null;
  return {
    item: lo.item, product: str(lo.product), packs: numOrNull(lo.packs), priceKr: numOrNull(lo.priceKr), estimated: lo.estimated === true,
    priceSource: str(lo.priceSource), offerValidUntil: str(lo.offerValidUntil), note: str(lo.note),
  };
}

/** Shapes untrusted data into a `PriceResult`, or `null` when it is not one. */
export function parsePriceResult(data: unknown): PriceResult | null {
  const d = rec(data);
  if (!d || !Array.isArray(d.stores)) return null;
  const stores: StorePrices[] = [];
  for (const s of d.stores) {
    const o = rec(s);
    if (!o || typeof o.chain !== 'string' || !Array.isArray(o.lines)) return null;
    const lines: PriceLine[] = [];
    for (const l of o.lines) {
      const line = parseLine(l);
      if (!line) return null;
      lines.push(line);
    }
    stores.push({ chain: o.chain, chainSlug: str(o.chainSlug) ?? '', totalKr: numOrNull(o.totalKr) ?? 0, lines });
  }
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const ranking: RankingEntry[] = [];
  for (const r of Array.isArray(d.ranking) ? d.ranking : []) {
    const o = rec(r);
    if (!o || typeof o.chain !== 'string') continue;
    ranking.push({
      chain: o.chain, chainSlug: str(o.chainSlug) ?? '', totalKr: numOrNull(o.totalKr) ?? 0, itemsOnOffer: numOrNull(o.itemsOnOffer) ?? 0,
      itemsNotOnOffer: numOrNull(o.itemsNotOnOffer) ?? 0, itemsWithoutPrice: numOrNull(o.itemsWithoutPrice) ?? 0,
    });
  }
  const notOnOffer: LooseLine[] = [];
  for (const l of Array.isArray(d.notOnOffer) ? d.notOnOffer : []) {
    const line = parseLine(l);
    if (line) notOnOffer.push({ ...line, chain: str(rec(l)?.chain), chainSlug: str(rec(l)?.chainSlug) });
  }
  return {
    mode: str(d.mode) ?? '', totalKr: numOrNull(d.totalKr) ?? 0, estimatedKr: numOrNull(d.estimatedKr) ?? 0, stores,
    notOnOffer, ranking, notes: strings(d.notes),
  };
}
