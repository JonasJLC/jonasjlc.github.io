import { CalendarPlus, ChevronRight } from 'lucide-react';
import { addDays, todayIso } from '../lib/madplan/dates';
import { usePlan } from '../lib/madplan/use-plan';
import { useIdeas } from '../lib/ideas/use-ideas';
import { useRecipes } from '../lib/recipes/use-recipes';
import { tonightCard } from '../lib/home/tonight';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { DishImage } from '../ui/dish-image';
import { Icon } from '../ui/icon';
import { hasMissingLines, MissingLink, useMissing } from './MissingLink';

/**
 * Hjem's hero: today's dinner, led by its photo, with what is still to buy at the foot (ideas 6 and 8). Two links: the dish
 * (a recipe opens the recipe, an idea or free text opens today's Madplan sheet) and the shopping status. A dish without a
 * photo gets a small tile beside the name instead of a large empty one. Nothing planned shows a dashed card that leads to planning it.
 */
export function Tonight({ householdId }: { householdId: string | null }) {
  const today = todayIso();
  const { state, retry } = usePlan(householdId, today, addDays(today, 1));
  const recipesState = useRecipes();
  const { ideas, photos: ideaPhotos } = useIdeas();
  const r = recipesState.state.status === 'ready' ? recipesState.state : null;
  const entries = state.status === 'ready' ? state.entries : null;
  const missing = useMissing(householdId, entries, r?.recipes ?? null, today);

  if (!householdId) return <p className="sp-body text-sp-muted">Aftensmaden kræver, at appen er koblet til databasen.</p>;
  if (state.status === 'error') {
    return (
      <Card className="flex flex-col gap-sp-gap">
        <p role="alert" className="sp-body">Aftensmaden kunne ikke hentes.</p>
        <Button variant="outline" onClick={retry}>Prøv igen</Button>
      </Card>
    );
  }
  // Wait for the recipes too: without them a planned recipe has no name or photo, and the card would jump when they arrive.
  if (state.status === 'loading' || recipesState.state.status === 'loading') {
    return (
      <Card className="sp-photo-tonight flex items-center shadow-sp-hero">
        <p className="sp-body text-sp-muted" aria-live="polite">Henter aftensmad …</p>
      </Card>
    );
  }

  const recipes = r?.recipes ?? [];
  const categories = r?.categories ?? [];
  const photos = { ...r?.photos, ...ideaPhotos };
  const card = tonightCard(state.entries, recipes, ideas, photos, today, categories);
  const showMissing = hasMissingLines(state.entries, today) && recipesState.state.status !== 'error';

  if (card.kind === 'empty') {
    return (
      <>
        <section aria-labelledby="tonight-title" className="sp-border-strong flex flex-col items-start gap-2 rounded-sp-card border-dashed border-sp-dash p-sp-pad-card">
          <Icon icon={CalendarPlus} className="text-sp-primary" />
          <h2 id="tonight-title" className="sp-title-section">Hvad skal I have i aften?</h2>
          <p className="sp-body text-sp-muted">Der er ikke planlagt noget til {card.weekdayLong} endnu.</p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1">
            <Button asChild inCard><a href={card.href}>Planlæg i aften</a></Button>
            <Button asChild variant="quiet"><a href="#opskrifter">Vælg fra opskrifter</a></Button>
          </div>
        </section>
        {showMissing && <MissingLink state={missing} className="rounded-sp-card" />}
      </>
    );
  }

  return (
    <section aria-label="I aften" className="overflow-hidden rounded-sp-card bg-sp-surface shadow-sp-hero">
      <a href={card.href} aria-label={card.label} className="block rounded-sp-card -outline-offset-4 active:bg-sp-track">
        {card.photo && (
          <span className="sp-photo-tonight block">
            <DishImage shape="cover" src={card.photo} name={card.title} placeholder={card.placeholder} />
          </span>
        )}
        <span className="flex items-center gap-3 px-sp-pad-card py-3.5">
          {!card.photo && (
            <span className="size-16 shrink-0 overflow-hidden rounded-sp-inset">
              <DishImage shape="cover" name={card.title} placeholder={card.placeholder} />
            </span>
          )}
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="sp-small text-sp-muted">I aften · {card.meta}</span>
            <span className="sp-title-card line-clamp-3 pb-1">{card.title}</span>
          </span>
          <Icon icon={ChevronRight} className="shrink-0 text-sp-muted" />
        </span>
      </a>
      {showMissing && <MissingLink state={missing} className="rounded-b-sp-card border-t border-sp-line-soft" />}
    </section>
  );
}
