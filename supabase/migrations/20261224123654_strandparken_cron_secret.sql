-- Strandparken: the health-sync cron jobs send the Vault secret `sp_cron_secret` as their bearer. health-sync asks this
-- function whether the bearer is right, so the secret lives in Vault only and no copy has to be kept in the function
-- secrets. Additive only. Service role only; it answers yes or no and never returns the secret.
create function public.sp_cron_secret_ok(p_secret text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from vault.decrypted_secrets s
    where s.name = 'sp_cron_secret'
      and length(s.decrypted_secret) >= 32
      and pg_catalog.sha256(pg_catalog.convert_to(s.decrypted_secret, 'UTF8')) = pg_catalog.sha256(pg_catalog.convert_to(p_secret, 'UTF8')));
$$;
revoke all on function public.sp_cron_secret_ok(text) from public, anon, authenticated;
grant execute on function public.sp_cron_secret_ok(text) to service_role;
