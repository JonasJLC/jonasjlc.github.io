import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { planWeek, expectedActive, targetsFor, currentWeight } from '../src/components/strandparken/lib/budget/model.ts';
import { addDays } from '../src/components/strandparken/lib/madplan/dates.ts';
import { budgetToday } from '../supabase/functions/widget-today/health.ts';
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
  dinner: { title: 'Quesadillas', minutes: 25, servings: 2, emoji: '🌮', image: { id: 'abc123', url: 'https://signed.test/q.jpg' } },
  tomorrow: { title: 'And', minutes: null, servings: 4, emoji: '🍗', image: null },
  todos: { items: [{ title: 'Ring til banken', overdue: true }, { title: 'Køb gave', overdue: false }, { title: 'Vask', overdue: false }], next: [{ title: 'Airbnb' }], due: 3, open: 5 },
  events: [
    { title: 'Ferie', start: '2026-01-01', end: '2099-01-01', allDay: true },
    { title: 'Bio', start: new Date(Date.now() + 1000).toISOString(), end: new Date(Date.now() + 3600_000).toISOString(), allDay: false },
  ],
  shopping: 4,
  ...over,
});

/** Runs the script and returns every line of text the widget holds. */
async function run({ family = 'medium', status = 200, body = summary(), stored = key, cache = null, hour = 17, offline = false, photo = true, screen = 402, parameter = null } = {}) {
  const texts = [];
  const state = { cache, sent: [], urls: [], widget: null, images: {}, photos: 0, backgrounds: 0 };
  const stack = () => ({
    addText: (text) => { texts.push(text); return {}; }, addImage: () => ({}), addStack: stack, addSpacer() {}, layoutVertically() {},
    centerAlignContent() {}, setPadding() {}, set backgroundImage(_image) { state.backgrounds++; },
  });
  class Size { constructor(width, height) { assert.ok(width > 0 && height > 0, `size ${width} × ${height}`); Object.assign(this, { width, height }); } }
  class DrawContext { drawImageInRect() {} setFillColor() {} fillRect() {} getImage() { return {}; } }
  class FixedDate extends Date { getHours() { return hour; } }
  class Color { static dynamic(light) { return light; } }
  class DateFormatter { string(d) { return this.dateFormat === 'HH.mm' ? '12.34' : localDate(d); } }
  class Request {
    constructor(url) { this.url = url; state.urls.push(url); }
    loadJSON() {
      state.sent.push(this.headers.Authorization);
      if (offline) return Promise.reject(new Error('offline'));
      this.response = { statusCode: status };
      return Promise.resolve(body);
    }
    loadImage() {
      state.photos++;
      if (!photo) return Promise.reject(new Error('no photo'));
      this.response = { statusCode: 200 };
      return Promise.resolve({ size: { width: 400, height: 300 } });
    }
  }
  const globals = {
    Color, DateFormatter, Request, Size, DrawContext, Date: FixedDate,
    Rect: class {}, LinearGradient: class {}, SFSymbol: { named: () => ({ image: {} }) },
    Device: { screenSize: () => ({ width: screen, height: 874 }) },
    Font: { systemFont: () => 0, semiboldSystemFont: () => 0, boldSystemFont: () => 0 },
    FileManager: { local: () => ({
      cacheDirectory: () => '/c', joinPath: (a, b) => `${a}/${b}`,
      fileExists: (p) => (p.endsWith('.json') ? state.cache !== null : p in state.images),
      readString: () => state.cache, writeString: (_p, s) => { state.cache = s; },
      readImage: (p) => state.images[p], writeImage: (p, i) => { state.images[p] = i; },
    }) },
    Keychain: { contains: () => stored !== null, get: () => stored, set() {} },
    ListWidget: function ListWidget() { return stack(); },
    Script: { setWidget: (w) => { state.widget = w; }, complete() {} },
    Alert: class {}, Pasteboard: { paste: () => '' },
    args: { widgetParameter: parameter },
    config: { runsInWidget: true, widgetFamily: family },
  };
  await new AsyncFunction(...Object.keys(globals), script)(...Object.values(globals));
  return { texts, ...state };
}

test('medium shows dinner on its photo, due to-dos, the shopping count and the next timed event', async () => {
  const { texts, sent, widget, photos, backgrounds } = await run();
  assert.deepEqual(sent, [`Bearer ${key}`]);
  assert.deepEqual(texts, ['I AFTEN', 'Quesadillas', '25 min · 2 pers.', 'TO-DO', '3 I DAG', 'Ring til banken', 'Køb gave', '4', 'varer', 'KL. 12.34', 'Bio']);
  assert.deepEqual([photos, backgrounds], [1, 1]);
  assert.ok(widget.refreshAfterDate > new Date());
});

