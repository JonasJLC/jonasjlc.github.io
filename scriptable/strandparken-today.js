// Strandparken: "I dag" as an iPhone widget, for the Scriptable app (https://scriptable.app).
// Shows tonight's dinner, to-dos due today, the next event and how much is on the shopping list.
//
// Setup: paste this into a new script in Scriptable, copy a key in Strandparken (Indstillinger › Widget), and run the
// script once. The key is kept in the iPhone's Keychain, never in this file. Works as a small, medium or large Home
// Screen widget and as the rectangular Lock Screen widget.

const API = 'https://kmytekaexgfqhwxapwbw.supabase.co/functions/v1/widget-today';
const APP = 'https://jonasjlc.github.io/strandparken/';
const KEYCHAIN = 'strandparken-widget-key';
const KEY = /^spw_[A-Za-z0-9_-]{43}$/;
const REFRESH_MINUTES = 20;
/** From this hour the card shows tomorrow's dinner instead of tonight's. */
const EVENING_HOUR = 20;

// The app's palette (src/styles/strandparken.css) and a dark counterpart.
const dyn = (light, dark) => Color.dynamic(new Color(light), new Color(dark));
const colors = {
  bg: dyn('#F5F1E8', '#1B2620'),
  ink: dyn('#1B2620', '#F5F1E8'),
  muted: dyn('#5C6259', '#A9B0A6'),
  primary: dyn('#1F4D3A', '#9CC5AC'),
  warn: dyn('#8A5A00', '#E3B45C'),
};

class KeyRejected extends Error {}

// ---- Data -------------------------------------------------------------------------------------------------------------

const files = FileManager.local();
const cachePath = files.joinPath(files.cacheDirectory(), 'strandparken-today.json');

function readCache() {
  try {
    return files.fileExists(cachePath) ? JSON.parse(files.readString(cachePath)) : null;
  } catch {
    return null;
  }
}

async function fetchToday(key) {
  const request = new Request(API);
  request.headers = { Authorization: `Bearer ${key}` };
  request.timeoutInterval = 12;
  const body = await request.loadJSON();
  const status = request.response.statusCode;
  if (status === 401) throw new KeyRejected();
  if (status !== 200) throw new Error(`status ${status}`);
  try {
    files.writeString(cachePath, JSON.stringify(body));
  } catch { /* no cache: the next failed refresh shows a message instead */ }
  return body;
}

const dayFormat = new DateFormatter();
dayFormat.dateFormat = 'yyyy-MM-dd';

/** What to show: fresh data, else today's last copy, else a message. */
async function load() {
  let key = null;
  try {
    key = Keychain.contains(KEYCHAIN) ? Keychain.get(KEYCHAIN) : null;
  } catch { /* the Keychain can be closed while the phone is locked: use the last copy */ }
  const cached = readCache();
  const usable = cached && cached.today === dayFormat.string(new Date()) ? cached : null;
  if (!key) return usable ? { data: usable, old: true } : { message: 'Åbn Scriptable og kør scriptet for at indsætte din nøgle.' };
  try {
    return { data: await fetchToday(key), old: false };
  } catch (e) {
    if (e instanceof KeyRejected) return { message: 'Nøglen virker ikke længere. Lav en ny i Strandparken, og kør scriptet i Scriptable.', rejected: true };
    return usable ? { data: usable, old: true } : { message: 'Kunne ikke hente i dag. Prøver igen om lidt.' };
  }
}

// ---- What the lines say -----------------------------------------------------------------------------------------------

const clockFormat = new DateFormatter();
clockFormat.dateFormat = 'HH.mm';
const clock = (iso) => clockFormat.string(new Date(iso));

function dinnerText(data, now) {
  const evening = now.getHours() >= EVENING_HOUR;
  const dinner = evening ? data.tomorrow : data.dinner;
  return {
    heading: evening ? 'I morgen aften' : 'I aften',
    title: dinner ? dinner.title : 'Ikke planlagt',
    meta: dinner ? [dinner.minutes ? `${dinner.minutes} min` : null, `${dinner.servings} pers.`].filter(Boolean).join(' · ') : '',
  };
}

/** The next event. A timed one comes before an all-day one, as on Hjem. */
function nextEvent(data, now) {
  const events = (data.events || []).filter((e) => e.allDay || new Date(e.end) > now);
  return events.find((e) => !e.allDay) || events[0] || null;
}
const eventTime = (e) => (e.allDay ? 'Hele dagen' : clock(e.start));

const shoppingText = (n) => (n === 0 ? 'Intet at handle' : n === 1 ? '1 vare at handle' : `${n} varer at handle`);
const todoText = (n) => (n === 0 ? 'Ingen to-dos i dag' : n === 1 ? '1 to-do i dag' : `${n} to-dos i dag`);

// ---- Drawing ----------------------------------------------------------------------------------------------------------

function line(parent, text, { font = Font.systemFont(13), color = colors.ink, lines = 1 } = {}) {
  const t = parent.addText(text);
  t.font = font;
  t.textColor = color;
  t.lineLimit = lines;
  t.minimumScaleFactor = 0.85;
  return t;
}
const heading = (parent, text) => line(parent, text, { font: Font.semiboldSystemFont(11), color: colors.muted });

function column(parent) {
  const stack = parent.addStack();
  stack.layoutVertically();
  return stack;
}

