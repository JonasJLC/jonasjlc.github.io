import { Barcode, History, Plus, Star, Trash2, X } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { num } from '../lib/budget/form';
import {
  confidenceFor, confidenceLabels, gramsOf, itemsEaten, mealLabel, mealTypeAt, mealTypes, recentItems, sameAsYesterday, searchFoods, sumItems, titleFor,
  type Favorite, type Food, type Item, type Meal, type MealSource, type MealType,
} from '../lib/food/model';
import type { MealDraft } from '../lib/food/repo';
import { addDays, longDate, type IsoDate } from '../lib/madplan/dates';
import type { Person } from '../lib/people';
import { fold } from '../lib/recipes/filter';
import { Button } from '../ui/button';
import { Card, CardRow } from '../ui/card';
import { Chip } from '../ui/chip';
import { Field } from '../ui/field';
import { Icon } from '../ui/icon';
import { Sheet, SheetContent, SheetHeader } from '../ui/sheet';
import { BarcodeScanner } from './BarcodeScanner';
import { Labelled } from './GoalForm';

const whole = (n: number) => Math.round(n).toLocaleString('da-DK');
const decimal = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');

/** What the sheet needs from the network; the demo passes stand-ins. */
export type LogActions = {
  foods: () => Promise<Food[]>;
  lookUp: (code: string) => Promise<{ food: Food; g: number } | null>;
  /** The three return false after telling the person that it failed. */
  save: (meal: MealDraft) => Promise<boolean>;
  addFavorite: (name: string, items: Item[]) => Promise<boolean>;
  removeFavorite: (favorite: Favorite) => Promise<boolean>;
  remove: (meal: Meal) => void;
};

