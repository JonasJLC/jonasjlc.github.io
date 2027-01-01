// Strandparken: "I dag" as an iPhone widget, for the Scriptable app (https://scriptable.app).
// Shows tonight's dinner with its picture, to-dos, how much is on the shopping list, and the next event or tomorrow's dinner.
//
// Write `sundhed` under Parameter in the widget's settings to get the health widget instead: kcal left today, steps, habits
// and the next thing to do. It shows the numbers of the person whose key it is, to anyone who sees the phone.
//
// Setup: paste this into a new script in Scriptable, copy a key in Strandparken (Indstillinger › Widget), and run the
// script once. The key is kept in the iPhone's Keychain, never in this file. Works as a small, medium or large Home
// Screen widget and as the rectangular Lock Screen widget.

const API = 'https://kmytekaexgfqhwxapwbw.supabase.co/functions/v1/widget-today';
const APP = 'https://jonasjlc.github.io/strandparken/';
/** A Home Screen widget whose Parameter is `sundhed`. The Lock Screen never asks for health numbers; it shows the plain widget. */
const HEALTH = (args.widgetParameter || '').trim().toLowerCase() === 'sundhed' && !(config.widgetFamily || '').startsWith('accessory');
const KEYCHAIN = 'strandparken-widget-key';
const KEY = /^spw_[A-Za-z0-9_-]{43}$/;
const REFRESH_MINUTES = 20;
/** From this hour the dinner card shows tomorrow's dinner instead of tonight's. */
const EVENING_HOUR = 20;

// The app's palette (src/styles/strandparken.css) and a dark counterpart: cards on a quiet ground, green for what matters,
// and one yellow accent from the app's icon. The picture of the dish brings the rest of the colour.
const dyn = (light, dark) => Color.dynamic(new Color(light), new Color(dark));
const colors = {
  bg: dyn('#F5F1E8', '#141C18'),
  card: dyn('#FFFFFF', '#223029'),
  ink: dyn('#1B2620', '#F5F1E8'),
  muted: dyn('#5C6259', '#A9B0A6'),
  primary: dyn('#1F4D3A', '#9CC5AC'),
  warn: dyn('#8A5A00', '#E3B45C'),
  // On the dinner card, which is dark in both appearances.
  onPhoto: new Color('#FFFFFF'),
  onPhotoSoft: new Color('#FFFFFF', 0.85),
  accent: new Color('#F5CF4A'),
};
const greens = [new Color('#1F4D3A'), new Color('#2F7A4F')];

/** Widget sizes in points by screen width (Apple's Human Interface Guidelines). Scriptable cannot ask for the real size. */
const sizes = [
  { screen: 440, small: [170, 170], medium: [364, 170], large: [364, 382] },
  { screen: 428, small: [170, 170], medium: [364, 170], large: [364, 382] },
  { screen: 414, small: [169, 169], medium: [360, 169], large: [360, 379] },
  { screen: 402, small: [162, 162], medium: [349, 162], large: [349, 366] },
  { screen: 390, small: [158, 158], medium: [338, 158], large: [338, 354] },
  { screen: 375, small: [148, 148], medium: [321, 148], large: [321, 324] },
  { screen: 0, small: [141, 141], medium: [292, 141], large: [292, 311] },
];
const MARGIN = 10;
const GAP = 8;

/** The room inside the margins, for the phone the script runs on. */
function room(family) {
  const screen = Device.screenSize();
  const [w, h] = sizes.find((s) => Math.min(screen.width, screen.height) >= s.screen)[family];
  return { w: w - 2 * MARGIN, h: h - 2 * MARGIN };
}

class KeyRejected extends Error {}

// ---- Data -------------------------------------------------------------------------------------------------------------

const files = FileManager.local();
const cachePath = files.joinPath(files.cacheDirectory(), HEALTH ? 'strandparken-sundhed.json' : 'strandparken-today.json');

function readCache() {
  try {
    return files.fileExists(cachePath) ? JSON.parse(files.readString(cachePath)) : null;
  } catch {
    return null;
  }
}

