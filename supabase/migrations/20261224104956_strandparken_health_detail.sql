-- Sundhed insights: the richer data behind restitution, sleep, stress and training (ADR-10). Additive only.
-- `detail` holds one JSON object per sharing switch (`sleep_detail`, `recovery`, `stress`, `training`), so the visibility
-- function can drop a whole group the owner has not shared. The new switches have no rows, and no row means not shared.

alter table public.sp_health_daily add column detail jsonb
  check (detail is null or (
    jsonb_typeof(detail) = 'object'
    and detail - array['sleep_detail', 'recovery', 'stress', 'training'] = '{}'::jsonb
    and pg_column_size(detail) <= 16384));

-- How far back this connection's history has been fetched. Null: not yet.
alter table public.sp_health_connections add column backfilled_from date;

alter table public.sp_health_sharing drop constraint sp_health_sharing_metric_check;
alter table public.sp_health_sharing add constraint sp_health_sharing_metric_check
  check (metric in ('sleep_score', 'activity', 'steps', 'cycle_day', 'sleep_detail', 'recovery', 'stress', 'training'));

-- Same function as before plus `detail`. The return type changes, so it is dropped and created again; clients that do not
-- know the new column are unaffected. `detail` is built from the allowed keys only, never by removing the hidden ones, so
-- a key this function does not know can never reach the other member.
drop function public.sp_health_for(text, date, date);
create function public.sp_health_for(p_person text, p_from date, p_to date)
returns table (date date, source text, sleep_score smallint, activity_progress numeric, activity_goal integer,
               activity_goal_unit text, steps integer, cycle_day smallint, synced_at timestamptz, hidden text[], detail jsonb)
language sql stable security definer set search_path = '' as $$
  with me as (
    select m.household_id, m.person
    from public.household_members m
    where m.user_id = (select auth.uid()) and m.person in ('a', 'b')
    limit 1
  ),
  v as (
    select me.household_id,
      array(
        select x.metric
        from unnest(array['sleep_score', 'activity', 'steps', 'cycle_day', 'sleep_detail', 'recovery', 'stress', 'training']) as x(metric)
        where me.person <> p_person
          and not exists (
            select 1 from public.sp_health_sharing s
            where s.household_id = me.household_id and s.person = p_person and s.metric = x.metric and s.shared)
      ) as hidden
    from me
    where p_person in ('a', 'b') and p_from <= p_to and p_to - p_from <= 400
  ),
  r as (
    select d.date, d.source, d.sleep_score, d.activity_progress, d.activity_goal, d.activity_goal_unit, d.steps, d.cycle_day, d.synced_at, d.detail
    from public.sp_health_daily d join v on d.household_id = v.household_id
    where d.person = p_person and d.date between p_from and p_to
    union all
    select g.day, 'manual', null, null, null, null, null, (g.day - st.period_start + 1)::smallint, st.created_at, null
    from v
    cross join lateral (select gs::date as day from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') gs) g
    cross join lateral (
      select c.period_start, c.created_at from public.sp_cycle_log c
      where c.household_id = v.household_id and c.person = p_person and c.period_start <= g.day
      order by c.period_start desc limit 1
    ) st
    where g.day - st.period_start + 1 <= 60
  )
  select r.date, r.source,
    case when 'sleep_score' = any(v.hidden) then null else r.sleep_score end,
    case when 'activity' = any(v.hidden) then null else r.activity_progress end,
    case when 'activity' = any(v.hidden) then null else r.activity_goal end,
    case when 'activity' = any(v.hidden) then null else r.activity_goal_unit end,
    case when 'steps' = any(v.hidden) then null else r.steps end,
    case when 'cycle_day' = any(v.hidden) then null else r.cycle_day end,
    r.synced_at,
    v.hidden,
    (
      select jsonb_object_agg(k.key, r.detail -> k.key)
      from unnest(array['sleep_detail', 'recovery', 'stress', 'training']) as k(key)
      where not (k.key = any(v.hidden)) and r.detail ? k.key
    )
  from r cross join v
  where not (r.source = 'manual' and 'cycle_day' = any(v.hidden))
  order by r.date, r.source;
$$;
revoke all on function public.sp_health_for(text, date, date) from public, anon;
grant execute on function public.sp_health_for(text, date, date) to authenticated;
