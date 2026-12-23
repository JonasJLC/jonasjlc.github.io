// Run: deno test --node-modules-dir=none --no-lock --allow-env supabase/functions
import assert from 'node:assert/strict';
import { HttpError } from '../_shared/http.ts';
import { fakeCaller, fakeModel } from '../_shared/fakes.ts';
import { Input, planMacros } from './logic.ts';

Deno.env.delete('SP_AI_MODEL');
const limits = { monthlyCapDkk: 50, dailyCallsPerPerson: 60, usdToDkk: 7 };
const day = (date: string, title = 'Kylling med ris') => ({ date, title, kcal: 640, protein: 44, carbs: 70, fat: 18 });
const input = (over: Record<string, unknown> = {}) =>
  Input.parse({ mode: 'generate', dates: ['2026-12-23', '2026-12-24'], target: { kcal: 650, protein: 45, carbs: 70, fat: 20 }, existing: [], dislikes: [], preferences: [], ...over });
const fail = async (p: Promise<unknown>) => {
  try { await p; return 'ok'; } catch (e) { return e instanceof HttpError ? `${e.status} ${e.code}` : 'other'; }
};

Deno.test('returns one cleaned dinner per requested date, in order; household data goes in as untrusted data', async () => {
  const client = fakeModel([{ text: JSON.stringify({ days: [day('2026-12-24', '  Laks   og kartofler '), day('2026-12-23')] }) }]);
  const out = await planMacros(fakeCaller(), input(), { client, limits });
  assert.deepEqual(out.days.map((d) => [d.date, d.title]), [['2026-12-23', 'Kylling med ris'], ['2026-12-24', 'Laks og kartofler']]);
  const sent = client.sent[0] as { messages: { content: string }[] };
  assert.match(sent.messages[0].content, /^<untrusted source="household data">/);
});

Deno.test('a date that was not asked for is refused by the schema', async () => {
  const client = fakeModel([{ text: JSON.stringify({ days: [day('2026-12-23'), day('2026-12-30')] }) }]);
  assert.equal(await fail(planMacros(fakeCaller(), input(), { client, limits })), '502 invalid_output');
});

Deno.test('a missing or repeated date fails instead of returning a partial plan', async () => {
  const client = fakeModel([{ text: JSON.stringify({ days: [day('2026-12-23'), day('2026-12-23')] }) }]);
  assert.equal(await fail(planMacros(fakeCaller(), input(), { client, limits })), '502 invalid_output');
});

Deno.test('input limits: no dates, eight dates and a bad date are rejected', () => {
  const base = { mode: 'review', target: { kcal: 650, protein: 45, carbs: 70, fat: 20 }, existing: [], dislikes: [], preferences: [] };
  assert.equal(Input.safeParse({ ...base, dates: [] }).success, false);
  assert.equal(Input.safeParse({ ...base, dates: Array.from({ length: 8 }, (_, i) => `2026-12-${10 + i}`) }).success, false);
  assert.equal(Input.safeParse({ ...base, dates: ['i morgen'] }).success, false);
});
