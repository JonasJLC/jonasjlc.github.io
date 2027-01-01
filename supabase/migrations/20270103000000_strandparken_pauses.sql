-- Pause and holiday mode, step 8 of Sundhed (ADR-19). Additive only. A period without a budget, goals or coach.
create table public.sp_pauses (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  person text not null check (person in ('a', 'b')),
  from_date date not null check (from_date >= date '2020-01-01'),
  to_date date not null, -- the last day of the pause
  reason text not null check (reason in ('holiday', 'illness', 'other')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  constraint sp_pauses_period check (to_date between from_date and from_date + 365)
);
create index sp_pauses_person_idx on public.sp_pauses (household_id, person, to_date);
create index sp_pauses_created_by_idx on public.sp_pauses (created_by);

alter table public.sp_pauses enable row level security;
revoke all on public.sp_pauses from anon, authenticated;
grant select, insert, update, delete on public.sp_pauses to authenticated;

do $$
declare
  own constant text := 'exists (select 1 from public.household_members m where m.user_id = (select auth.uid())
    and m.household_id = sp_pauses.household_id and m.person = sp_pauses.person)';
begin
  -- The same switch as food, weight and goal.
  execute 'create policy "own or shared read" on public.sp_pauses for select to authenticated using (' || own || '
    or exists (
      select 1 from public.household_members m
      join public.sp_health_sharing s on s.household_id = m.household_id
      where m.user_id = (select auth.uid()) and m.household_id = sp_pauses.household_id
        and s.person = sp_pauses.person and s.metric = ''plan'' and s.shared))';
  execute 'create policy "own insert" on public.sp_pauses for insert to authenticated with check (' || own || ')';
  execute 'create policy "own update" on public.sp_pauses for update to authenticated using (' || own || ') with check (' || own || ')';
  execute 'create policy "own delete" on public.sp_pauses for delete to authenticated using (' || own || ')';
end;
$$;
create trigger sp_pauses_touch before insert or update on public.sp_pauses for each row execute function private.sp_touch();
