import { Barcode, BookOpen, Camera, History, Plus, Star, Trash2, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { num } from '../lib/budget/form';
import {
  confidenceFor, confidenceLabels, gramsOf, itemsEaten, mealLabel, mealTypeAt, mealTypes, recentItems, sameAsYesterday, searchFoods, sumItems, titleFor,
  type Favorite, type Food, type Item, type Meal, type MealSource, type MealType,
} from '../lib/food/model';
import { photoErrorMessage, photoItems, pickedItem, type PhotoLine } from '../lib/food/photo';
import { PhotoError } from '../lib/food/photo-client';
import { addDays, longDate, type IsoDate } from '../lib/madplan/dates';
import type { Person } from '../lib/people';
import { fold } from '../lib/recipes/filter';
import type { Recipe } from '../lib/recipes/model';
import type { LogActions } from '../lib/uge/use-uge';
import { Button } from '../ui/button';
import { Card, CardRow } from '../ui/card';
import { Chip } from '../ui/chip';
import { Field } from '../ui/field';
import { Icon } from '../ui/icon';
import { Sheet, SheetContent, SheetHeader } from '../ui/sheet';
import { BarcodeScanner } from './BarcodeScanner';
import { Labelled } from './GoalForm';
import { FoodPicker, gramsOk, Hit, IngredientRows, MAX_ITEMS, toItem, toRow, useFoods, whole, type Row } from './Ingredients';

type Props = {
  date: IsoDate; now: string; person: Person; meals: readonly Meal[]; favorites: readonly Favorite[];
  /** The meal being changed; null for a new one. */
  meal: Meal | null;
  actions: LogActions; onClose: () => void;
  /** Recipes to start from, the day's planned one first. Picking one closes this sheet. */
  recipes: readonly Recipe[]; onRecipe: (recipe: Recipe, type: MealType, time: string) => void;
};

/** "Log frokost": find foods in any of the ways, adjust the grams, and save. The body mounts on opening, so it starts fresh. */
export function LogSheet({ open, ...props }: Props & { open: boolean }) {
  const [started, setStarted] = useState(false);
  return (
    <Sheet open={open} onOpenChange={(o) => { if (!o) props.onClose(); }}>
      {/* A tap beside the sheet must not throw away ingredients that are already entered. */}
      <SheetContent aria-describedby={undefined} onInteractOutside={(e) => { if (started) e.preventDefault(); }}>
        <Body {...props} onStarted={setStarted} />
      </SheetContent>
    </Sheet>
  );
}

function Body({ date, now, person, meals, favorites, meal, actions, onClose, recipes, onRecipe, onStarted }: Props & { onStarted: (v: boolean) => void }) {
  const [type, setType] = useState<MealType>(meal?.type ?? mealTypeAt(now));
  const [time, setTime] = useState(meal?.time ?? now);
  const [rows, setRows] = useState<Row[]>(() => (meal ? meal.items.map(toRow) : []));
  const [source, setSource] = useState<MealSource | null>(meal?.source ?? null);
  const [name, setName] = useState<string | null>(null);
  const [tool, setTool] = useState<'barcode' | 'favorites' | 'own' | 'recipe' | null>(null);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const foods = useFoods(actions.foods);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const listId = useId();
  const picker = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  /** Lines from the photo that are not in the food table. They count as nothing until a food is picked. */
  const [missing, setMissing] = useState<PhotoLine[]>([]);
  const [unsure, setUnsure] = useState(meal?.source === 'photo' && meal.confidence === 'low');

  useEffect(() => onStarted(rows.length > 0), [rows.length, onStarted]);

  const recent = useMemo(() => recentItems(meals, person), [meals, person]);
  const hits = useMemo(() => (searching || query ? searchFoods(query, Array.isArray(foods) ? foods : [], recent) : []), [searching, query, foods, recent]);
  const words = fold(query).split(/\s+/).filter(Boolean);
  const favoriteHits = words.length === 0 ? [] : favorites.filter((f) => words.every((w) => fold(f.name).includes(w))).slice(0, 5);
  const yesterday = sameAsYesterday(meals, person, type, addDays(date, -1));

  const items: Item[] = rows.map(toItem);
  const valid = items.length > 0 && items.every((i) => gramsOk(i.g));
  const counted = items.filter((i) => gramsOk(i.g));
  const totals = sumItems(counted);
  const confidence = confidenceFor(source ?? 'search', items, unsure || missing.length > 0);

  const add = (added: Item[], from: MealSource, title?: string) => {
    if (rows.length + added.length > MAX_ITEMS) return setNote(`Et måltid kan højst have ${MAX_ITEMS} ingredienser.`);
    setRows((r) => [...r, ...added.map(toRow)]);
    // The first thing added names the meal and says where it came from.
    if (rows.length === 0) { setSource(from); setName(title ?? null); }
    // Estimated grams make the whole meal an estimate.
    else if (from === 'photo') setSource('photo');
    setQuery('');
    setSearching(false);
    setTool(null);
    setNote(null);
  };

  const readPhoto = async (file: File) => {
    setBusy(true);
    setReading(true);
    setNote(null);
    setTool(null);
    try {
      const [photo, table] = await Promise.all([actions.readPhoto(file), actions.foods()]);
      const found = photoItems(photo.ingredients, table);
      add(found.flatMap((i) => (i.food ? [{ ...i.food, g: i.g }] : [])), 'photo', photo.title || undefined);
      setMissing((m) => [...m, ...photo.ingredients.filter((l) => found.some((i) => !i.food && i.name === l.name))]);
      if (found.some((i) => !i.sure)) setUnsure(true);
    } catch (e) {
      setNote(e instanceof PhotoError ? e.message : photoErrorMessage(undefined));
    } finally {
      setBusy(false);
      setReading(false);
    }
  };

  const scan = async (code: string) => {
    setBusy(true);
    setNote(null);
    try {
      const hit = await actions.lookUp(code);
      if (hit) add([{ ...hit.food, g: hit.g }], 'barcode');
      else setNote('Varen findes ikke med kalorier i Open Food Facts. Tilføj den selv fra pakken.');
    } catch {
      setNote('Open Food Facts svarer ikke lige nu. Prøv igen, eller tilføj varen selv.');
    } finally {
      setBusy(false);
    }
  };

  const title = name ?? (meal && rows.length === meal.items.length && rows.every((r, i) => r.food.name === meal.items[i].name) ? meal.title : titleFor(items));

  const save = async () => {
    if (!valid || busy || !time) return;
    setBusy(true);
    const totalG = Math.round(gramsOf(items) * 10) / 10;
    const ok = await actions.save({
      id: meal?.id ?? crypto.randomUUID(), date, time, type, source: source ?? 'search', title, confidence, recipeId: meal?.recipeId ?? null,
      totalG, items, portions: [{ person, portionG: totalG }],
    });
    setBusy(false);
    if (ok) onClose();
  };
  const favorite = async () => {
    setBusy(true);
    await actions.addFavorite(title, items);
    setBusy(false);
  };

  return (
    <>
      <SheetHeader title={`${meal ? 'Ret' : 'Log'} ${mealLabel(type).toLocaleLowerCase('da')}`} eyebrow={longDate(date)} />
      <div className="flex flex-col gap-sp-gap">
        <div role="group" aria-label="Måltid" className="flex gap-1">
          {mealTypes.map((t) => <Chip key={t.value} selected={type === t.value} className="min-w-0 flex-1 px-1" onClick={() => setType(t.value)}>{t.label}</Chip>)}
        </div>

        <input ref={picker} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-label="Foto af maden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void readPhoto(f); }} />
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" className="col-span-2" disabled={busy} onClick={() => picker.current?.click()}><Icon icon={Camera} />{reading ? 'Ser på billedet …' : 'Foto'}</Button>
          <Chip selected={tool === 'barcode'} className="gap-2 px-2" onClick={() => setTool(tool === 'barcode' ? null : 'barcode')}><Icon icon={Barcode} />Stregkode</Chip>
          <Chip selected={tool === 'favorites'} className="gap-2 px-2" onClick={() => setTool(tool === 'favorites' ? null : 'favorites')}><Icon icon={Star} />Go-to</Chip>
          <Button variant="outline" className="px-2" disabled={!yesterday || busy} onClick={() => yesterday && add(itemsEaten(yesterday, person), 'copy', yesterday.title)}><Icon icon={History} />Som i går</Button>
          <Chip selected={tool === 'recipe'} className="gap-2 px-2" disabled={recipes.length === 0 || rows.length > 0} onClick={() => setTool(tool === 'recipe' ? null : 'recipe')}><Icon icon={BookOpen} />Fra opskrift</Chip>
        </div>

        {tool === 'barcode' && <BarcodeScanner busy={busy} onCode={(c) => void scan(c)} />}
        {tool === 'favorites' && <Favorites favorites={favorites} busy={busy} onPick={(f) => add(f.items, 'favorite', f.name)} onRemove={async (f) => { setBusy(true); await actions.removeFavorite(f); setBusy(false); }} />}
        {tool === 'recipe' && <Recipes recipes={recipes} onPick={(r) => onRecipe(r, type, time || now)} />}
        {tool === 'own' && <OwnFood name={query} onAdd={(i) => add([i], 'search')} />}
        {note && <p role="alert" className="sp-small text-sp-danger">{note}</p>}

        <div className="flex flex-col gap-2">
          <Field label="Søg efter mad" placeholder="Søg efter mad" type="search" autoComplete="off" value={query} aria-controls={listId} onFocus={() => { setSearching(true); setTool(null); }} onChange={(e) => setQuery(e.target.value)} />
          {foods === 'error' && <p role="alert" className="sp-small text-sp-danger">Fødevarelisten kunne ikke hentes. Go-to, stregkode og egne tal virker stadig.</p>}
          <div id={listId}>
            {(hits.length > 0 || favoriteHits.length > 0) && (
              <Card className="max-h-72 overflow-y-auto py-0">
                {!query && <p className="sp-caption pt-3 text-sp-muted">Senest brugt</p>}
                <ul>
                  {favoriteHits.map((f) => (
                    <CardRow key={f.id}>
                      <Hit name={f.name} detail={`Go-to · ${whole(sumItems(f.items).kcal)} kcal`} onClick={() => add(f.items, 'favorite', f.name)} />
                    </CardRow>
                  ))}
                  {hits.map((h) => (
                    <CardRow key={h.food.ref ?? h.food.name}>
                      <Hit name={h.food.name} detail={`${whole(h.food.kcal)} kcal pr. 100 g${h.recent && query ? ' · Brugt før' : ''}`} onClick={() => add([{ ...h.food, g: h.g }], 'search')} />
                    </CardRow>
                  ))}
                </ul>
              </Card>
            )}
            {query.trim() && hits.length === 0 && favoriteHits.length === 0 && foods !== 'error' && (
              <p className="sp-small text-sp-muted">{foods === 'loading' ? 'Henter fødevarer…' : 'Ingen fødevarer passer. Prøv et kortere ord, eller tilføj den selv.'}</p>
            )}
          </div>
          {tool !== 'own' && <Button variant="quiet" className="self-start" onClick={() => { setTool('own'); setSearching(false); }}><Icon icon={Plus} />Tilføj med egne tal</Button>}
        </div>

        {missing.length > 0 && (
          <Card className="flex flex-col gap-3">
            <p className="sp-body-strong">Ikke fundet i fødevarelisten</p>
            <p className="sp-small text-sp-muted">Tæller ikke med, før du vælger en fødevare.</p>
            {missing.map((l) => (
              <div key={l.name} className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <p className="sp-body min-w-0 flex-1 break-words">{l.name} · ca. {whole(l.grams)} g</p>
                  <Button variant="icon" aria-label={`Fjern ${l.name}`} onClick={() => setMissing((m) => m.filter((x) => x !== l))}><Icon icon={X} /></Button>
                </div>
                <FoodPicker foods={foods} label={`Vælg fødevare for ${l.name}`} inCard onPick={(food) => { add([pickedItem(l, food)], 'photo', name ?? undefined); setMissing((m) => m.filter((x) => x !== l)); }} />
              </div>
            ))}
          </Card>
        )}

        {rows.length > 0 && (
          <Card className="flex flex-col gap-2">
            <IngredientRows rows={rows} onChange={setRows} />
            <p className="sp-body-strong" aria-live="polite">I alt {whole(totals.kcal)} kcal · {whole(totals.protein)} g protein</p>
            <p className="sp-caption text-sp-muted">Kulhydrat {whole(totals.carbs)} g · Fedt {whole(totals.fat)} g · Sikkerhed: {confidenceLabels[confidence]}</p>
            {source === 'photo' && <p className="sp-caption text-sp-muted">Mængderne er et skøn ud fra billedet. Ret dem, hvis du ved bedre. Tilberedt kød og fisk står som rå vægt, ligesom i fødevarelisten.</p>}
          </Card>
        )}

        <Labelled label="Klokkeslæt">
          <input className="sp-input h-12.5 w-40 rounded-sp-pill bg-sp-surface px-5 text-sp-ink" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </Labelled>

        <div className="flex gap-2">
          <Button variant="outline" disabled={!valid || busy} onClick={() => void favorite()}>Gem som go-to</Button>
          <Button className="min-w-0 flex-1" disabled={!valid || busy || !time} onClick={() => void save()}>{meal ? 'Gem' : 'Log måltid'}</Button>
        </div>
        {meal && <Button variant="quiet" disabled={busy} onClick={() => { actions.remove(meal); onClose(); }}><Icon icon={Trash2} />Slet måltidet</Button>}
        <p className="sp-caption text-sp-muted">
          Næringstal: <a className="underline" href="https://frida.fooddata.dk" target="_blank" rel="noreferrer">Frida 6.1, DTU Fødevareinstituttet</a> (CC BY 4.0).
          Stregkoder: <a className="underline" href="https://openfoodfacts.org" target="_blank" rel="noreferrer">Open Food Facts</a> (ODbL).
          Fotoet sendes til Claude for at blive læst og gemmes ikke i appen.
        </p>
      </div>
    </>
  );
}

function Recipes({ recipes, onPick }: { recipes: readonly Recipe[]; onPick: (r: Recipe) => void }) {
  const [query, setQuery] = useState('');
  const words = fold(query).split(/\s+/).filter(Boolean);
  const hits = recipes.filter((r) => words.every((w) => fold(r.title).includes(w))).slice(0, 25);
  return (
    <div className="flex flex-col gap-2">
      <Field label="Søg efter opskrift" placeholder="Søg efter opskrift" type="search" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} />
      {hits.length === 0 ? <p className="sp-small text-sp-muted">Ingen opskrifter passer.</p> : (
        <Card className="max-h-72 overflow-y-auto py-0">
          <ul aria-label="Opskrifter">{hits.map((r) => <CardRow key={r.id}><Hit name={r.title} detail={`Opskrift til ${r.base_servings} personer`} onClick={() => onPick(r)} /></CardRow>)}</ul>
        </Card>
      )}
    </div>
  );
}

