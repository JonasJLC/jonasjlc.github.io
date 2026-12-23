-- "I dag" widget for iPhone (Scriptable). A widget cannot use the Google sign-in, so each phone gets its own read-only key.
-- The browser makes the key and stores only its SHA-256 here; the key itself is shown once. Deleting the row revokes it.
-- The `widget-today` function looks the hash up through sp_widget_key_use and returns today's summary, nothing else.

create table public.sp_widget_keys (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  user_id uuid not null default auth.uid(),
  label text not null check (length(btrim(label)) between 1 and 60),
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  -- Leaving the household deletes the person's keys with the membership.
  foreign key (household_id, user_id) references public.household_members (household_id, user_id) on delete cascade
);
create index sp_widget_keys_member_idx on public.sp_widget_keys (household_id, user_id);

-- People see, add and delete only their own keys. The hash is write-only, and nothing can be updated from the browser.
alter table public.sp_widget_keys enable row level security;
revoke all on public.sp_widget_keys from anon, authenticated;
grant select (id, household_id, user_id, label, created_at, last_used_at), delete on public.sp_widget_keys to authenticated;
grant insert (household_id, label, key_hash) on public.sp_widget_keys to authenticated;

create policy "own widget keys read" on public.sp_widget_keys for select to authenticated
  using (user_id = (select auth.uid()));
create policy "own widget keys insert" on public.sp_widget_keys for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and household_id in (select household_id from public.household_members where user_id = (select auth.uid())));
create policy "own widget keys delete" on public.sp_widget_keys for delete to authenticated
  using (user_id = (select auth.uid()));

-- Whose key this is, or no row. Notes the use at most once an hour, so a widget refresh is not a write every time.
create function public.sp_widget_key_use(p_hash text)
returns table (household_id uuid, user_id uuid, person text)
language plpgsql security definer set search_path = ''
as $$
begin
  update public.sp_widget_keys k set last_used_at = now()
  where k.key_hash = p_hash and (k.last_used_at is null or k.last_used_at < now() - interval '1 hour');
  return query
    select m.household_id, m.user_id, m.person
    from public.sp_widget_keys k
    join public.household_members m on m.household_id = k.household_id and m.user_id = k.user_id
    where k.key_hash = p_hash and m.person in ('a', 'b');
end;
$$;
revoke all on function public.sp_widget_key_use(text) from public, anon, authenticated;
grant execute on function public.sp_widget_key_use(text) to service_role;
