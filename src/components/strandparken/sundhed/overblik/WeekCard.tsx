import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import type { WeekRow } from '../../lib/health/insights';
import { trendMetric } from '../../lib/health/overview';
import { cn } from '../../lib/utils';
import { Icon } from '../../ui/icon';
import { bandColour, Section } from './parts';

/** The last seven days against the seven before. The arrow is the direction; the colour, and the words for a screen reader, say if it is good. */
export function WeekCard({ rows }: { rows: readonly WeekRow[] }) {
  if (rows.length === 0) return null;
  return (
    <Section title="Ugen, der gik" aside="mod ugen før" className="gap-1 pb-2">
      <ul>
        {rows.map((r) => {
          const { format } = trendMetric(r.key);
          const same = format(r.now) === format(r.before);
          const verdict = r.better === null ? '' : r.better ? ', bedre' : ', dårligere';
          return (
            <li key={r.key} className="flex min-h-11 items-center gap-3 border-t border-sp-line-soft first:border-t-0">
              <span className="sp-body flex-1">{r.label}</span>
              <span className="sp-body-strong sp-figures whitespace-nowrap">{format(r.now)}</span>
              <span className="sp-small sp-figures flex w-[34%] items-center justify-end whitespace-nowrap gap-1.5 text-sp-muted">
                <span className="sr-only">{same ? 'uændret fra' : r.now > r.before ? 'op fra' : 'ned fra'}</span>
                {format(r.before).replace(/ (ms|slag\/min)$/, '')}
                <span className="sr-only">{verdict}</span>
                <span className={cn('inline-flex size-6 items-center justify-center rounded-full', r.better === null ? 'bg-sp-track text-sp-muted' : bandColour[r.better ? 'high' : 'low'].disc)}>
                  <Icon icon={same ? Minus : r.now > r.before ? ArrowUp : ArrowDown} size={14} strokeWidth={2.2} />
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
