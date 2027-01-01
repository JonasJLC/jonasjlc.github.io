import { useState } from 'react';
import { num } from '../lib/budget/form';
import type { Weight } from '../lib/budget/model';
import { longDate, type IsoDate } from '../lib/madplan/dates';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Labelled } from './GoalForm';

const kilo = (n: number) => n.toLocaleString('da-DK', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Today's weigh-in, and the 7-day mean the budget uses. */
export function WeightCard({ weights, current, today, busy, onSave }: { weights: readonly Weight[]; current: number; today: IsoDate; busy: boolean; onSave: (kg: number) => Promise<boolean> }) {
  const [text, setText] = useState('');
  const newest = weights.at(-1);
  const kg = Math.round(num(text) * 10) / 10;
  const ok = kg >= 35 && kg <= 300;
  return (
    <Card className="flex flex-col gap-2">
      <h2 className="sp-title-group">Vægt</h2>
      <p className="sp-title-page">{kilo(current)} kg</p>
      {newest && <p className="sp-caption text-sp-muted">Gennemsnit af de seneste 7 dage. Sidst vejet {newest.date === today ? 'i dag' : longDate(newest.date)}: {kilo(newest.kg)} kg.</p>}
      <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (ok && !busy) void onSave(kg).then((saved) => { if (saved) setText(''); }); }}>
        <div className="min-w-0 flex-1">
          <Labelled label="Vægt i dag (kg)">
            <input className="sp-input h-12.5 w-full rounded-sp-pill bg-sp-bg px-5 text-sp-ink" inputMode="decimal" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} />
          </Labelled>
        </div>
        <Button type="submit" variant="outline" inCard disabled={!ok || busy}>Gem</Button>
      </form>
    </Card>
  );
}