function drawDinner(parent, data, now, size) {
  const d = dinnerText(data, now);
  heading(parent, d.heading);
  line(parent, d.title, { font: Font.boldSystemFont(size), color: colors.primary, lines: 2 });
  if (d.meta) line(parent, d.meta, { font: Font.systemFont(12), color: colors.muted });
}

function drawTodos(parent, data, limit) {
  heading(parent, 'To-do');
  const { items, due, open } = data.todos;
  if (due === 0) {
    line(parent, 'Intet i dag', { color: colors.muted });
  }
  for (const t of items.slice(0, limit)) line(parent, `○ ${t.title}`, { color: t.overdue ? colors.warn : colors.ink });
  const more = open - Math.min(limit, items.length);
  if (more > 0) line(parent, `+ ${more} ${due > limit ? 'mere' : 'senere'}`, { font: Font.systemFont(11), color: colors.muted });
}

function drawEvent(parent, data, now) {
  if (data.events === null) return;
  heading(parent, 'Kalender');
  const e = nextEvent(data, now);
  line(parent, e ? `${eventTime(e)} ${e.title}` : 'Ingen flere i dag', { color: e ? colors.ink : colors.muted });
}

function drawOld(parent, data) {
  line(parent, `Opdateret ${clock(data.updatedAt)}`, { font: Font.systemFont(10), color: colors.muted });
}

const layouts = {
  small(widget, data, now, old) {
    drawDinner(widget, data, now, 17);
    widget.addSpacer();
    line(widget, todoText(data.todos.due), { font: Font.systemFont(12) });
    line(widget, shoppingText(data.shopping), { font: Font.systemFont(12) });
    if (old) drawOld(widget, data);
  },
  medium(widget, data, now, old) {
    const row = widget.addStack();
    const left = column(row);
    drawDinner(left, data, now, 18);
    left.addSpacer();
    line(left, shoppingText(data.shopping), { font: Font.systemFont(12) });
    if (old) drawOld(left, data);
    row.addSpacer(16);
    const right = column(row);
    drawTodos(right, data, 2);
    right.addSpacer();
    drawEvent(right, data, now);
    row.addSpacer();
  },
  large(widget, data, now, old) {
    drawDinner(widget, data, now, 22);
    widget.addSpacer(14);
    drawEvent(widget, data, now);
    widget.addSpacer(14);
    drawTodos(widget, data, 5);
    widget.addSpacer();
    line(widget, shoppingText(data.shopping), { font: Font.systemFont(12) });
    if (now.getHours() < EVENING_HOUR && data.tomorrow) line(widget, `I morgen: ${data.tomorrow.title}`, { font: Font.systemFont(12), color: colors.muted });
    if (old) drawOld(widget, data);
  },
  /** Lock Screen: iOS picks the colours, so only size and weight are set. */
  accessoryRectangular(widget, data, now) {
    const d = dinnerText(data, now);
    const e = nextEvent(data, now);
    const add = (text, font) => { const t = widget.addText(text); t.font = font; t.lineLimit = 1; };
    add(d.title, Font.semiboldSystemFont(14));
    add(todoText(data.todos.due), Font.systemFont(12));
    add(e ? `${eventTime(e)} ${e.title}` : shoppingText(data.shopping), Font.systemFont(12));
  },
};

function build(state, family) {
  const now = new Date();
  const widget = new ListWidget();
  const lockScreen = family.startsWith('accessory');
  if (!lockScreen) {
    widget.backgroundColor = colors.bg;
    widget.setPadding(14, 14, 14, 14);
  }
  widget.url = APP;
  widget.refreshAfterDate = new Date(now.getTime() + REFRESH_MINUTES * 60_000);
  if (state.data) {
    (layouts[family] || layouts.medium)(widget, state.data, now, state.old);
  } else {
    if (!lockScreen) heading(widget, 'Strandparken');
    line(widget, state.message, { font: Font.systemFont(12), lines: 5 });
  }
  return widget;
}

// ---- Setup, when the script is run inside Scriptable -------------------------------------------------------------------

/** Asks for the key, filled in from the clipboard when it holds one. False when the person cancels. */
async function askForKey(reason) {
  const copied = (Pasteboard.paste() || '').trim();
  const alert = new Alert();
  alert.title = 'Strandparken-widget';
  alert.message = `${reason}\n\nLav en nøgle i Strandparken under Indstillinger › Widget, og indsæt den her.`;
  alert.addSecureTextField('spw_…', KEY.test(copied) ? copied : '');
  alert.addAction('Gem');
  alert.addCancelAction('Annuller');
  if ((await alert.presentAlert()) === -1) return false;
  const key = alert.textFieldValue(0).trim();
  if (!KEY.test(key)) return askForKey('Det ligner ikke en nøgle. Den starter med spw_.');
  Keychain.set(KEYCHAIN, key);
  return true;
}

if (config.runsInWidget) {
  Script.setWidget(build(await load(), config.widgetFamily || 'medium'));
} else {
  let ready = Keychain.contains(KEYCHAIN) || (await askForKey('Indsæt din nøgle.'));
  let state = ready ? await load() : null;
  while (state && state.rejected) {
    ready = await askForKey('Nøglen virker ikke længere.');
    state = ready ? await load() : null;
  }
  if (state) await build(state, 'medium').presentMedium();
}
Script.complete();