test('without a photo, or when it cannot be fetched, the dish gets its emoji', async () => {
  const failed = await run({ photo: false });
  assert.ok(failed.texts.includes('🌮') && failed.backgrounds === 0);
  const none = await run({ hour: 21 });
  assert.ok(none.texts.includes('🍗') && none.photos === 0);
});

test('with nothing due the next to-dos are named', async () => {
  const todos = { items: [], next: [{ title: 'Airbnb' }, { title: 'Flybilletter' }, { title: 'Gave' }], due: 0, open: 4 };
  const { texts } = await run({ body: summary({ todos }) });
  assert.ok(texts.includes('Airbnb') && texts.includes('Flybilletter') && texts.includes('4 ÅBNE') && !texts.includes('Gave'));
});

test('without an event the last card is tomorrow\'s dinner', async () => {
  const { texts } = await run({ body: summary({ events: null }) });
  assert.deepEqual(texts.slice(-2), ['I MORGEN', 'And']);
});

test('every size draws on every phone', async () => {
  for (const screen of [320, 375, 390, 402, 414, 430, 440]) for (const family of ['small', 'medium', 'large', 'accessoryRectangular']) {
    assert.ok((await run({ family, screen })).texts.some((t) => t.includes('Quesadillas')), `${family} at ${screen}`);
  }
});

test('data saved by the first version of the widget still draws', async () => {
  const { image: _i, emoji: _e, ...dinner } = summary().dinner;
  const { next: _n, ...todos } = summary().todos;
  assert.ok((await run({ body: summary({ dinner, todos }) })).texts.includes('🍽️'));
});

test('in the evening the dinner card shows tomorrow\'s dinner, and tonight\'s moves to the last card', async () => {
  assert.deepEqual((await run({ hour: 21, body: summary({ events: null }) })).texts.slice(-2), ['I AFTEN', 'Quesadillas']);
  const { texts } = await run({ hour: 21 });
  assert.ok(texts.includes('I MORGEN AFTEN') && texts.includes('And') && !texts.includes('25 min · 2 pers.'));
});

test('an empty day reads as empty', async () => {
  const { texts } = await run({ body: summary({ dinner: null, tomorrow: null, events: null, shopping: 0, todos: { items: [], next: [], due: 0, open: 0 } }) });
  assert.ok(texts.includes('Ikke planlagt') && texts.includes('Alt er klaret') && texts.includes('0'));
});

test('offline it shows today\'s last copy with its time, but never yesterday\'s', async () => {
  const today = await run({ offline: true, cache: JSON.stringify(summary()) });
  assert.ok(today.texts.includes('Quesadillas') && today.texts.includes('25 min · 2 pers. · kl. 12.34'));
  const old = await run({ offline: true, cache: JSON.stringify(summary({ today: '2020-01-01' })) });
  assert.ok(old.texts.some((t) => t.startsWith('Kunne ikke hente')));
});

test('a missing or revoked key says what to do, and a revoked one hides the old data', async () => {
  assert.ok((await run({ stored: null })).texts.some((t) => t.startsWith('Åbn Scriptable')));
  const revoked = await run({ status: 401, body: { error: 'unauthorized' }, cache: JSON.stringify(summary()) });
  assert.ok(revoked.texts.some((t) => t.startsWith('Nøglen virker ikke')) && !revoked.texts.includes('Quesadillas'));
});

// ---- The health widget ------------------------------------------------------------------------------------------------

const health = { left: 836, budget: 1600, steps: 6240, stepGoal: 10000, habits: [{ title: 'Kreatin', done: false }, { title: 'Vitaminer', done: true }], next: { text: 'Log aftensmad', page: '#sundhed/dag/2027-01-01' } };
const sundhed = (over = {}) => run({ parameter: ' Sundhed ', body: summary({ health }), ...over });

test('only the widget with the parameter asks for health, and only it shows the numbers', async () => {
  const plain = await run({ body: summary({ health }) });
  assert.ok(!plain.urls[0].includes('sundhed') && !plain.texts.some((t) => t.includes('kcal') || t.includes('skridt')));
  const { texts, urls } = await sundhed();
  assert.ok(urls[0].endsWith('?sundhed=1'));
  assert.deepEqual(texts, ['SUNDHED', '836', 'kcal tilbage i dag', '6.240 / 10.000 skridt', 'NÆSTE', 'Log aftensmad', 'VANER 1/2', 'Kreatin', 'Vitaminer']);
});

