import { Check, ChevronRight } from 'lucide-react';
import { useMemo } from 'react';
import { addDays, type IsoDate } from '../lib/madplan/dates';
import type { PlanEntry } from '../lib/madplan/model';
import type { Recipe } from '../lib/recipes/model';
import { useShopping } from '../lib/shopping/use-shopping';
import { itemsLabel, missingForHome, missingHref, missingLabel, type Missing, type MissingLine } from '../lib/home/missing';
import { cn } from '../lib/utils';
import { Icon } from '../ui/icon';

/** Null while loading; `failed` when the list could not be read, which Hjem never shows (Indkøb does that). */
export type MissingState = { missing: Missing | null; failed: boolean };

/** What is still unbought for today's and tomorrow's planned recipes (idea 8). `entries` must cover both days. */
export function useMissing(householdId: string | null, entries: readonly PlanEntry[] | null, recipes: readonly Recipe[] | null, today: IsoDate): MissingState {
  const { state } = useShopping(householdId);
  const missing = useMemo(
    () => (state.status === 'ready' && entries && recipes ? missingForHome(state.rows, entries, recipes, state.categories, today) : null),
    [state, entries, recipes, today],
  );
  return { missing, failed: state.status === 'error' };
}

/** True for a plan with a recipe today or tomorrow: only those have anything to buy, so only those get a line. */
export const hasMissingLines = (entries: readonly PlanEntry[], today: IsoDate) =>
  entries.some((e) => e.recipe_id && (e.date === today || e.date === addDays(today, 1)));

function TonightLine({ line }: { line: MissingLine }) {
  if (line.notOnList) return <span className="sp-small text-sp-muted">Ikke på indkøbslisten endnu</span>;
  if (line.ready) {
    return (
      <span className="sp-small flex items-center gap-1 font-semibold text-sp-primary">
        <Icon icon={Check} size={16} />
        Alt er købt til i aften
      </span>
    );
  }
  return (
    <span className="flex min-w-0 flex-col">
      <span className="sp-small font-semibold text-sp-warn">{itemsLabel(line.count)} mangler</span>
      <span className="sp-small text-sp-muted">
        {line.names.join(', ')}
        {line.more > 0 && ` + ${line.more} mere`}
      </span>
    </span>
  );
}

function tomorrowStatus(line: MissingLine) {
  if (line.notOnList) return 'ikke på listen';
  return line.ready ? 'alt er købt' : `${itemsLabel(line.count)} mangler`;
}

/**
 * The shopping status for tonight's and tomorrow's dinner: one link to Indkøb filtered to those meals. It is the foot of
 * the "I aften" card, and a card of its own when nothing is planned tonight. Without a line for either day it is nothing.
 */
export function MissingLink({ state, className }: { state: MissingState; className?: string }) {
  if (state.failed) return null;
  if (!state.missing) {
    return (
      <div aria-hidden className={cn('flex min-h-sp-row items-center bg-sp-surface px-sp-pad-card', className)}>
        <span className="h-3 w-1/2 rounded-sp-pill bg-sp-track" />
      </div>
    );
  }
  const { tonight, tomorrow } = state.missing;
  if (!tonight && !tomorrow) return null;
  return (
    <a
      href={missingHref(state.missing)}
      aria-label={missingLabel(state.missing)}
      className={cn('flex min-h-sp-row items-center gap-3 bg-sp-surface px-sp-pad-card py-3 -outline-offset-4 active:bg-sp-track', className)}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        {tonight && <TonightLine line={tonight} />}
        {tomorrow && (
          <span className="sp-small flex min-w-0 gap-1 text-sp-muted">
            <span className="min-w-0 truncate">I morgen: {tomorrow.title}</span>
            <span className="shrink-0">· {tomorrowStatus(tomorrow)}</span>
          </span>
        )}
      </span>
      <Icon icon={ChevronRight} className="shrink-0 text-sp-muted" />
    </a>
  );
}
