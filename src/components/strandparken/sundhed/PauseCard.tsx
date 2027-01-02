import { useState } from 'react';
import { type IsoDate } from '../lib/madplan/dates';
import { endedPause, pauseError, pauseLabel, pauseOn, pausePeriod, pauseReasons, type Pause, type PauseReason } from '../lib/pause/model';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { SegmentedControl } from '../ui/segmented-control';
import { Labelled } from './GoalForm';

type Props = {
  pauses: readonly Pause[]; today: IsoDate;
  /** Both return false after telling the person that it failed. */
  onSave: (p: Pause) => Promise<boolean>; onDelete: (p: Pause) => Promise<boolean>;
};

const input = 'sp-input h-12.5 w-full min-w-0 rounded-sp-pill bg-sp-bg px-4 text-sp-ink';

/** Sundhed › Mål: a period without a budget, goals or coach (ADR-19). */
export function PauseCard({ pauses, today, onSave, onDelete }: Props) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState('');
  const [reason, setReason] = useState<PauseReason>('holiday');
  const [busy, setBusy] = useState(false);
  const now = pauseOn(pauses, today);
  const listed = pauses.filter((p) => p.to >= today);
  const error = pauseError(from, to, pauses, today);
  const run = (work: () => Promise<boolean>, done?: () => void) => {
    if (busy) return;
    setBusy(true);
    void work().then((ok) => { if (ok) done?.(); }).finally(() => setBusy(false));
  };
  const end = (p: Pause) => { const left = endedPause(p, today); return left ? onSave(left) : onDelete(p); };
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="sp-title-group">Pause og ferie</h2>
      <p className="sp-body">{now ? 'Du holder pause. Budget, mål og coach er slået fra, til den slutter.' : 'I en pause er der intet budget, ingen mål og ingen coach. Vaner, mad og vægt kan stadig logges.'}</p>
      {listed.length > 0 && (
        <ul className="flex flex-col gap-2">
          {listed.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2">
              <span className="sp-body min-w-0"><strong className="sp-body-strong">{pauseLabel(p.reason)}:</strong> {pausePeriod(p)}</span>
              {p === now
                ? <Button variant="outline" inCard disabled={busy} onClick={() => run(() => end(p))}>Slut nu</Button>
                : <Button variant="quiet" disabled={busy} aria-label={`Slet pausen ${pausePeriod(p)}`} onClick={() => run(() => onDelete(p))}>Slet</Button>}
            </li>
          ))}
        </ul>
      )}
      {!open ? <Button variant="outline" inCard onClick={() => { setFrom(today); setTo(''); setOpen(true); }}>{listed.length > 0 ? 'Tilføj en pause' : 'Hold pause'}</Button> : (
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (!error) run(() => onSave({ id: crypto.randomUUID(), from, to, reason }), () => setOpen(false)); }}>
          <SegmentedControl aria-label="Årsag" options={pauseReasons} value={reason} onValueChange={(v) => setReason(pauseReasons.find((r) => r.value === v)?.value ?? 'other')} />
          <div className="grid grid-cols-2 gap-2">
            <Labelled label="Første dag"><input type="date" className={input} value={from} onChange={(e) => setFrom(e.target.value)} /></Labelled>
            <Labelled label="Sidste dag"><input type="date" className={input} value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Labelled>
          </div>
          {to && error && <p role="status" className="sp-caption text-sp-danger">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" inCard disabled={error !== null || busy}>Gem pause</Button>
            <Button variant="quiet" onClick={() => setOpen(false)}>Fortryd</Button>
          </div>
        </form>
      )}
    </Card>
  );
}
