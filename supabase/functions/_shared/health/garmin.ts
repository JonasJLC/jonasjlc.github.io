// Garmin Connect Personal API adapter (ADR-06 Decision 2). Jonas pastes a personal API key once; it is stored encrypted
// and exchanged for a 24-hour access token on every sync (no refresh token, the access token is not stored).
//
// Paths and fields follow Garmin's own reference client (github.com/garmin/connect-personal-api-python) and the API's
// OpenAPI schema. The data belongs to the Garmin Connect account, not to one device: a watch and a band on the same account
// arrive as one set of numbers. The API is pull only, takes calendar dates, and allows at most 28 days of steps per call.
// Steps and sleep are the core and must answer. HRV, daily summaries, Body Battery, VO2 max and activities (garmin-detail.ts)
// are extras: one that fails leaves its fields out and never stops the sync.
// Fallback (ADR-06 Decision 2): a day without a step goal uses the one Jonas sets in Strandparken.
import { HttpError } from '../http.ts';
import type { HealthDb, Who } from './db.ts';
import type { Detail } from './detail.ts';
import { garminDetails, NO_EXTRAS, type GarminActivity, type GarminBattery, type GarminExtras, type GarminHrv, type GarminSleepDetail, type GarminSummary, type GarminVo2 } from './garmin-detail.ts';
import { addDays, copenhagenDate, count, day, goal, hasValues, progress } from './normalise.ts';
import { decrypt, encrypt } from './tokens.ts';
import type { FetchContext, HealthDay, HealthSource } from './types.ts';

export const GARMIN_API = 'https://personal.connectapi.garmin.com';
export const GARMIN_TOKEN = `${GARMIN_API}/personalapitoken-service/personal-api/personal-api-key/token`;

export interface GarminDeps {
  db: HealthDb;
  key: () => Promise<CryptoKey>;
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  now: () => number;
  wait: (ms: number) => Promise<void>;
}

/** Waits before the second and third try. Garmin now and then answers 5xx for a moment, and the next sync can be hours away. */
const RETRY_MS = [1_000, 3_000];

/**
 * One request, tried again when Garmin fails or cannot be reached. Every other answer goes back to the caller at once. What
 * went wrong is logged by data set and status, never with a value or the address, which holds dates.
 */
async function send(deps: Pick<GarminDeps, 'fetch' | 'wait'>, name: string, url: string, init: RequestInit): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    let status: number | string;
    try {
      const res = await deps.fetch(url, init);
      if (res.status < 500) return res;
      status = res.status;
      await res.body?.cancel().catch(() => {});
    } catch (e) {
      status = e instanceof Error ? e.name : 'network';
    }
    console.warn(JSON.stringify({ fn: 'garmin', call: name, status, attempt: attempt + 1 }));
    // A timeout has already taken its 15 seconds, so it gets one more try and not two.
    if (attempt >= RETRY_MS.length || (status === 'TimeoutError' && attempt > 0)) throw new HttpError(502, 'upstream');
    await deps.wait(RETRY_MS[attempt]);
  }
}

const UA = { 'User-Agent': 'Strandparken/1.0' };

/** A personal API key: printable, no spaces, 16–2048 characters. */
export const isGarminKey = (k: string) => /^[\x21-\x7e]{16,2048}$/.test(k);

/** Key → 24 h access token, which Garmin sends as plain text (a bare JWT, not JSON). A rejected key (expired or deleted in Garmin Connect) is `reconnect`. */
export async function garminAccessToken(deps: Pick<GarminDeps, 'fetch' | 'wait'>, apiKey: string): Promise<string> {
  const res = await send(deps, 'token', GARMIN_TOKEN, { method: 'POST', headers: { ...UA, Accept: '*/*', Authorization: `ApiKey ${apiKey}` } });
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
  await deps.db.upsertConnection(who, 'garmin', { stepGoal, backfilledFrom: null });
}

/** The fields used from `StepsDailyStatDTO` and `DailySleepDTO`; every one of them can be missing or null. */
type GarminSteps = { calendarDate?: unknown; totalSteps?: unknown; stepGoal?: unknown };
type GarminSleep = GarminSleepDetail & { sleepScores?: { overall?: { value?: unknown } | null } | null };

/** Maps daily steps and sleep summaries to days in [from, to]. Sleep belongs to the day Garmin gives it: the morning you wake. */
export function mapGarmin(steps: GarminSteps[], sleeps: GarminSleep[], from: string, to: string, fallbackGoal: number | null, at: Date, details: ReadonlyMap<string, Detail> = new Map()): HealthDay[] {
  const byDay = new Map<string, { steps?: GarminSteps; sleep?: GarminSleep }>();
  for (const d of details.keys()) byDay.set(d, {});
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
        detail: details.get(date) ?? null,
      }, at);
    })
    .filter(hasValues);
}

