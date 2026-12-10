import { useEffect, useMemo, useRef, useState } from 'react';
import { clearPriceCache, PriceError, priceItems, type PriceResult } from '../lib/prices/client';
import { describeLine, formatKr, itemsFromRows, matchPrices, type PriceLine } from '../lib/prices/model';
import { rankingDetail, showsEstimate, sortRanking, storesWithLines } from '../lib/prices/view';
import { capitalise } from '../lib/shopping/category-style';
import type { ShoppingRow } from '../lib/shopping/model';
import { Button } from '../ui/button';
import { SegmentedControl, SegmentedPanel } from '../ui/segmented-control';
import { Sheet, SheetContent, SheetHeader } from '../ui/sheet';

type State = { status: 'loading' } | { status: 'ready'; result: PriceResult } | { status: 'error'; message: string };

type Props = {
  open: boolean;
  /** The rows to price; only active ones count. Read when the sheet opens, so the sheet does not jump while it is open. */
  rows: readonly ShoppingRow[];
  onClose: () => void;
};

const options = [
  { value: 'split', label: 'Billigst muligt' },
  { value: 'single', label: 'Én butik' },
] as const;

function Line({ line }: { line: PriceLine }) {
  const price = typeof line.priceKr === 'number' ? formatKr(line.priceKr) : '';
  return (
    <li className="sp-prices-line flex items-start gap-3 border-t border-sp-line-soft px-4 py-2.5 first:border-t-0">
      <div className="min-w-0 flex-1">
        <p className="sp-body font-medium">{capitalise(line.item)}</p>
        {line.product && <p className="sp-small text-sp-muted">{line.product}</p>}
        <p className="sp-caption text-sp-muted">{describeLine(line)}</p>
      </div>
      {price && <span className="sp-body-strong sp-prices-amount shrink-0">{line.estimated ? `ca. ${price}` : price}</span>}
    </li>
  );
}

