import { ChevronRight, ListChecks } from 'lucide-react';
import { todayIso } from '../lib/madplan/dates';
import { dueLabel, homeTodos, isOverdue } from '../lib/todo/model';
import { useTodos } from '../lib/todo/use-todos';
import { Checkbox } from '../ui/checkbox';
import { Icon } from '../ui/icon';
import { notify } from '../ui/toast';

/**
 * Hjem's compact to-do card: the first few open to-dos from the same shared list as Lister › To-do (same hook, so a tick
 * here and a change there show at once, on both phones). Nothing to do, no list or a failed load leaves the card out
 * so Hjem stays calm; "Se alle" opens the whole list.
 */
export function TodoCard({ householdId }: { householdId: string | null }) {
  const { state, toggle } = useTodos(householdId);
  if (!householdId || state.status !== 'ready') return null;
  const today = todayIso();
  const { shown, more } = homeTodos(state.todos, today);
  if (!shown.length) return null;

  return (
    <section aria-labelledby="home-todo-title" className="flex flex-col gap-2 rounded-sp-card bg-sp-surface p-sp-pad-card">
      <div className="flex items-center justify-between gap-3">
        <h2 id="home-todo-title" className="sp-title-section flex items-center gap-2">
          <span aria-hidden className="flex size-8 items-center justify-center rounded-sp-inset bg-sp-primary-tint text-sp-primary">
            <Icon icon={ListChecks} size={18} />
          </span>
          To-do
        </h2>
        <a href="#lister/todo" className="sp-small inline-flex min-h-sp-target items-center gap-1 text-sp-primary">
          {more > 0 ? `Se alle (+${more})` : 'Se alle'}
          <Icon icon={ChevronRight} size={16} />
        </a>
      </div>
      <ul>
        {shown.map((t) => {
          const overdue = isOverdue(t, today);
          return (
            <li key={t.id} className="flex min-h-sp-row items-center gap-1 border-t border-sp-line-soft first:border-t-0">
              <Checkbox
                aria-labelledby={`home-todo-${t.id}`}
                checked={false}
                onCheckedChange={async () => {
                  if (!(await toggle(t, true))) notify('Det lykkedes ikke. Prøv igen.');
                }}
              />
              <span id={`home-todo-${t.id}`} className="sp-body min-w-0 flex-1 truncate font-medium">{t.title}</span>
              {t.due_date && (
                <span className={'sp-small shrink-0 ' + (overdue ? 'font-semibold text-sp-warn' : 'text-sp-muted')}>
                  <span className="sr-only">{overdue ? 'Forfalden: ' : 'Dato: '}</span>
                  {dueLabel(t.due_date, today)}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
