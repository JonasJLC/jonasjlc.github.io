import { Check, ChevronLeft } from 'lucide-react';
import type { WeekResult, WeightPoint } from '../lib/fremskridt/model';
import { axis, shortLabel, smoothPath, xAt, yAt } from '../lib/health/overview';
import { isoWeek, type IsoDate } from '../lib/madplan/dates';
import { people, type Person } from '../lib/people';
import { sundhedUgeHref } from '../lib/routes';
import { trainingLabel } from '../lib/training/model';
import { weekRange } from '../lib/uge/model';
import { Badge } from '../ui/badge';
import { Card } from '../ui/card';
import { Icon } from '../ui/icon';
import { useScrub } from './overblik/use-scrub';

const whole = (n: number) => Math.round(n).toLocaleString('da-DK');
const kilo = (n: number) => `${n.toLocaleString('da-DK', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg`;
const change = (n: number) => { const r = Math.round(n * 10) / 10; return `${r > 0 ? '+' : r < 0 ? '−' : ''}${kilo(Math.abs(r))}`; };

type Props = {
  person: Person; isOwner: boolean; weight: readonly WeightPoint[]; target: number | null; weeks: readonly WeekResult[];
  /** The other person does not share their training. */
  hidesTraining: boolean;
};

/** Sundhed › Ugen › Fremskridt (ADR-20): how the weight moves, and how the finished weeks went. */
export function FremskridtView({ person, isOwner, weight, target, weeks, hidesTraining }: Props) {
  return (
    <div className="flex flex-col gap-sp-gap">
      <a href={sundhedUgeHref(person)} className="sp-button-sm inline-flex min-h-sp-target items-center gap-1 self-start text-sp-primary"><Icon icon={ChevronLeft} />Ugen</a>
      <h2 className="sp-title-section">Fremskridt</h2>
      <Card className="flex flex-col gap-3">
        <h3 className="sp-title-group">Vægt</h3>
        {weight.length < 2
          ? <p className="sp-small text-sp-muted">{isOwner ? <>Kræver mindst to vejninger. <a className="underline" href="#sundhed/maal">Vej dig under Mål</a>.</> : 'Ingen vejninger nok endnu.'}</p>
          : <WeightChart points={weight} target={target} />}
      </Card>
      <section aria-label="Uge for uge" className="flex flex-col gap-3">
        <h3 className="sp-title-group">Uge for uge</h3>
        {hidesTraining && <p className="sp-small text-sp-muted">{people[person].name} deler ikke sin træning, så kun det, der er krydset af, kan ses.</p>}
        {weeks.length === 0 ? <p className="sp-small text-sp-muted">Den første uge vises her, når den er slut.</p> : (
          <>
            <ul className="flex flex-col gap-3">{weeks.map((w) => <li key={w.monday}><Week week={w} /></li>)}</ul>
            <p className="sp-caption text-sp-muted">Budgettet er regnet ud fra målet, som det er nu. Op til 3 % ved siden af tæller som holdt.</p>
          </>
        )}
      </section>
    </div>
  );
}

