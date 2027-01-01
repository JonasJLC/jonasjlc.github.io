-- Food logging, step 2 of Sundhed (ADR-12): meals with portions, and favourites. Additive only. The food
-- table itself is a file in the app (lib/food/frida.json), not a table here.
-- A meal is what was cooked or put together; a portion is how much of it one person ate. A lunch alone is a meal with one
-- portion, a shared dinner a meal with two, and both go through the same code.

create table public.sp_meals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  date date not null,
  time time not null,
  type text not null check (type in ('breakfast', 'lunch', 'dinner', 'snack')),
  source text not null check (source in ('photo', 'barcode', 'search', 'recipe', 'favorite', 'copy')),
  title text not null check (length(btrim(title)) between 1 and 200),
  confidence text not null check (confidence in ('high', 'medium', 'low')),
  recipe_id uuid,
  total_g numeric(7, 1) not null check (total_g > 0 and total_g <= 99999), -- the finished dish; a portion is a share of this
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 60 and pg_column_size(items) <= 32768),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  unique (id, household_id),
  foreign key (recipe_id, household_id) references public.sp_recipes (id, household_id) on delete set null (recipe_id)
);
create index sp_meals_household_date_idx on public.sp_meals (household_id, date desc);
create index sp_meals_recipe_idx on public.sp_meals (recipe_id);
create index sp_meals_created_by_idx on public.sp_meals (created_by);

create table public.sp_meal_portions (
  meal_id uuid not null,
  household_id uuid not null,
  person text not null check (person in ('a', 'b')),
  portion_g numeric(7, 1) not null check (portion_g > 0),
  kcal numeric(7, 1) not null,
  protein numeric(6, 1) not null,
  carbs numeric(6, 1) not null,
  fat numeric(6, 1) not null,
  primary key (meal_id, person),
  foreign key (meal_id, household_id) references public.sp_meals (id, household_id) on delete cascade
);
create index sp_meal_portions_meal_idx on public.sp_meal_portions (meal_id, household_id);

create table public.sp_food_favorites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  person text not null check (person in ('a', 'b')),
  name text not null check (length(btrim(name)) between 1 and 200),
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 60 and pg_column_size(items) <= 32768),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null
);
create index sp_food_favorites_person_idx on public.sp_food_favorites (household_id, person);
create index sp_food_favorites_created_by_idx on public.sp_food_favorites (created_by);

alter table public.sp_meals enable row level security;
alter table public.sp_meal_portions enable row level security;
alter table public.sp_food_favorites enable row level security;
revoke all on public.sp_meals, public.sp_meal_portions, public.sp_food_favorites from anon, authenticated;
-- Meals are written only by sp_save_meal, so a portion always matches its meal.
grant select, delete on public.sp_meals to authenticated;
grant select on public.sp_meal_portions to authenticated;
grant select, insert, update, delete on public.sp_food_favorites to authenticated;

-- A portion is its owner's, and the other member's when the owner shares `plan` (ADR-11).
create policy "own or shared read" on public.sp_meal_portions for select to authenticated
  using (exists (
    select 1 from public.household_members m
    where m.user_id = (select auth.uid()) and m.household_id = sp_meal_portions.household_id
      and (m.person = sp_meal_portions.person or exists (
        select 1 from public.sp_health_sharing s
        where s.household_id = m.household_id and s.person = sp_meal_portions.person and s.metric = 'plan' and s.shared))));

-- A meal is seen by whoever sees a portion of it (the policy above applies inside this one).
create policy "read with a portion" on public.sp_meals for select to authenticated
  using (exists (select 1 from public.sp_meal_portions p where p.meal_id = sp_meals.id));

create policy "delete with an own portion" on public.sp_meals for delete to authenticated
  using (exists (
    select 1 from public.sp_meal_portions p
    join public.household_members m on m.household_id = p.household_id and m.person = p.person
    where p.meal_id = sp_meals.id and m.user_id = (select auth.uid())));

do $$
declare own constant text := 'exists (select 1 from public.household_members m where m.user_id = (select auth.uid())
  and m.household_id = sp_food_favorites.household_id and m.person = sp_food_favorites.person)';
begin
  execute 'create policy "own read" on public.sp_food_favorites for select to authenticated using (' || own || ')';
  execute 'create policy "own insert" on public.sp_food_favorites for insert to authenticated with check (' || own || ')';
  execute 'create policy "own update" on public.sp_food_favorites for update to authenticated using (' || own || ') with check (' || own || ')';
  execute 'create policy "own delete" on public.sp_food_favorites for delete to authenticated using (' || own || ')';
end;
$$;
create trigger sp_food_favorites_touch before insert or update on public.sp_food_favorites for each row execute function private.sp_touch();
create trigger sp_meals_touch before insert or update on public.sp_meals for each row execute function private.sp_touch();

