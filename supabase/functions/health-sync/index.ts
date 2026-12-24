import { createClient } from 'npm:@supabase/supabase-js@2';
import { handler } from '../_shared/guard.ts';
import { json } from '../_shared/http.ts';
import { runtime } from '../_shared/health/runtime.ts';
import { adminHabitsDb } from './habits.ts';
import { AllInput, isCronRequest, SelfInput, syncAll, syncPerson } from './logic.ts';

const admin = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

// Service-role access to habits (idea 15), so automatic habits complete after each sync, in the background too.
const syncDeps = (rt: ReturnType<typeof runtime>) => ({
  db: rt.db,
  sources: rt.sources,
  now: Date.now,
  habits: adminHabitsDb(admin()),
});

const log = (outcome: string, started: number, counts: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ fn: 'health-sync', outcome, ms: Date.now() - started, ...counts }));

// Signed-in members: mode `self` through the shared guard.
const self = handler({
  fn: 'health-sync',
  schema: SelfInput,
  run: async ({ caller, input }) => {
    const started = Date.now();
    const rt = runtime();
    const counts = await syncPerson(syncDeps(rt), caller, { force: input.force });
    log('self', started, counts);
    return counts;
  },
});

// pg_cron: mode `all`, with the Vault secret `sp_cron_secret` as bearer.
async function cron(req: Request): Promise<Response> {
  const started = Date.now();
  const parsed = AllInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: 'bad_request' }, 400, null);
  try {
    const rt = runtime();
    const counts = await syncAll(syncDeps(rt), { hours: parsed.data.hours });
    log('all', started, counts);
    return json(counts, 200, null);
  } catch (e) {
    console.error('health-sync failed', e instanceof Error ? e.name : typeof e);
    return json({ error: 'internal' }, 500, null);
  }
}

/** Asks the database, so the secret is kept in Vault only. An error counts as no: the request then needs a member's token. */
async function cronSecretOk(secret: string): Promise<boolean> {
  const { data, error } = await admin().rpc('sp_cron_secret_ok', { p_secret: secret });
  if (error) console.error('health-sync cron check failed', error.code);
  return data === true;
}

Deno.serve(async (req) => {
  if (await isCronRequest(req, cronSecretOk)) return cron(req);
  return self(req);
});