test('the health widget draws in every size, over budget, without a goal and when it could not be read', async () => {
  for (const screen of [320, 390, 440]) for (const family of ['small', 'medium', 'large']) assert.ok((await sundhed({ family, screen })).texts.some((t) => t.includes('836')), family);
  assert.ok((await sundhed({ body: summary({ health: { ...health, left: null, paused: true } }) })).texts.includes('Intet budget i dag'));
  assert.ok((await sundhed({ body: summary({ health: { ...health, left: -120 } }) })).texts.includes('kcal over i dag'));
  const empty = await sundhed({ body: summary({ health: { left: null, budget: null, steps: null, stepGoal: null, habits: [], next: null } }) });
  assert.ok(empty.texts.includes('Sæt et mål i appen') && empty.texts.includes('Alt er klaret'));
  assert.ok((await sundhed({ body: summary({ health: null }) })).texts[0].startsWith('Sundhed kunne ikke hentes'));
});

test('the Lock Screen never asks for health or shows it', async () => {
  const { texts, urls } = await sundhed({ family: 'accessoryRectangular' });
  assert.ok(!urls[0].includes('sundhed') && texts.length > 0 && !texts.some((t) => /836|6\.240|kcal/.test(t)));
});

test('the widget\'s budget is the app\'s budget', () => {
  let seed = 7;
  const rnd = (n) => { seed = (seed * 16807) % 2147483647; return seed % n; };
  for (let i = 0; i < 400; i++) {
    const today = addDays('2027-01-04', rnd(14));
    const monday = today < '2027-01-11' ? '2027-01-04' : '2027-01-11';
    const p = { sex: rnd(2) ? 'male' : 'female', birthYear: 1960 + rnd(45), heightCm: 155 + rnd(40), activity: ['sedentary', 'light', 'moderate', 'high'][rnd(4)], minKcal: rnd(3) ? null : 1700, ceilingPct: rnd(40), activePct: rnd(101) };
    const g = { startKg: 60 + rnd(40), targetKg: 60 + rnd(40), paceKg: rnd(6) / 10, startDate: '2027-01-01', training: {}, adjustKcal: rnd(3) ? 0 : 10 * (rnd(81) - 40) };
    const weights = Array.from({ length: rnd(4) }, (_, n) => ({ date: addDays(today, -n * (1 + rnd(5))), kg: 60 + rnd(300) / 10 })).filter((w, n, all) => all.findIndex((x) => x.date === w.date) === n);
    const inputs = {}; const meals = []; const daily = []; const reserved = []; const pauses = [];
    if (!rnd(2)) { const from = addDays(monday, rnd(7)); pauses.push({ from_date: from, to_date: addDays(from, rnd(3)) }); }
    for (let d = monday, n = 0; n < 7; n++, d = addDays(d, 1)) {
      const input = { eaten: null, active: null, paused: pauses.some((p) => p.from_date <= d && d <= p.to_date) };
      if (d <= today && rnd(4)) { input.eaten = 400 + rnd(2500); meals.push({ date: d, type: 'lunch', kcal: input.eaten - 100 }, { date: d, type: 'snack', kcal: 100 }); }
      if (d <= today && rnd(3)) { input.active = rnd(1500); daily.push({ date: d, source: 'garmin', steps: 1, detail: { training: { active_kcal: input.active } } }); }
      if (!rnd(4)) { input.reserved = 400; reserved.push({ date: d, kcal: 400 }); }
      inputs[d] = input;
    }
    const kg = currentWeight(weights, g, today);
    const t = targetsFor(p, g, kg, today);
    const app = planWeek({ day: t.day, min: t.min, ceilingPct: p.ceilingPct, activePct: p.activePct, expectedActive: expectedActive(p, kg, today) }, inputs, today, monday);
    const widget = budgetToday({
      profile: { sex: p.sex, birth_year: p.birthYear, height_cm: p.heightCm, activity: p.activity, min_kcal: p.minKcal, ceiling_pct: p.ceilingPct, active_pct: p.activePct },
      goal: { start_kg: g.startKg, target_kg: g.targetKg, pace_kg: g.paceKg, adjust_kcal: g.adjustKcal }, weights, meals, daily, reserved, pauses,
    }, today);
    if (inputs[today].paused) { assert.deepEqual([widget, app.leftToday], [null, null]); continue; }
    assert.deepEqual([widget.budget, widget.left], [app.days.find((d) => d.date === today).budget, app.leftToday], `case ${i}`);
  }
});
