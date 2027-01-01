-- Sundhed budget, step 1 (ADR-11): body profile, weight goal with a weekly pace, and weigh-ins. Additive only.
-- `sp_calorie_goals` stays: the app reads a person's old row once to fill in the new form.
-- Each person writes only their own rows. The other member reads them only when the owner has turned the switch `plan` on in
-- `sp_health_sharing`; no row means not shared.

alter table public.sp_health_sharing drop constraint sp_health_sharing_metric_check;
alter table public.sp_health_sharing add constraint sp_health_sharing_metric_check
  check (metric in ('sleep_score', 'activity', 'steps', 'cycle_day', 'sleep_detail', 'recovery', 'stress', 'training', 'plan'));

create table public.sp_health_profiles (
  household_id uuid not null references public.households (id) on delete cascade,
  person text not null check (person in ('a', 'b')),
  sex text not null check (sex in ('female', 'male')),
  birth_year smallint not null check (birth_year between 1900 and 2100),
  height_cm numeric(4, 1) not null check (height_cm between 120 and 230),
  activity text not null check (activity in ('sedentary', 'light', 'moderate', 'high')),
  min_kcal integer check (min_kcal between 1200 and 4000), -- null: the default for the sex
  ceiling_pct smallint not null default 25 check (ceiling_pct between 0 and 100),
  active_pct smallint not null default 50 check (active_pct between 0 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  primary key (household_id, person),
  constraint sp_health_profiles_min check (sex = 'female' or min_kcal is null or min_kcal >= 1500)
);

create table public.sp_weight_goals (
  household_id uuid not null references public.households (id) on delete cascade,
  person text not null check (person in ('a', 'b')),
  start_kg numeric(4, 1) not null check (start_kg between 35 and 300),
  target_kg numeric(4, 1) not null check (target_kg between 35 and 300),
  pace_kg numeric(3, 2) not null check (pace_kg between 0 and 0.65), -- kg a week; the direction follows from start and target
  start_date date not null,
  strength_per_week smallint not null default 0 check (strength_per_week between 0 and 14),
  cardio_per_week smallint not null default 0 check (cardio_per_week between 0 and 14),
  mobility_per_week smallint not null default 0 check (mobility_per_week between 0 and 14),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  primary key (household_id, person)
);

create table public.sp_weights (
  household_id uuid not null references public.households (id) on delete cascade,
  person text not null check (person in ('a', 'b')),
  date date not null check (date >= date '2020-01-01'),
  kg numeric(4, 1) not null check (kg between 35 and 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  primary key (household_id, person, date)
);

create index sp_health_profiles_created_by_idx on public.sp_health_profiles (created_by);
create index sp_weight_goals_created_by_idx on public.sp_weight_goals (created_by);
create index sp_weights_created_by_idx on public.sp_weights (created_by);

do $$
declare
  t text;
  own constant text := 'exists (select 1 from public.household_members m where m.user_id = (select auth.uid())
    and m.household_id = %1$I.household_id and m.person = %1$I.person)';
begin
  foreach t in array array['sp_health_profiles', 'sp_weight_goals', 'sp_weights'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "own or shared read" on public.%1$I for select to authenticated using (' || own || '
      or exists (
        select 1 from public.household_members m
        join public.sp_health_sharing s on s.household_id = m.household_id
        where m.user_id = (select auth.uid()) and m.household_id = %1$I.household_id
          and s.person = %1$I.person and s.metric = ''plan'' and s.shared))', t);
    execute format('create policy "own insert" on public.%1$I for insert to authenticated with check (' || own || ')', t);
    execute format('create policy "own update" on public.%1$I for update to authenticated using (' || own || ') with check (' || own || ')', t);
    execute format('create policy "own delete" on public.%1$I for delete to authenticated using (' || own || ')', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function private.sp_touch()', t || '_touch', t);
  end loop;
end;
$$;
