import type { Targets } from '../lib/budget/model';
import { Card } from '../ui/card';

const whole = (n: number) => Math.round(n).toLocaleString('da-DK');
const kilo = (n: number) => Math.abs(n).toLocaleString('da-DK', { maximumFractionDigits: 2 });

/** The week's budget and what it means per day, worked out from the form as it stands. */
export function BudgetCard({ targets }: { targets: Targets }) {
  const { macros, dinner } = targets;
  return (
    <Card className="flex flex-col gap-2" aria-live="polite">
      <h2 className="sp-title-group">Dit ugebudget</h2>
      <p className="sp-title-page">{whole(targets.week)} kcal</p>
      <p className="sp-body">{whole(targets.day)} kcal på en normal dag · Protein {macros.protein} g · Kulhydrat {macros.carbs} g · Fedt {macros.fat} g</p>
      <p className="sp-caption text-sp-muted">
        Du forbrænder ca. {whole(targets.maintenance)} kcal om dagen. Aftensmaden får ca. {whole(dinner.kcal)} kcal (P{dinner.protein} K{dinner.carbs} F{dinner.fat}).
        {targets.weeksLeft !== null && ` Med ${kilo(targets.paceKg)} kg om ugen når du målet om ca. ${targets.weeksLeft} ${targets.weeksLeft === 1 ? 'uge' : 'uger'}.`}
      </p>
      {targets.limited && (
        <p className="sp-caption text-sp-danger">
          Tempoet kræver mindre end dit minimum på {whole(targets.min)} kcal om dagen, så budgettet stopper dér.
          {targets.paceKg < 0 ? ` Det giver ca. ${kilo(targets.paceKg)} kg om ugen.` : ' Med det minimum taber du dig ikke.'}
        </p>
      )}
    </Card>
  );
}
