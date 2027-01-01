-- Training against the week's goals, step 5 of Sundhed (ADR-15). Additive only.

-- Training a person ticked themselves. What the watch records stays in sp_health_daily.
create table public.sp_workouts (
  household_id uuid not null references public.households (id) on delete cascade,
  person text not null check (person in ('a', 'b')),
  date date not null check (date >= date '2020-01-01'),
  type text not null check (type in ('strength', 'cardio', 'mobility')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  primary key (household_id, person, date, type)
);

-- What a calendar title means for a person, asked once. Private to them: the title can come from a private calendar.
create table public.sp_training_titles (
  household_id uuid not null references public.households (id) on delete cascade,
  person text not null check (person in ('a', 'b')),
  title text not null check (length(title) between 1 and 200),
  type text not null check (type in ('strength', 'cardio', 'mobility', 'none')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  primary key (household_id, person, title)
);
create index sp_workouts_created_by_idx on public.sp_workouts (created_by);
create index sp_training_titles_created_by_idx on public.sp_training_titles (created_by);

do $$
declare
  t text;
  own constant text := 'exists (select 1 from public.household_members m where m.user_id = (select auth.uid())
    and m.household_id = %1$I.household_id and m.person = %1$I.person)';
begin
  foreach t in array array['sp_workouts', 'sp_training_titles'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "own insert" on public.%1$I for insert to authenticated with check (' || own || ')', t);
    execute format('create policy "own update" on public.%1$I for update to authenticated using (' || own || ') with check (' || own || ')', t);
    execute format('create policy "own delete" on public.%1$I for delete to authenticated using (' || own || ')', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function private.sp_touch()', t || '_touch', t);
  end loop;
  execute format('create policy "own read" on public.%1$I for select to authenticated using (' || own || ')', 'sp_training_titles');
  -- The same switch as the watch's workouts.
  execute format('create policy "own or shared read" on public.%1$I for select to authenticated using (' || own || '
    or exists (
      select 1 from public.household_members m
      join public.sp_health_sharing s on s.household_id = m.household_id
      where m.user_id = (select auth.uid()) and m.household_id = %1$I.household_id
        and s.person = %1$I.person and s.metric = ''training'' and s.shared))', 'sp_workouts');
end;
$$;
