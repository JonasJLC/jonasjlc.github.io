import { CalendarDays } from 'lucide-react';
import { useEffect, useState } from 'react';
import { colorOf, dayLink, label, nextToday, summary, timeRange, tomorrow, updatedLabel, type CalEvent } from '../lib/calendar/model';
import { useCalendar } from '../lib/calendar/use-calendar';
import { todayIso } from '../lib/madplan/dates';
import { cn } from '../lib/utils';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Icon } from '../ui/icon';

/** One day: its name, then one event with its calendar's colour bar, or a quiet line when there is none. */
function Day({ name, event, more = 0, none }: { name: string; event: CalEvent | null; more?: number; none: string }) {
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="sp-caption text-sp-muted">
        {name}
        {more > 0 && ` · + ${more} mere`}
      </span>
      {event ? (
        <span className="flex min-w-0 gap-2">
          <span aria-hidden className={cn('w-0.75 shrink-0 rounded-sp-pill', colorOf(event.color).bar)} />
          <span className="flex min-w-0 flex-col">
            <span className="sp-small truncate font-semibold">{label(event)}</span>
            <span className="sp-caption text-sp-muted">{timeRange(event)}</span>
          </span>
        </span>
      ) : (
        <span className="sp-small text-sp-muted">{none}</span>
      )}
    </span>
  );
}

/**
 * Hjem's calendar (Idé 7), a slim strip: today's next event at the left, tomorrow's first at the right with "+ N mere". The
 * date is in the header above, so it is not repeated. Read only; the whole strip opens the phone's calendar at today (iOS)
 * or Google Calendar's day view. With no calendar yet it explains, in one sentence, why the calendars have to be added by address.
 */
export function CalendarCard({ householdId, onAdd }: { householdId: string | null; onAdd: () => void }) {
  const { state, retry } = useCalendar(householdId);
  const [now, setNow] = useState(() => new Date());
  // The next event moves on as the day passes, without a new fetch.
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  if (!householdId) return null;

  if (state.status === 'loading') {
    return <Card aria-busy="true" aria-label="Henter kalender" className="min-h-22 animate-pulse bg-sp-surface" />;
  }

  if (state.status === 'empty') {
    return (
      <section aria-labelledby="calendar-empty-title" className="sp-border-strong flex flex-col items-start gap-2 rounded-sp-card border-dashed border-sp-dash p-sp-pad-card">
        <Icon icon={CalendarDays} className="text-sp-primary" />
        <h2 id="calendar-empty-title" className="sp-title-section">Vis jeres kalendere her</h2>
        <p className="sp-body text-sp-muted">
          Strandparken er en webapp og kan ikke læse telefonens kalender, så I tilføjer hver kalender én gang med dens hemmelige adresse.
        </p>
        <Button inCard onClick={onAdd}>Tilføj kalender</Button>
      </section>
    );
  }

  if (state.status === 'error') {
    return (
      <Card className="flex flex-col gap-sp-gap">
        <p role="alert" className="sp-body">Kalenderen kunne ikke hentes.</p>
        <Button variant="outline" onClick={retry}>Prøv igen</Button>
      </Card>
    );
  }

  const { result, failed } = state;
  const today = todayIso(now);
  const next = nextToday(result.events, now);
  const t = tomorrow(result.events, today);
  const stale = result.sources.filter((s) => s.stale && s.updatedAt).map((s) => s.updatedAt!).sort()[0];
  const href = dayLink(today, navigator.userAgent, navigator.maxTouchPoints);

  return (
    <section aria-label="Kalender">
      <a
        href={href}
        aria-label={summary(result.events, now)}
        className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-sp-card bg-sp-surface px-sp-pad-card py-4 active:bg-sp-track [&>span:nth-child(2)]:border-l [&>span:nth-child(2)]:border-sp-line-soft [&>span:nth-child(2)]:pl-4"
        {...(href.startsWith('https:') ? { target: '_blank', rel: 'noopener' } : {})}
      >
        <Day name="I dag" event={next} none="Ingen flere i dag" />
        <Day name="I morgen" event={t.shown[0] ?? null} more={Math.max(0, t.shown.length + t.more - 1)} none="Intet i kalenderen" />
        {(failed || stale) && (
          <span className="sp-caption col-span-2 text-sp-muted">
            {failed ? 'Kunne ikke opdatere' : `En kalender er ${updatedLabel(stale!, now)}`}
          </span>
        )}
      </a>
    </section>
  );
}
