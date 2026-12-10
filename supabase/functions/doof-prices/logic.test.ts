// Run: deno test --node-modules-dir=none --no-lock --allow-env supabase/functions
import assert from 'node:assert/strict';
import { HttpError } from '../_shared/http.ts';
import { fakeCaller } from '../_shared/fakes.ts';
import { buildRequest, DOOF_URL, Input, mapUnit, parseResult, parseRpc, priceList } from './logic.ts';

// A trimmed capture of a real `split` answer (2026-12-10), including a line with a normal price and one with no price.
const RAW = {
  mode: 'split', total_kr: 67.95, estimated_kr: 9.95,
  stores: [{
    chain: 'Føtex', chain_slug: 'foetex', total_kr: 58.0,
    lines: [{ item: 'Hakket oksekød  8-12%', quantity: '500 g', product: 'Hakket oksekød 400 g 14-18% fedt', packs: 2, price_kr: 58.0, chain: 'Føtex', offer_valid_until: '2026-12-10', estimated: false, price_source: 'offer', note: null }],
  }],
  not_on_offer: [
    { item: 'xyzzy flurb', quantity: '2 stk', product: null, packs: null, price_kr: null, chain: null, offer_valid_until: null, estimated: false, price_source: null, note: 'no price found' },
    { item: 'mælk', quantity: '1 l', product: 'Skummetmælk Rema 1000 1 ltr.', packs: 1, price_kr: 9.95, chain: 'Rema 1000', offer_valid_until: null, estimated: false, price_source: 'normal_price', note: 'normal price in Rema 1000' },
  ],
  savings_vs_one_store_kr: null, extra_vs_all_stores_kr: null,
  single_store_ranking: [{ chain: 'Føtex', chain_slug: 'foetex', total_kr: 67.95, items_on_offer: 1, items_not_on_offer: 2, items_without_price: 1 }],
  url: null, notes: ['Some items have no price at all and are not included in the total.'],
};
const rpc = (raw: unknown = RAW) => ({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: JSON.stringify(raw, null, 2) }], isError: false } });
const input = (over: Record<string, unknown> = {}) => Input.parse({ items: [{ name: 'mælk', quantity: 1, unit: 'l' }], ...over });
const jsonRes = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const sseRes = (body: unknown) => new Response(`event: message\ndata: ${JSON.stringify(body)}\n\n`, { headers: { 'content-type': 'text/event-stream' } });

Deno.test('the input is one to sixty items, a mode and optional chains', () => {
  assert.equal(input().mode, 'split');
  assert.equal(Input.safeParse({ items: [] }).success, false);
  assert.equal(Input.safeParse({ items: Array(61).fill({ name: 'a', quantity: 1, unit: 'g' }) }).success, false);
  assert.equal(Input.safeParse({ items: [{ name: '  ', quantity: 1, unit: 'g' }] }).success, false);
  assert.equal(Input.safeParse({ items: [{ name: 'a', quantity: 0, unit: 'g' }] }).success, false);
  assert.equal(Input.safeParse({ items: [{ name: 'a', quantity: 1001, unit: 'g' }] }).success, false);
  assert.equal(Input.safeParse({ items: [{ name: 'a', quantity: 1, unit: null }] }).success, true);
  assert.equal(Input.safeParse({ items: [{ name: 'a', quantity: 1, unit: 'x'.repeat(21) }] }).success, false);
  assert.equal(Input.safeParse({ items: [{ name: 'a', quantity: 1, unit: '' }], mode: 'bogus' }).success, false);
  assert.equal(Input.safeParse({ items: [{ name: 'a', quantity: 1, unit: '' }], mode: 'mine', chains: Array(11).fill('netto') }).success, false);
});

Deno.test('units: known ones pass through, cl becomes ml, unknown ones become antal', () => {
  assert.deepEqual(mapUnit(' KG ', 2), { quantity: 2, unit: 'kg' });
  assert.deepEqual(mapUnit('dåse', 1), { quantity: 1, unit: 'dåse' });
  assert.deepEqual(mapUnit('cl', 25), { quantity: 250, unit: 'ml' });
  assert.deepEqual(mapUnit('', 3), { quantity: 3, unit: 'antal' });
  assert.deepEqual(mapUnit(null, 1.5), { quantity: 1.5, unit: 'antal' });
  assert.deepEqual(mapUnit('knivspids', 2), { quantity: 2, unit: 'antal' });
});

