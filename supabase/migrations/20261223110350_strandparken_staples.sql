-- Faste varer: the products the household buys again and again (e.g. "Sensodyne tandpasta"), shown under Lister › Faste varer.
create table public.sp_staples (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 200),
  description text check (description is null or length(description) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null
);
create index sp_staples_household_idx on public.sp_staples (household_id);
create index sp_staples_created_by_idx on public.sp_staples (created_by);

alter table public.sp_staples enable row level security;
revoke all on public.sp_staples from anon, authenticated;
grant select, insert, update, delete on public.sp_staples to authenticated;
create policy "members read" on public.sp_staples for select to authenticated
  using (household_id in (select household_id from public.household_members where user_id = (select auth.uid())));
create policy "members insert" on public.sp_staples for insert to authenticated
  with check (household_id in (select household_id from public.household_members where user_id = (select auth.uid())));
create policy "members update" on public.sp_staples for update to authenticated
  using (household_id in (select household_id from public.household_members where user_id = (select auth.uid())))
  with check (household_id in (select household_id from public.household_members where user_id = (select auth.uid())));
create policy "members delete" on public.sp_staples for delete to authenticated
  using (household_id in (select household_id from public.household_members where user_id = (select auth.uid())));

create trigger sp_staples_touch before insert or update on public.sp_staples
  for each row execute function private.sp_touch();
