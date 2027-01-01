-- Extra kcal set aside for a day with a party or a dinner out, step 3 of Sundhed (ADR-13). Additive only.
-- The owner decides; kcal 0 means "no thanks", so the same day is not suggested again.
create table public.sp_kcal_reservations (
  household_id uuid not null references public.households (id) on delete cascade,
  person text not null check (person in ('a', 'b')),
  date date not null,
  kcal int not null check (kcal between 0 and 3000),
  reason text not null check (length(btrim(reason)) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  primary key (household_id, person, date)
);
create index sp_kcal_reservations_created_by_idx on public.sp_kcal_reservations (created_by);
alter table public.sp_kcal_reservations enable row level security;
revoke all on public.sp_kcal_reservations from anon, authenticated;
grant select, insert, update on public.sp_kcal_reservations to authenticated;

do $$
declare own constant text := 'exists (select 1 from public.household_members m where m.user_id = (select auth.uid())
  and m.household_id = sp_kcal_reservations.household_id and m.person = sp_kcal_reservations.person)';
begin
  execute 'create policy "own or shared read" on public.sp_kcal_reservations for select to authenticated using (' || own || '
    or exists (select 1 from public.household_members m join public.sp_health_sharing s on s.household_id = m.household_id
      where m.user_id = (select auth.uid()) and m.household_id = sp_kcal_reservations.household_id
        and s.person = sp_kcal_reservations.person and s.metric = ''plan'' and s.shared))';
  execute 'create policy "own insert" on public.sp_kcal_reservations for insert to authenticated with check (' || own || ')';
  execute 'create policy "own update" on public.sp_kcal_reservations for update to authenticated using (' || own || ') with check (' || own || ')';
end;
$$;
create trigger sp_kcal_reservations_touch before insert or update on public.sp_kcal_reservations for each row execute function private.sp_touch();
