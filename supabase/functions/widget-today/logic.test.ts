// Run: deno test --node-modules-dir=none --no-lock --allow-env supabase/functions
import assert from 'node:assert/strict';
import type { CalendarEvent } from '../calendar/logic.ts';
import { handleWidget, hashKey, KEY, summarise, type Member, type WidgetDeps } from './logic.ts';

const key = `spw_${'a'.repeat(43)}`;
const member: Member = { householdId: 'h1', userId: 'u1', person: 'b' };
const now = new Date('2026-12-23T16:00:00Z'); // 17:00 in Copenhagen

const event = (title: string, start: string, end: string, allDay = false): CalendarEvent =>
  ({ sourceId: 's', title, start, end, allDay, color: 'cal-1', shared: false, mine: true, stale: false });

function fake(over: Partial<WidgetDeps> = {}): WidgetDeps {
  return {
    member: async (h) => (h === await hashKey(key) ? member : null),
    plan: () => Promise.resolve([
      { date: '2026-12-24', servings: 4, free_text: 'And', recipe: null, idea: null },
      { date: '2026-12-23', servings: 2, free_text: null, recipe: { title: 'Quesadillas', total_minutes: 25 }, idea: null },
    ]),
    todos: () => Promise.resolve([
      { title: 'Uden dato', due_date: null },
      { title: 'I dag', due_date: '2026-12-23' },
      { title: 'For sent', due_date: '2026-12-20' },
      { title: 'Senere', due_date: '2026-12-28' },
    ]),
    shopping: () => Promise.resolve([
      { name: 'Løg', canonical_name: 'løg' }, { name: 'løg', canonical_name: 'løg' }, { name: 'Mælk', canonical_name: null },
    ]),
    calendar: () => Promise.resolve({
      today: '2026-12-23', sources: [],
      events: [
        event('Slut', '2026-12-23T08:00:00.000Z', '2026-12-23T09:00:00.000Z'),
        event('Bio', '2026-12-23T18:00:00.000Z', '2026-12-23T20:00:00.000Z'),
        event('I gang', '2026-12-23T15:30:00.000Z', '2026-12-23T16:30:00.000Z'),
        event('Ferie', '2026-12-22', '2026-12-24', true),
        event('I morgen', '2026-12-24T09:00:00.000Z', '2026-12-24T10:00:00.000Z'),
        event('Juleaften', '2026-12-24', '2026-12-25', true),
      ],
    }),
    now: () => now,
    ...over,
  };
}
const get = (auth?: string, method = 'GET') =>
  new Request('https://example.test/widget-today', { method, headers: auth ? { Authorization: auth } : {} });

Deno.test('the summary: dinner, due to-dos, the rest of today and distinct items to buy', async () => {
  const s = await summarise(member, fake());
  assert.equal(s.today, '2026-12-23');
  assert.deepEqual(s.dinner, { title: 'Quesadillas', minutes: 25, servings: 2 });
  assert.deepEqual(s.tomorrow, { title: 'And', minutes: null, servings: 4 });
  assert.deepEqual(s.todos, { items: [{ title: 'For sent', overdue: true }, { title: 'I dag', overdue: false }], due: 2, open: 4 });
  assert.deepEqual(s.events?.map((e) => e.title), ['Ferie', 'I gang', 'Bio']);
  assert.equal(s.shopping, 2);
});

Deno.test('today is the Copenhagen date just after midnight', async () => {
  const s = await summarise(member, fake({ now: () => new Date('2026-12-23T23:30:00Z') }));
  assert.equal(s.today, '2026-12-24');
  assert.equal(s.dinner?.title, 'And');
  assert.equal(s.tomorrow, null);
});

Deno.test('a broken calendar leaves the rest of the summary', async () => {
  const s = await summarise(member, fake({ calendar: () => Promise.reject(new Error('down')) }));
  assert.equal(s.events, null);
  assert.equal(s.dinner?.title, 'Quesadillas');
});

Deno.test('only a known key gets in, and a malformed one never reaches the database', async () => {
  let asked = 0;
  const deps = fake({ member: () => { asked++; return Promise.resolve(null); } });
  assert.equal((await handleWidget(get(), deps)).status, 401);
  assert.equal((await handleWidget(get('Bearer nope'), deps)).status, 401);
  assert.equal(asked, 0);
  assert.equal((await handleWidget(get(`Bearer ${key}`), deps)).status, 401);
  assert.equal(asked, 1);
  assert.equal((await handleWidget(get(`Bearer ${key}`, 'POST'), fake())).status, 405);
  const ok = await handleWidget(get(`Bearer ${key}`), fake());
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('Cache-Control'), 'no-store');
});

Deno.test('a database error gives a code, not its message', async () => {
  const r = await handleWidget(get(`Bearer ${key}`), fake({ todos: () => Promise.reject(new Error('secret detail')) }));
  assert.equal(r.status, 500);
  assert.deepEqual(await r.json(), { error: 'internal' });
});

Deno.test('the key format matches what the app makes', () => {
  assert.ok(KEY.test(key));
  assert.ok(!KEY.test(`${key}x`));
});
