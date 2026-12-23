// Garmin Connect Personal API adapter (ADR-06 Decision 2). Jonas pastes a personal API key once; it is stored encrypted
// and exchanged for a 24-hour access token on every sync (no refresh token, the access token is not stored).
//
// Paths and fields follow Garmin's own reference client (github.com/garmin/connect-personal-api-python) and the API's
// OpenAPI schema. The data belongs to the Garmin Connect account, not to one device: a watch and a band on the same account
// arrive as one set of numbers. The API is pull only, takes calendar dates, and allows at most 28 days of steps per call.
// Fallback (ADR-06 Decision 2): a day without a step goal uses the one Jonas sets in Strandparken.
import { HttpError } from '../http.ts';
import type { HealthDb, Who } from './db.ts';
import { count, day, goal, hasValues, progress } from './normalise.ts';
import { decrypt, encrypt } from './tokens.ts';
import type { FetchContext, HealthDay, HealthSource } from './types.ts';

export const GARMIN_API = 'https://personal.connectapi.garmin.com';
export const GARMIN_TOKEN = `${GARMIN_API}/personalapitoken-service/personal-api/personal-api-key/token`;

export interface GarminDeps {
  db: HealthDb;
  key: () => Promise<CryptoKey>;
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  now: () => number;
}

const UA = { 'User-Agent': 'Strandparken/1.0' };

/** A personal API key: printable, no spaces, 16–2048 characters. */
export const isGarminKey = (k: string) => /^[\x21-\x7e]{16,2048}$/.test(k);

/** Key → 24 h access token, which Garmin sends as plain text (a bare JWT, not JSON). A rejected key (expired or deleted in Garmin Connect) is `reconnect`. */
export async function garminAccessToken(deps: Pick<GarminDeps, 'fetch'>, apiKey: string): Promise<string> {
  let res: Response;
  try {
    res = await deps.fetch(GARMIN_TOKEN, { method: 'POST', headers: { ...UA, Accept: '*/*', Authorization: `ApiKey ${apiKey}` } });
  } catch {
    throw new HttpError(502, 'upstream');
  }
  if (res.status === 400 || res.status === 401 || res.status === 403) throw new HttpError(409, 'reconnect');
  if (!res.ok) throw new HttpError(502, 'upstream');
  const token = (await res.text().catch(() => '')).trim();
  // Anything else (an error page, JSON) must never be sent on as a bearer token.
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) throw new HttpError(502, 'upstream');
  return token;
}

/** Checks the key with one token exchange, then stores it encrypted (never returned to the browser). */
export async function garminConnect(deps: GarminDeps, who: Who, apiKey: string, stepGoal: number | null): Promise<void> {
  if (!isGarminKey(apiKey)) throw new HttpError(400, 'bad_key');
  await garminAccessToken(deps, apiKey);
  await deps.db.putTokens(who, 'garmin', { apiKey: await encrypt(apiKey, await deps.key()) });
  await deps.db.upsertConnection(who, 'garmin', { stepGoal });
}

/** The fields used from `StepsDailyStatDTO` and `DailySleepDTO`; every one of them can be missing or null. */
type GarminSteps = { calendarDate?: unknown; totalSteps?: unknown; stepGoal?: unknown };
type GarminSleep = { calendarDate?: unknown; sleepScores?: { overall?: { value?: unknown } | null } | null };

/** Maps daily steps and sleep summaries to days in [from, to]. Sleep belongs to the day Garmin gives it: the morning you wake. */
export function mapGarmin(steps: GarminSteps[], sleeps: GarminSleep[], from: string, to: string, fallbackGoal: number | null, at: Date): HealthDay[] {
  const byDay = new Map<string, { steps?: GarminSteps; sleep?: GarminSleep }>();
  for (const s of steps) if (typeof s?.calendarDate === 'string') byDay.set(s.calendarDate, { ...byDay.get(s.calendarDate), steps: s });
  for (const s of sleeps) if (typeof s?.calendarDate === 'string') byDay.set(s.calendarDate, { ...byDay.get(s.calendarDate), sleep: s });
  return [...byDay]
    .filter(([d]) => d >= from && d <= to)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, v]) => {
      const total = count(v.steps?.totalSteps);
      const target = goal(v.steps?.stepGoal) ?? (v.steps ? goal(fallbackGoal) : null);
      return day('garmin', date, {
        steps: total,
        activity_goal: target,
        activity_goal_unit: 'steps',
        activity_progress: target === null ? null : progress(total, target),
        sleep_score: v.sleep?.sleepScores?.overall?.value as number | null,
      }, at);
    })
    .filter(hasValues);
}

/** One GET that returns a list. 'missing' when the path does not exist; no content is an empty list. */
async function list<T>(deps: GarminDeps, token: string, path: string): Promise<T[] | 'missing'> {
  let res: Response;
  try {
    res = await deps.fetch(`${GARMIN_API}${path}`, { headers: { ...UA, Accept: 'application/json', Authorization: `Bearer ${token}` } });
  } catch {
    throw new HttpError(502, 'upstream');
  }
  if (res.status === 204) return [];
  if (res.status === 404 || res.status === 405) return 'missing';
  if (res.status === 401 || res.status === 403) throw new HttpError(409, 'reconnect');
  if (res.status === 429) throw new HttpError(429, 'rate_limited');
  if (!res.ok) throw new HttpError(502, 'upstream');
  const body = await res.json().catch(() => null);
  if (!Array.isArray(body)) throw new HttpError(502, 'garmin_shape');
  return body as T[];
}

export function garminSource(deps: GarminDeps): HealthSource {
  return {
    id: 'garmin',
    async fetchDays(ctx: FetchContext) {
      const who = { householdId: ctx.householdId, person: ctx.person };
      const row = await deps.db.getTokens(who, 'garmin');
      if (!row?.apiKey) throw new HttpError(409, 'reconnect');
      const token = await garminAccessToken(deps, await decrypt(row.apiKey, await deps.key()));
      const [conn] = await deps.db.connections(who).then((cs) => cs.filter((c) => c.source === 'garmin'));
      const steps = await list<GarminSteps>(deps, token, `/usersummary-service/stats/steps/daily/${ctx.from}/${ctx.to}`);
      const range = new URLSearchParams({ startDate: ctx.from, endDate: ctx.to });
      const sleeps = await list<GarminSleep>(deps, token, `/sleep-service/sleep/dailySleepSummariesByDate?${range}`);
      // One missing path leaves its values null; both missing means Garmin has moved the API.
      if (steps === 'missing' && sleeps === 'missing') throw new HttpError(502, 'garmin_endpoint');
      return mapGarmin(steps === 'missing' ? [] : steps, sleeps === 'missing' ? [] : sleeps, ctx.from, ctx.to, conn?.stepGoal ?? null, new Date(deps.now()));
    },
  };
}
