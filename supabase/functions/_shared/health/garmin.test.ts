// Run: deno test --node-modules-dir=none --no-lock --allow-env supabase/functions
// Fixtures are made-up days in the shape of the Personal API's OpenAPI schema (StepsDailyStatDTO, DailySleepDTO).
import assert from 'node:assert/strict';
import { HttpError } from '../http.ts';
import { fakeHealthDb } from '../fakes.ts';
import { GARMIN_API, GARMIN_TOKEN, garminConnect, garminSource, isGarminKey, mapGarmin, windows, type GarminDeps } from './garmin.ts';
import { b64, decrypt, randomBytes, tokenKey } from './tokens.ts';

const who = { householdId: 'h1', person: 'b' as const };
const NOW = Date.parse('2026-11-20T07:00:00Z');
const at = new Date(NOW);
const KEY = 'gpak_0123456789abcdefABCDEF';
const code = async (p: Promise<unknown>) => {
  try { await p; return 'ok'; } catch (e) { return e instanceof HttpError ? `${e.status} ${e.code}` : `other ${e}`; }
};

const JWT = 'eyJh.eyJleHAi.c2ln';
const STEPS_URL = `${GARMIN_API}/usersummary-service/stats/steps/daily/2026-11-13/2026-11-20`;
const SLEEP_URL = `${GARMIN_API}/sleep-service/sleep/dailySleepSummariesByDate?startDate=2026-11-13&endDate=2026-11-20`;
const RANGE = { from: '2026-11-13', to: '2026-11-20' };

const STEPS = [
  { calendarDate: '2026-11-19', totalSteps: 7500, totalDistance: 5900, stepGoal: 10000 },
  { calendarDate: '2026-11-20', totalSteps: 1200, totalDistance: 900, stepGoal: null },
];
const SLEEPS = [
  { calendarDate: '2026-11-19', sleepTimeSeconds: 0, sleepScores: null },
  { calendarDate: '2026-11-20', sleepTimeSeconds: 27000, sleepScores: { overall: { value: 77, qualifierKey: 'FAIR' } } },
];

async function setup(handler: (url: string, init?: RequestInit) => Response) {
  const db = fakeHealthDb(() => NOW);
  const key = await tokenKey(b64(randomBytes(32)));
  const calls: { url: string; init?: RequestInit }[] = [];
  const deps: GarminDeps = {
    db,
    key: () => Promise.resolve(key),
    now: () => NOW,
    wait: () => Promise.resolve(),
    fetch: (url, init) => { calls.push({ url, init }); return new Promise((r) => r(handler(url, init))); },
  };
  return { db, deps, key, calls };
}

const happy = (url: string) => {
  if (url === GARMIN_TOKEN) return new Response(`${JWT}\n`, { headers: { 'Content-Type': 'text/plain' } });
  if (url === STEPS_URL) return Response.json(STEPS);
  if (url === SLEEP_URL) return Response.json(SLEEPS);
  return new Response('', { status: 404 });
};

Deno.test('a key looks like a key', () => {
  assert.equal(isGarminKey(KEY), true);
  assert.equal(isGarminKey('short'), false);
  assert.equal(isGarminKey('has a space in it 1234'), false);
});

Deno.test('mapping: steps, step goal and progress from the daily steps, sleep score from the sleep summary', () => {
  const [d19, d20] = mapGarmin(STEPS, SLEEPS, '2026-11-13', '2026-11-20', null, at);
  assert.equal(d19.steps, 7500);
  assert.equal(d19.activity_goal, 10000);
  assert.equal(d19.activity_goal_unit, 'steps');
  assert.equal(d19.activity_progress, 0.75);
  assert.equal(d19.sleep_score, null);
  assert.equal(d20.sleep_score, 77);
  assert.equal(d20.activity_goal, null);
});

Deno.test('fallback: without stepGoal the step goal set in Strandparken is used', () => {
  const [, d20] = mapGarmin(STEPS, [], '2026-11-13', '2026-11-20', 8000, at);
  assert.equal(d20.activity_goal, 8000);
  assert.equal(d20.activity_progress, 0.15);
});

Deno.test('connect checks the key with a token exchange (ApiKey header) and stores it encrypted', async () => {
  const s = await setup(happy);
  await garminConnect(s.deps, who, KEY, 9000);
  assert.equal(s.calls[0].url, GARMIN_TOKEN);
  assert.equal((s.calls[0].init?.headers as Record<string, string>).Authorization, `ApiKey ${KEY}`);
  const row = await s.db.getTokens(who, 'garmin');
  assert.ok(row?.apiKey && !row.apiKey.includes(KEY));
  assert.equal(await decrypt(row!.apiKey!, s.key), KEY);
  assert.equal(s.db.conns[0].stepGoal, 9000);
});

Deno.test('an expired or deleted key is reconnect, at connect and at sync', async () => {
  const s = await setup((url) => (url === GARMIN_TOKEN ? new Response('', { status: 401 }) : new Response('', { status: 500 })));
  assert.equal(await code(garminConnect(s.deps, who, KEY, null)), '409 reconnect');
  assert.equal(s.db.tokens.size, 0);
  assert.equal(await code(garminSource(s.deps).fetchDays({ ...who, from: '2026-11-13', to: '2026-11-20' })), '409 reconnect');
});

