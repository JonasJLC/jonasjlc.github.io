import { Plus } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useHabits } from '../lib/habits/use-habits';
import type { Habit } from '../lib/habits/model';
import { availableMetrics } from '../lib/habits/view';
import { useHealth } from '../lib/health/use-health';
import { todayIso } from '../lib/madplan/dates';
import { keyFromPerson, people, type Person } from '../lib/people';
import { isFremskridt, isUge, parseSundhedPath, sundhedDagHref, sundhedDay, sundhedFremskridtHref, sundhedHref, sundhedTabs, sundhedUgeHref, type SundhedTab, type SundhedWho } from '../lib/routes';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';
import { SegmentedControl, SegmentedPanel } from '../ui/segmented-control';
import { BeggePanel, DataPanel } from './DataPanel';
import { FremskridtPanel } from './FremskridtPanel';
import { HabitSheet } from './HabitSheet';
import { MaalPanel } from './MaalPanel';
import { UgePanel } from './UgePanel';
import { VanerPanel, type VanerPanelProps } from './VanerPanel';

type Props = { path: string[]; person: Person; householdId: string | null };

type PanelProps = Props & { viewed: SundhedWho; onPerson: (p: SundhedWho) => void; vaner: VanerPanelProps; habits: ReturnType<typeof useHabits> };

/**
 * One entry per Sundhed panel, in `sundhedTabs` order. The segmented control is drawn when there are two or more. "Vaner"
 * (idea 15) brings its `+` as the `headerAction`, which opens the habit sheet.
 */
const panels: Partial<Record<SundhedTab, { label: string; panel: (p: PanelProps) => ReactNode; headerAction?: (p: { onNew: () => void }) => ReactNode }>> = {
  uge: {
    label: 'Dagen',
    panel: ({ householdId, person, viewed, onPerson, path, habits }) => (isFremskridt(path) ? (
      <FremskridtPanel householdId={householdId} me={person} person={viewed === 'begge' ? person : viewed} onPerson={onPerson} habits={habits} />
    ) : (
      <UgePanel householdId={householdId} me={person} person={viewed === 'begge' ? person : viewed} onPerson={onPerson} day={isUge(path) ? null : sundhedDay(path) ?? todayIso()} habits={habits} />
    )),
  },
  data: {
    label: 'Overblik',
    panel: ({ householdId, person, viewed, onPerson, vaner }) => (
      <div className="flex flex-col gap-sp-gap">
        <SegmentedControl
          aria-label="Person"
          options={[...(['camilla', 'jonas'] as const).map((p) => ({ value: p, label: people[p].name })), { value: 'begge', label: 'Begge' }]}
          value={viewed}
          onValueChange={(v) => onPerson(v === 'camilla' || v === 'begge' ? v : 'jonas')}
        />
        {viewed === 'begge' ? <BeggePanel householdId={householdId} me={person} /> : <DataPanel householdId={householdId} person={viewed} me={person} habits={vaner.state} />}
      </div>
    ),
  },
  maal: {
    label: 'Mål',
    panel: ({ householdId, person }) => <MaalPanel householdId={householdId} person={person} />,
  },
  vaner: {
    label: 'Vaner',
    panel: ({ vaner }) => <VanerPanel {...vaner} />,
    headerAction: ({ onNew }) => (
      <Button variant="icon" tone="add" aria-label="Ny vane" onClick={onNew}>
        <Icon icon={Plus} />
      </Button>
    ),
  },
};

const available = sundhedTabs.filter((t) => panels[t]);
const options = available.map((value) => ({ value, label: panels[value]!.label }));

/**
 * Sundhed: title, a header slot (idea 15's `+`), and the panels. The routes are `#sundhed` (today), `#sundhed/uge/<person>`, `#sundhed/dag/<date>/<person>`, `#sundhed/fremskridt/<person>`,
 * `#sundhed/data/<person>`, `#sundhed/vaner` and `#sundhed/maal`. Switching person uses `replaceState` so Back leaves Sundhed and a refresh keeps the choice.
 */
export function SundhedView(props: Props) {
  const route = parseSundhedPath(props.path);
  const requested: SundhedTab = available.includes(route.tab) ? route.tab : 'uge';
  const [tab, setTab] = useState<SundhedTab>(requested);
  const [viewed, setViewed] = useState<SundhedWho>(route.person ?? props.person);
  // The habits live here, not in the panel, so the header `+` and the edit button in the history can open the one sheet.
  const me = keyFromPerson(props.person);
  const habits = useHabits(props.householdId, me);
  const health = useHealth(props.householdId, props.person);
  const [editor, setEditor] = useState<{ habit: Habit | null } | null>(null);

  useEffect(() => setTab(requested), [requested]);
  useEffect(() => setViewed(route.person ?? props.person), [route.person, props.person]);

  const day = isUge(props.path) ? null : sundhedDay(props.path) ?? todayIso();
  const progress = isFremskridt(props.path);
  // Below Dagen the path decides what is shown, so the address really changes; elsewhere it is only rewritten (no scroll).
  const rewrite = (href: string, real = tab === 'uge') => (real ? window.location.replace(href) : history.replaceState(null, '', href));
  const selectPerson = (p: SundhedWho) => {
    const own = p === 'begge' ? undefined : p;
    rewrite(tab === 'data' ? sundhedHref(p) : progress ? sundhedFremskridtHref(own) : day ? sundhedDagHref(day, own) : sundhedUgeHref(own));
    setViewed(p);
  };
  const selectTab = (value: string) => {
    const next: SundhedTab = available.find((t) => t === value) ?? 'uge';
    rewrite(next === 'data' ? sundhedHref(viewed) : next === 'uge' ? sundhedDagHref(todayIso(), viewed === 'begge' ? undefined : viewed) : `#sundhed/${next}`, tab === 'uge' || next === 'uge');
    setTab(next);
  };

  const openEditor = (habit: Habit | null) => {
    if (tab !== 'vaner') selectTab('vaner');
    setEditor({ habit });
  };

  const vaner: VanerPanelProps = {
    state: habits.state, today: habits.today, offline: habits.offline, me,
    health: { today: health.today, hidden: health.hidden, sources: health.sources },
    setDone: habits.setDone, archive: habits.archive, restore: habits.restore, retry: habits.retry,
    onNew: () => openEditor(null), onEdit: (h) => openEditor(h),
  };

  const body = (value: SundhedTab) => panels[value]!.panel({ ...props, viewed, onPerson: selectPerson, vaner, habits });

  return (
    <div className="flex flex-col gap-sp-gap">
      <header className="flex items-center justify-between gap-3">
        <h1 id="view-title" tabIndex={-1} className="sp-title-page">
          Sundhed
        </h1>
        {/* Header action slot: the active panel's action, such as the `+` for a new habit. */}
        {panels[tab]?.headerAction?.({ onNew: () => openEditor(null) })}
      </header>
      {options.length > 1 ? (
        <SegmentedControl aria-label="Visning" options={options} value={tab} onValueChange={selectTab} className="flex flex-col gap-sp-gap">
          {available.map((value) => (
            <SegmentedPanel key={value} value={value}>
              {body(value)}
            </SegmentedPanel>
          ))}
        </SegmentedControl>
      ) : (
        body('uge')
      )}
      <HabitSheet
        open={editor !== null}
        habit={editor?.habit}
        me={me}
        available={availableMetrics(health.sources.length > 0, health.days)}
        hasSource={health.sources.length > 0}
        onClose={() => setEditor(null)}
        onSave={habits.save}
      />
    </div>
  );
}
