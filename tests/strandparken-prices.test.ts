import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  cacheKey, describeLine, formatKr, isPantry, itemsFromRecipe, itemsFromRows, matchPrices, parsePriceResult, summarise,
  type PriceLine, type PriceResult,
} from '../src/components/strandparken/lib/prices/model.ts';

const row = (name: string, amount: number | null, unit: string | null, status = 'active') =>
  ({ id: name, name, amount, unit, status, canonical_name: null }) as never;

const line = (over: Partial<PriceLine> = {}): PriceLine => ({
  item: 'mælk', product: 'Letmælk', packs: 1, priceKr: 12.95, estimated: false, priceSource: 'normal', offerValidUntil: null, note: null, ...over,
});
const result = (): PriceResult => ({
  mode: 'split', totalKr: 50, estimatedKr: 10,
  stores: [
    { chain: 'Netto', chainSlug: 'netto', totalKr: 30, lines: [line({ offerValidUntil: '2026-12-13' }), line({ item: 'løg', priceKr: null })] },
    { chain: 'Rema', chainSlug: 'rema', totalKr: 20, lines: [line({ item: 'mælk', priceKr: 10 }), line({ item: 'ost', estimated: true, priceKr: 20, offerValidUntil: '2026-12-11' })] },
  ],
  notOnOffer: [
    { ...line({ item: 'smør', priceKr: 25, priceSource: 'normal_price' }), chain: 'Netto', chainSlug: 'netto' },
    { ...line({ item: 'kaviar', priceKr: null, priceSource: null, product: null, packs: null, note: 'no price found' }), chain: null, chainSlug: null },
  ],
  ranking: [{ chain: 'Rema', chainSlug: 'rema', totalKr: 20, itemsOnOffer: 1, itemsNotOnOffer: 1, itemsWithoutPrice: 0 }],
  notes: [],
});

test('itemsFromRows: active only, merged, defaults', () => {
  const { items, truncated } = itemsFromRows([
    row('Mælk', 1, 'l'), row('mælk', 5, 'dl'), row('Løg (store)', null, null), row('løg', 2, 'stk'),
    row('Smør', 1, 'stk', 'have'), row('Ost', 1, 'stk', 'checked'), row('Fisk', 1, 'stk', 'cleared'), row('  ', 1, 'stk'),
  ]);
  assert.equal(truncated, false);
  assert.deepEqual(items, [{ name: 'mælk', quantity: 1500, unit: 'ml' }, { name: 'løg', quantity: 2, unit: 'stk' }]);
  assert.deepEqual(itemsFromRows([row('Brød', null, null)]).items, [{ name: 'brød', quantity: 1, unit: '' }]);
  assert.deepEqual(itemsFromRows([row('ris', 500, 'g'), row('ris', 1, 'pose')]).items.length, 2);
});

test('itemsFromRows: caps at 60 and reports it', () => {
  const rows = Array.from({ length: 75 }, (_, i) => row(`vare ${i}`, 1, 'stk'));
  const r = itemsFromRows(rows);
  assert.equal(r.items.length, 60);
  assert.equal(r.truncated, true);
  assert.equal(r.skipped, 15);
});

test('itemsFromRecipe: scales and drops pantry', () => {
  const ing = (name: string, amount: number | null, unit: string | null, scales = true) => ({ name, amount, unit, scales }) as never;
  const recipe = { base_servings: 2, ingredients: [ing('Hakket oksekød', 300, 'g'), ing('Salt', 1, 'tsk'), ing('olivenolie', 2, 'spsk'), ing('Løg', 1, 'stk'), ing('', 1, 'stk'), ing('Peber', null, null)] } as never;
  assert.deepEqual(itemsFromRecipe(recipe, 4).items, [{ name: 'hakket oksekød', quantity: 600, unit: 'g' }, { name: 'løg', quantity: 2, unit: 'stk' }]);
  assert.deepEqual(itemsFromRecipe(null, 4).items, []);
  assert.ok(isPantry('Sort peber') && isPantry('havsalt') && isPantry('vand'));
  assert.ok(!isPantry('peberfrugt') && !isPantry('kylling'));
});

test('matchPrices and summarise', () => {
  const m = matchPrices(result(), ['Mælk', 'løg', 'ost', 'smør']);
  assert.equal(m.matches.get('mælk')?.chain, 'Rema');
  assert.equal(m.matches.get('mælk')?.line.priceKr, 10);
  assert.equal(m.matches.get('smør')?.line.priceKr, 25);
  assert.equal(m.matches.get('smør')?.chain, 'Netto');
  assert.deepEqual(m.unpriced, ['løg']);
  assert.deepEqual(matchPrices(result(), ['kaviar', 'ukendt']).unpriced, ['kaviar', 'ukendt']);
  assert.deepEqual(matchPrices(null, ['a']).unpriced, ['a']);
  const s = summarise(result());
  assert.equal(s.totalKr, 50);
  assert.equal(s.hasEstimates, true);
  assert.equal(s.pricedCount, 3); // mælk, ost, smør
  assert.equal(s.unpricedCount, 2); // løg, kaviar
  assert.equal(s.cheapestSingleStore?.chain, 'Rema');
  assert.equal(s.validUntilEarliest, '2026-12-11');
  assert.equal(summarise(null).cheapestSingleStore, null);
});

test('formatKr and describeLine', () => {
  assert.equal(formatKr(39.95), '39,95 kr');
  assert.equal(formatKr(40), '40 kr');
  assert.equal(formatKr(Number.NaN), '');
  assert.equal(describeLine(line({ offerValidUntil: '2026-12-13' })), 'tilbud til 13. dec.');
  assert.equal(describeLine(line()), 'normalpris');
  assert.equal(describeLine(line({ priceSource: 'normal_price' })), 'normalpris');
  assert.equal(describeLine(line({ priceSource: 'offer' })), 'tilbud');
  assert.equal(describeLine(line({ priceKr: null, note: 'no price found' })), 'no price found');
  assert.equal(describeLine(line({ estimated: true, priceKr: 39.95 })), 'ca. 39,95 kr');
  assert.equal(describeLine(line({ priceKr: null, note: 'ikke fundet' })), 'ikke fundet');
  assert.equal(describeLine(null), '');
});

test('cacheKey and parsePriceResult', () => {
  const items = [{ name: 'mælk', quantity: 1, unit: 'l' }];
  assert.equal(cacheKey(items, { mode: 'split' }, '2026-12-10'), cacheKey(items, { mode: 'split' }, '2026-12-10'));
  assert.notEqual(cacheKey(items, { mode: 'split' }, '2026-12-10'), cacheKey(items, { mode: 'split' }, '2026-12-11'));
  assert.notEqual(cacheKey(items, { mode: 'split' }, 'd'), cacheKey(items, { mode: 'single', chain: 'netto' }, 'd'));
  assert.equal(parsePriceResult({ nope: 1 }), null);
  assert.equal(parsePriceResult(result())?.stores.length, 2);
  assert.equal(parsePriceResult(result())?.notOnOffer[1].priceKr, null);
  assert.equal(parsePriceResult({ stores: [], notOnOffer: ['x', { item: 'y' }] })?.notOnOffer.length, 1);
});
