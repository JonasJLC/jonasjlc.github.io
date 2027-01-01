// Run: deno test --node-modules-dir=none --no-lock --allow-env supabase/functions
import assert from 'node:assert/strict';
import { fakeCaller, fakeModel, fakeUsage } from '../_shared/fakes.ts';
import { HttpError } from '../_shared/http.ts';
import { Input, readMeal } from './logic.ts';

Deno.env.delete('SP_AI_MODEL_VISION');
const limits = { monthlyCapDkk: 50, dailyCallsPerPerson: 60, usdToDkk: 7 };
const input = Input.parse({ image: { mediaType: 'image/jpeg', data: 'A'.repeat(200) } });
const answer = (over = {}) => JSON.stringify({ isFood: true, title: ' Kylling med ris ', ingredients: [{ name: 'ris', grams: 180.4, cooked: true, sure: true }], ...over });
const fail = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return e instanceof HttpError ? `${e.status} ${e.code}` : 'other'; } };

Deno.test('one photo goes to the vision model, with nothing about the person and no tools', async () => {
  const client = fakeModel([{ text: answer() }]);
  assert.deepEqual(await readMeal(fakeCaller(), input, { client, limits }), { title: 'Kylling med ris', ingredients: [{ name: 'ris', grams: 180, cooked: true, sure: true }] });
  const sent = client.sent[0] as { model: string; messages: { content: { type: string; text?: string }[] }[] };
  assert.equal(sent.model, 'claude-sonnet-5-5');
  assert.deepEqual(sent.messages[0].content.map((c) => c.type), ['image', 'text']);
  assert.equal(sent.messages[0].content[1].text, 'List the food in this photo.');
  assert.equal('tools' in sent, false);
});

Deno.test('impossible lines are dropped, and a photo without food is refused but still logged', async () => {
  const line = (name: string, grams: number) => ({ name, grams, cooked: false, sure: true });
  const out = await readMeal(fakeCaller(), input, { client: fakeModel([{ text: answer({ ingredients: [line('ris', 0), line(' ', 50), line('smør', 99999), line('æble', 120)] }) }]), limits });
  assert.deepEqual(out.ingredients.map((i) => i.name), ['æble']);
  const usage = fakeUsage();
  assert.equal(await fail(readMeal(fakeCaller(usage), input, { client: fakeModel([{ text: answer({ isFood: false, ingredients: [] }) }]), limits })), '422 no_food');
  assert.equal(usage.rows.length, 1);
});

Deno.test('the limits stop the call before the photo is sent, and only one JPEG is taken', async () => {
  const client = fakeModel([{ text: answer() }]);
  assert.match(await fail(readMeal(fakeCaller(fakeUsage({ callsToday: 60, monthCostDkk: 0 })), input, { client, limits })), /^429/);
  assert.equal(client.sent.length, 0);
  assert.equal(Input.safeParse({ image: { mediaType: 'image/gif', data: 'A'.repeat(200) } }).success, false);
  assert.equal(Input.safeParse({ image: { mediaType: 'image/jpeg', data: 'A'.repeat(2_000_001) } }).success, false);
});
