-- Staff close the loop on an alert: called, referred or closed.
-- Run after setup.sql and step2-login.sql. Safe to run again.

alter table public.alerts add column if not exists handled_at timestamptz;
alter table public.alerts add column if not exists handled_by uuid references auth.users (id);

-- who changed it and when is stamped here, not sent by the browser
create or replace function public.stamp_alert_handler()
returns trigger
language plpgsql
as $$
begin
  if new.status is distinct from old.status then
    new.handled_at := now();
    new.handled_by := auth.uid();
  end if;
  return new;
end
$$;

drop trigger if exists stamp_alert_handler on public.alerts;
create trigger stamp_alert_handler
  before update on public.alerts
  for each row execute function public.stamp_alert_handler();

-- staff may change the status and nothing else
revoke update on public.alerts from anon, authenticated;
grant update (status) on public.alerts to authenticated;

drop policy if exists "staff update status" on public.alerts;
create policy "staff update status" on public.alerts
  for update to authenticated
  using (public.is_clinic_staff())
  with check (public.is_clinic_staff());