function Week({ week: w }: { week: WeekResult }) {
  const goals = w.training.filter((t) => t.goal > 0 || t.done > 0);
  return (
    <Card className="flex flex-col gap-2">
      <h4 className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="sp-body-strong">Uge {isoWeek(w.monday)}</span><span className="sp-caption text-sp-muted">{weekRange(w.monday)}</span></h4>
      {w.paused ? <p className="sp-small text-sp-muted">Pause</p> : (
        <dl className="sp-small grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1">
          <dt className="text-sp-muted">Budget</dt>
          <dd className="flex flex-wrap items-center justify-end gap-2 text-right">
            {w.budget ? <><span className="sp-figures">{whole(w.budget.eaten)} af {whole(w.budget.total)} kcal</span><Badge tone={w.budget.kept ? 'positive' : 'neutral'}>{w.budget.kept ? 'holdt' : 'ikke holdt'}</Badge></> : <span className="text-sp-muted">For få dage logget</span>}
          </dd>
          <dt className="text-sp-muted">Træning</dt>
          <dd className="flex flex-wrap items-center justify-end gap-x-3 text-right">
            {goals.length === 0 ? <span className="text-sp-muted">Ingen</span> : goals.map((t) => (
              <span key={t.type} className="inline-flex items-center gap-1">
                {trainingLabel(t.type)} <span className="sp-figures">{t.done}{t.goal > 0 && `/${t.goal}`}</span>
                {t.goal > 0 && t.done >= t.goal && <><Icon icon={Check} size={16} className="text-sp-primary" /><span className="sr-only">nået</span></>}
              </span>
            ))}
          </dd>
          <dt className="text-sp-muted">Vaner</dt>
          <dd className="sp-figures text-right">{w.habits === null ? <span className="text-sp-muted">Ingen</span> : `${w.habits} %`}</dd>
        </dl>
      )}
    </Card>
  );
}

/** The 7-day mean as a line with the weigh-ins as dots behind it. */
function WeightChart({ points, target }: { points: readonly WeightPoint[]; target: number | null }) {
  const n = points.length;
  const a = axis(points.flatMap((p) => [p.raw, p.mean].filter((v) => v !== null)), false);
  const say = (d: IsoDate, p: WeightPoint) => `${shortLabel(d)}: ${p.mean === null ? 'ingen vejning i 7 dage' : `${kilo(p.mean)} i snit`}${p.raw === null ? '' : `, vejet ${kilo(p.raw)}`}`;
  const { active, props } = useScrub(points.map((_, i) => xAt(i, n)), `Vægt, ${n} dage`, (i) => say(points[i].date, points[i]));
  const at = points[active ?? n - 1];
  const first = points[0].mean!;
  return (
    <div className="flex flex-col gap-2">
      <p aria-hidden="true" className="flex items-baseline justify-between gap-3">
        <span className="sp-stat-sm sp-figures">{at.mean === null ? '–' : kilo(at.mean)}</span>
        <span className="sp-small text-right text-sp-muted">{active === null ? `${change(at.mean! - first)} siden ${shortLabel(points[0].date)}` : `${shortLabel(at.date)}${at.raw === null ? '' : ` · vejet ${kilo(at.raw)}`}`}</span>
      </p>
      <div className="flex gap-2">
        <div {...props} className="sp-scrub relative h-36 min-w-0 flex-1 cursor-crosshair rounded-sp-check">
          {a.ticks.map((t) => <span key={t} className="absolute inset-x-0 border-t border-sp-line-soft" style={{ top: `${yAt(t, a)}%` }} />)}
          {active !== null && <span className="absolute inset-y-0 w-px bg-sp-dash" style={{ left: `${xAt(active, n)}%` }} />}
          {points.map((p, i) => p.raw !== null && <span key={p.date} className="absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-sp-dash" style={{ left: `${xAt(i, n)}%`, top: `${yAt(p.raw, a)}%` }} />)}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full animate-sp-draw overflow-visible text-sp-primary" focusable="false">
            <path d={smoothPath(points.map((p) => ({ date: p.date, value: p.mean })), a)} fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className="stroke-current" />
          </svg>
        </div>
        <div aria-hidden="true" className="sp-caption sp-figures relative w-8 text-sp-muted">{a.ticks.map((t) => <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${yAt(t, a)}%` }}>{t.toLocaleString('da-DK')}</span>)}</div>
      </div>
      <p aria-hidden="true" className="sp-caption mr-10 flex justify-between text-sp-muted"><span>{shortLabel(points[0].date)}</span><span>{shortLabel(points[n - 1].date)}</span></p>
      <p className="sp-caption text-sp-muted">Linjen er 7 dages gennemsnit, og prikkerne er vejningerne.{target !== null && ` Målet er ${kilo(target)}.`}</p>
    </div>
  );
}
