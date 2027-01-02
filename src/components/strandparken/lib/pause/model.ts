// Pause and holiday mode (ADR-19), without network: a period without a budget, goals or coach.
import { addDays, dayOfMonth, isIsoDate, type IsoDate } from '../madplan/dates.ts';

export const pauseReasons = [{ value: 'holiday', label: 'Ferie' }, { value: 'illness', label: 'Sygdom' }, { value: 'other', label: 'Andet' }] as const;
export type PauseReason = (typeof pauseReasons)[number]['value'];
/** `to` is the last day of the pause. */
export type Pause = { id: string; from: IsoDate; to: IsoDate; reason: PauseReason };

/** How far back a pause may start: illness is often noted after it began. Everything in Sundhed is loaded this far back. */
export const PAUSE_BACK = 29;
const LONGEST = 365;

export const pauseOn = (pauses: readonly Pause[], date: IsoDate): Pause | null => pauses.find((p) => p.from <= date && date <= p.to) ?? null;
/** The first day after a pause. */
export const justBack = (pauses: readonly Pause[], today: IsoDate) => pauseOn(pauses, today) === null && pauseOn(pauses, addDays(today, -1)) !== null;
export const pauseLabel = (r: PauseReason) => pauseReasons.find((x) => x.value === r)!.label;

/** What is wrong with a new pause, or null. */
export function pauseError(from: string, to: string, pauses: readonly Pause[], today: IsoDate): string | null {
  if (!isIsoDate(from) || !isIsoDate(to)) return 'Vælg en første og en sidste dag.';
  if (to < from) return 'Den sidste dag skal ligge efter den første.';
  if (to < today) return 'Den sidste dag er allerede gået.';
  if (from < addDays(today, -PAUSE_BACK)) return `Pausen kan højst begynde ${PAUSE_BACK} dage tilbage.`;
  if (to > addDays(from, LONGEST)) return 'En pause kan højst vare et år.';
  return pauses.some((p) => p.from <= to && from <= p.to) ? 'Du har allerede en pause i de dage.' : null;
}

/** Ending a pause makes today an ordinary day. Null: nothing of it is left, so it is deleted. */
export const endedPause = (p: Pause, today: IsoDate): Pause | null => (p.from >= today ? null : { ...p, to: addDays(today, -1) });

const months = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december'];
const day = (d: IsoDate) => `${dayOfMonth(d)}. ${months[Number(d.slice(5, 7)) - 1]}`;
/** "24. december til 3. januar". */
export const pausePeriod = (p: Pick<Pause, 'from' | 'to'>) => (p.from === p.to ? day(p.from) : `${day(p.from)} til ${day(p.to)}`);
export const pauseEnd = (p: Pause) => day(p.to);
