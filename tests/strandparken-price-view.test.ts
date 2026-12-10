import assert from 'node:assert/strict';
import test from 'node:test';
import { ikkePaaTilbud, rankingDetail, showsEstimate, sortRanking, storesWithLines, varerUdenPris } from '../src/components/strandparken/lib/prices/view.ts';

const r = (chain: string, totalKr: number, itemsWithoutPrice = 0, itemsNotOnOffer = 0) => ({ chain, chainSlug: chain, totalKr, itemsOnOffer: 1, itemsNotOnOffer, itemsWithoutPrice });

test('sortRanking orders by total, then missing prices, then name, without mutating', () => {
  const input = [r('Netto', 90), r('Lidl', 80, 2), r('Bilka', 80, 1), r('Føtex', 80, 1)];
  const out = sortRanking(input);
  assert.deepEqual(out.map((e) => e.chain), ['Bilka', 'Føtex', 'Lidl', 'Netto']);
  assert.equal(input[0].chain, 'Netto');
  assert.deepEqual(sortRanking(null), []);
});

test('count labels are Danish and empty for zero', () => {
  assert.equal(varerUdenPris(0), '');
  assert.equal(varerUdenPris(1), '1 vare uden pris');
  assert.equal(varerUdenPris(3), '3 varer uden pris');
  assert.equal(ikkePaaTilbud(2), '2 ikke på tilbud');
  assert.equal(rankingDetail(r('Lidl', 1, 1, 2)), '2 ikke på tilbud · 1 vare uden pris');
  assert.equal(rankingDetail(r('Lidl', 1)), '');
});

test('showsEstimate and storesWithLines', () => {
  assert.equal(showsEstimate({ estimatedKr: 0 } as never), false);
  assert.equal(showsEstimate({ estimatedKr: 5 } as never), true);
  const res = { stores: [{ chain: 'A', totalKr: 9, lines: [{}] }, { chain: 'B', totalKr: 3, lines: [{}] }, { chain: 'C', totalKr: 1, lines: [] }] } as never;
  assert.deepEqual(storesWithLines(res).map((s) => s.chain), ['B', 'A']);
});
