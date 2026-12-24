import { useEffect, useState, type ReactNode } from 'react';
import type { Band } from '../../lib/health/scores';
import { cn } from '../../lib/utils';

export const glow: Record<Band | 'sleep' | 'strain', string> = {
  high: 'text-sp-glow-high', mid: 'text-sp-glow-mid', low: 'text-sp-glow-low', sleep: 'text-sp-glow-sleep', strain: 'text-sp-glow-strain',
};

/**
 * 0 to 100 around a circle from the top, for the dark hero. The colour is the text colour (`glow`). It fills when it appears
 * and moves on when the value changes. `target` marks the stretch to aim for.
 */
export function Ring({ value, colour, width = 8, target, shine = false, className, children }: {
  value: number | null; colour: string; width?: number; target?: { low: number; high: number } | null; shine?: boolean; className?: string; children?: ReactNode;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => setReady(true)); return () => cancelAnimationFrame(id); }, []);
  const r = 50 - width / 2 - (shine ? 3 : 0);
  const length = 2 * Math.PI * r;
  const circle = { cx: 50, cy: 50, r, fill: 'none', strokeWidth: width } as const;
  const filled = ready && value !== null ? Math.min(Math.max(value, 0), 100) / 100 : 0;
  return (
    <span aria-hidden="true" className={cn('relative flex aspect-square items-center justify-center', className)}>
      <svg viewBox="0 0 100 100" className={cn('absolute inset-0 size-full -rotate-90 overflow-visible', colour)} focusable="false">
        <circle {...circle} className="stroke-sp-hero-track" />
        {target && <circle {...circle} className="stroke-current opacity-40" strokeDasharray={`${((target.high - target.low) / 100) * length} ${length}`} strokeDashoffset={-(target.low / 100) * length} />}
        {value !== null && value > 0 && (
          <circle {...circle} strokeLinecap="round" className={cn('sp-ring-fill stroke-current', shine && 'sp-ring-glow')} strokeDasharray={`${Math.max(filled * length, 0.01)} ${length}`} />
        )}
      </svg>
      <span className="relative flex flex-col items-center">{children}</span>
    </span>
  );
}
