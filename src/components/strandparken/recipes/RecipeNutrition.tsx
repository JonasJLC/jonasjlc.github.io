import { ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { num } from '../lib/budget/form';
import { scaled } from '../lib/food/goto';
import type { Food, Item } from '../lib/food/model';
import { foodMap, isMissing, itemsFrom, linesFor, NOT_COUNTED, perPerson, type Line } from '../lib/food/recipe';
import { loadFoods } from '../lib/food/repo';
import type { Recipe } from '../lib/recipes/model';
import { formatQuantity } from '../lib/recipes/scale';
import { FoodPicker, GramInput, gramsOk, useFoods, whole } from '../sundhed/Ingredients';
import { Button } from '../ui/button';
import { Card, CardRow } from '../ui/card';
import { Icon } from '../ui/icon';
import { Sheet, SheetContent, SheetHeader } from '../ui/sheet';

type Props = {
  recipe: Recipe;
  /** Saves which food an ingredient is; returns false after telling the person that it failed. Null when it cannot be changed. */
  onLink: ((ingredientId: string, foodRef: string | null, foodG: number | null) => Promise<boolean>) | null;
  /** Saves one portion as a go-to meal; returns false after telling the person that it failed. Null or left out: not offered. */
  onGoTo?: ((portion: Item[]) => Promise<boolean>) | null;
  /** The demo passes its own; the app reads Frida. */
  foodsFrom?: () => Promise<Food[]>;
};

/** Kcal and macros per person, worked out from the ingredients, and a sheet that shows and changes what each one is counted as. */
export function RecipeNutrition({ recipe, onLink, onGoTo = null, foodsFrom = loadFoods }: Props) {
  const foods = useFoods(foodsFrom);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [saved, setSaved] = useState<'no' | 'busy' | 'yes'>('no');
  const lines = useMemo(() => (Array.isArray(foods) ? linesFor(recipe, recipe.base_servings, foodMap(foods)) : null), [foods, recipe]);
  if (!lines || lines.length === 0) return null; // nothing to say yet, or the food list could not be fetched
  const { nutrition: n, missing } = perPerson(lines, recipe.base_servings);
  return (
    <>
      <button type="button" className="flex min-h-sp-target items-center justify-between gap-3 text-left active:opacity-60" onClick={() => setOpen(true)}>
        <span className="min-w-0">
          <span className="sp-body-strong block">{n.kcal > 0 ? `Ca. ${whole(n.kcal)} kcal pr. person` : 'Næringsindhold mangler'}</span>
          <span className="sp-caption block text-sp-muted">Protein {whole(n.protein)} g · Kulhydrat {whole(n.carbs)} g · Fedt {whole(n.fat)} g{missing.length > 0 && ` · ${missing.length} ${missing.length === 1 ? 'ingrediens' : 'ingredienser'} mangler`}</span>
        </span>
        <Icon icon={ChevronRight} className="shrink-0 text-sp-muted" />
      </button>
      {onGoTo && n.kcal > 0 && missing.length === 0 && (
        <Button variant="outline" className="self-start" disabled={saved !== 'no'} onClick={() => { setSaved('busy'); void onGoTo(scaled(itemsFrom(lines), 1 / recipe.base_servings)).then((ok) => setSaved(ok ? 'yes' : 'no')); }}>{saved === 'yes' ? 'Gemt som go-to' : 'Gem 1 portion som go-to'}</Button>
      )}
      <Sheet open={open} onOpenChange={(o) => { setOpen(o); setEditing(null); }}>
        <SheetContent>
          <SheetHeader title="Næringsindhold" eyebrow={`Hele opskriften til ${recipe.base_servings} personer. ${onLink ? 'Tryk på en ingrediens for at ændre den.' : ''}`} />
          <div className="flex flex-col gap-sp-gap">
            <Card className="py-1">
              <ul aria-label="Ingredienser">
                {lines.map((l, i) => (
                  <CardRow key={l.id}>
                    <button type="button" disabled={!onLink} aria-expanded={editing === l.id} className="flex min-h-sp-target w-full items-baseline justify-between gap-3 py-2.5 text-left active:opacity-60" onClick={() => setEditing(editing === l.id ? null : l.id)}>
                      <span className="min-w-0">
                        <span className="sp-body block break-words">{[formatQuantity(recipe.ingredients[i].amount, recipe.ingredients[i].unit), l.name].filter(Boolean).join(' ')}</span>
                        <span className={`sp-caption block ${isMissing(l) ? 'text-sp-danger' : 'text-sp-muted'}`}>{about(l)}</span>
                      </span>
                      <span className="sp-body-strong sp-figures shrink-0">{l.food && l.g ? `${whole((l.food.kcal * l.g) / 100)} kcal` : l.counted ? 'Mangler' : '–'}</span>
                    </button>
                    {editing === l.id && onLink && <Edit line={l} recipe={recipe} foods={foods} onSave={async (ref, g) => { if (await onLink(l.id, ref, g)) setEditing(null); }} />}
                  </CardRow>
                ))}
              </ul>
            </Card>
            <p className="sp-caption text-sp-muted">Næringstal: <a className="underline" href="https://frida.fooddata.dk" target="_blank" rel="noreferrer">Frida 6.1, DTU Fødevareinstituttet</a> (CC BY 4.0). Tallene er for rå ingredienser og er et skøn.</p>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

const about = (l: Line) => (!l.counted ? 'Regnes ikke med' : !l.food ? 'Vælg en fødevare' : l.g ? `${l.food.name} · ${whole(l.g)} g` : `${l.food.name} · skriv vægten`);

function Edit({ line, recipe, foods, onSave }: { line: Line; recipe: Recipe; foods: ReturnType<typeof useFoods>; onSave: (ref: string | null, g: number | null) => Promise<void> }) {
  const saved = recipe.ingredients.find((i) => i.id === line.id)!;
  const first = line.g === null ? '' : String(line.g).replace('.', ',');
  const [food, setFood] = useState<Food | null>(line.food);
  const [grams, setGrams] = useState(first);
  const [busy, setBusy] = useState(false);
  const g = num(grams);
  const save = async (ref: string | null, weight: number | null) => { setBusy(true); await onSave(ref, weight); setBusy(false); };
  // The app's own weight is not written down as the person's choice, so a changed amount in the recipe still counts.
  const weight = grams === first ? saved.food_g : Math.round(g * 10) / 10;
  const ref = food && food.ref !== line.food?.ref ? food.ref : saved.food_ref === NOT_COUNTED ? food?.ref ?? null : saved.food_ref;
  return (
    <div className="flex flex-col gap-2 pb-3">
      <FoodPicker inCard foods={foods} label="Søg efter fødevare" onPick={setFood} />
      <div className="flex items-center justify-between gap-2">
        <span className="sp-body min-w-0 break-words">{food?.name ?? 'Ingen fødevare valgt'}</span>
        <GramInput label={`Gram ${line.name}`} value={grams} invalid={grams !== '' && !gramsOk(g)} onChange={setGrams} />
      </div>
      <p className="sp-caption text-sp-muted">Fødevaren gælder i alle jeres opskrifter med {line.name}. Vægten gælder kun her.</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy || !food || !gramsOk(g)} onClick={() => void save(ref, weight)}>Gem</Button>
        {line.counted && <Button variant="quiet" disabled={busy} onClick={() => void save(NOT_COUNTED, null)}>Regn ikke med</Button>}
        {(saved.food_ref || saved.food_g) && <Button variant="quiet" disabled={busy} onClick={() => void save(null, null)}>Brug appens valg</Button>}
      </div>
    </div>
  );
}
