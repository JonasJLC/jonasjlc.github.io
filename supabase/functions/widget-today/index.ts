// The iPhone widget's one endpoint (GET, `Authorization: Bearer spw_…`). verify_jwt is off: the widget key is the gate, see logic.ts.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { feedKey } from '../_shared/crypto.ts';
import { HttpError } from '../_shared/http.ts';
import type { UsageDb } from '../_shared/usage.ts';
import { calendarDb } from '../calendar/db.ts';
import { calendarEvents } from '../calendar/logic.ts';
import type { DailyRow, GoalRow, HabitRow, ProfileRow } from './health.ts';
import { handleWidget, type Member, type PlanRow, type WidgetDeps } from './logic.ts';

/** iOS gives a widget little time, so a slow calendar falls back to its cache sooner than on Hjem. */
const CALENDAR_BUDGET_MS = 4000;

// The calendar code takes a full caller; it makes no model call, so its usage log is never touched.
const noUsage: UsageDb = {
  totals: () => Promise.reject(new Error('no usage here')),
  log: () => Promise.reject(new Error('no usage here')),
};

function deps(): WidgetDeps {
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  // The service role skips row-level security, so every query below filters on the key's own household.
  const rows = <T>({ data, error }: { data: unknown; error: unknown }): T[] => {
    if (error) throw new HttpError(500, 'load_failed');
    return (data ?? []) as T[];
  };
  return {
    async member(hash) {
      const [m] = rows<{ household_id: string; user_id: string; person: Member['person'] }>(await admin.rpc('sp_widget_key_use', { p_hash: hash }));
      return m ? { householdId: m.household_id, userId: m.user_id, person: m.person } : null;
    },
    plan: async (household, dates) => rows<PlanRow>(await admin.from('sp_meal_plan_entries')
      .select('date, servings, free_text, recipe:sp_recipes(title, total_minutes, image_path, thumb_path), idea:sp_dinner_ideas(title, image_path)')
      .eq('household_id', household).in('date', dates)),
    todos: async (household) => rows(await admin.from('sp_todos').select('title, due_date').eq('household_id', household).is('completed_at', null).order('created_at')),
    shopping: async (household) => rows(await admin.from('sp_shopping_items').select('name, canonical_name').eq('household_id', household).eq('status', 'active')),
    async photos(household) {
      const [recipes, ideas] = await Promise.all([
        admin.from('sp_recipes').select('title, image_path, thumb_path').eq('household_id', household).is('archived_at', null).not('image_path', 'is', null),
        admin.from('sp_dinner_ideas').select('title, image_path').eq('household_id', household).not('image_path', 'is', null),
      ]);
      type Row = { title: string; image_path: string; thumb_path?: string | null };
      return [...rows<Row>(recipes), ...rows<Row>(ideas)].map((r) => ({ title: r.title, path: r.thumb_path ?? r.image_path }));
    },
    // The paths come from the household's own rows above; the link lasts an hour, and the phone fetches it at once.
    async sign(path) {
      const { data } = await admin.storage.from('sp-recipes').createSignedUrl(path, 60 * 60);
      return data?.signedUrl ?? null;
    },
    async health(m, monday, today, sunday) {
      const own = (table: string, columns: string) => admin.from(table).select(columns).eq('household_id', m.householdId).eq('person', m.person);
      const [profile, goal, weights, portions, reserved, daily, habits, completions, titles, pauses] = await Promise.all([
        own('sp_health_profiles', 'sex, birth_year, height_cm, activity, min_kcal, ceiling_pct, active_pct'),
        own('sp_weight_goals', 'start_kg, target_kg, pace_kg, adjust_kcal'),
        own('sp_weights', 'date, kg').lte('date', today).order('date', { ascending: false }).limit(30),
        own('sp_meal_portions', 'kcal, meal:sp_meals!inner(date, type)').gte('meal.date', monday).lte('meal.date', today),
        own('sp_kcal_reservations', 'date, kcal').gte('date', monday).lte('date', sunday),
        own('sp_health_daily', 'date, source, steps, detail').gte('date', monday).lte('date', today),
        admin.from('sp_habits').select('id, title, tracking, frequency, per_week_count, weekdays, rule').eq('household_id', m.householdId).in('owner', [m.person, 'both']).is('archived_at', null).order('created_at'),
        admin.from('sp_habit_completions').select('habit_id, date').eq('household_id', m.householdId).gte('date', monday).lte('date', today),
        own('sp_training_titles', 'title, type'),
        own('sp_pauses', 'from_date, to_date').lte('from_date', sunday).gte('to_date', monday),
      ]);
      return {
        profile: rows<ProfileRow>(profile)[0] ?? null, goal: rows<GoalRow>(goal)[0] ?? null, weights: rows(weights),
        meals: rows<{ kcal: number; meal: { date: string; type: string } }>(portions).map((p) => ({ kcal: p.kcal, ...p.meal })),
        reserved: rows(reserved), daily: rows<DailyRow>(daily), habits: rows<HabitRow>(habits), completions: rows(completions), titles: rows(titles), pauses: rows(pauses),
      };
    },
    calendar: (m) => calendarEvents({ ...m, isOwner: false, usage: noUsage }, { db: calendarDb(), key: feedKey, budgetMs: CALENDAR_BUDGET_MS }),
  };
}

Deno.serve((req) => handleWidget(req, deps()));