Deno.test('units: quantities above 1000 are converted or capped', () => {
  assert.deepEqual(mapUnit('g', 1500), { quantity: 1.5, unit: 'kg' });
  assert.deepEqual(mapUnit('ml', 1200), { quantity: 1.2, unit: 'l' });
  assert.deepEqual(mapUnit('cl', 500), { quantity: 5, unit: 'l' });
  assert.deepEqual(mapUnit('dl', 5000), { quantity: 500, unit: 'l' });
  assert.deepEqual(mapUnit('stk', 1000), { quantity: 1000, unit: 'stk' });
  assert.deepEqual(mapUnit('kg', 5000), { quantity: 1000, unit: 'kg' });
  assert.deepEqual(mapUnit('g', 0.0001), { quantity: 0.001, unit: 'g' });
});

Deno.test('the request uses `quantity`, the fixed tool, and chain only for single and chains only for mine', () => {
  const req = buildRequest(input({ mode: 'single', chain: 'netto', chains: ['bilka'] })) as { method: string; params: { name: string; arguments: Record<string, unknown> } };
  assert.equal(req.method, 'tools/call');
  assert.equal(req.params.name, 'doof_price_shopping_list');
  assert.deepEqual(req.params.arguments, { items: [{ name: 'mælk', quantity: 1, unit: 'l' }], mode: 'single', chain: 'netto' });
  const mine = buildRequest(input({ mode: 'mine', chain: 'netto', chains: ['bilka'] })) as typeof req;
  assert.deepEqual(mine.params.arguments.chains, ['bilka']);
  assert.equal('chain' in mine.params.arguments, false);
  assert.equal('amount' in (mine.params.arguments.items as object[])[0], false);
});

Deno.test('plain JSON and SSE bodies both parse', () => {
  assert.deepEqual(parseRpc(JSON.stringify(rpc())), rpc());
  assert.deepEqual(parseRpc(`event: message\ndata: ${JSON.stringify(rpc())}\n\n`), rpc());
  assert.deepEqual(parseRpc(`: ping\n\ndata: {"jsonrpc":"2.0","method":"notifications/x"}\n\ndata: ${JSON.stringify(rpc())}\n\n`), rpc());
  assert.throws(() => parseRpc('<html>502</html>'), { code: 'doof_bad_response' });
});

Deno.test('a real answer maps to the camelCase contract', () => {
  const out = parseResult(rpc(), 'split');
  assert.deepEqual(out, {
    mode: 'split', totalKr: 67.95, estimatedKr: 9.95,
    stores: [{
      chain: 'Føtex', chainSlug: 'foetex', totalKr: 58,
      lines: [{ item: 'Hakket oksekød  8-12%', product: 'Hakket oksekød 400 g 14-18% fedt', packs: 2, priceKr: 58, estimated: false, priceSource: 'offer', offerValidUntil: '2026-12-10', note: null }],
    }],
    notOnOffer: [
      { item: 'xyzzy flurb', product: null, packs: null, priceKr: null, estimated: false, priceSource: null, offerValidUntil: null, note: 'no price found', chain: null, chainSlug: null },
      { item: 'mælk', product: 'Skummetmælk Rema 1000 1 ltr.', packs: 1, priceKr: 9.95, estimated: false, priceSource: 'normal_price', offerValidUntil: null, note: 'normal price in Rema 1000', chain: 'Rema 1000', chainSlug: null },
    ],
    ranking: [{ chain: 'Føtex', chainSlug: 'foetex', totalKr: 67.95, itemsOnOffer: 1, itemsNotOnOffer: 2, itemsWithoutPrice: 1 }],
    notes: ['Some items have no price at all and are not included in the total.'],
  });
});

