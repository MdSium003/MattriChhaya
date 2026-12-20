-- Staff raise an alert from a mother's message that the danger-sign reader
-- flagged. Run after step3-alert-actions.sql. Safe to run again.

drop policy if exists "staff raise" on public.alerts;
create policy "staff raise" on public.alerts
  for insert to authenticated
  with check (public.is_clinic_staff() and status = 'open');
