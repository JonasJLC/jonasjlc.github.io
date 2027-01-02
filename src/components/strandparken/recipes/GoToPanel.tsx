import { Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { num } from '../lib/budget/form';
import { clock } from '../lib/clock';
import { goToMeal, portionItem, portionSizes, scaled } from '../lib/food/goto';
import { mealTypeAt, mealTypes, sumItems, type Favorite, type Item, type MealType } from '../lib/food/model';
import { deleteFavorite, loadFavorites, saveFavorite, saveMeal, updateFavorite } from '../lib/food/repo';
import { todayIso } from '../lib/madplan/dates';
import type { Person } from '../lib/people';
import { gramsOk, IngredientRows, toItem, toRow, whole } from '../sundhed/Ingredients';
import { Labelled } from '../sundhed/GoalForm';
import { Button } from '../ui/button';
import { Card, CardRow } from '../ui/card';
import { Chip } from '../ui/chip';
import { Icon } from '../ui/icon';
import { Sheet, SheetContent, SheetHeader } from '../ui/sheet';
import { notify } from '../ui/toast';

const byName = (all: readonly Favorite[]) => [...all].sort((a, b) => a.name.localeCompare(b.name, 'da'));

/** Opskrifter › Go-to, with the signed-in person's own meals. */
export function GoToPanel({ householdId, person }: { householdId: string; person: Person }) {
  const [list, setList] = useState<Favorite[] | 'loading' | 'error'>('loading');
  const load = useCallback(() => { setList('loading'); loadFavorites(person).then(setList).catch(() => setList('error')); }, [person]);
  useEffect(load, [load]);
  const attempt = async (work: () => Promise<void>, done: string) => {
    try { await work(); notify(done); return true; } catch { notify('Det lykkedes ikke. Prøv igen.'); return false; }
  };
  const change = (fn: (all: Favorite[]) => Favorite[]) => setList((l) => (Array.isArray(l) ? byName(fn(l)) : l));
  if (list === 'loading') return <div aria-busy="true" aria-label="Henter go-to-måltider" className="h-52 rounded-sp-card bg-sp-track" />;
  if (list === 'error') return <Card className="flex flex-col gap-sp-gap"><p role="alert" className="sp-body">Go-to-måltiderne kunne ikke hentes.</p><Button variant="outline" onClick={load}>Prøv igen</Button></Card>;
  return (
    <GoToList
      list={list}
      onLog={(f, factor, type) => attempt(() => saveMeal(goToMeal(f, { id: crypto.randomUUID(), person, date: todayIso(), time: clock(), factor, type })), `${f.name} er logget i dag.`)}
      onSave={(f) => attempt(async () => {
        if (f.id) { await updateFavorite({ ...f, id: f.id }); change((all) => all.map((x) => (x.id === f.id ? { ...f, id: x.id } : x))); return; }
        const saved = await saveFavorite(householdId, person, f.name, f.items);
        change((all) => [...all, saved]);
      }, 'Gemt som go-to-måltid.')}
      onDelete={(f) => attempt(async () => { await deleteFavorite(f.id); change((all) => all.filter((x) => x.id !== f.id)); }, 'Go-to-måltidet er slettet.')}
    />
  );
}

type Draft = { id: string | null; name: string; items: Item[] };
type ListProps = {
  list: readonly Favorite[];
  /** All three return false after telling the person that it failed. */
  onLog: (f: Favorite, factor: number, type: MealType) => Promise<boolean>;
  onSave: (f: Draft) => Promise<boolean>; onDelete: (f: Favorite) => Promise<boolean>;
};

/** The list without the network, so the demo can show it. */
export function GoToList({ list, onLog, onSave, onDelete }: ListProps) {
  const [logging, setLogging] = useState<Favorite | null>(null);
  const [editing, setEditing] = useState<Draft | null>(null);
  return (
    <>
      <Button onClick={() => setEditing({ id: null, name: '', items: [] })}><Icon icon={Plus} />Nyt go-to-måltid</Button>
      {list.length === 0 ? (
        <p className="sp-body text-sp-muted">Ingen endnu. Skriv kalorierne i en portion her, eller åbn en opskrift og tryk Gem som go-to. Så kan du logge måltidet med ét tryk.</p>
      ) : (
        <Card className="py-0">
          <ul aria-label="Go-to-måltider">
            {list.map((f) => {
              const n = sumItems(f.items);
              return (
                <CardRow key={f.id}>
                  <button type="button" className="flex min-h-sp-row w-full items-center justify-between gap-3 py-2 text-left active:opacity-60" onClick={() => setLogging(f)}>
                    <span className="min-w-0">
                      <span className="sp-body-strong block break-words">{f.name}</span>
                      <span className="sp-caption block text-sp-muted">{whole(n.kcal)} kcal pr. portion · {whole(n.protein)} g protein</span>
                    </span>
                    <span className="sp-button-sm shrink-0 text-sp-primary">Log</span>
                  </button>
                </CardRow>
              );
            })}
          </ul>
        </Card>
      )}
      <Sheet open={logging !== null} onOpenChange={(o) => { if (!o) setLogging(null); }}>
        <SheetContent aria-describedby={undefined}>
          {logging && <LogPortion favorite={logging} onLog={onLog} onClose={() => setLogging(null)} onEdit={() => { setEditing(logging); setLogging(null); }} onDelete={onDelete} />}
        </SheetContent>
      </Sheet>
      <Sheet open={editing !== null} onOpenChange={(o) => { if (!o) setEditing(null); }}>
        <SheetContent aria-describedby={undefined}>
          {editing && <Editor draft={editing} onSave={onSave} onClose={() => setEditing(null)} />}
        </SheetContent>
      </Sheet>
    </>
  );
}

function LogPortion({ favorite: f, onLog, onClose, onEdit, onDelete }: { favorite: Favorite; onLog: ListProps['onLog']; onClose: () => void; onEdit: () => void; onDelete: ListProps['onDelete'] }) {
  const [factor, setFactor] = useState(1);
  const [type, setType] = useState<MealType>(() => mealTypeAt(clock()));
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<boolean>) => { setBusy(true); const ok = await work(); setBusy(false); if (ok) onClose(); };
  return (
    <>
      <SheetHeader title={f.name} />
      <div className="flex flex-col gap-sp-gap">
        <div role="group" aria-label="Portioner" className="flex gap-1">
          {portionSizes.map((p) => <Chip key={p.value} selected={factor === p.value} aria-label={`${p.label} portion`} className="min-w-0 flex-1 px-1" onClick={() => setFactor(p.value)}>{p.label}</Chip>)}
        </div>
        <div role="group" aria-label="Måltid" className="flex gap-1">
          {mealTypes.map((t) => <Chip key={t.value} selected={type === t.value} className="min-w-0 flex-1 px-1" onClick={() => setType(t.value)}>{t.label}</Chip>)}
        </div>
        <Button disabled={busy} onClick={() => void run(() => onLog(f, factor, type))}>Log {whole(sumItems(scaled(f.items, factor)).kcal)} kcal i dag</Button>
        <div className="flex justify-between">
          <Button variant="quiet" disabled={busy} onClick={onEdit}>Ret måltidet</Button>
          <Button variant="quiet" disabled={busy} onClick={() => void run(() => onDelete(f))}><Icon icon={Trash2} />Slet</Button>
        </div>
      </div>
    </>
  );
}

