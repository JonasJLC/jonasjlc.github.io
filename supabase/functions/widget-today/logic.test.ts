// Run: deno test --node-modules-dir=none --no-lock --allow-env supabase/functions
import assert from 'node:assert/strict';
import type { CalendarEvent } from '../calendar/logic.ts';
import { nextAction } from './health.ts';
import { emojiFor, pictureFor } from './dish.ts';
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
      { date: '2026-12-23', servings: 2, free_text: null, recipe: { title: 'Quesadillas', total_minutes: 25, image_path: 'h1/r1/full.jpg', thumb_path: 'h1/r1/thumb.jpg' }, idea: null },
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
    photos: () => Promise.resolve([{ title: 'Flæskestegssandwich', path: 'h1/r2/thumb.jpg' }]),
    sign: (path) => Promise.resolve(`https://signed.test/${path}`),
    health: () => Promise.resolve(own),
    now: () => now,
    ...over,
  };
}
const own = {
  profile: { sex: 'male', birth_year: 1990, height_cm: 180, activity: 'light', min_kcal: null, ceiling_pct: 25, active_pct: 50 }, goal: { start_kg: 85, target_kg: 80, pace_kg: 0.5 },
  weights: [], meals: [{ date: '2026-12-23', type: 'lunch', kcal: 600 }], reserved: [], daily: [{ date: '2026-12-23', source: 'garmin', steps: 6240, detail: {} }],
  habits: [
    { id: 'k', title: 'Kreatin', tracking: 'manual', frequency: 'daily', per_week_count: null, weekdays: null, rule: null },
    { id: 's', title: '10.000 skridt', tracking: 'automatic', frequency: 'daily', per_week_count: null, weekdays: null, rule: { metric: 'steps', op: '>=', threshold: 10000 } },
    { id: 'm', title: 'Mandag', tracking: 'manual', frequency: 'weekdays', per_week_count: null, weekdays: [1], rule: null },
  ],
  completions: [], titles: [{ title: 'spinning', type: 'cardio' }],
};

const get = (auth?: string, method = 'GET') =>
  new Request('https://example.test/widget-today', { method, headers: auth ? { Authorization: auth } : {} });

Deno.test('the summary: dinner, due to-dos, the rest of today and distinct items to buy', async () => {
  const s = await summarise(member, fake());
  assert.equal(s.today, '2026-12-23');
  assert.equal(s.dinner?.image?.url, 'https://signed.test/h1/r1/thumb.jpg');
  assert.match(s.dinner?.image?.id ?? '', /^[0-9a-f]{16}$/);
  assert.deepEqual({ ...s.dinner, image: null }, { title: 'Quesadillas', minutes: 25, servings: 2, emoji: '🌮', image: null });
  assert.deepEqual(s.tomorrow, { title: 'And', minutes: null, servings: 4, emoji: '🍗', image: null });
  assert.deepEqual(s.todos, { items: [{ title: 'For sent', overdue: true }, { title: 'I dag', overdue: false }], next: [{ title: 'Senere' }, { title: 'Uden dato' }], due: 2, open: 4 });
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

Deno.test('free text loses its quote marks and borrows a photo of a dish like it', async () => {
  const plan = () => Promise.resolve([{ date: '2026-12-23', servings: 2, free_text: '“Sandwich”', recipe: null, idea: null }]);
  const s = await summarise(member, fake({ plan }));
  assert.equal(s.dinner?.title, 'Sandwich');
  assert.equal(s.dinner?.image?.url, 'https://signed.test/h1/r2/thumb.jpg');
  const broken = await summarise(member, fake({ plan, photos: () => Promise.reject(new Error('down')) }));
  assert.deepEqual([broken.dinner?.title, broken.dinner?.image, broken.dinner?.emoji], ['Sandwich', null, '🥪']);
  const unsigned = await summarise(member, fake({ plan, sign: () => Promise.reject(new Error('down')) }));
  assert.equal(unsigned.dinner?.image, null);
});

Deno.test('a borrowed photo is of the same kind of dish, or there is none', () => {
  const titles = ['Fiskefrikadelle Sandwich', 'Flæskestegssandwich', 'Tacosuppe', 'Taco med kylling', 'Lasagnesuppe', 'Vegetar burritos', 'Kylling quesadillas med krydret tomatsauce', 'Salat med and og mango'];
  const pick = (t: string) => pictureFor(t, titles.map((title) => ({ title, path: title })));
  assert.equal(pick('sandwich'), 'Flæskestegssandwich');
  assert.equal(pick('Taco'), 'Taco med kylling');
  assert.equal(pick('Quesadillas med oksekød'), 'Kylling quesadillas med krydret tomatsauce');
  assert.equal(pick('Vegetar lasagne'), null);
  assert.equal(pick('And'), null);
  assert.equal(pick('Rester'), null);
  assert.equal(pick('Juleaften'), null);
});

Deno.test('the emoji says what the dish is before what is in it', () => {
  const e = { Sandwich: '🥪', Kyllingesuppe: '🍲', 'Nudelsuppe med kylling': '🍜', 'Cheeseburgersuppe med grøntsager': '🍲', Tacosalat: '🥗', Juleaften: '🎄', 'Salat med and og mango': '🥗', Takeaway: '🥡', 'Noget nyt': '🍽️' };
  for (const [title, emoji] of Object.entries(e)) assert.equal(emojiFor(title), emoji, title);
});

Deno.test('health is sent only to a widget that asks, and a failure leaves the rest', async () => {
  const ask = (url: string, deps = fake()) => handleWidget(new Request(url, { headers: { Authorization: `Bearer ${key}` } }), deps).then((r) => r.json());
  assert.ok(!('health' in await ask('https://example.test/widget-today')));
  const s = await ask('https://example.test/widget-today?sundhed=1');
  assert.deepEqual([s.health.steps, s.health.stepGoal, s.health.budget - s.health.left], [6240, 10000, 600]);
  assert.deepEqual(s.health.habits, [{ title: 'Kreatin', done: false }, { title: '10.000 skridt', done: false }]);
  const broken = await ask('https://example.test/widget-today?sundhed=1', fake({ health: () => Promise.reject(new Error('down')) }));
  assert.deepEqual([broken.health, broken.dinner.title], [null, 'Quesadillas']);
});

Deno.test('the next action follows the clock', () => {
  const at = (utc: string, over = {}, events: Parameters<typeof nextAction>[1] = []) => nextAction(new Date(`2026-12-23T${utc}:00Z`), events, { ...own, ...over }, 6240, 10000)?.text ?? null;
  assert.equal(at('07:00'), 'Log morgenmad');
  assert.equal(at('12:00'), 'Kryds af: Kreatin'); // lunch is logged
  assert.equal(at('17:00'), 'Log aftensmad');
  const done = { completions: [{ habit_id: 'k', date: '2026-12-23' }] };
  assert.equal(at('15:00', done), '3.760 skridt mere');
  assert.equal(at('12:00', done), null);
  const spin = [{ title: 'Spinning', start: '2026-12-23T17:30:00Z', end: '2026-12-23T18:30:00Z', allDay: false }];
  assert.equal(at('15:00', {}, spin), 'Spinning kl. 18.30');
  assert.equal(at('15:00', { titles: [], ...done }, spin), '3.760 skridt mere');
});
