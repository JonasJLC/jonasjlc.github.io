-- Recipes as food and shared dinners, step 4 of Sundhed (ADR-14). Additive only.

-- `food_ref` has been there since the first migration, unused. It now holds what a person chose instead of the app's own table:
-- `frida:<id>`, or `none` for something that is not counted. `food_g` is what the line weighs as written, when its unit does not say.
alter table public.sp_recipe_ingredients add column food_g numeric(7, 1) check (food_g > 0 and food_g <= 20000);
alter table public.sp_recipe_ingredients add constraint sp_recipe_ingredients_food_ref_check check (food_ref ~ '^(frida:[0-9]{1,6}|none)$');

-- Pots and dishes with their own weight, shared by the household.
create table public.sp_pots (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  grams int not null check (grams between 1 and 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null
);
create index sp_pots_household_idx on public.sp_pots (household_id);
create index sp_pots_created_by_idx on public.sp_pots (created_by);
alter table public.sp_pots enable row level security;
revoke all on public.sp_pots from anon, authenticated;
grant select, insert, update, delete on public.sp_pots to authenticated;

do $$
declare member constant text := 'exists (select 1 from public.household_members m where m.user_id = (select auth.uid()) and m.household_id = sp_pots.household_id)';
begin
  execute 'create policy "members read" on public.sp_pots for select to authenticated using (' || member || ')';
  execute 'create policy "members insert" on public.sp_pots for insert to authenticated with check (' || member || ')';
  execute 'create policy "members update" on public.sp_pots for update to authenticated using (' || member || ') with check (' || member || ')';
  execute 'create policy "members delete" on public.sp_pots for delete to authenticated using (' || member || ')';
end;
$$;
create trigger sp_pots_touch before insert or update on public.sp_pots for each row execute function private.sp_touch();