/** One GET that returns a list. 'missing' when the path does not exist; no content is an empty list. */
async function list<T>(deps: GarminDeps, token: string, name: string, path: string): Promise<T[] | 'missing'> {
  const res = await send(deps, name, `${GARMIN_API}${path}`, { headers: { ...UA, Accept: 'application/json', Authorization: `Bearer ${token}` } });
  if (res.status === 204) return [];
  if (res.status === 404 || res.status === 405) return 'missing';
  if (res.status === 401 || res.status === 403) throw new HttpError(409, 'reconnect');
  if (res.status === 429) throw new HttpError(429, 'rate_limited');
  if (!res.ok) throw new HttpError(502, `http_${res.status}`);
  const body = await res.json().catch(() => null);
  if (!Array.isArray(body)) throw new HttpError(502, 'garmin_shape');
  return body as T[];
}

/** Garmin allows 28 days of steps and stress per call, 31 of sleep and Body Battery; longer ranges are fetched in windows. */
export const WINDOW_DAYS = 28;
/** Body Battery readings per day: the lowest and highest of each interval. */
const BATTERY_CHUNKS = 16;
/** Days whose Body Battery curve is kept: the ones the app can show as "today" or browse back to in the past week. */
const CURVE_DAYS = 8;

export function windows(from: string, to: string, size = WINDOW_DAYS): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = [];
  for (let start = from; start <= to; start = addDays(start, size)) {
    const end = addDays(start, size - 1);
    out.push({ from: start, to: end < to ? end : to });
  }
  return out;
}

/** An extra: its rows, or none when Garmin does not answer. The log names the data set and the reason, never a value. */
async function extra<T>(name: string, load: () => Promise<T[]>): Promise<T[]> {
  try {
    return await load();
  } catch (e) {
    console.warn(JSON.stringify({ fn: 'garmin', extra: name, code: e instanceof HttpError ? e.code : 'internal' }));
    return [];
  }
}

/** A GET whose list sits under `key` in an object (`{ data: [...] }`). */
async function wrapped<T>(deps: GarminDeps, token: string, name: string, path: string, key: string): Promise<T[]> {
  const res = await send(deps, name, `${GARMIN_API}${path}`, { headers: { ...UA, Accept: 'application/json', Authorization: `Bearer ${token}` } });
  if (res.status === 204) return [];
  if (!res.ok) throw new HttpError(502, `http_${res.status}`);
  const rows = ((await res.json().catch(() => null)) as Record<string, unknown> | null)?.[key];
  if (rows === null) return [];
  if (!Array.isArray(rows)) throw new HttpError(502, 'garmin_shape');
  return rows as T[];
}

async function extras(deps: GarminDeps, token: string, from: string, to: string): Promise<GarminExtras> {
  const range = new URLSearchParams({ startDate: from, endDate: to });
  const plain = async <T>(name: string, path: string) => {
    const rows = await list<T>(deps, token, name, path);
    if (rows === 'missing') throw new HttpError(502, 'missing');
    return rows;
  };
  const [summaries, hrv, battery, vo2, activities] = await Promise.all([
    extra('summaries', () => wrapped<GarminSummary>(deps, token, 'summaries', `/usersummary-service/v2/dailysummaries?${range}`, 'data')),
    extra('hrv', () => wrapped<GarminHrv>(deps, token, 'hrv', `/hrv-service/hrv/daily/${from}/${to}`, 'hrvSummaries')),
    extra('battery', () => plain<GarminBattery>('battery', `/wellness-service/wellness/bodyBattery/reports/daily?${range}&chunks=${BATTERY_CHUNKS}`)),
    extra('vo2max', () => plain<GarminVo2>('vo2max', `/metrics-service/metrics/maxmet/daily/${from}/${to}`)),
    extra('activities', () => plain<GarminActivity>('activities', `/activitylist-service/activities/search/activities?${range}&limit=200`)),
  ]);
  return { ...NO_EXTRAS, summaries, hrv, battery, vo2, activities };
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
      const at = new Date(deps.now());
      const curveFrom = addDays(copenhagenDate(at), -(CURVE_DAYS - 1));
      const out: HealthDay[] = [];
      for (const w of windows(ctx.from, ctx.to)) {
        const range = new URLSearchParams({ startDate: w.from, endDate: w.to });
        const steps = await list<GarminSteps>(deps, token, 'steps', `/usersummary-service/stats/steps/daily/${w.from}/${w.to}`);
        const sleeps = await list<GarminSleep>(deps, token, 'sleep', `/sleep-service/sleep/dailySleepSummariesByDate?${range}`);
        // One missing path leaves its values null; both missing means Garmin has moved the API.
        if (steps === 'missing' && sleeps === 'missing') throw new HttpError(502, 'garmin_endpoint');
        const nights = sleeps === 'missing' ? [] : sleeps;
        // Counts only, to tell "Garmin has no night" from "the night has no score", which older watches never give.
        console.log(JSON.stringify({ fn: 'garmin', call: 'sleep', rows: nights.length, slept: nights.filter((n) => Number(n?.sleepTimeSeconds) > 0).length, scored: nights.filter((n) => typeof n?.sleepScores?.overall?.value === 'number').length }));
        const details = garminDetails(nights, await extras(deps, token, w.from, w.to), curveFrom);
        out.push(...mapGarmin(steps === 'missing' ? [] : steps, nights, w.from, w.to, conn?.stepGoal ?? null, at, details));
      }
      return out;
    },
  };
}
