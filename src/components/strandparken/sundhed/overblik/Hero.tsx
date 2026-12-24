import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { bandText } from '../../lib/health/insights';
import type { Recovery, Strain } from '../../lib/health/scores';
import { cn } from '../../lib/utils';
import { Icon } from '../../ui/icon';
import { glow, Ring } from './Ring';
import { useTicker } from './use-ticker';

export type SheetKey = 'recovery' | 'sleep' | 'strain' | 'energy' | 'training' | 'fitness' | 'activity' | 'cycle';

export const sleepWord = (score: number) => (score >= 85 ? 'Fremragende' : score >= 70 ? 'God' : score >= 60 ? 'Nogenlunde' : 'Dårlig');

type Props = {
  /** Undefined: the owner does not share it, so it is not there. Null: no data for the day. */
  sleep: number | null | undefined;
  recovery: Recovery | null | undefined;
  strain: Strain | null | undefined;
  target: { low: number; high: number } | null;
  headline: { title: string; text: string } | null;
  note?: ReactNode;
  onOpen: (key: SheetKey, from: HTMLElement) => void;
};

function Side({ label, value, sub, colour, target, onOpen }: { label: string; value: number | null; sub: string; colour: string; target?: { low: number; high: number } | null; onOpen: (from: HTMLElement) => void }) {
  const shown = useTicker(value);
  return (
    <button
      type="button"
      aria-label={`${label}: ${value === null ? 'ingen data' : `${value}, ${sub.toLowerCase()}`}. Se detaljer`}
      onClick={(e) => onOpen(e.currentTarget)}
      className="flex min-w-0 flex-1 items-center gap-2 rounded-sp-row bg-sp-hero-panel p-2 text-left active:opacity-80 focus-visible:outline-sp-hero-ink"
    >
      <Ring value={value} colour={colour} target={target} width={11} className="w-12 shrink-0"><span className="sp-body-strong sp-figures">{shown ?? '–'}</span></Ring>
      <span aria-hidden="true" className="flex min-w-0 flex-col">
        <span className="sp-body-strong">{label}</span>
        <span className="sp-caption whitespace-nowrap text-sp-hero-muted">{value === null ? 'Ingen data' : sub}</span>
      </span>
    </button>
  );
}

/**
 * The day at a glance: one large number for how ready the body is, a sentence on what to do with it, and sleep and strain
 * beside it. Each part opens its working. Without restitution the other two carry the card.
 */
export function Hero({ sleep, recovery, strain, target, headline, note, onOpen }: Props) {
  const score = useTicker(recovery?.score ?? null);
  const word = recovery ? (recovery.provisional ? 'Foreløbig' : bandText[recovery.band]) : 'Ingen data';
  return (
    <div className="sp-hero-ground flex flex-col items-center gap-sp-gap rounded-sp-card p-3.5 text-sp-hero-ink shadow-sp-hero">
      {recovery !== undefined && (
        <button
          type="button"
          aria-label={`Restitution: ${recovery ? `${recovery.score}, ${word.toLowerCase()}` : 'ingen data'}. Se detaljer`}
          onClick={(e) => onOpen('recovery', e.currentTarget)}
          className="mt-2 w-[62%] max-w-60 rounded-full active:opacity-80 focus-visible:outline-sp-hero-ink"
        >
          <Ring value={recovery?.score ?? null} colour={glow[recovery?.band ?? 'mid']} width={6.5} shine className="w-full">
            <span className={cn('sp-stat-xl sp-figures', !recovery && 'text-sp-hero-muted')}>{score ?? '–'}</span>
            <span className="sp-body-strong mt-1.5 flex items-center pl-4">Restitution<Icon icon={ChevronRight} size={16} /></span>
            <span className="sp-small text-sp-hero-muted">{word}</span>
          </Ring>
        </button>
      )}
      {(headline || note) && (
        <div className="flex max-w-88 flex-col gap-1.5 px-2 text-center">
          {headline && <h2 className="sp-title-card text-balance">{headline.title}</h2>}
          {headline && <p className="sp-body text-pretty text-sp-hero-muted">{headline.text}</p>}
          {note && <p className="sp-small text-sp-hero-muted">{note}</p>}
        </div>
      )}
      <div className="flex w-full gap-2">
        {sleep !== undefined && <Side label="Søvn" value={sleep} sub={sleep === null ? '' : sleepWord(sleep)} colour={glow.sleep} onOpen={(from) => onOpen('sleep', from)} />}
        {strain !== undefined && <Side label="Belastning" value={strain?.score ?? null} sub={target ? `Mål ${target.low}–${target.high}` : 'Ud af 100'} target={target} colour={glow.strain} onOpen={(from) => onOpen('strain', from)} />}
      </div>
    </div>
  );
}