-- Saves a meal and its portions in one transaction, new or changed. The caller's household and person come from
-- household_members. Kcal and macros are worked out here from the ingredients, so the two can never disagree.
--   p_meal:     {id, date, time, type, source, title, confidence, recipe_id?, total_g, items: [{ref?, name, g, kcal, protein, carbs, fat}]}
--               where kcal and macros are per 100 g
--   p_portions: [{person, portion_g}]; the caller's own, and the other member's only when that person shares `plan`
create function public.sp_save_meal(p_meal jsonb, p_portions jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_household uuid;
  v_person text;
  v_id uuid := (p_meal ->> 'id')::uuid;
  v_total numeric := (p_meal ->> 'total_g')::numeric;
  v_kcal numeric; v_protein numeric; v_carbs numeric; v_fat numeric;
begin
  select m.household_id, m.person into v_household, v_person from public.household_members m
  where m.user_id = (select auth.uid()) and m.person in ('a', 'b') limit 1;
  if v_household is null then raise exception 'not_member' using errcode = '42501'; end if;

  if jsonb_typeof(p_portions) is distinct from 'array' or jsonb_array_length(p_portions) not between 1 and 2 then
    raise exception 'portions' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_portions) p
    where p ->> 'person' is distinct from v_person and not exists (
      select 1 from public.sp_health_sharing s
      where s.household_id = v_household and s.person = p ->> 'person' and s.metric = 'plan' and s.shared)
  ) then raise exception 'not_shared' using errcode = '42501'; end if;

  if exists (select 1 from jsonb_to_recordset(p_portions) as p(person text, portion_g numeric) where p.portion_g is null or p.portion_g <= 0 or p.portion_g > v_total) then
    raise exception 'portions' using errcode = '22023';
  end if;

  if jsonb_typeof(p_meal -> 'items') is distinct from 'array' then raise exception 'items' using errcode = '22023'; end if;
  if exists (
    select 1 from jsonb_to_recordset(p_meal -> 'items') as i(name text, g numeric, kcal numeric, protein numeric, carbs numeric, fat numeric)
    where i.name is null or length(btrim(i.name)) not between 1 and 200 or i.g is null or i.g <= 0 or i.g > 20000
      or i.kcal is null or i.kcal not between 0 and 950 or i.protein is null or i.protein not between 0 and 100
      or i.carbs is null or i.carbs not between 0 and 100 or i.fat is null or i.fat not between 0 and 100
  ) then raise exception 'items' using errcode = '22023'; end if;

  -- An existing meal is changed only by someone who has a portion of it.
  if exists (select 1 from public.sp_meals where id = v_id) and not exists (
    select 1 from public.sp_meal_portions where meal_id = v_id and household_id = v_household and person = v_person
  ) then raise exception 'not_yours' using errcode = '42501'; end if;

  insert into public.sp_meals as m (id, household_id, date, time, type, source, title, confidence, recipe_id, total_g, items)
  values (v_id, v_household, (p_meal ->> 'date')::date, (p_meal ->> 'time')::time, p_meal ->> 'type', p_meal ->> 'source',
    p_meal ->> 'title', p_meal ->> 'confidence', (p_meal ->> 'recipe_id')::uuid, v_total, p_meal -> 'items')
  on conflict (id) do update set date = excluded.date, time = excluded.time, type = excluded.type, source = excluded.source,
    title = excluded.title, confidence = excluded.confidence, recipe_id = excluded.recipe_id, total_g = excluded.total_g, items = excluded.items;

  select sum(i.g * i.kcal) / 100, sum(i.g * i.protein) / 100, sum(i.g * i.carbs) / 100, sum(i.g * i.fat) / 100
  into v_kcal, v_protein, v_carbs, v_fat
  from jsonb_to_recordset(p_meal -> 'items') as i(g numeric, kcal numeric, protein numeric, carbs numeric, fat numeric);

  insert into public.sp_meal_portions as mp (meal_id, household_id, person, portion_g, kcal, protein, carbs, fat)
  select v_id, v_household, p.person, p.portion_g, 0, 0, 0, 0 from jsonb_to_recordset(p_portions) as p(person text, portion_g numeric)
  on conflict (meal_id, person) do update set portion_g = excluded.portion_g;
  -- Every portion of the meal, also one that was not sent: a changed ingredient changes what both people ate.
  update public.sp_meal_portions set kcal = v_kcal * portion_g / v_total, protein = v_protein * portion_g / v_total,
    carbs = v_carbs * portion_g / v_total, fat = v_fat * portion_g / v_total
  where meal_id = v_id;
  return v_id;
end;
$$;
revoke all on function public.sp_save_meal(jsonb, jsonb) from public, anon;
grant execute on function public.sp_save_meal(jsonb, jsonb) to authenticated;
