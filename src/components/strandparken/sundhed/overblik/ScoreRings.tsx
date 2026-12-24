import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { bandText } from '../../lib/health/insights';
import type { Recovery, Strain } from '../../lib/health/scores';
import { cn } from '../../lib/utils';
import { Card } from '../../ui/card';
import { Icon } from '../../ui/icon';
import { bandColour } from './parts';

export type SheetKey = 'recovery' | 'sleep' | 'strain';

const R = 44;
const LENGTH = 2 * Math.PI * R;

/** 0 to 100 around a circle from the top. `target` is a paler stretch of the track to aim for. */
function Ring({ value, stroke, width, target, children }: { value: number | null; stroke: string; width: number; target?: { low: number; high: number } | null; children: ReactNode }) {
  const arc = (from: number, to: number) => ({ strokeDasharray: `${((to - from) / 100) * LENGTH} ${LENGTH}`, strokeDashoffset: -(from / 100) * LENGTH });
  const circle = { cx: 50, cy: 50, r: R, fill: 'none', strokeWidth: width } as const;
  return (
    <span aria-hidden="true" className="relative flex aspect-square w-full items-center justify-center">
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full -rotate-90" focusable="false">
        <circle {...circle} className="stroke-sp-track" />
        {target && <circle {...circle} {...arc(target.low, target.high)} className="stroke-sp-viz-strain opacity-40" />}
        {value !== null && value > 0 && <circle {...circle} {...arc(0, Math.min(value, 100))} strokeLinecap="round" className={stroke} />}
      </svg>
      <span className="relative flex flex-col items-center">{children}</span>
    </span>
  );
}

type Props = {
  /** Undefined: the owner does not share it, so there is no ring. Null: no data for the day. */
  sleep: number | null | undefined;
  recovery: Recovery | null | undefined;
  strain: Strain | null | undefined;
  target: { low: number; high: number } | null;
  headline: { title: string; text: string } | null;
  note?: ReactNode;
  onOpen: (key: SheetKey, from: HTMLElement) => void;
};

/** The day at a glance: how you slept, how ready the body is and how much you have asked of it. Each ring opens its working. */
export function ScoreRings({ sleep, recovery, strain, target, headline, note, onOpen }: Props) {
  const ring = (key: SheetKey, label: string, value: number | null, sub: string, stroke: string, big = false) => (
    <button
      type="button"
      aria-label={`${label}: ${value === null ? 'ingen data' : `${value}, ${sub.toLowerCase()}`}. Se detaljer`}
      onClick={(e) => onOpen(key, e.currentTarget)}
      className={cn('flex min-w-0 flex-col items-center gap-2 rounded-sp-inset p-1 active:bg-sp-track', big ? 'w-[42%]' : 'w-[28%]')}
    >
      <Ring value={value} stroke={stroke} width={big ? 7.5 : 8.5} target={key === 'strain' ? target : null}>
        <span className={cn('sp-figures', big ? 'sp-stat-xl' : 'sp-stat-sm', value === null && 'text-sp-muted')}>{value ?? '–'}</span>
      </Ring>
      <span aria-hidden="true" className="flex flex-col items-center text-center">
        <span className={cn('flex items-center', big ? 'sp-body-strong' : 'sp-caption-strong')}>{label}{big && <Icon icon={ChevronRight} size={16} />}</span>
        <span className="sp-caption text-sp-muted">{value === null ? 'Ingen data' : sub}</span>
      </span>
    </button>
  );

  return (
    <Card className="flex flex-col gap-sp-gap px-3 shadow-sp-hero">
      <div className="flex items-end justify-center gap-1">
        {sleep !== undefined && ring('sleep', 'Søvn', sleep, sleep === null ? '' : sleep >= 85 ? 'Fremragende' : sleep >= 70 ? 'God' : sleep >= 60 ? 'Nogenlunde' : 'Dårlig', 'stroke-sp-viz-sleep')}
        {recovery !== undefined && ring('recovery', 'Restitution', recovery?.score ?? null, recovery ? (recovery.provisional ? 'Foreløbig' : bandText[recovery.band]) : '', bandColour[recovery?.band ?? 'mid'].stroke, true)}
        {strain !== undefined && ring('strain', 'Belastning', strain?.score ?? null, target ? `Mål ${target.low}–${target.high}` : 'I dag', 'stroke-sp-viz-strain')}
      </div>
      {(headline || note) && (
        <div className="flex flex-col gap-1 px-2 text-center">
          {headline && <h2 className="sp-title-section">{headline.title}</h2>}
          {headline && <p className="sp-body text-sp-muted">{headline.text}</p>}
          {note && <p className="sp-small text-sp-muted">{note}</p>}
        </div>
      )}
    </Card>
  );
}