type Props = {
  date: IsoDate; now: string; person: Person; meals: readonly Meal[]; favorites: readonly Favorite[];
  /** The meal being changed; null for a new one. */
  meal: Meal | null;
  actions: LogActions; onClose: () => void;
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

type Row = { key: number; food: Food; grams: string };
let keys = 0;
const toRow = ({ g, ...food }: Item): Row => ({ key: ++keys, food, grams: decimal(g) });
const MAX_ITEMS = 60;
const gramsOk = (g: number) => g > 0 && g <= 20_000;

function Body({ date, now, person, meals, favorites, meal, actions, onClose, onStarted }: Props & { onStarted: (v: boolean) => void }) {
  const [type, setType] = useState<MealType>(meal?.type ?? mealTypeAt(now));
  const [time, setTime] = useState(meal?.time ?? now);
  const [rows, setRows] = useState<Row[]>(() => (meal ? meal.items.map(toRow) : []));
  const [source, setSource] = useState<MealSource | null>(meal?.source ?? null);
  const [name, setName] = useState<string | null>(null);
  const [tool, setTool] = useState<'barcode' | 'favorites' | 'own' | null>(null);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [foods, setFoods] = useState<Food[] | 'loading' | 'error'>('loading');
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const listId = useId();

  useEffect(() => {
    let gone = false;
    actions.foods().then((f) => { if (!gone) setFoods(f); }).catch(() => { if (!gone) setFoods('error'); });
    return () => { gone = true; };
  }, [actions]);
  useEffect(() => onStarted(rows.length > 0), [rows.length, onStarted]);

  const recent = useMemo(() => recentItems(meals, person), [meals, person]);
  const hits = useMemo(() => (searching || query ? searchFoods(query, Array.isArray(foods) ? foods : [], recent) : []), [searching, query, foods, recent]);
  const words = fold(query).split(/\s+/).filter(Boolean);
  const favoriteHits = words.length === 0 ? [] : favorites.filter((f) => words.every((w) => fold(f.name).includes(w))).slice(0, 5);
  const yesterday = sameAsYesterday(meals, person, type, addDays(date, -1));

  const items: Item[] = rows.map((r) => ({ ...r.food, g: num(r.grams) }));
  const valid = items.length > 0 && items.every((i) => gramsOk(i.g));
  const counted = items.filter((i) => gramsOk(i.g));
  const totals = sumItems(counted);
  const confidence = confidenceFor(source ?? 'search', items);

  const add = (added: Item[], from: MealSource, title?: string) => {
    if (rows.length + added.length > MAX_ITEMS) return setNote(`Et måltid kan højst have ${MAX_ITEMS} ingredienser.`);
    setRows((r) => [...r, ...added.map(toRow)]);
    // The first thing added names the meal and says where it came from.
    if (rows.length === 0) { setSource(from); setName(title ?? null); }
    setQuery('');
    setSearching(false);
    setTool(null);
    setNote(null);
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

        <div className="grid grid-cols-3 gap-2">
          <Chip selected={tool === 'barcode'} className="gap-2 px-2" onClick={() => setTool(tool === 'barcode' ? null : 'barcode')}><Icon icon={Barcode} />Stregkode</Chip>
          <Chip selected={tool === 'favorites'} className="gap-2 px-2" onClick={() => setTool(tool === 'favorites' ? null : 'favorites')}><Icon icon={Star} />Favorit</Chip>
          <Button variant="outline" className="px-2" disabled={!yesterday || busy} onClick={() => yesterday && add(itemsEaten(yesterday, person), 'copy', yesterday.title)}><Icon icon={History} />Som i går</Button>
        </div>

        {tool === 'barcode' && <BarcodeScanner busy={busy} onCode={(c) => void scan(c)} />}
        {tool === 'favorites' && <Favorites favorites={favorites} busy={busy} onPick={(f) => add(f.items, 'favorite', f.name)} onRemove={async (f) => { setBusy(true); await actions.removeFavorite(f); setBusy(false); }} />}
        {tool === 'own' && <OwnFood name={query} onAdd={(i) => add([i], 'search')} />}
        {note && <p role="alert" className="sp-small text-sp-danger">{note}</p>}

        <div className="flex flex-col gap-2">
          <Field label="Søg efter mad" placeholder="Søg efter mad" type="search" autoComplete="off" value={query} aria-controls={listId} onFocus={() => { setSearching(true); setTool(null); }} onChange={(e) => setQuery(e.target.value)} />
          {foods === 'error' && <p role="alert" className="sp-small text-sp-danger">Fødevarelisten kunne ikke hentes. Favoritter, stregkode og egne tal virker stadig.</p>}
          <div id={listId}>
            {(hits.length > 0 || favoriteHits.length > 0) && (
              <Card className="max-h-72 overflow-y-auto py-0">
                {!query && <p className="sp-caption pt-3 text-sp-muted">Senest brugt</p>}
                <ul>
                  {favoriteHits.map((f) => (
                    <CardRow key={f.id}>
                      <Hit name={f.name} detail={`Favorit · ${whole(sumItems(f.items).kcal)} kcal`} onClick={() => add(f.items, 'favorite', f.name)} />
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

        {rows.length > 0 && (
          <Card className="flex flex-col gap-2">
            <ul aria-label="Ingredienser">
              {rows.map((r, i) => (
                <CardRow key={r.key} className="flex items-center gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="sp-body break-words">{r.food.name}</p>
                    <p className="sp-caption text-sp-muted">{gramsOk(items[i].g) ? `${whole((r.food.kcal * items[i].g) / 100)} kcal` : 'Skriv gram'}</p>
                  </div>
                  <label className="flex shrink-0 items-center gap-1">
                    <span className="sr-only">Gram {r.food.name}</span>
                    <input
                      className="sp-input h-sp-target w-20 rounded-sp-pill bg-sp-bg px-3 text-right text-sp-ink" inputMode="decimal" autoComplete="off" value={r.grams}
                      aria-invalid={gramsOk(items[i].g) ? undefined : true} onFocus={(e) => e.target.select()}
                      onChange={(e) => { const grams = e.target.value; setRows((all) => all.map((x) => (x.key === r.key ? { ...x, grams } : x))); }}
                    />
                    <span aria-hidden className="sp-body text-sp-muted">g</span>
                  </label>
                  <Button variant="icon" aria-label={`Fjern ${r.food.name}`} onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}><Icon icon={X} /></Button>
                </CardRow>
              ))}
            </ul>
            <p className="sp-body-strong" aria-live="polite">I alt {whole(totals.kcal)} kcal · {whole(totals.protein)} g protein</p>
            <p className="sp-caption text-sp-muted">Kulhydrat {whole(totals.carbs)} g · Fedt {whole(totals.fat)} g · Sikkerhed: {confidenceLabels[confidence]}</p>
          </Card>
        )}

        <Labelled label="Klokkeslæt">
          <input className="sp-input h-12.5 w-40 rounded-sp-pill bg-sp-surface px-5 text-sp-ink" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </Labelled>

        <div className="flex gap-2">
          <Button variant="outline" disabled={!valid || busy} onClick={() => void favorite()}>Gem som favorit</Button>
          <Button className="min-w-0 flex-1" disabled={!valid || busy || !time} onClick={() => void save()}>{meal ? 'Gem' : 'Log måltid'}</Button>
        </div>
        {meal && <Button variant="quiet" disabled={busy} onClick={() => { actions.remove(meal); onClose(); }}><Icon icon={Trash2} />Slet måltidet</Button>}
        <p className="sp-caption text-sp-muted">
          Næringstal: <a className="underline" href="https://frida.fooddata.dk" target="_blank" rel="noreferrer">Frida 6.1, DTU Fødevareinstituttet</a> (CC BY 4.0).
          Stregkoder: <a className="underline" href="https://openfoodfacts.org" target="_blank" rel="noreferrer">Open Food Facts</a> (ODbL).
        </p>
      </div>
    </>
  );
}

function Hit({ name, detail, onClick }: { name: string; detail: string; onClick: () => void }) {
  return (
    <button type="button" className="flex min-h-sp-target w-full flex-col justify-center py-2 text-left active:bg-sp-track" onClick={onClick}>
      <span className="sp-body">{name}</span>
      <span className="sp-caption text-sp-muted">{detail}</span>
    </button>
  );
}

function Favorites({ favorites, busy, onPick, onRemove }: { favorites: readonly Favorite[]; busy: boolean; onPick: (f: Favorite) => void; onRemove: (f: Favorite) => void }) {
  if (favorites.length === 0) return <p className="sp-small text-sp-muted">Ingen favoritter endnu. Sæt et måltid eller en enkelt vare sammen, og tryk Gem som favorit.</p>;
  return (
    <Card className="py-0">
      <ul aria-label="Favoritter">
        {favorites.map((f) => (
          <CardRow key={f.id} className="flex items-center gap-2">
            <div className="min-w-0 flex-1"><Hit name={f.name} detail={`${whole(sumItems(f.items).kcal)} kcal`} onClick={() => onPick(f)} /></div>
            <Button variant="icon" aria-label={`Slet favoritten ${f.name}`} disabled={busy} onClick={() => onRemove(f)}><Icon icon={Trash2} /></Button>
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
