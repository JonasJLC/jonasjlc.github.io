// Run: deno test --node-modules-dir=none --no-lock --allow-env supabase/functions
import assert from 'node:assert/strict';
import { fakeCaller, fakeUsage } from '../_shared/fakes.ts';
import { HttpError } from '../_shared/http.ts';
import { Input, MODEL, transcribe } from './logic.ts';

const limits = { monthlyCapDkk: 50, dailyCallsPerPerson: 60, usdToDkk: 7 };
const input = { mediaType: 'audio/webm' as const, data: 'A'.repeat(200) };
const answer = (text: string | null, over: Record<string, unknown> = {}) => ({
  id: 'interactions/1',
  status: 'completed',
  steps: [{ id: 's', type: 'model_output', content: text === null ? [] : [{ type: 'text', text, annotations: [] }] }],
  usage: { total_input_tokens: 1000, total_output_tokens: 100 },
  ...over,
});

function fakeFetch(body: unknown, status = 200) {
  const sent: { url: string; headers: Record<string, string>; body: Record<string, any> }[] = [];
  const f = ((url: string, init: RequestInit) => {
    sent.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(init.body as string) });
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  }) as unknown as typeof fetch;
  return { f, sent };
}

const code = async (p: Promise<unknown>) => {
  try { await p; return 'ok'; } catch (e) { return e instanceof HttpError ? `${e.status} ${e.code}` : 'other'; }
};

Deno.test('returns the words and logs one priced row', async () => {
  const usage = fakeUsage();
  const { f } = fakeFetch(answer(' Jeg vil gerne kunne sortere listen. '));
  assert.deepEqual(await transcribe(fakeCaller(usage), input, { fetch: f, apiKey: 'k', limits }), { text: 'Jeg vil gerne kunne sortere listen.' });
  assert.deepEqual(usage.rows, [{
    household_id: 'h1', user_id: 'u1', person: 'b', function: 'voice-transcribe', model: MODEL,
    input_tokens: 1000, output_tokens: 100, cost_dkk: 0.014, ok: true,
  }]);
});

Deno.test('asks for Danish and tells Google not to store the recording', async () => {
  const { f, sent } = fakeFetch(answer('hej'));
  await transcribe(fakeCaller(), input, { fetch: f, apiKey: 'k', limits });
  assert.equal(sent[0].body.store, false);
  assert.equal(sent[0].body.model, 'gemini-transcribe-1');
  assert.deepEqual(sent[0].body.generation_config.transcription_config.language_codes, ['da-DK']);
  assert.deepEqual(sent[0].body.input, [{ type: 'audio', data: input.data, mime_type: 'audio/webm' }]);
  // The key travels in a header, never in the address.
  assert.equal(sent[0].headers['x-goog-api-key'], 'k');
  assert.ok(!sent[0].url.includes('key='));
});

Deno.test('an iPhone recording (audio/mp4) is sent under the name Gemini knows', async () => {
  const { f, sent } = fakeFetch(answer('hej'));
  await transcribe(fakeCaller(), { ...input, mediaType: 'audio/mp4' }, { fetch: f, apiKey: 'k', limits });
  assert.equal(sent[0].body.input[0].mime_type, 'audio/m4a');
});

Deno.test('over a limit, nothing is sent', async () => {
  for (const [state, want] of [
    [{ callsToday: 60, monthCostDkk: 0 }, '429 rate_limited'],
    [{ callsToday: 0, monthCostDkk: 50 }, '402 budget_exceeded'],
  ] as const) {
    const { f, sent } = fakeFetch(answer('hej'));
    assert.equal(await code(transcribe(fakeCaller(fakeUsage(state)), input, { fetch: f, apiKey: 'k', limits })), want);
    assert.equal(sent.length, 0);
  }
});

Deno.test('silence is no_speech, and is still counted', async () => {
  const usage = fakeUsage();
  const { f } = fakeFetch(answer(null));
  assert.equal(await code(transcribe(fakeCaller(usage), input, { fetch: f, apiKey: 'k', limits })), '422 no_speech');
  assert.equal(usage.rows[0].error, 'no_speech');
  assert.ok(usage.rows[0].cost_dkk > 0);
});

Deno.test('an error, an unfinished answer or an unknown shape is 502', async () => {
  for (const [body, status] of [[{ error: {} }, 403], [answer('hej', { status: 'failed' }), 200], [{ nope: 1 }, 200]] as const) {
    const usage = fakeUsage();
    const { f } = fakeFetch(body, status);
    assert.equal(await code(transcribe(fakeCaller(usage), input, { fetch: f, apiKey: 'k', limits })), '502 upstream');
    assert.deepEqual([usage.rows.length, usage.rows[0].ok, usage.rows[0].error], [1, false, 'upstream']);
  }
});

Deno.test('an answer without a token count is still charged', async () => {
  const usage = fakeUsage();
  const { f } = fakeFetch(answer('hej med dig', { usage: undefined }));
  await transcribe(fakeCaller(usage), input, { fetch: f, apiKey: 'k', limits });
  assert.ok(usage.rows[0].cost_dkk > 0);
});

Deno.test('input: only the formats browsers record, within the size limit', () => {
  assert.equal(Input.safeParse(input).success, true);
  assert.equal(Input.safeParse({ ...input, mediaType: 'video/mp4' }).success, false);
  assert.equal(Input.safeParse({ ...input, data: '' }).success, false);
  assert.equal(Input.safeParse({ ...input, data: 'A'.repeat(4_000_001) }).success, false);
});
