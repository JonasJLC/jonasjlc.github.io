import { useEffect, useMemo, useState } from 'react';
import { clearPriceCache, priceItems, PriceError } from '../lib/prices/client';
import { itemsFromRecipe, summarise, type PriceResult } from '../lib/prices/model';
import { buildPriceCopy, hasExcludedPantry, repriceDelay } from '../lib/prices/recipe-view';
import type { Recipe } from '../lib/recipes/model';
import { Button } from '../ui/button';

type Shown = { result: PriceResult; persons: number };
type Props = { recipe: Pick<Recipe, 'base_servings' | 'ingredients'>; persons: number };

/** On-demand price estimate for the recipe at the current persons value. Nothing is fetched until "Se pris" is pressed. */
export function RecipePrice({ recipe, persons }: Props) {
  const [active, setActive] = useState(false);
  const [shown, setShown] = useState<Shown | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const { items } = useMemo(() => itemsFromRecipe(recipe, persons), [recipe, persons]);
  const itemsKey = JSON.stringify(items);
  const pantry = useMemo(() => hasExcludedPantry(recipe), [recipe]);

  useEffect(() => {
    if (!active || items.length === 0) return;
    let stale = false;
    setLoading(true);
    setError(null);
    const timer = setTimeout(() => {
      priceItems(items, { mode: 'split' }).then(
        (result) => { if (!stale) { setShown({ result, persons }); setLoading(false); } },
        (e: unknown) => { if (!stale) { setError(e instanceof PriceError ? e.message : 'Priserne kunne ikke hentes lige nu. Prøv igen om lidt.'); setLoading(false); } },
      );
    }, repriceDelay(shown !== null));
    return () => { stale = true; clearTimeout(timer); };
    // shown is read only to choose the delay; itemsKey stands in for items.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, itemsKey, attempt]);

  if (items.length === 0) {
    return <p className="sp-recipe-price-note sp-caption text-sp-muted">Ingen ingredienser at prissætte.</p>;
  }

  if (!active) {
    return (
      <div className="sp-recipe-price">
        <Button variant="quiet" className="sp-recipe-price-trigger" onClick={() => setActive(true)}>Se pris</Button>
      </div>
    );
  }

  const copy = shown ? buildPriceCopy(summarise(shown.result), shown.persons, pantry) : null;
  const dim = loading && copy !== null;

  return (
    <section className="sp-recipe-price" aria-label="Prisoverslag">
      {copy && (
        <div className={`sp-recipe-price-result${dim ? ' sp-recipe-price-dim' : ''}`} aria-busy={loading}>
          <p className="sp-body-strong">
            {copy.headline}
            {copy.perPerson && <span className="sp-recipe-price-per text-sp-muted"> ({copy.perPerson})</span>}
          </p>
          {copy.estimated && <p className="sp-caption text-sp-muted">{copy.estimated}</p>}
          {copy.pantry && <p className="sp-caption text-sp-muted">{copy.pantry}</p>}
          {copy.unpriced && <p className="sp-caption text-sp-muted">{copy.unpriced}</p>}
        </div>
      )}
      <p className="sp-recipe-price-status sp-caption text-sp-muted" role="status" aria-live="polite">
        {loading ? (shown ? 'Opdaterer pris …' : 'Henter priser … første gang kan tage op til et minut') : ''}
      </p>
      {error && (
        <div className="sp-recipe-price-error flex flex-wrap items-center gap-2" role="alert">
          <p className="sp-caption text-sp-danger">{error}</p>
          <Button variant="quiet" onClick={() => { clearPriceCache(); setAttempt((n) => n + 1); }}>Prøv igen</Button>
        </div>
      )}
      <p className="sp-caption text-sp-muted">Priser fra Doof, baseret på tilbudsaviser</p>
    </section>
  );
}
