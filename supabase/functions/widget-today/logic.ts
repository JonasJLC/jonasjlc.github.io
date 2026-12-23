// Today's summary for the iPhone widget: dinner, to-dos, the rest of today's calendar and how much is on the shopping list.
// Read only. The widget sends its own key (made in Indstillinger › Widget); only the key's SHA-256 is stored.
// Health data is left out on purpose: a widget can be read by anyone who sees the phone.
import type { CalendarEvent, EventsResult } from '../calendar/logic.ts';
import { copenhagenDate } from '../calendar/ics.ts';
import { HttpError, json } from '../_shared/http.ts';

export const MAX_TODOS = 6;
export const MAX_EVENTS = 6;

export interface Member { householdId: string; userId: string; person: 'a' | 'b' }
export interface PlanRow { date: string; servings: number | null; free_text: string | null; recipe: { title: string; total_minutes: number | null } | null; idea: { title: string } | null }
export interface TodoRow { title: string; due_date: string | null }
export interface ShoppingRow { name: string; canonical_name: string | null }

export interface WidgetDeps {
  member(keyHash: string): Promise<Member | null>;
  /** Plan entries on the given dates. */
  plan(householdId: string, dates: string[]): Promise<PlanRow[]>;
  /** Every open to-do. */
  todos(householdId: string): Promise<TodoRow[]>;
  /** Rows still to buy. */
  shopping(householdId: string): Promise<ShoppingRow[]>;
  calendar(member: Member): Promise<EventsResult>;
  now?: () => Date;
}

export interface Dinner { title: string; minutes: number | null; servings: number }
export interface TodaySummary {
  /** Copenhagen date the summary is for. */
  today: string;
  updatedAt: string;
  dinner: Dinner | null;
  tomorrow: Dinner | null;
  /** Due today or overdue, oldest first. `due` counts all of them, `open` every open to-do. */
  todos: { items: { title: string; overdue: boolean }[]; due: number; open: number };
  /** Today's events that have not ended. Null when the calendars could not be read. */
  events: { title: string; start: string; end: string; allDay: boolean }[] | null;
  /** Different items still to buy. */
  shopping: number;
}

/** `spw_` and 32 random bytes in base64url. */
export const KEY = /^spw_[A-Za-z0-9_-]{43}$/;

export async function hashKey(key: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

const nextDay = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** The same names the app shows (lib/madplan/model.ts `dishOf`). */
function dinnerOn(rows: readonly PlanRow[], date: string): Dinner | null {
  const row = rows.find((r) => r.date === date);
  if (!row) return null;
  return {
    title: row.recipe?.title ?? row.idea?.title ?? (row.free_text || 'Aftensidé'),
    minutes: row.recipe?.total_minutes || null,
    servings: row.servings ?? 2,
  };
}

/** Today's events that are still to come or under way: all-day first, then by start. */
export function restOfToday(events: readonly CalendarEvent[], today: string, now: Date) {
  return events
    .filter((e) => (e.allDay
      ? e.start <= today && today < e.end
      : Date.parse(e.end) > now.getTime() && copenhagenDate(new Date(e.start)) <= today))
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start))
    .slice(0, MAX_EVENTS)
    .map(({ title, start, end, allDay }) => ({ title, start, end, allDay }));
}

export async function summarise(member: Member, deps: WidgetDeps): Promise<TodaySummary> {
  const now = deps.now?.() ?? new Date();
  const today = copenhagenDate(now);
  const tomorrow = nextDay(today);
  const [plan, todos, shopping, calendar] = await Promise.all([
    deps.plan(member.householdId, [today, tomorrow]),
    deps.todos(member.householdId),
    deps.shopping(member.householdId),
    // A calendar problem must not take dinner and to-dos down with it.
    deps.calendar(member).catch(() => null),
  ]);
  const due = todos
    .filter((t): t is TodoRow & { due_date: string } => t.due_date !== null && t.due_date <= today)
    .sort((a, b) => a.due_date.localeCompare(b.due_date));
  return {
    today,
    updatedAt: now.toISOString(),
    dinner: dinnerOn(plan, today),
    tomorrow: dinnerOn(plan, tomorrow),
    todos: { items: due.slice(0, MAX_TODOS).map((t) => ({ title: t.title, overdue: t.due_date < today })), due: due.length, open: todos.length },
    events: calendar && restOfToday(calendar.events, today, now),
    shopping: new Set(shopping.map((s) => s.canonical_name || s.name.trim().toLowerCase())).size,
  };
}

export async function handleWidget(req: Request, deps: WidgetDeps): Promise<Response> {
  const origin = req.headers.get('Origin');
  try {
    if (req.method !== 'GET') throw new HttpError(405, 'method');
    const key = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
    // Checked before the database is asked, so junk costs nothing.
    if (!KEY.test(key)) throw new HttpError(401, 'unauthorized');
    const member = await deps.member(await hashKey(key));
    if (!member) throw new HttpError(401, 'unauthorized');
    return json(await summarise(member, deps), 200, origin);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.code }, e.status, origin);
    // Only the error's class goes to the logs: messages can carry household data.
    console.error('widget-today failed', e instanceof Error ? e.name : typeof e);
    return json({ error: 'internal' }, 500, origin);
  }
}