Deno.test('sync exchanges the key each time and asks for the whole range once per endpoint', async () => {
  const s = await setup(happy);
  await garminConnect(s.deps, who, KEY, null);
  const days = await garminSource(s.deps).fetchDays({ ...who, ...RANGE });
  assert.deepEqual(days.map((d) => [d.date, d.steps, d.sleep_score]), [['2026-11-19', 7500, null], ['2026-11-20', 1200, 77]]);
  assert.deepEqual(s.calls.slice(0, 4).map((c) => c.url), [GARMIN_TOKEN, GARMIN_TOKEN, STEPS_URL, SLEEP_URL]);
  assert.equal(s.calls.length, 9, 'and five extras');
  assert.equal((s.calls[2].init?.headers as Record<string, string>).Authorization, `Bearer ${JWT}`);
});

Deno.test('a token answer that is not a bare JWT is upstream, and nothing is stored', async () => {
  for (const body of ['', '<html>login</html>', '{"access_token":"a.b.c"}']) {
    const s = await setup(() => new Response(body));
    assert.equal(await code(garminConnect(s.deps, who, KEY, null)), '502 upstream');
    assert.equal(s.db.tokens.size, 0);
  }
});

Deno.test('a missing sleep endpoint keeps steps; both missing is garmin_endpoint', async () => {
  const s = await setup((url) => (url === SLEEP_URL ? new Response('', { status: 404 }) : happy(url)));
  await garminConnect(s.deps, who, KEY, null);
  assert.equal((await garminSource(s.deps).fetchDays({ ...who, ...RANGE })).length, 2);
  const t = await setup((url) => (url === GARMIN_TOKEN ? happy(url) : new Response('', { status: 404 })));
  await garminConnect(t.deps, who, KEY, null);
  assert.equal(await code(garminSource(t.deps).fetchDays({ ...who, ...RANGE })), '502 garmin_endpoint');
});

Deno.test('no content is no days; other answers keep their own error code', async () => {
  const run = async (res: () => Response) => {
    const s = await setup((url) => (url === GARMIN_TOKEN ? happy(url) : res()));
    await garminConnect(s.deps, who, KEY, null);
    return garminSource(s.deps).fetchDays({ ...who, ...RANGE });
  };
  assert.deepEqual(await run(() => new Response(null, { status: 204 })), []);
  assert.equal(await code(run(() => new Response('', { status: 401 }))), '409 reconnect');
  assert.equal(await code(run(() => new Response('', { status: 429 }))), '429 rate_limited');
  assert.equal(await code(run(() => Response.json({ message: 'x' }))), '502 garmin_shape');
});

Deno.test('long ranges are split into windows of 28 days, with one token for all of them', async () => {
  assert.deepEqual(windows('2026-11-13', '2026-11-20'), [{ from: '2026-11-13', to: '2026-11-20' }]);
  assert.deepEqual(windows('2026-09-01', '2026-10-01'), [{ from: '2026-09-01', to: '2026-09-28' }, { from: '2026-09-29', to: '2026-10-01' }]);
  const s = await setup((url) => (url === GARMIN_TOKEN ? happy(url) : Response.json([])));
  await garminConnect(s.deps, who, KEY, null);
  await garminSource(s.deps).fetchDays({ ...who, from: '2026-08-21', to: '2026-11-12' });
  assert.equal(s.calls.filter((c) => c.url === GARMIN_TOKEN).length, 2);
  assert.equal(s.calls.filter((c) => c.url.includes('/stats/steps/')).length, 3);
});

Deno.test('extras that fail leave their fields out; the ones that answer are stored in detail', async () => {
  const s = await setup((url) => {
    if (url.includes('/hrv-service/')) return Response.json({ hrvSummaries: [{ calendarDate: '2026-11-20', lastNightAvg: 61 }] });
    if (url.includes('/dailysummaries')) return Response.json({ data: [{ calendarDate: '2026-11-20', heartRate: { restingValue: 47 } }] });
    if (url.includes('/bodyBattery/')) return new Response('', { status: 500 });
    if (url.includes('/activities/')) return new Response('', { status: 403 });
    return happy(url);
  });
  await garminConnect(s.deps, who, KEY, null);
  const days = await garminSource(s.deps).fetchDays({ ...who, ...RANGE });
  assert.deepEqual(days.at(-1)!.detail, { sleep_detail: { asleep: 450 }, recovery: { hrv: 61, rhr: 47 } });
  assert.equal(days.at(-1)!.sleep_score, 77);
});

Deno.test('a moment of 5xx or no connection is tried again; three failures in a row are upstream', async () => {
  let failures = 0;
  const s = await setup((url) => {
    if (url === STEPS_URL && failures++ === 0) return new Response('', { status: 503 });
    if (url === SLEEP_URL && failures++ === 1) throw new TypeError('connection reset');
    return happy(url);
  });
  await garminConnect(s.deps, who, KEY, null);
  assert.equal((await garminSource(s.deps).fetchDays({ ...who, ...RANGE })).length, 2);
  const down = await setup((url) => (url === GARMIN_TOKEN ? happy(url) : new Response('', { status: 500 })));
  await garminConnect(down.deps, who, KEY, null);
  assert.equal(await code(garminSource(down.deps).fetchDays({ ...who, ...RANGE })), '502 upstream');
  assert.equal(down.calls.filter((c) => c.url === STEPS_URL).length, 3);
});

Deno.test('a rejected key is not tried again', async () => {
  const s = await setup(() => new Response('', { status: 401 }));
  assert.equal(await code(garminConnect(s.deps, who, KEY, null)), '409 reconnect');
  assert.equal(s.calls.length, 1);
});