function Favorites({ favorites, busy, onPick, onRemove }: { favorites: readonly Favorite[]; busy: boolean; onPick: (f: Favorite) => void; onRemove: (f: Favorite) => void }) {
  if (favorites.length === 0) return <p className="sp-small text-sp-muted">Ingen go-to-måltider endnu. Sæt en portion sammen, og tryk Gem som go-to, eller skriv tallene under Opskrifter.</p>;
  return (
    <Card className="py-0">
      <ul aria-label="Go-to-måltider">
        {favorites.map((f) => (
          <CardRow key={f.id} className="flex items-center gap-2">
            <div className="min-w-0 flex-1"><Hit name={f.name} detail={`${whole(sumItems(f.items).kcal)} kcal`} onClick={() => onPick(f)} /></div>
            <Button variant="icon" aria-label={`Slet go-to-måltidet ${f.name}`} disabled={busy} onClick={() => onRemove(f)}><Icon icon={Trash2} /></Button>
          </CardRow>
        ))}
      </ul>
    </Card>
  );
}

/** A food typed from the package: per 100 g, as the label states it. */
function OwnFood({ name: first, onAdd }: { name: string; onAdd: (item: Item) => void }) {
  const [name, setName] = useState(first);
  const [f, setF] = useState({ g: '100', kcal: '', protein: '', carbs: '', fat: '' });
  const n = { g: num(f.g), kcal: num(f.kcal), protein: num(f.protein || '0'), carbs: num(f.carbs || '0'), fat: num(f.fat || '0') };
  const inRange = (v: number, max: number) => v >= 0 && v <= max;
  const ok = name.trim() !== '' && gramsOk(n.g) && inRange(n.kcal, 950) && [n.protein, n.carbs, n.fat].every((v) => inRange(v, 100));
  const field = (k: keyof typeof f, label: string) => (
    <Labelled label={label}>
      <input className="sp-input h-sp-target w-full rounded-sp-pill bg-sp-bg px-4 text-sp-ink" inputMode="decimal" autoComplete="off" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </Labelled>
  );
  return (
    <Card>
      <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); if (ok) onAdd({ ref: null, name: name.trim(), ...n }); }}>
        <Labelled label="Navn">
          <input className="sp-input h-sp-target w-full rounded-sp-pill bg-sp-bg px-4 text-sp-ink" maxLength={200} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
        </Labelled>
        <p className="sp-caption text-sp-muted">Tal pr. 100 g, som de står på pakken.</p>
        <div className="grid grid-cols-2 gap-2">
          {field('kcal', 'Kalorier (kcal)')}
          {field('protein', 'Protein (g)')}
          {field('carbs', 'Kulhydrat (g)')}
          {field('fat', 'Fedt (g)')}
          {field('g', 'Du spiser (g)')}
        </div>
        <Button type="submit" inCard disabled={!ok}>Tilføj</Button>
      </form>
    </Card>
  );
}
