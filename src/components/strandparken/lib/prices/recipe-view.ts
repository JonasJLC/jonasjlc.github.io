/** Pure helpers for the recipe price estimate (RecipePrice.tsx): rounding, per-person price, copy, debounce choice. */
import type { Recipe } from '../recipes/model.ts';
import { isPantry, type Summary } from './model.ts';

/** Wait after the persons stepper moves before a new price is fetched. */
export const REPRICE_DELAY_MS = 600;

/** Whole kroner for a recipe estimate ("Ca. 84 kr"); odd input gives 0. */
export function roundKr(n: number | null | undefined): number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

export const krText = (n: number) => `${roundKr(n).toLocaleString('da-DK')} kr`;

/** Price per person, or null when it cannot be told. */
export function perPersonKr(totalKr: number, persons: number): number | null {
  if (!Number.isFinite(totalKr) || !(totalKr > 0) || !Number.isFinite(persons) || !(persons > 0)) return null;
  return totalKr / persons;
}

export const personsText = (n: number) => `${n} ${n === 1 ? 'person' : 'personer'}`;

/** True when at least one ingredient is a pantry basic (salt, peber, olie, krydderier ...) that is left out of the price. */
export function hasExcludedPantry(recipe: Pick<Recipe, 'ingredients'> | null | undefined): boolean {
  return (recipe?.ingredients ?? []).some((i) => isPantry(String(i?.name ?? '')));
}

/** The first price is fetched at once (the user just asked); later ones wait for the stepper to settle. */
export const repriceDelay = (hasShownPrice: boolean) => (hasShownPrice ? REPRICE_DELAY_MS : 0);

export type PriceCopy = {
  headline: string;
  perPerson: string | null;
  estimated: string | null;
  unpriced: string | null;
  pantry: string | null;
};

export function buildPriceCopy(summary: Summary, persons: number, pantryExcluded: boolean): PriceCopy {
  const priced = summary.pricedCount > 0 && summary.totalKr > 0;
  const per = priced ? perPersonKr(summary.totalKr, persons) : null;
  const est = roundKr(summary.estimatedKr);
  return {
    headline: priced ? `Ca. ${krText(summary.totalKr)} for ${personsText(persons)}` : 'Ingen af ingredienserne kunne prissættes',
    perPerson: per !== null && roundKr(per) > 0 ? `ca. ${krText(per)} pr. person` : null,
    estimated: priced && est > 0 ? `heraf ca. ${krText(est)} er skøn` : null,
    unpriced: priced && summary.unpricedCount > 0 ? `${summary.unpricedCount} ${summary.unpricedCount === 1 ? 'ingrediens' : 'ingredienser'} uden pris` : null,
    pantry: pantryExcluded ? 'Uden salt, peber, olie og krydderier' : null,
  };
}
