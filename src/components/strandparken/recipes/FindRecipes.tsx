import { useState } from 'react';
import { dinnerCategoryId } from '../lib/ideas/model';
import { setPendingDraft, toDraft } from '../lib/recipes/import';
import { ImportError, importFromUrl } from '../lib/recipes/import-client';
import type { CategoryRow } from '../lib/recipes/model';
import { COMMON_INGREDIENTS, searchValdemarsro, type SearchHit } from '../lib/recipes/search-client';
import { loadGroceryCategories } from '../lib/shopping/repo';
import { Button } from '../ui/button';
import { Chip } from '../ui/chip';
import { DishImage } from '../ui/dish-image';
import { Field } from '../ui/field';

const MAX_INGREDIENTS = 6;

/** `Find opskrifter`: pick or type ingredients, see Valdemarsro recipes that use them, and take one into the editor to save it. */
export function FindRecipes({ categories }: { categories: CategoryRow[] }) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [taking, setTaking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const add = (raw: string) => {
    const name = raw.trim().toLocaleLowerCase('da');
    if (name && !chosen.includes(name) && chosen.length < MAX_INGREDIENTS) setChosen([...chosen, name]);
    setText('');
  };
  const toggle = (name: string) => (chosen.includes(name) ? setChosen(chosen.filter((c) => c !== name)) : add(name));

  const search = async () => {
    const list = text.trim() ? [...new Set([...chosen, text.trim().toLocaleLowerCase('da')])].slice(0, MAX_INGREDIENTS) : chosen;
    if (!list.length) return;
    setChosen(list);
    setText('');
    setBusy(true);
    setError(null);
    try {
      setHits(await searchValdemarsro(list));
    } catch (e) {
      setHits(null);
      setError(e instanceof Error ? e.message : 'Søgningen lykkedes ikke.');
    } finally {
      setBusy(false);
    }
  };

  /** The chosen page is read like a pasted link; the draft opens in the editor, and only Gem saves it under Opskrifter. */
  const take = async (hit: SearchHit) => {
    setTaking(hit.url);
    setError(null);
    try {
      const recipe = await importFromUrl(hit.url);
      const groceries = await loadGroceryCategories().catch(() => []);
      setPendingDraft(toDraft(recipe, dinnerCategoryId(categories), groceries));
      location.hash = '#opskrifter/ny/importeret';
    } catch (e) {
      setError(e instanceof ImportError ? e.message : 'Importen lykkedes ikke. Prøv igen.');
      setTaking(null);
    }
  };

  return (
    <div className="flex flex-col gap-sp-gap">
      <p className="sp-body text-sp-muted">Vælg eller skriv ingredienser, så finder jeg opskrifter fra Valdemarsro, der bruger dem.</p>
      <form className="flex flex-col gap-sp-gap" onSubmit={(e) => { e.preventDefault(); void search(); }}>
        <Field label="Ingrediens" type="text" placeholder="Fx oksekød" value={text} disabled={busy} onChange={(e) => setText(e.target.value)} />
        <div className="-mx-sp-page-x sp-chip-scroll flex gap-2 overflow-x-auto px-sp-page-x" role="group" aria-label="Ingredienser">
          {[...chosen, ...COMMON_INGREDIENTS.filter((c) => !chosen.includes(c))].map((name) => (
            <Chip key={name} selected={chosen.includes(name)} onClick={() => toggle(name)}>{name}</Chip>
          ))}
        </div>
        <div className="flex gap-2">
          <Button type="submit" disabled={busy || (!chosen.length && !text.trim())}>{busy ? 'Søger …' : 'Find opskrifter'}</Button>
          {chosen.length > 0 && <Button type="button" variant="quiet" disabled={busy} onClick={() => { setChosen([]); setHits(null); }}>Ryd</Button>}
        </div>
      </form>

      {error && <p role="alert" className="sp-body text-sp-danger">{error}</p>}
      {hits && hits.length === 0 && <p role="status" className="sp-body text-sp-muted">Ingen opskrifter passer. Prøv med færre ingredienser.</p>}
      {hits && hits.length > 0 && (
        <ul className="grid grid-cols-2 gap-sp-gap-grid" aria-label="Fundne opskrifter">
          {hits.map((h) => (
            <li key={h.url} className="flex flex-col overflow-hidden rounded-sp-row bg-sp-surface">
              <div className="sp-photo-card">
                <DishImage shape="cover" src={h.image ?? undefined} name={h.title} />
              </div>
              <div className="flex flex-1 flex-col gap-2 p-3">
                <p className="sp-body-strong line-clamp-2 min-h-11">{h.title}</p>
                <a className="sp-caption text-sp-muted underline" href={h.url} target="_blank" rel="noopener noreferrer">Se på Valdemarsro</a>
                <Button inCard disabled={taking !== null} onClick={() => void take(h)}>{taking === h.url ? 'Henter …' : 'Gem under Opskrifter'}</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