/** Prices for the shopping list from Doof's offer data (edge function `doof-prices`), as a bottom sheet. */
export function PriceSheet({ open, rows, onClose }: Props) {
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [mode, setMode] = useState<string>('split');
  const [snapshot, setSnapshot] = useState(() => itemsFromRows([]));

  useEffect(() => {
    if (!open) return;
    const found = itemsFromRows(rowsRef.current);
    setSnapshot(found);
    setState({ status: 'loading' });
    if (found.items.length === 0) {
      setState({ status: 'ready', result: { mode: 'split', totalKr: 0, estimatedKr: 0, stores: [], notOnOffer: [], ranking: [], notes: [] } });
      return;
    }
    let ignore = false;
    priceItems(found.items, { mode: 'split' }).then(
      (result) => { if (!ignore) setState({ status: 'ready', result }); },
      (e: unknown) => { if (!ignore) setState({ status: 'error', message: e instanceof PriceError ? e.message : 'Priserne kunne ikke hentes lige nu. Prøv igen om lidt.' }); },
    );
    return () => { ignore = true; };
  }, [open, attempt]);

  useEffect(() => { if (open) setMode('split'); }, [open]);

  const result = state.status === 'ready' ? state.result : null;
  const stores = useMemo(() => storesWithLines(result), [result]);
  // In "split" Doof counts normal-price lines in the total but lists them outside the stores, so they get their own group.
  const normal = useMemo(() => (result?.notOnOffer ?? []).filter((l) => typeof l.priceKr === 'number'), [result]);
  const ranking = useMemo(() => sortRanking(result?.ranking), [result]);
  const unpriced = useMemo(() => (result ? matchPrices(result, snapshot.items.map((i) => i.name)).unpriced : []), [result, snapshot]);

  const retry = () => {
    clearPriceCache();
    setAttempt((n) => n + 1);
  };

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent aria-describedby={undefined}>
        <SheetHeader title="Priser på listen" eyebrow="Vejledende, ud fra aktuelle tilbud." />
        <div aria-live="polite" className="flex flex-col gap-sp-gap">
          {state.status === 'loading' && (
            <p className="sp-body text-sp-muted">Henter priser … Det første opslag kan tage op til et minut.</p>
          )}

          {state.status === 'error' && (
            <div className="flex flex-col items-start gap-3">
              <p role="alert" className="sp-body">{state.message}</p>
              <Button variant="outline" onClick={retry}>Prøv igen</Button>
            </div>
          )}

          {result && (
            <>
              <div>
                <p className="sp-prices-total sp-title-page">Ca. {formatKr(result.totalKr) || '0 kr'}</p>
                {showsEstimate(result) && <p className="sp-small text-sp-muted">heraf ca. {formatKr(result.estimatedKr)} er skøn</p>}
              </div>

              {snapshot.truncated && <p className="sp-small text-sp-muted">Kun de første 60 varer er prissat.</p>}

              <SegmentedControl aria-label="Visning" options={options} value={mode} onValueChange={setMode}>
                <SegmentedPanel value="split" className="mt-sp-gap flex flex-col gap-sp-gap">
                  {stores.length === 0 && normal.length === 0 && <p className="sp-body text-sp-muted">Ingen af varerne er på tilbud lige nu.</p>}
                  {stores.map((s) => (
                    <section key={s.chainSlug} aria-labelledby={`price-store-${s.chainSlug}`} className="flex flex-col gap-1.5">
                      <div className="flex items-baseline justify-between gap-3">
                        <h3 id={`price-store-${s.chainSlug}`} className="sp-title-group">{s.chain}</h3>
                        <span className="sp-body-strong sp-prices-amount">{formatKr(s.totalKr)}</span>
                      </div>
                      <ul className="overflow-hidden rounded-sp-row bg-sp-surface">
                        {s.lines.map((l, i) => <Line key={`${l.item}-${i}`} line={l} />)}
                      </ul>
                    </section>
                  ))}
                  {normal.length > 0 && (
                    <section aria-labelledby="price-normal" className="flex flex-col gap-1.5">
                      <h3 id="price-normal" className="sp-title-group">Ikke på tilbud</h3>
                      <p className="sp-caption text-sp-muted">Normalpris eller skøn. Indgår i totalen.</p>
                      <ul className="overflow-hidden rounded-sp-row bg-sp-surface">
                        {normal.map((l, i) => <Line key={`${l.item}-${i}`} line={l} />)}
                      </ul>
                    </section>
                  )}
                </SegmentedPanel>
                <SegmentedPanel value="single" className="mt-sp-gap">
                  {ranking.length === 0 ? (
                    <p className="sp-body text-sp-muted">Ingen butikker at sammenligne.</p>
                  ) : (
                    <ol className="overflow-hidden rounded-sp-row bg-sp-surface">
                      {ranking.map((e) => (
                        <li key={e.chainSlug} className="flex items-start justify-between gap-3 border-t border-sp-line-soft px-4 py-2.5 first:border-t-0">
                          <div className="min-w-0">
                            <p className="sp-body font-medium">{e.chain}</p>
                            {rankingDetail(e) && <p className="sp-caption text-sp-muted">{rankingDetail(e)}</p>}
                          </div>
                          <span className="sp-body-strong sp-prices-amount shrink-0">{formatKr(e.totalKr)}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </SegmentedPanel>
              </SegmentedControl>

              {unpriced.length > 0 && (
                <section aria-labelledby="price-unpriced" className="flex flex-col gap-1.5">
                  <h3 id="price-unpriced" className="sp-title-group">Uden pris</h3>
                  <ul className="overflow-hidden rounded-sp-row bg-sp-surface">
                    {unpriced.map((n) => (
                      <li key={n} className="sp-body border-t border-sp-line-soft px-4 py-2.5 first:border-t-0">{capitalise(n)}</li>
                    ))}
                  </ul>
                </section>
              )}

              {result.notes.map((n, i) => <p key={i} className="sp-caption text-sp-muted">{n}</p>)}

              <p className="sp-caption text-sp-muted">
                Priser fra <a className="underline" href="https://doof.onrender.com" target="_blank" rel="noreferrer">Doof (doof.onrender.com)</a>, baseret på tilbudsaviser. Skøn er markeret med ca.
              </p>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
