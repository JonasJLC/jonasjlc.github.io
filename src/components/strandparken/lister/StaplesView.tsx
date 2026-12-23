import { Plus, ShoppingCart } from 'lucide-react';
import { useMemo, useState } from 'react';
import { guessCategoryId } from '../lib/shopping/model';
import { useShopping } from '../lib/shopping/use-shopping';
import { sortStaples, type Staple } from '../lib/staples/model';
import { useStaples } from '../lib/staples/use-staples';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Icon } from '../ui/icon';
import { notify } from '../ui/toast';
import { StaplesSheet, type SheetTarget } from './StaplesSheet';

const failed = () => notify('Det lykkedes ikke. Prøv igen.');

/**
 * Lister › Faste varer: the products the household buys again and again, each with a short description, so nobody
 * doubts which one to take. Tap a row to change it; the cart button puts it on the shopping list.
 */
export function StaplesView({ householdId }: { householdId: string | null }) {
  const { state, offline, add, update, remove, retry } = useStaples(householdId);
  const shopping = useShopping(householdId);
  const [open, setOpen] = useState<SheetTarget>(null);

  const staples = useMemo(() => (state.status === 'ready' ? sortStaples(state.staples) : []), [state]);

  if (!householdId) {
    return <p className="sp-body text-sp-muted">Faste varer kræver, at appen er koblet til databasen.</p>;
  }

  const save = (target: Staple | null, patch: { name: string; description: string | null }) =>
    target ? update(target.id, patch) : add(patch);

  const del = async (staple: Staple) => {
    setOpen(null);
    if (!(await remove(staple.id))) failed();
    else notify('Fast vare slettet.', { onUndo: () => void add({ name: staple.name, description: staple.description }).then((ok) => ok || failed()) });
  };

  const toList = async (staple: Staple) => {
    const categories = shopping.state.status === 'ready' ? shopping.state.categories : [];
    try {
      await shopping.addItem(staple.name, guessCategoryId(staple.name, categories));
      notify(`${staple.name} er sat på indkøbslisten.`);
    } catch {
      failed();
    }
  };

  return (
    <div className="flex flex-col gap-sp-gap">
      {offline && (
        <p role="status" className="sp-small inline-block self-start rounded-sp-pill bg-sp-track px-3 py-1 text-sp-muted">
          Offline – viser senest hentede
        </p>
      )}

      <Button onClick={() => setOpen('new')} className="self-start">
        <Icon icon={Plus} /> Tilføj fast vare
      </Button>

      {state.status === 'loading' && <p role="status" className="sp-body text-sp-muted">Henter faste varer …</p>}

      {state.status === 'error' && (
        <Card className="flex flex-col gap-sp-gap">
          <p role="alert" className="sp-body">Faste varer kunne ikke hentes.</p>
          <Button variant="outline" onClick={retry}>Prøv igen</Button>
        </Card>
      )}

      {state.status === 'ready' && staples.length === 0 && (
        <p className="sp-body text-sp-muted">Ingen faste varer endnu. Tilføj dem, I køber igen og igen.</p>
      )}

      {staples.length > 0 && (
        <ul className="overflow-hidden rounded-sp-row bg-sp-surface">
          {staples.map((s) => (
            <li key={s.id} className="flex items-center gap-1 border-t border-sp-line-soft pr-2 first:border-t-0">
              <button type="button" onClick={() => setOpen(s)} className="flex min-h-sp-row min-w-0 flex-1 flex-col justify-center py-2 pl-4 text-left">
                <span className="sp-body font-medium">{s.name}</span>
                {s.description && <span className="sp-small text-sp-muted">{s.description}</span>}
              </button>
              <Button variant="icon" aria-label={`Sæt ${s.name} på indkøbslisten`} onClick={() => void toList(s)}>
                <Icon icon={ShoppingCart} />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <StaplesSheet target={open} onClose={() => setOpen(null)} onSave={save} onDelete={(s) => void del(s)} />
    </div>
  );
}
