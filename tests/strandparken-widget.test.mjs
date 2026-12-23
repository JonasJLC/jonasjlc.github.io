import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { cleanLabel, hashKey, newKey } from '../src/components/strandparken/lib/widget/model.ts';

// ---- Keys -------------------------------------------------------------------------------------------------------------

test('a new key has the format the server accepts, and no two are alike', () => {
  const format = /^spw_[A-Za-z0-9_-]{43}$/; // KEY in supabase/functions/widget-today/logic.ts and in the script
  const keys = Array.from({ length: 200 }, newKey);
  assert.ok(keys.every((k) => format.test(k)));
  assert.equal(new Set(keys).size, 200);
});

test('the stored hash is SHA-256 in lower-case hex', async () => {
  assert.equal(await hashKey('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('a key without a name is called iPhone', () => {
  assert.equal(cleanLabel('  '), 'iPhone');
  assert.equal(cleanLabel(' Jonas   iPhone '), 'Jonas iPhone');
});

// ---- The Scriptable script, run against stand-ins for Scriptable's globals ---------------------------------------------

const script = readFileSync(new URL('../scriptable/strandparken-today.js', import.meta.url), 'utf8');
const AsyncFunction = (async () => {}).constructor;
const key = `spw_${'a'.repeat(43)}`;
const localDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const summary = (over = {}) => ({
  today: localDate(new Date()),
  updatedAt: new Date().toISOString(),
  dinner: { title: 'Quesadillas', minutes: 25, servings: 2 },
  tomorrow: { title: 'And', minutes: null, servings: 4 },
  todos: { items: [{ title: 'Ring til banken', overdue: true }, { title: 'Køb gave', overdue: false }, { title: 'Vask', overdue: false }], due: 3, open: 5 },
  events: [
    { title: 'Ferie', start: '2026-01-01', end: '2099-01-01', allDay: true },
    { title: 'Bio', start: new Date(Date.now() + 1000).toISOString(), end: new Date(Date.now() + 3600_000).toISOString(), allDay: false },
  ],
  shopping: 4,
  ...over,
});

/** Runs the script and returns every line of text the widget holds. */
async function run({ family = 'medium', status = 200, body = summary(), stored = key, cache = null, hour = 17, offline = false } = {}) {
  const texts = [];
  const state = { cache, sent: [], widget: null };
  const stack = () => ({
    addText: (text) => { texts.push(text); return {}; }, addStack: stack, addSpacer() {}, layoutVertically() {}, setPadding() {},
  });
  class FixedDate extends Date { getHours() { return hour; } }
  class Color { static dynamic(light) { return light; } }
  class DateFormatter { string(d) { return this.dateFormat === 'HH.mm' ? '12.34' : localDate(d); } }
  class Request {
    constructor(url) { this.url = url; }
    loadJSON() {
      state.sent.push(this.headers.Authorization);
      if (offline) return Promise.reject(new Error('offline'));
      this.response = { statusCode: status };
      return Promise.resolve(body);
    }
  }
  const globals = {
    Color, DateFormatter, Request, Date: FixedDate,
    Font: { systemFont: () => 0, semiboldSystemFont: () => 0, boldSystemFont: () => 0 },
    FileManager: { local: () => ({
      cacheDirectory: () => '/c', joinPath: (a, b) => `${a}/${b}`, fileExists: () => state.cache !== null,
      readString: () => state.cache, writeString: (_p, s) => { state.cache = s; },
    }) },
    Keychain: { contains: () => stored !== null, get: () => stored, set() {} },
    ListWidget: function ListWidget() { return stack(); },
    Script: { setWidget: (w) => { state.widget = w; }, complete() {} },
    Alert: class {}, Pasteboard: { paste: () => '' },
    config: { runsInWidget: true, widgetFamily: family },
  };
  await new AsyncFunction(...Object.keys(globals), script)(...Object.values(globals));
  return { texts, ...state };
}

test('medium shows dinner, due to-dos, the next timed event and the shopping count', async () => {
  const { texts, sent, widget } = await run();
  assert.deepEqual(sent, [`Bearer ${key}`]);
  for (const t of ['I aften', 'Quesadillas', '25 min · 2 pers.', '4 varer at handle', '○ Ring til banken', '○ Køb gave', '+ 3 mere', '12.34 Bio']) {
    assert.ok(texts.includes(t), `${t} missing from ${texts.join(' | ')}`);
  }
  assert.ok(widget.refreshAfterDate > new Date());
});

test('every size draws', async () => {
  for (const family of ['small', 'medium', 'large', 'accessoryRectangular']) {
    assert.ok((await run({ family })).texts.includes('Quesadillas'), family);
  }
});

test('in the evening it shows tomorrow\'s dinner', async () => {
  const { texts } = await run({ hour: 21 });
  assert.ok(texts.includes('I morgen aften') && texts.includes('And') && !texts.includes('Quesadillas'));
});

test('an empty day reads as empty, and an unread calendar is left out', async () => {
  const { texts } = await run({ body: summary({ dinner: null, events: null, shopping: 0, todos: { items: [], due: 0, open: 0 } }) });
  assert.ok(texts.includes('Ikke planlagt') && texts.includes('Intet i dag') && texts.includes('Intet at handle'));
  assert.ok(!texts.includes('Kalender'));
});

test('offline it shows today\'s last copy with its time, but never yesterday\'s', async () => {
  const today = await run({ offline: true, cache: JSON.stringify(summary()) });
  assert.ok(today.texts.includes('Quesadillas') && today.texts.includes('Opdateret 12.34'));
  const old = await run({ offline: true, cache: JSON.stringify(summary({ today: '2020-01-01' })) });
  assert.ok(old.texts.some((t) => t.startsWith('Kunne ikke hente')));
});

test('a missing or revoked key says what to do, and a revoked one hides the old data', async () => {
  assert.ok((await run({ stored: null })).texts.some((t) => t.startsWith('Åbn Scriptable')));
  const revoked = await run({ status: 401, body: { error: 'unauthorized' }, cache: JSON.stringify(summary()) });
  assert.ok(revoked.texts.some((t) => t.startsWith('Nøglen virker ikke')) && !revoked.texts.includes('Quesadillas'));
});
