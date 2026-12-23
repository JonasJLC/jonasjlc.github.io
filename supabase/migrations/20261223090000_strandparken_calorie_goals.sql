-- Strandparken calorie goal (Forslag #59): one row per person with the body data and the weight goal behind Sundhed's "Mål".
-- Private to the person: only they read and write their own row.

create table public.sp_calorie_goals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  person text not null check (person in ('a', 'b')),
  sex text not null check (sex in ('female', 'male')),
  age integer not null check (age between 15 and 99),
  height_cm numeric not null check (height_cm between 120 and 230),
  weight_kg numeric not null check (weight_kg between 35 and 300),
  activity text not null check (activity in ('sedentary', 'light', 'moderate', 'high')),
  lose_kg numeric not null default 0 check (lose_kg between -50 and 50),
  target_date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  unique (household_id, person)
);

alter table public.sp_calorie_goals enable row level security;
revoke all on public.sp_calorie_goals from anon, authenticated;
grant select, insert, update on public.sp_calorie_goals to authenticated;

create policy "own goal read" on public.sp_calorie_goals for select to authenticated
  using (exists (
    select 1 from public.household_members m
    where m.user_id = (select auth.uid()) and m.household_id = sp_calorie_goals.household_id and m.person = sp_calorie_goals.person));

create policy "own goal insert" on public.sp_calorie_goals for insert to authenticated
  with check (exists (
    select 1 from public.household_members m
    where m.user_id = (select auth.uid()) and m.household_id = sp_calorie_goals.household_id and m.person = sp_calorie_goals.person));

create policy "own goal update" on public.sp_calorie_goals for update to authenticated
  using (exists (
    select 1 from public.household_members m
    where m.user_id = (select auth.uid()) and m.household_id = sp_calorie_goals.household_id and m.person = sp_calorie_goals.person))
  with check (exists (
    select 1 from public.household_members m
    where m.user_id = (select auth.uid()) and m.household_id = sp_calorie_goals.household_id and m.person = sp_calorie_goals.person));

create trigger sp_calorie_goals_touch before insert or update on public.sp_calorie_goals for each row execute function private.sp_touch();