Deno.test('missing or wrongly typed fields fall back instead of breaking', () => {
  const out = parseResult(rpc({ stores: [{ chain: 'Netto', lines: [{ item: 'a', price_kr: '9', packs: null }, { nope: 1 }, 7] }, 'x', { chain_slug: 'y' }], not_on_offer: [{ item: 'b', chain: 'Rema 1000', chain_slug: 'rema' }, 'str', { price_kr: 1 }], notes: [1, 'ok'] }), 'mine');
  assert.deepEqual(out, {
    mode: 'mine', totalKr: 0, estimatedKr: 0,
    stores: [{ chain: 'Netto', chainSlug: '', totalKr: 0, lines: [{ item: 'a', product: null, packs: null, priceKr: null, estimated: false, priceSource: null, offerValidUntil: null, note: null }] }],
    notOnOffer: [{ item: 'b', product: null, packs: null, priceKr: null, estimated: false, priceSource: null, offerValidUntil: null, note: null, chain: 'Rema 1000', chainSlug: 'rema' }], ranking: [], notes: ['ok'],
  });
});

Deno.test('a malformed answer is doof_bad_response', async () => {
  for (const body of [{ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: 'not json' }] } }, rpc([1, 2]), { jsonrpc: '2.0', id: 1, result: {} }, { jsonrpc: '2.0', id: 1, result: { content: [], isError: false, structuredContent: 'x' } }]) {
    await assert.rejects(priceList(fakeCaller(), input(), { fetch: () => Promise.resolve(jsonRes(body)) }), { status: 502, code: 'doof_bad_response' });
  }
  await assert.rejects(priceList(fakeCaller(), input(), { fetch: () => Promise.resolve(new Response('garbage')) }), { status: 502, code: 'doof_bad_response' });
});

Deno.test('a JSON-RPC error and a tool error are doof_bad_response', async () => {
  const rpcError = { jsonrpc: '2.0', id: 1, error: { code: -32602, message: 'Invalid params' } };
  const toolError = { jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: "Error executing tool: Unknown chain 'x'" }], isError: true } };
  for (const body of [rpcError, toolError]) {
    await assert.rejects(priceList(fakeCaller(), input(), { fetch: () => Promise.resolve(sseRes(body)) }), (e) => e instanceof HttpError && e.status === 502 && e.code === 'doof_bad_response');
  }
});

Deno.test('the fixed address is called with JSON and SSE accepted, and an SSE answer works end to end', async () => {
  let seen: { url: string; init?: RequestInit } | undefined;
  const out = await priceList(fakeCaller(), input(), { fetch: (u, init) => { seen = { url: String(u), init }; return Promise.resolve(sseRes(rpc())); } });
  assert.equal(seen?.url, DOOF_URL);
  assert.equal(seen?.init?.method, 'POST');
  assert.equal((seen?.init?.headers as Record<string, string>).Accept, 'application/json, text/event-stream');
  assert.equal(out.totalKr, 67.95);
});

Deno.test('a 5xx or a network error is retried once, then it succeeds', async () => {
  let calls = 0;
  const flaky = (fail: () => Promise<Response>) => () => (++calls === 1 ? fail() : Promise.resolve(jsonRes(rpc())));
  const a = await priceList(fakeCaller(), input(), { fetch: flaky(() => Promise.resolve(new Response('x', { status: 503 }))) });
  assert.equal(a.stores.length, 1);
  assert.equal(calls, 2);
  calls = 0;
  const b = await priceList(fakeCaller(), input(), { fetch: flaky(() => Promise.reject(new TypeError('network'))) });
  assert.equal(b.stores.length, 1);
  assert.equal(calls, 2);
});

Deno.test('a 4xx is not retried', async () => {
  let calls = 0;
  await assert.rejects(priceList(fakeCaller(), input(), { fetch: () => { calls++; return Promise.resolve(new Response('no', { status: 400 })); } }), { code: 'doof_bad_response' });
  assert.equal(calls, 1);
});

Deno.test('repeated 5xx and timeouts are doof_unavailable after one retry', async () => {
  let calls = 0;
  await assert.rejects(priceList(fakeCaller(), input(), { fetch: () => { calls++; return Promise.resolve(new Response('x', { status: 502 })); } }), { status: 502, code: 'doof_unavailable' });
  assert.equal(calls, 2);
  calls = 0;
  const hang: typeof fetch = (_u, init) => {
    calls++;
    return new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
  };
  await assert.rejects(priceList(fakeCaller(), input(), { fetch: hang, timeoutMs: 20 }), { status: 502, code: 'doof_unavailable' });
  assert.equal(calls, 2);
});
