import { useCallback, useEffect, useState } from 'react';
import script from '../../../../scriptable/strandparken-today.js?raw';
import { updatedLabel } from '../lib/calendar/model';
import { LABEL_MAX, type WidgetKey } from '../lib/widget/model';
import { createWidgetKey, loadWidgetKeys, revokeWidgetKey } from '../lib/widget/repo';
import { Button } from '../ui/button';
import { Card, CardRow } from '../ui/card';
import { Field } from '../ui/field';
import { Sheet, SheetContent, SheetHeader } from '../ui/sheet';
import { notify } from '../ui/toast';

const scriptableUrl = 'https://apps.apple.com/dk/app/scriptable/id1405459188';

async function copy(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    notify(done);
  } catch {
    notify('Kunne ikke kopiere. Prøv igen.');
  }
}

/** Indstillinger › Widget: how to put "I dag" on the iPhone's Home Screen, and the keys the person's phones use. */
export function WidgetSheet({ open, onOpenChange, householdId }: { open: boolean; onOpenChange: (v: boolean) => void; householdId: string | null }) {
  const [rows, setRows] = useState<WidgetKey[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  /** The new key, only until the sheet closes. */
  const [fresh, setFresh] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setRows(await loadWidgetKeys());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    if (open && householdId) void reload();
    if (!open) setFresh(null);
  }, [open, householdId, reload]);

  const create = async () => {
    if (!householdId) return;
    setBusy(true);
    try {
      const { key, row } = await createWidgetKey(householdId, label);
      setFresh(key);
      setLabel('');
      setRows((r) => [row, ...(r ?? [])]);
    } catch {
      notify('Nøglen kunne ikke laves. Prøv igen.');
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (k: WidgetKey) => {
    if (!window.confirm(`Fjern nøglen "${k.label}"? Widgetten på den telefon holder op med at virke.`)) return;
    try {
      await revokeWidgetKey(k.id);
      setRows((r) => r?.filter((x) => x.id !== k.id) ?? r);
    } catch {
      notify('Nøglen kunne ikke fjernes. Prøv igen.');
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader title="Widget" eyebrow="Aftensmad, to-do, kalender og indkøb på hjemmeskærmen." />
        {!householdId ? (
          <p className="sp-body text-sp-muted">Widgetten kræver, at appen er koblet til databasen.</p>
        ) : (
          <div className="flex flex-col gap-sp-gap">
            <Card>
              <ol className="sp-body flex list-decimal flex-col gap-3 pl-5">
                <li>
                  Hent den gratis app <a href={scriptableUrl} target="_blank" rel="noreferrer" className="text-sp-primary underline">Scriptable</a>.
                </li>
                <li>
                  <span className="flex flex-col items-start gap-2">
                    Kopiér scriptet. Tryk på + i Scriptable, og indsæt det.
                    <Button variant="outline" onClick={() => void copy(script, 'Scriptet er kopieret.')}>Kopiér script</Button>
                  </span>
                </li>
                <li>Lav en nøgle herunder, og kopiér den.</li>
                <li>Kør scriptet i Scriptable, og gem nøglen.</li>
                <li>Hold på hjemmeskærmen, tilføj en Scriptable-widget, og vælg scriptet.</li>
                <li>Vil du se Sundhed i stedet? Hold på widgetten, vælg Rediger widget, og skriv <strong>sundhed</strong> under Parameter. Så kan alle, der ser skærmen, se dine kalorier og skridt.</li>
              </ol>
            </Card>

            {fresh ? (
              <Card className="flex flex-col items-start gap-3" role="status">
                <p className="sp-body-strong">Din nøgle er klar</p>
                <p className="sp-small text-sp-muted">Kopiér den nu. Den vises ikke igen. Den giver kun adgang til at læse dagens overblik.</p>
                <Button inCard onClick={() => void copy(fresh, 'Nøglen er kopieret.')}>Kopiér nøgle</Button>
              </Card>
            ) : (
              <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void create(); }}>
                <Field label="Telefonens navn" placeholder="Telefonens navn, f.eks. iPhone" maxLength={LABEL_MAX} value={label} onChange={(e) => setLabel(e.target.value)} />
                <Button type="submit" disabled={busy}>{busy ? 'Laver nøgle …' : 'Lav nøgle'}</Button>
              </form>
            )}

            {failed && rows === null && <p role="alert" className="sp-body">Nøglerne kunne ikke hentes.</p>}
            {rows !== null && rows.length > 0 && (
              <section aria-labelledby="widget-keys" className="flex flex-col gap-2">
                <h3 id="widget-keys" className="sp-title-group">Dine nøgler</h3>
                <Card className="py-0">
                  {rows.map((k) => (
                    <CardRow key={k.id} className="flex items-center gap-2 py-3">
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="sp-body-strong truncate">{k.label}</span>
                        <span className="sp-caption text-sp-muted">{k.last_used_at ? updatedLabel(k.last_used_at, new Date()).replace('opdateret', 'Sidst brugt') : 'Ikke brugt endnu'}</span>
                      </span>
                      <Button variant="quiet" aria-label={`Fjern ${k.label}`} onClick={() => void revoke(k)}>Fjern</Button>
                    </CardRow>
                  ))}
                </Card>
              </section>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
