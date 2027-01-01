import { X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { num } from '../lib/budget/form';
import { searchFoods, type Food, type Item } from '../lib/food/model';
import { Button } from '../ui/button';
import { Card, CardRow } from '../ui/card';
import { Field } from '../ui/field';
import { Icon } from '../ui/icon';

export const whole = (n: number) => Math.round(n).toLocaleString('da-DK');
export const decimal = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');
export const gramsOk = (g: number) => g > 0 && g <= 20_000;
export const MAX_ITEMS = 60;

/** An ingredient being edited: grams are text until they are read. */
export type Row = { key: number; food: Food; grams: string };
let keys = 0;
export const toRow = ({ g, ...food }: Item): Row => ({ key: ++keys, food, grams: decimal(g) });
export const toItem = (r: Row): Item => ({ ...r.food, g: num(r.grams) });

/** The food list, fetched when the sheet opens. */
export function useFoods(load: () => Promise<Food[]>): Food[] | 'loading' | 'error' {
  const [foods, setFoods] = useState<Food[] | 'loading' | 'error'>('loading');
  useEffect(() => {
    let gone = false;
    load().then((f) => { if (!gone) setFoods(f); }).catch(() => { if (!gone) setFoods('error'); });
    return () => { gone = true; };
  }, [load]);
  return foods;
}

const inputStyle = 'sp-input h-sp-target w-20 rounded-sp-pill bg-sp-bg px-3 text-right text-sp-ink';
export function GramInput({ label, value, invalid = false, onChange }: { label: string; value: string; invalid?: boolean; onChange: (v: string) => void }) {
  return (
    <label className="flex shrink-0 items-center gap-1">
      <span className="sr-only">{label}</span>
      <input className={inputStyle} inputMode="decimal" autoComplete="off" value={value} aria-invalid={invalid || undefined} onFocus={(e) => e.target.select()} onChange={(e) => onChange(e.target.value)} />
      <span aria-hidden className="sp-body text-sp-muted">g</span>
    </label>
  );
}

/** The editable list: name, kcal, grams and a button that takes the ingredient out. */
export function IngredientRows({ label = 'Ingredienser', rows, onChange }: { label?: string; rows: readonly Row[]; onChange: (rows: Row[]) => void }) {
  return (
    <ul aria-label={label}>
      {rows.map((r) => {
        const g = num(r.grams);
        return (
          <CardRow key={r.key} className="flex items-center gap-2 py-2">
            <div className="min-w-0 flex-1">
              <p className="sp-body break-words">{r.food.name}</p>
              <p className="sp-caption text-sp-muted">{gramsOk(g) ? `${whole((r.food.kcal * g) / 100)} kcal` : 'Skriv gram'}</p>
            </div>
            <GramInput label={`Gram ${r.food.name}`} value={r.grams} invalid={!gramsOk(g)} onChange={(grams) => onChange(rows.map((x) => (x.key === r.key ? { ...x, grams } : x)))} />
            <Button variant="icon" aria-label={`Fjern ${r.food.name}`} onClick={() => onChange(rows.filter((x) => x.key !== r.key))}><Icon icon={X} /></Button>
          </CardRow>
        );
      })}
    </ul>
  );
}

export function Hit({ name, detail, onClick }: { name: string; detail: string; onClick: () => void }) {
  return (
    <button type="button" className="flex min-h-sp-target w-full flex-col justify-center py-2 text-left active:bg-sp-track" onClick={onClick}>
      <span className="sp-body">{name}</span>
      <span className="sp-caption text-sp-muted">{detail}</span>
    </button>
  );
}

const noItems: Item[] = [];
/** Search in the food table alone, to add an ingredient or to say which food an ingredient is. */
export function FoodPicker({ foods, label, inCard = false, onPick }: { foods: Food[] | 'loading' | 'error'; label: string; /** On a white card the field needs the ground colour. */ inCard?: boolean; onPick: (food: Food) => void }) {
  const [query, setQuery] = useState('');
  const hits = useMemo(() => (Array.isArray(foods) && query.trim() ? searchFoods(query, foods, noItems) : []), [foods, query]);
  return (
    <div className="flex flex-col gap-2">
      <Field className={inCard ? '[&_input]:bg-sp-bg' : undefined} label={label} placeholder={label} type="search" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} />
      {foods === 'error' && <p role="alert" className="sp-small text-sp-danger">Fødevarelisten kunne ikke hentes. Prøv igen senere.</p>}
      {hits.length > 0 && (
        <Card className="max-h-72 overflow-y-auto py-0">
          <ul>{hits.map(({ food }) => <CardRow key={food.ref ?? food.name}><Hit name={food.name} detail={`${whole(food.kcal)} kcal pr. 100 g`} onClick={() => onPick(food)} /></CardRow>)}</ul>
        </Card>
      )}
      {query.trim() && hits.length === 0 && foods !== 'error' && <p className="sp-small text-sp-muted">{foods === 'loading' ? 'Henter fødevarer…' : 'Ingen fødevarer passer. Prøv et kortere ord.'}</p>}
    </div>
  );
}
