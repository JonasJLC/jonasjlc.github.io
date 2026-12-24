// health-sync (idea 10 Task 4): pulls the last 8 days (7-day trend + today) from every connected source and upserts
// `sp_health_daily`. Two modes:
// - `self`: the signed-in caller, on app open, skipped when the source synced less than 30 minutes ago (unless `force`).
// - `all`: every connected person, from pg_cron with the cron secret; `hours` limits it to those Copenhagen hours, so one
//   UTC schedule works across daylight saving time.
// After the recent days, each run also fetches one step of history, until BACKFILL_DAYS are stored: personal baselines and
// trends need weeks of data. A failed step is tried again on the next run and never fails the sync.
// A failing source records a short code in `last_error`, keeps its old rows and never blocks another source.
// After a person's days are stored, their automatic habits are completed from them (habits.ts, idea 15).
// Logs carry the function name, outcome, duration and counts only: never values or tokens.
import { HttpError } from '../_shared/http.ts';
import { z } from '../_shared/schema.ts';
import type { Connection, HealthDb, Who } from '../_shared/health/db.ts';
import { addDays, copenhagenDate, copenhagenHour } from '../_shared/health/normalise.ts';
import type { HealthSource, ProviderId } from '../_shared/health/types.ts';
import { completeHabits, type HabitsDb } from './habits.ts';

export const THROTTLE_MS = 30 * 60_000;
export const DAYS = 8;
/** How far back the history goes, and how much of it one run fetches (three of Garmin's 28-day windows). */
export const BACKFILL_DAYS = 180;
export const BACKFILL_STEP = 84;

export const SelfInput = z.object({ mode: z.literal('self'), force: z.boolean().optional() });
export const AllInput = z.object({ mode: z.literal('all'), hours: z.array(z.number().int().min(0).max(23)).max(24).optional() });

/**
 * True when the bearer is the cron secret. Only a token of that shape (64 hex characters) is sent to `check`, so a member's
 * sign-in token never is, and app requests cost no extra database call.
 */
export async function isCronRequest(req: Request, check: (secret: string) => Promise<boolean>): Promise<boolean> {
  const bearer = req.headers.get('Authorization')?.match(/^Bearer\s+([0-9a-f]{64})$/i)?.[1];
  return req.method === 'POST' && !!bearer && (await check(bearer));
}

export interface SyncDeps {
  db: HealthDb;
  sources: Partial<Record<ProviderId, HealthSource>>;
  now: () => number;
  /** Idea 15: when given, automatic habits are completed from the synced days. Optional so the sync works without habits. */
  habits?: HabitsDb;
}

/** `habits` is the number of new automatic completions, present only when `SyncDeps.habits` is given. */
export type Counts = { synced: number; skipped: number; failed: number; habits?: number; backfilled?: number };

const errorCode = (e: unknown) => (e instanceof HttpError ? e.code : 'internal').slice(0, 80);

/** One step of history, ending the day before what is already stored. */
async function backfill(deps: SyncDeps, source: HealthSource, c: Connection, recentFrom: string, today: string, counts: Counts): Promise<void> {
  const target = addDays(today, -(BACKFILL_DAYS - 1));
  const have = c.backfilledFrom && c.backfilledFrom < recentFrom ? c.backfilledFrom : recentFrom;
  if (have <= target) return;
  const who: Who = { householdId: c.householdId, person: c.person };
  const start = addDays(have, -BACKFILL_STEP);
  const from = start > target ? start : target;
  try {
    const days = await source.fetchDays({ ...who, from, to: addDays(have, -1) });
    await deps.db.upsertDays(who, days.filter((d) => d.source === c.source));
    await deps.db.upsertConnection(who, c.source, { backfilledFrom: from });
    counts.backfilled = (counts.backfilled ?? 0) + days.length;
  } catch (e) {
    console.warn(JSON.stringify({ fn: 'health-sync', backfill: c.source, code: errorCode(e) }));
  }
}

async function syncConnection(deps: SyncDeps, c: Connection, force: boolean, counts: Counts): Promise<void> {
  const now = deps.now();
  if (!force && c.lastSyncedAt && now - Date.parse(c.lastSyncedAt) < THROTTLE_MS) {
    counts.skipped++;
    return;
  }
  const who: Who = { householdId: c.householdId, person: c.person };
  const source = deps.sources[c.source];
  try {
    if (!source) throw new HttpError(500, 'no_adapter');
    const to = copenhagenDate(new Date(now));
    const from = addDays(to, -(DAYS - 1));
    const days = await source.fetchDays({ ...who, from, to });
    await deps.db.upsertDays(who, days.filter((d) => d.source === c.source));
    await deps.db.setSyncResult(who, c.source, { at: new Date(deps.now()).toISOString(), error: null });
    counts.synced++;
    // After the days are stored. `completeHabits` never throws, so a habit problem cannot turn this sync into a failure.
    if (deps.habits) counts.habits = (counts.habits ?? 0) + (await completeHabits(deps.habits, who, { from, to }, new Date(now)));
    await backfill(deps, source, c, from, to, counts);
  } catch (e) {
    counts.failed++;
    try {
      await deps.db.setSyncResult(who, c.source, { at: null, error: errorCode(e) });
    } catch {
      // the error code is best effort; the next sync tries again
    }
  }
}

/** One person's sources (mode `self`). */
export async function syncPerson(deps: SyncDeps, who: Who, opts: { force?: boolean } = {}): Promise<Counts> {
  const counts: Counts = { synced: 0, skipped: 0, failed: 0 };
  for (const c of await deps.db.connections(who)) await syncConnection(deps, c, !!opts.force, counts);
  return counts;
}

/** Everyone's sources (mode `all`, cron). Always fetches: the schedule is the throttle. */
export async function syncAll(deps: SyncDeps, opts: { hours?: number[] } = {}): Promise<Counts & { outOfHours?: true }> {
  if (opts.hours && !opts.hours.includes(copenhagenHour(new Date(deps.now())))) {
    return { synced: 0, skipped: 0, failed: 0, outOfHours: true };
  }
  const counts: Counts = { synced: 0, skipped: 0, failed: 0 };
  for (const c of await deps.db.connections()) await syncConnection(deps, c, true, counts);
  return counts;
}
