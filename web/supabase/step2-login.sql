-- Run this once in Supabase: SQL Editor > New query > Run. It is safe to run again.

-- Clinic data is for signed-in clinic staff only.
--
-- A staff member is a Supabase Auth user whose app_metadata.role is
-- 'clinic_staff'. app_metadata can only be set with the secret key
-- (scripts/create-staff.mjs), never by the user, so signing up on your
-- own does not open the data.

create or replace function public.is_clinic_staff()
returns boolean
language sql
stable
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'clinic_staff', false)
$$;

drop policy if exists "demo rows are readable" on public.patients;
drop policy if exists "demo rows are readable" on public.bp_readings;
drop policy if exists "demo rows are readable" on public.checkins;
drop policy if exists "demo rows are readable" on public.alerts;
drop policy if exists "demo enrolment" on public.patients;
drop policy if exists "demo enrolment" on public.bp_readings;

drop policy if exists "staff read" on public.patients;
drop policy if exists "staff read" on public.bp_readings;
drop policy if exists "staff read" on public.checkins;
drop policy if exists "staff read" on public.alerts;
drop policy if exists "staff enrol" on public.patients;
drop policy if exists "staff enrol" on public.bp_readings;

create policy "staff read" on public.patients for select to authenticated using (public.is_clinic_staff());
create policy "staff read" on public.bp_readings for select to authenticated using (public.is_clinic_staff());
create policy "staff read" on public.checkins for select to authenticated using (public.is_clinic_staff());
create policy "staff read" on public.alerts for select to authenticated using (public.is_clinic_staff());

create policy "staff enrol" on public.patients for insert to authenticated with check (public.is_clinic_staff());
create policy "staff enrol" on public.bp_readings for insert to authenticated with check (public.is_clinic_staff());
