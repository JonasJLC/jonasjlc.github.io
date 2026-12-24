import { RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { HabitsState } from '../lib/habits/use-habits';
import { copenhagenToday } from '../lib/health/model';
import { habitLogs, hasData } from '../lib/health/overview';
import { syncNow, useHealth } from '../lib/health/use-health';
import { sourceLine, syncProblem, viewerCanSee } from '../lib/health/view';
import { keyFromPerson, people, type Person } from '../lib/people';
import { ConnectSheet } from '../settings/ConnectSheet';
import { cn } from '../lib/utils';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';
import { Sheet, SheetTrigger } from '../ui/sheet';
import { TileSkeleton } from './MetricTile';
import { Begge } from './overblik/Begge';
import { Overblik } from './overblik/Overblik';
import { SharingSettings } from './SharingSettings';

/** The normal range looks 60 days back, and the 90-day trend needs it for its first day too. */
const DAYS = 180;

type Props = {
  householdId: string | null;
  /** Whose numbers to show. */
  person: Person;
  /** The signed-in person. */
  me: Person;
  /** The signed-in person's habits, for the patterns on their own page. */
  habits: HabitsState;
};

const Note = ({ children }: { children: React.ReactNode }) => <p className="sp-body text-sp-muted">{children}</p>;

/**
 * Sundhed › Overblik: the source line, the overview (ADR-10) and, for the owner, the sharing switches. The database already
 * left out what the owner does not share.
 */
export function DataPanel({ householdId, person, me, habits }: Props) {
  const isOwner = person === me;
  const name = people[person].name;
  const { days, sources, hidden, status, reload } = useHealth(householdId, person, DAYS);
  const today = copenhagenToday();
  const logs = useMemo(() => {
    const key = keyFromPerson(me);
    return isOwner && key && habits.status === 'ready' ? habitLogs(habits.habits, habits.completions, key) : [];
  }, [isOwner, me, habits]);

  const line = sourceLine(sources);
  const problem = isOwner ? syncProblem(sources) : null;
  const [fetching, setFetching] = useState(false);
  const fetchNow = () => { setFetching(true); void syncNow(true).finally(() => setFetching(false)); };
  // An Oura connection from before the new permissions keeps working, but brings no stress, workouts or blood oxygen.
  const oura = isOwner && status === 'ready' && sources.some((s) => s.source === 'oura') && days.some(hasData);
  const oldPermissions = oura && !days.some((d) => d.detail?.stress || d.detail?.training?.workouts || d.detail?.recovery?.spo2 !== undefined);

  const connect = (label: string, variant: 'primary' | 'outline') => householdId && (
    <Sheet>
      <SheetTrigger asChild>
        <Button type="button" variant={variant}>{label}</Button>
      </SheetTrigger>
      <ConnectSheet householdId={householdId} person={me} />
    </Sheet>
  );

  let body: React.ReactNode;
  if (!householdId || status === 'loading') {
    body = <TileSkeleton />;
  } else if (status === 'error') {
    body = (
      <div className="flex flex-col items-start gap-3">
        <Note>Tallene kunne ikke hentes.</Note>
        <Button type="button" onClick={() => void reload()}>Prøv igen</Button>
      </div>
    );
  } else if (!viewerCanSee(hidden)) {
    body = <Note>{name} deler ikke sine tal med dig.</Note>;
  } else if (!days.some(hasData)) {
    body = isOwner && sources.length === 0 ? (
      <div className="flex flex-col items-start gap-3">
        <Note>Forbind en enhed for at se dine tal her.</Note>
        {connect('Forbind enhed', 'primary')}
      </div>
    ) : (
      <Note>{sources.length > 0 ? 'Der er ikke kommet tal endnu. De første kommer ved næste synkronisering.' : `${name} har ikke forbundet en enhed endnu.`}</Note>
    );
  } else {
    body = (
      <>
        {oldPermissions && (
          <div className="flex flex-col items-start gap-2">
            <Note>Oura kan også give stress, træning og iltmætning. Forbind ringen igen, og sig ja til det hele.</Note>
            {connect('Forbind Oura igen', 'outline')}
          </div>
        )}
        <Overblik key={person} days={days} today={today} hidden={hidden} isOwner={isOwner} name={name} habits={logs} />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-sp-gap">
      {line && status === 'ready' && (
        <div className="flex items-center justify-between gap-3">
          <div className="sp-small min-w-0 text-sp-muted" aria-live="polite">
            <p>{fetching ? 'Henter nye tal …' : line}</p>
            {problem && !fetching && <p>{problem}</p>}
          </div>
          {isOwner && (
            <button type="button" aria-label="Hent nye tal" disabled={fetching} onClick={fetchNow} className="inline-flex size-sp-target shrink-0 items-center justify-center rounded-full bg-sp-surface text-sp-ink active:bg-sp-track disabled:opacity-60">
              <Icon icon={RefreshCw} size={18} className={cn(fetching && 'motion-safe:animate-spin')} />
            </button>
          )}
        </div>
      )}
      {body}
      {isOwner && householdId && status === 'ready' && <SharingSettings householdId={householdId} person={me} />}
    </div>
  );
}

/** Sundhed › Overblik › Begge: the two people side by side, from what each shares with the other. */
export function BeggePanel({ householdId, me }: { householdId: string | null; me: Person }) {
  const other: Person = me === 'jonas' ? 'camilla' : 'jonas';
  const mine = useHealth(householdId, me, DAYS);
  const theirs = useHealth(householdId, other, DAYS);
  const sides = useMemo(() => [{ person: me, days: mine.days, hidden: mine.hidden }, { person: other, days: theirs.days, hidden: theirs.hidden }] as const, [me, other, mine.days, mine.hidden, theirs.days, theirs.hidden]);
  if (!householdId || mine.status === 'loading' || theirs.status === 'loading') return <TileSkeleton />;
  if (mine.status === 'error' || theirs.status === 'error') {
    return (
      <div className="flex flex-col items-start gap-3">
        <Note>Tallene kunne ikke hentes.</Note>
        <Button type="button" onClick={() => { void mine.reload(); void theirs.reload(); }}>Prøv igen</Button>
      </div>
    );
  }
  const missing = sides.find((s) => !viewerCanSee(s.hidden) || !s.days.some(hasData));
  if (missing) return <Note>{missing.person === me ? 'Der er ingen af dine tal at vise endnu.' : `${people[other].name} deler ikke tal med dig endnu, så I kan ikke ses side om side.`}</Note>;
  return <Begge sides={sides} today={copenhagenToday()} />;
}
