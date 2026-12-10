/** Pure helpers for the price sheet in Indkøb (no React), so tests can run them directly. */
import type { PriceResult, RankingEntry } from './model.ts';

const num = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? n : 0);

/** Cheapest single store first; ties go to the store with fewer items missing a price, then to the name. Does not mutate. */
export function sortRanking(ranking: readonly RankingEntry[] | null | undefined): RankingEntry[] {
  return [...(ranking ?? [])].sort(
    (a, b) =>
      num(a.totalKr) - num(b.totalKr) ||
      num(a.itemsWithoutPrice) - num(b.itemsWithoutPrice) ||
      String(a.chain).localeCompare(String(b.chain), 'da'),
  );
}

/** "3 varer uden pris", "1 vare uden pris", "" for none. */
export function varerUdenPris(n: number): string {
  return n > 0 ? `${n} ${n === 1 ? 'vare' : 'varer'} uden pris` : '';
}

/** "2 ikke på tilbud", "" for none. */
export function ikkePaaTilbud(n: number): string {
  return n > 0 ? `${n} ikke på tilbud` : '';
}

/** The small line under a store in the "Én butik" list. */
export function rankingDetail(e: RankingEntry): string {
  return [ikkePaaTilbud(num(e.itemsNotOnOffer)), varerUdenPris(num(e.itemsWithoutPrice))].filter(Boolean).join(' · ');
}

/** "heraf ca. 12,50 kr er skøn" text is built by the caller; this says whether to show it. */
export const showsEstimate = (r: PriceResult | null | undefined) => num(r?.estimatedKr) > 0;

/** Stores with at least one line, cheapest subtotal first. */
export function storesWithLines(r: PriceResult | null | undefined) {
  return (r?.stores ?? []).filter((s) => (s?.lines?.length ?? 0) > 0).sort((a, b) => num(a.totalKr) - num(b.totalKr));
}
