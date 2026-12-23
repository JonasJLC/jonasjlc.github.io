import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { cleanDescription, cleanName, DESCRIPTION_MAX, NAME_MAX, type Staple } from '../lib/staples/model';
import type { StaplePatch } from '../lib/staples/repo';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';
import { Sheet, SheetContent, SheetHeader } from '../ui/sheet';

/** `'new'` opens an empty form, a staple opens it for editing, `null` is closed. */
export type SheetTarget = Staple | 'new' | null;

type Props = {
  target: SheetTarget;
  onClose: () => void;
  /** Resolves false when the change did not go through. */
  onSave: (target: Staple | null, patch: StaplePatch) => Promise<boolean>;
  onDelete: (staple: Staple) => void;
};

const inputClass = 'sp-input h-12.5 w-full rounded-sp-pill bg-sp-surface px-5 text-sp-ink placeholder:text-sp-muted';

/** Add a staple, or change its name and description, or delete it. */
export function StaplesSheet({ target, onClose, onSave, onDelete }: Props) {
  return (
    <Sheet open={target !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent aria-describedby={undefined}>
        {target && <StapleForm key={target === 'new' ? 'new' : target.id} target={target} onClose={onClose} onSave={onSave} onDelete={onDelete} />}
      </SheetContent>
    </Sheet>
  );
}

function StapleForm({ target, onClose, onSave, onDelete }: Omit<Props, 'target'> & { target: Staple | 'new' }) {
  const staple = target === 'new' ? null : target;
  const [name, setName] = useState(staple?.name ?? '');
  const [description, setDescription] = useState(staple?.description ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const clean = cleanName(name);
    if (!clean) return setError('Skriv navnet på varen.');
    setError(null);
    setBusy(true);
    const ok = await onSave(staple, { name: clean, description: cleanDescription(description) });
    setBusy(false);
    if (ok) onClose();
    else setError('Det lykkedes ikke. Prøv igen.');
  };

  return (
    <>
      <SheetHeader title={staple ? 'Ret fast vare' : 'Ny fast vare'} />
      <form className="flex flex-col gap-sp-gap" noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <label className="flex flex-col gap-1">
          <span className="sp-small text-sp-muted">Navn</span>
          <input className={inputClass} value={name} maxLength={NAME_MAX} autoComplete="off" placeholder="fx Sensodyne tandpasta" onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="sp-small text-sp-muted">Kort beskrivelse (valgfri)</span>
          <input className={inputClass} value={description} maxLength={DESCRIPTION_MAX} autoComplete="off" enterKeyHint="done" placeholder="fx til følsomme tænder" onChange={(e) => setDescription(e.target.value)} />
        </label>

        {error && <p role="alert" className="sp-small text-sp-danger">{error}</p>}

        <Button type="submit" disabled={busy}>Gem</Button>
        {staple && (
          <button
            type="button"
            className="sp-button-sm inline-flex min-h-sp-target items-center gap-2 self-center rounded-sp-pill px-3 text-sp-danger active:bg-sp-danger-tint"
            onClick={() => onDelete(staple)}
          >
            <Icon icon={Trash2} size={18} /> Slet
          </button>
        )}
      </form>
    </>
  );
}
