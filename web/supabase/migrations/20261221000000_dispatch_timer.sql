-- Step 10: send what the schedule queued, every minute.
--
-- Runs gateway-dispatch with pg_cron and pg_net. The shared secret is read
-- from Supabase Vault, so it never sits in this file or in cron's table.
--
-- Before running this file, store the secret once (paste the value of the
-- GATEWAY_WEBHOOK_SECRET you set on the functions; do not commit it):
--
--   select vault.create_secret('<GATEWAY_WEBHOOK_SECRET>', 'gateway_webhook_secret');
--
-- Safe to run again. Nothing is sent for clinics in Test mode.

create extension if not exists pg_net;

create or replace function public.dispatch_gateway()
returns bigint language plpgsql security definer set search_path = '' as $$
declare secret text;
begin
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'gateway_webhook_secret';
  if secret is null then
    raise notice 'Store gateway_webhook_secret in Vault first';
    return null;
  end if;
  -- nothing to do while every clinic is in Test mode
  if not exists (select 1 from public.clinics where gateway_mode = 'live') then return null; end if;
  return net.http_post(
    url := 'https://zmhkmtupenpvakthaedm.supabase.co/functions/v1/gateway-dispatch',
    headers := jsonb_build_object('x-gateway-secret', secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
end $$;
revoke execute on function public.dispatch_gateway() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'mattrichhaya-dispatch';
  perform cron.schedule('mattrichhaya-dispatch', '* * * * *', 'select public.dispatch_gateway()');
end $$;
