import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildPriceCopy, hasExcludedPantry, perPersonKr, repriceDelay, REPRICE_DELAY_MS, roundKr } from '../src/components/strandparken/lib/prices/recipe-view.ts';
import type { Summary } from '../src/components/strandparken/lib/prices/model.ts';

const sum = (o: Partial<Summary> = {}): Summary => ({ totalKr: 84.4, estimatedKr: 0, hasEstimates: false, pricedCount: 5, unpricedCount: 0, cheapestSingleStore: null, validUntilEarliest: null, ...o });

test('roundKr and perPersonKr are total', () => {
  assert.equal(roundKr(84.5), 85);
  assert.equal(roundKr(NaN), 0);
  assert.equal(roundKr(-3), 0);
  assert.equal(perPersonKr(80, 4), 20);
  assert.equal(perPersonKr(80, 0), null);
  assert.equal(perPersonKr(0, 4), null);
});

test('repriceDelay: first price at once, later ones debounced', () => {
  assert.equal(repriceDelay(false), 0);
  assert.equal(repriceDelay(true), REPRICE_DELAY_MS);
});

test('buildPriceCopy: plain price', () => {
  const c = buildPriceCopy(sum(), 4, false);
  assert.equal(c.headline, 'Ca. 84 kr for 4 personer');
  assert.equal(c.perPerson, 'ca. 21 kr pr. person');
  assert.equal(c.estimated, null);
  assert.equal(c.unpriced, null);
  assert.equal(c.pantry, null);
});

test('buildPriceCopy: estimates, unpriced, pantry, singular', () => {
  const c = buildPriceCopy(sum({ estimatedKr: 12.2, unpricedCount: 1 }), 1, true);
  assert.equal(c.headline, 'Ca. 84 kr for 1 person');
  assert.equal(c.estimated, 'heraf ca. 12 kr er skøn');
  assert.equal(c.unpriced, '1 ingrediens uden pris');
  assert.equal(c.pantry, 'Uden salt, peber, olie og krydderier');
  assert.equal(buildPriceCopy(sum({ unpricedCount: 3 }), 2, false).unpriced, '3 ingredienser uden pris');
});

test('buildPriceCopy: nothing priced', () => {
  const c = buildPriceCopy(sum({ totalKr: 0, pricedCount: 0, unpricedCount: 2 }), 4, false);
  assert.match(c.headline, /Ingen/);
  assert.equal(c.perPerson, null);
  assert.equal(c.unpriced, null);
});

test('hasExcludedPantry', () => {
  const ing = (name: string) => ({ name }) as never;
  assert.equal(hasExcludedPantry({ ingredients: [ing('løg'), ing('Salt')] }), true);
  assert.equal(hasExcludedPantry({ ingredients: [ing('løg')] }), false);
  assert.equal(hasExcludedPantry(null), false);
});