const text = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');
const input = 'sp-input h-12.5 w-full rounded-sp-pill bg-sp-surface px-5 text-sp-ink';

/** One portion: its numbers when it is one line typed by hand, else its ingredients. */
function Editor({ draft, onSave, onClose }: { draft: Draft; onSave: ListProps['onSave']; onClose: () => void }) {
  const typed = draft.items.length === 0 || (draft.items.length === 1 && draft.items[0].ref === null);
  const n = sumItems(draft.items);
  const shown = (v: number) => (draft.items.length === 0 ? '' : text(v));
  const [name, setName] = useState(draft.name);
  const [f, setF] = useState({ g: shown(draft.items[0]?.g ?? 0), kcal: shown(n.kcal), protein: shown(n.protein), carbs: shown(n.carbs), fat: shown(n.fat) });
  const [rows, setRows] = useState(() => draft.items.map(toRow));
  const [busy, setBusy] = useState(false);
  const item = portionItem(name, num(f.g), { kcal: num(f.kcal), protein: num(f.protein || '0'), carbs: num(f.carbs || '0'), fat: num(f.fat || '0') });
  const items = typed ? (item ? [item] : []) : rows.map(toItem);
  const ok = name.trim() !== '' && items.length > 0 && items.every((i) => gramsOk(i.g));
  const filled = f.g !== '' && f.kcal !== '' && name.trim() !== '';
  const field = (k: keyof typeof f, label: string) => (
    <Labelled label={label}><input className={input} inputMode="decimal" autoComplete="off" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Labelled>
  );
  return (
    <>
      <SheetHeader title={draft.id ? 'Ret go-to-måltid' : 'Nyt go-to-måltid'} />
      <form className="flex flex-col gap-sp-gap" onSubmit={(e) => { e.preventDefault(); if (!ok || busy) return; setBusy(true); void onSave({ id: draft.id, name: name.trim(), items }).then((saved) => { setBusy(false); if (saved) onClose(); }); }}>
        <Labelled label="Navn"><input className={input} maxLength={200} autoComplete="off" placeholder="Kyllingewrap" value={name} onChange={(e) => setName(e.target.value)} /></Labelled>
        {typed ? (
          <>
            <p className="sp-small text-sp-muted">Tal for én portion. Vægten bruges til at fordele kalorierne, så vej portionen én gang.</p>
            <div className="grid grid-cols-2 gap-2">
              {field('kcal', 'Kalorier (kcal)')}
              {field('g', 'Vægt (g)')}
              {field('protein', 'Protein (g)')}
              {field('carbs', 'Kulhydrat (g)')}
              {field('fat', 'Fedt (g)')}
            </div>
            {filled && !item && <p role="alert" className="sp-small text-sp-danger">Tallene passer ikke til vægten. Tjek, at alt er for hele portionen.</p>}
          </>
        ) : (
          <Card className="flex flex-col gap-2">
            <IngredientRows rows={rows} onChange={setRows} />
            <p className="sp-body-strong" aria-live="polite">{whole(sumItems(items.filter((i) => gramsOk(i.g))).kcal)} kcal pr. portion</p>
          </Card>
        )}
        <Button type="submit" disabled={!ok || busy}>Gem</Button>
      </form>
    </>
  );
}
