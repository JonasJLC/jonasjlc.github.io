// Calendar on Hjem (Idé 7). The database calls are in db.ts. Secret (never committed):
//   supabase secrets set SP_FEED_KEY=$(openssl rand -base64 32)
import { feedKey } from '../_shared/crypto.ts';
import { handler } from '../_shared/guard.ts';
import { HttpError } from '../_shared/http.ts';
import { calendarDb } from './db.ts';
import { addCalendar, calendarEvents, Input } from './logic.ts';

Deno.serve(handler({
  fn: 'calendar',
  schema: Input,
  async run({ caller, input }) {
    const started = Date.now();
    let outcome = 'ok';
    try {
      const deps = { db: calendarDb(), key: feedKey };
      if (input.action === 'add') return await addCalendar(caller, input, deps);
      const result = await calendarEvents(caller, deps);
      outcome = `ok sources=${result.sources.length} stale=${result.sources.filter((s) => s.stale).length}`;
      return result;
    } catch (e) {
      outcome = e instanceof HttpError ? e.code : 'error';
      throw e;
    } finally {
      console.log(`calendar ${input.action} ${outcome} ${Date.now() - started}ms`);
    }
  },
}));