async function fetchToday(key) {
  const request = new Request(HEALTH ? `${API}?sundhed=1` : API);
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

/** The dish's photo: the phone's copy when it has this one, else fetched. Null when there is none; the emoji is shown then. */
async function loadPhoto(image) {
  if (!image || !/^[0-9a-f]+$/.test(image.id)) return null;
  const path = files.joinPath(files.cacheDirectory(), `strandparken-dish-${image.id}.jpg`);
  try {
    if (files.fileExists(path)) {
      const saved = files.readImage(path);
      if (saved) return saved;
    }
    const request = new Request(image.url);
    request.timeoutInterval = 8;
    const photo = await request.loadImage();
    if (request.response.statusCode !== 200) return null;
    files.writeImage(path, photo);
    return photo;
  } catch {
    return null;
  }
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

const titleOf = (dinner) => (dinner ? dinner.title : 'Ikke planlagt');
const isEvening = (now) => now.getHours() >= EVENING_HOUR;

function dinnerText(data, now, old) {
  const dinner = isEvening(now) ? data.tomorrow : data.dinner;
  const facts = dinner ? [dinner.minutes ? `${dinner.minutes} min` : null, `${dinner.servings} pers.`] : [];
  return {
    heading: isEvening(now) ? 'I MORGEN AFTEN' : 'I AFTEN',
    title: titleOf(dinner),
    // A copy from earlier says when it is from.
    meta: [...facts, old ? `kl. ${clock(data.updatedAt)}` : null].filter(Boolean).join(' · '),
    emoji: dinner ? dinner.emoji || '🍽️' : '🍽️',
  };
}

/** Due today first (`due`), then the next ones, so the card is never empty while something is open. */
const todoLines = (data) => [
  ...data.todos.items.map((t) => ({ ...t, due: true })),
  ...(data.todos.next || []).map((t) => ({ ...t, due: false })),
];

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
const heading = (parent, text, color = colors.muted) => line(parent, text, { font: Font.boldSystemFont(10), color });

function icon(parent, name, size, color) {
  const image = parent.addImage(SFSymbol.named(name).image);
  image.imageSize = new Size(size, size);
  image.tintColor = color;
  return image;
}

/** A rounded card of a fixed size whose content runs from the top. */
function card(parent, w, h, padding = 10) {
  const c = parent.addStack();
  c.layoutVertically();
  c.size = new Size(w, h);
  c.cornerRadius = 15;
  c.backgroundColor = colors.card;
  c.setPadding(padding, padding + 1, padding, padding + 1);
  return c;
}

/** The photo cut to fill the card, darker towards the bottom so white text can be read on any picture. */
function photoBackground(photo, w, h) {
  const canvas = new DrawContext();
  canvas.size = new Size(w, h);
  canvas.respectScreenScale = true;
  const scale = Math.max(w / photo.size.width, h / photo.size.height);
  const [pw, ph] = [photo.size.width * scale, photo.size.height * scale];
  canvas.drawImageInRect(photo, new Rect((w - pw) / 2, (h - ph) / 2, pw, ph));
  const shade = (y, height, alpha) => {
    canvas.setFillColor(new Color('#0E1F18', alpha));
    canvas.fillRect(new Rect(0, y, w, height));
  };
  const top = 30;
  for (let y = 0; y < top; y += 2) shade(y, 2, 0.5 * (1 - y / top));
  const from = Math.round(h * 0.35);
  for (let y = from; y < h; y += 2) shade(y, 2, 0.82 * Math.min(1, (y - from) / (h * 0.4)));
  return canvas.getImage();
}

/** Tonight's dish: its photo with the name on it, or a green card with an emoji of the dish. */
function dinnerCard(parent, data, now, old, photo, w, h, { title = 18, emoji = 40 } = {}) {
  const d = dinnerText(data, now, old);
  const c = card(parent, w, h, 11);
  if (photo) {
    c.backgroundImage = photoBackground(photo, w, h);
  } else {
    const g = new LinearGradient();
    g.colors = greens;
    g.locations = [0, 1];
    c.backgroundGradient = g;
  }
  heading(c, d.heading, colors.accent);
  if (!photo) {
    c.addSpacer();
    line(c, d.emoji, { font: Font.systemFont(emoji) });
  }
  c.addSpacer();
  line(c, d.title, { font: Font.boldSystemFont(title), color: colors.onPhoto, lines: 2 }).minimumScaleFactor = 0.7;
  if (d.meta) line(c, d.meta, { font: Font.systemFont(11), color: colors.onPhotoSoft });
}

function todoCard(parent, data, w, h, limit) {
  const c = card(parent, w, h);
  const lines = todoLines(data);
  const { due, open } = data.todos;
  const top = c.addStack();
  top.size = new Size(w - 22, 14);
  top.centerAlignContent();
  heading(top, 'TO-DO');
  top.addSpacer();
  if (due > 0) heading(top, `${due} I DAG`, colors.warn);
  else if (open > limit) heading(top, `${open} ÅBNE`);
  if (!lines.length) {
    c.addSpacer();
    line(c, 'Alt er klaret', { color: colors.muted });
  }
  for (const t of lines.slice(0, limit)) {
    c.addSpacer(4);
    const row = c.addStack();
    row.centerAlignContent();
    row.spacing = 6;
    icon(row, 'circle', 11, t.due ? colors.warn : colors.primary);
    line(row, t.title, { font: t.due ? Font.semiboldSystemFont(12) : Font.systemFont(12) });
  }
  c.addSpacer();
}

function shoppingCard(parent, data, w, h) {
  const c = card(parent, w, h, 9);
  const row = c.addStack();
  row.centerAlignContent();
  row.spacing = 5;
  icon(row, 'cart.fill', 15, colors.primary);
  line(row, String(data.shopping), { font: Font.boldSystemFont(18), color: colors.primary });
  c.addSpacer();
  line(c, data.shopping === 1 ? 'vare' : 'varer', { font: Font.systemFont(11), color: colors.muted });
}

/** Today's next event, else the dinner that is not on the dinner card: tomorrow's, or in the evening tonight's. */
function nextCard(parent, data, now, w, h) {
  const c = card(parent, w, h, 9);
  const e = nextEvent(data, now);
  const [label, text] = e
    ? [e.allDay ? 'I DAG' : `KL. ${eventTime(e)}`, e.title]
    : isEvening(now) ? ['I AFTEN', titleOf(data.dinner)] : ['I MORGEN', titleOf(data.tomorrow)];
  heading(c, label);
  c.addSpacer();
  line(c, text, { font: Font.semiboldSystemFont(12), lines: 2 });
}

const layouts = {
  small(widget, data, now, old, photo) {
    const { w, h } = room('small');
    dinnerCard(widget, data, now, old, photo, w, h - 24, { title: 17, emoji: 34 });
    widget.addSpacer(8);
    const row = widget.addStack();
    row.size = new Size(w, 16);
    row.centerAlignContent();
    row.spacing = 4;
    icon(row, 'cart.fill', 13, colors.primary);
    line(row, String(data.shopping), { font: Font.semiboldSystemFont(12) });
    row.addSpacer();
    icon(row, 'circle', 11, data.todos.due ? colors.warn : colors.primary);
    line(row, data.todos.due ? `${data.todos.due} i dag` : `${data.todos.open} to-do`, { font: Font.semiboldSystemFont(12) });
  },
  medium(widget, data, now, old, photo) {
    const { w, h } = room('medium');
    const left = Math.round(w * 0.42);
    const right = w - left - GAP;
    const bottom = 54;
    const row = widget.addStack();
    row.spacing = GAP;
    dinnerCard(row, data, now, old, photo, left, h);
    const column = row.addStack();
    column.layoutVertically();
    column.spacing = GAP;
    todoCard(column, data, right, h - bottom - GAP, 2);
    const cards = column.addStack();
    cards.spacing = GAP;
    shoppingCard(cards, data, 58, bottom);
    nextCard(cards, data, now, right - 58 - GAP, bottom);
  },
  large(widget, data, now, old, photo) {
    const { w, h } = room('large');
    const bottom = 58;
    const top = Math.round((h - bottom - 2 * GAP) * 0.54);
    const column = widget.addStack();
    column.layoutVertically();
    column.spacing = GAP;
    dinnerCard(column, data, now, old, photo, w, top, { title: 24, emoji: 60 });
    todoCard(column, data, w, h - bottom - top - 2 * GAP, 4);
    const cards = column.addStack();
    cards.spacing = GAP;
    shoppingCard(cards, data, 76, bottom);
    nextCard(cards, data, now, w - 76 - GAP, bottom);
  },
  /** Lock Screen: iOS picks the colours, so only size and weight are set. */
  accessoryRectangular(widget, data, now) {
    const d = dinnerText(data, now);
    const e = nextEvent(data, now);
    const add = (text, font) => { const t = widget.addText(text); t.font = font; t.lineLimit = 1; };
    add(`${d.emoji} ${d.title}`, Font.semiboldSystemFont(14));
    add(todoText(data.todos.due), Font.systemFont(12));
    add(e ? `${eventTime(e)} ${e.title}` : shoppingText(data.shopping), Font.systemFont(12));
  },
};

// ---- The health widget ------------------------------------------------------------------------------------------------

const whole = (n) => Math.round(n).toLocaleString('da-DK');
const leftText = (h) => (h.paused ? ['Pause', 'Intet budget i dag'] : h.left === null ? ['–', 'Sæt et mål i appen'] : h.left < 0 ? [whole(-h.left), 'kcal over i dag'] : [whole(h.left), 'kcal tilbage i dag']);
const stepText = (h) => (h.steps === null ? 'Ingen skridt endnu' : h.stepGoal ? `${whole(h.steps)} / ${whole(h.stepGoal)} skridt` : `${whole(h.steps)} skridt`);
const nextText = (h) => (h.next ? h.next.text : 'Alt er klaret');
const page = (h) => APP + (h.next ? h.next.page : '#sundhed/uge');

function kcalCard(parent, h, data, old, width, height, size) {
  const c = card(parent, width, height, 11);
  c.url = `${APP}#sundhed/uge`;
  const [number, text] = leftText(h);
  heading(c, old ? `SUNDHED · KL. ${clock(data.updatedAt)}` : 'SUNDHED');
  c.addSpacer();
  line(c, number, { font: Font.boldSystemFont(size), color: colors.primary });
  line(c, text, { font: Font.systemFont(12), color: colors.muted });
  c.addSpacer();
  line(c, stepText(h), { font: Font.semiboldSystemFont(12) });
}

function actionCard(parent, h, width, height) {
  const c = card(parent, width, height, 9);
  c.url = page(h);
  heading(c, 'NÆSTE', colors.warn);
  c.addSpacer();
  line(c, nextText(h), { font: Font.semiboldSystemFont(13), lines: 2 });
}

function habitCard(parent, h, width, height, limit) {
  const c = card(parent, width, height);
  c.url = `${APP}#sundhed/vaner`;
  const done = h.habits.filter((x) => x.done).length;
  heading(c, h.habits.length ? `VANER ${done}/${h.habits.length}` : 'VANER');
  if (!h.habits.length) {
    c.addSpacer();
    line(c, 'Ingen vaner i dag', { color: colors.muted });
  }
  for (const x of h.habits.slice(0, limit)) {
    c.addSpacer(4);
    const row = c.addStack();
    row.centerAlignContent();
    row.spacing = 6;
    icon(row, x.done ? 'checkmark.circle.fill' : 'circle', 12, colors.primary);
    line(row, x.title, { font: Font.systemFont(12), color: x.done ? colors.muted : colors.ink });
  }
  c.addSpacer();
}

/** A small widget has one link, so it opens the next thing to do. */
const healthLayouts = {
  small(widget, h, data, old) {
    const { w, h: height } = room('small');
    widget.url = page(h);
    kcalCard(widget, h, data, old, w, height - 26, 30);
    widget.addSpacer(8);
    line(widget, nextText(h), { font: Font.semiboldSystemFont(12) });
  },
  medium(widget, h, data, old) {
    const { w, h: height } = room('medium');
    const left = Math.round(w * 0.45);
    const row = widget.addStack();
    row.spacing = GAP;
    kcalCard(row, h, data, old, left, height, 32);
    const column = row.addStack();
    column.layoutVertically();
    column.spacing = GAP;
    actionCard(column, h, w - left - GAP, 54);
    habitCard(column, h, w - left - GAP, height - 54 - GAP, 2);
  },
  large(widget, h, data, old) {
    const { w, h: height } = room('large');
    const column = widget.addStack();
    column.layoutVertically();
    column.spacing = GAP;
    kcalCard(column, h, data, old, w, 116, 40);
    actionCard(column, h, w, 58);
    habitCard(column, h, w, height - 116 - 58 - 2 * GAP, 6);
  },
};

async function build(state, family) {
  const now = new Date();
  const widget = new ListWidget();
  const lockScreen = family.startsWith('accessory');
  if (!lockScreen) {
    widget.backgroundColor = colors.bg;
    widget.setPadding(MARGIN, MARGIN, MARGIN, MARGIN);
  }
  widget.url = APP;
  widget.refreshAfterDate = new Date(now.getTime() + REFRESH_MINUTES * 60_000);
  if (HEALTH && state.data) {
    const h = state.data.health;
    if (h) (healthLayouts[family] || healthLayouts.medium)(widget, h, state.data, state.old);
    else line(widget, 'Sundhed kunne ikke hentes. Prøver igen om lidt.', { font: Font.systemFont(12), lines: 5 });
  } else if (state.data) {
    const dinner = isEvening(now) ? state.data.tomorrow : state.data.dinner;
    const photo = lockScreen || !dinner ? null : await loadPhoto(dinner.image);
    (layouts[family] || layouts.medium)(widget, state.data, now, state.old, photo);
  } else {
    if (!lockScreen) heading(widget, 'STRANDPARKEN', colors.primary);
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
  Script.setWidget(await build(await load(), config.widgetFamily || 'medium'));
} else {
  let ready = Keychain.contains(KEYCHAIN) || (await askForKey('Indsæt din nøgle.'));
  let state = ready ? await load() : null;
  while (state && state.rejected) {
    ready = await askForKey('Nøglen virker ikke længere.');
    state = ready ? await load() : null;
  }
  if (state) await (await build(state, 'medium')).presentMedium();
}
Script.complete();
