-- Step 8: from one showcase clinic to a platform.
--
--   * clinics: each clinic sees only its own mothers, staff and settings
--   * staff roles (admin, doctor, receptionist), invitations, and an audit log
--   * consent changes and erasure of a mother's data
--   * the gateway queue: weekly calls, family SMS, visit reminders and the
--     owner's weekly report, put on a schedule by pg_cron
--   * the dropout score, recalculated from each mother's own history
--
-- Run after step6 (and step7). Safe to run again.

-- ================================================================ clinics
create table if not exists public.clinics (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  clinic_name_bn text not null check (char_length(clinic_name_bn) between 1 and 120),
  clinic_name_en text not null check (char_length(clinic_name_en) between 1 and 120),
  clinic_phone text check (clinic_phone ~ '^01[3-9][0-9]{8}$'),
  doctor_name text check (char_length(doctor_name) <= 120),
  doctor_phone text check (doctor_phone ~ '^01[3-9][0-9]{8}$'),
  owner_phone text check (owner_phone ~ '^01[3-9][0-9]{8}$'),
  weekly_call_day smallint not null default 4 check (weekly_call_day between 0 and 6),
  weekly_call_hour smallint not null default 19 check (weekly_call_hour between 8 and 21),
  family_sms_days smallint not null default 14 check (family_sms_days between 7 and 60),
  reminder_hours smallint not null default 24 check (reminder_hours between 2 and 72),
  gateway_mode text not null default 'mock' check (gateway_mode in ('mock', 'live')),
  plan text not null default 'pilot' check (plan in ('pilot', 'per_pregnancy', 'monthly')),
  pilot_ends date,
  pilot_limit smallint not null default 50,
  price_per_pregnancy int not null default 250,
  monthly_fee int not null default 9999,
  monthly_included smallint not null default 50,
  success_fee int not null default 500
);

-- the first clinic keeps a fixed id, so scripts can find it
insert into public.clinics (id, clinic_name_bn, clinic_name_en, clinic_phone, doctor_name, doctor_phone,
  weekly_call_day, weekly_call_hour, gateway_mode, pilot_ends)
select '00000000-0000-4000-8000-000000000001', s.clinic_name_bn, s.clinic_name_en, s.clinic_phone, s.doctor_name,
  s.doctor_phone, s.weekly_call_day, greatest(8, least(21, s.weekly_call_hour)), s.gateway_mode, (now() + interval '90 days')::date
from public.clinic_settings s
where to_regclass('public.clinic_settings') is not null and s.id
on conflict (id) do nothing;
insert into public.clinics (id, clinic_name_bn, clinic_name_en, pilot_ends)
values ('00000000-0000-4000-8000-000000000001', 'ক্লিনিক', 'Clinic', (now() + interval '90 days')::date)
on conflict (id) do nothing;

-- ================================================================ who is asking
create or replace function public.my_clinic()
returns uuid language sql stable set search_path = '' as $$
  select nullif(auth.jwt() -> 'app_metadata' ->> 'clinic_id', '')::uuid
$$;

create or replace function public.staff_role()
returns text language sql stable set search_path = '' as $$
  select case when public.is_clinic_staff()
    then coalesce(nullif(auth.jwt() -> 'app_metadata' ->> 'staff_role', ''), 'doctor') end
$$;

create or replace function public.is_clinic_admin()
returns boolean language sql stable set search_path = '' as $$
  select coalesce(public.staff_role() = 'admin', false)
$$;

alter table public.patients add column if not exists clinic_id uuid references public.clinics (id) on delete cascade;
update public.patients set clinic_id = '00000000-0000-4000-8000-000000000001' where clinic_id is null;
alter table public.patients alter column clinic_id set not null;
alter table public.patients alter column clinic_id set default public.my_clinic();
create index if not exists patients_clinic on public.patients (clinic_id);

alter table public.facilities add column if not exists clinic_id uuid references public.clinics (id) on delete cascade;
update public.facilities set clinic_id = '00000000-0000-4000-8000-000000000001' where clinic_id is null;
alter table public.facilities alter column clinic_id set default public.my_clinic();

create or replace function public.in_my_clinic(p_patient text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.patients where id = p_patient and clinic_id = public.my_clinic())
$$;

-- ================================================================ staff
create table if not exists public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  clinic_id uuid not null references public.clinics (id) on delete cascade,
  email text not null,
  name text not null default '',
  title text not null default '',
  role text not null default 'doctor' check (role in ('admin', 'doctor', 'receptionist')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.staff_invites (
  email text primary key check (email = lower(email)),
  clinic_id uuid not null references public.clinics (id) on delete cascade,
  role text not null check (role in ('admin', 'doctor', 'receptionist')),
  name text not null default '',
  title text not null default '',
  invited_by uuid references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now()
);

-- what a staff member's sign-in carries: clinic, role and staff status
create or replace function public.grant_staff(p_user uuid, p_clinic uuid, p_role text)
returns void language sql security definer set search_path = '' as $$
  update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}') ||
    jsonb_build_object('role', case when p_role is null then 'inactive' else 'clinic_staff' end,
      'clinic_id', p_clinic, 'staff_role', p_role)
  where id = p_user
$$;
revoke execute on function public.grant_staff(uuid, uuid, text) from public, anon, authenticated;

-- an invited email that signs up becomes staff of that clinic
create or replace function public.accept_invite_before()
returns trigger language plpgsql security definer set search_path = '' as $$
declare i public.staff_invites;
begin
  select * into i from public.staff_invites where email = lower(new.email);
  if i.email is not null then
    new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}') ||
      jsonb_build_object('role', 'clinic_staff', 'clinic_id', i.clinic_id, 'staff_role', i.role);
  end if;
  return new;
end $$;
create or replace function public.accept_invite_after()
returns trigger language plpgsql security definer set search_path = '' as $$
declare i public.staff_invites;
begin
  select * into i from public.staff_invites where email = lower(new.email);
  if i.email is not null then
    insert into public.staff (user_id, clinic_id, email, name, title, role)
      values (new.id, i.clinic_id, lower(new.email), i.name, i.title, i.role)
      on conflict (user_id) do update set clinic_id = excluded.clinic_id, role = excluded.role, active = true;
    delete from public.staff_invites where email = i.email;
  end if;
  return new;
end $$;
drop trigger if exists accept_invite_before on auth.users;
create trigger accept_invite_before before insert on auth.users for each row execute function public.accept_invite_before();
drop trigger if exists accept_invite_after on auth.users;
create trigger accept_invite_after after insert on auth.users for each row execute function public.accept_invite_after();

create or replace function public.invite_staff(p_email text, p_role text, p_name text, p_title text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  e text := lower(trim(p_email));
  u uuid;
begin
  if not public.is_clinic_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or p_role not in ('admin', 'doctor', 'receptionist') then
    raise exception 'Invalid invitation' using errcode = '22023';
  end if;
  select id into u from auth.users where lower(email) = e;
  if u is not null then
    -- already has an account: join the clinic now
    perform public.grant_staff(u, public.my_clinic(), p_role);
    insert into public.staff (user_id, clinic_id, email, name, title, role)
      values (u, public.my_clinic(), e, coalesce(p_name, ''), coalesce(p_title, ''), p_role)
      on conflict (user_id) do update set clinic_id = excluded.clinic_id, role = excluded.role, active = true,
        name = excluded.name, title = excluded.title;
    return 'added';
  end if;
  insert into public.staff_invites (email, clinic_id, role, name, title)
    values (e, public.my_clinic(), p_role, coalesce(p_name, ''), coalesce(p_title, ''))
    on conflict (email) do update set clinic_id = excluded.clinic_id, role = excluded.role, name = excluded.name, title = excluded.title;
  return 'invited';
end $$;

create or replace function public.set_staff_role(p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_clinic_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if p_user = auth.uid() then raise exception 'You cannot change your own access' using errcode = '22023'; end if;
  if p_role is not null and p_role not in ('admin', 'doctor', 'receptionist') then raise exception 'Invalid role' using errcode = '22023'; end if;
  if not exists (select 1 from public.staff where user_id = p_user and clinic_id = public.my_clinic()) then
    raise exception 'Not in this clinic' using errcode = '42501';
  end if;
  update public.staff set role = coalesce(p_role, role), active = p_role is not null where user_id = p_user;
  perform public.grant_staff(p_user, public.my_clinic(), p_role);
end $$;

create or replace function public.cancel_invite(p_email text)
returns void language sql security definer set search_path = '' as $$
  delete from public.staff_invites where email = lower(p_email) and clinic_id = public.my_clinic() and public.is_clinic_admin()
$$;

-- everyone who could already sign in becomes an admin of the first clinic
do $$
declare u record;
begin
  for u in select id, email, raw_user_meta_data from auth.users where raw_app_meta_data ->> 'role' = 'clinic_staff' loop
    perform public.grant_staff(u.id, coalesce(nullif((select raw_app_meta_data ->> 'clinic_id' from auth.users where id = u.id), '')::uuid,
      '00000000-0000-4000-8000-000000000001'), coalesce((select raw_app_meta_data ->> 'staff_role' from auth.users where id = u.id), 'admin'));
    insert into public.staff (user_id, clinic_id, email, name, title, role)
      values (u.id, '00000000-0000-4000-8000-000000000001', lower(u.email), coalesce(u.raw_user_meta_data ->> 'full_name', ''),
        coalesce(u.raw_user_meta_data ->> 'title', ''), 'admin')
      on conflict (user_id) do nothing;
  end loop;
end $$;

-- ================================================================ gateway queue
alter table public.outbox add column if not exists clinic_id uuid references public.clinics (id) on delete cascade;
alter table public.outbox add column if not exists alert_id bigint references public.alerts (id) on delete cascade;
alter table public.outbox add column if not exists scheduled_for timestamptz not null default now();
alter table public.outbox add column if not exists dedupe_key text unique;
alter table public.outbox add column if not exists attempts smallint not null default 0;
alter table public.outbox add column if not exists sent_at timestamptz;
alter table public.outbox add column if not exists delivered_at timestamptz;
alter table public.outbox add column if not exists error text check (char_length(error) <= 500);
update public.outbox o set clinic_id = coalesce((select clinic_id from public.patients p where p.id = o.patient_id), '00000000-0000-4000-8000-000000000001')
  where clinic_id is null;
alter table public.outbox alter column clinic_id set default public.my_clinic();
alter table public.outbox drop constraint if exists outbox_purpose_check;
alter table public.outbox add constraint outbox_purpose_check check (purpose in
  ('login_code', 'doctor_alert', 'family_alert', 'weekly_call', 'callback', 'reply', 'family_tips', 'visit_reminder', 'owner_report'));
create index if not exists outbox_queue on public.outbox (status, scheduled_for) where status = 'queued';

-- when the doctor's phone received the red alert
alter table public.alerts add column if not exists notified_at timestamptz;

-- ================================================================ row level security, clinic by clinic
alter table public.clinics enable row level security;
alter table public.staff enable row level security;
alter table public.staff_invites enable row level security;

drop policy if exists "own clinic" on public.clinics;
create policy "own clinic" on public.clinics for select to authenticated using (public.is_clinic_staff() and id = public.my_clinic());
drop policy if exists "admin edits" on public.clinics;
create policy "admin edits" on public.clinics for update to authenticated
  using (public.is_clinic_admin() and id = public.my_clinic()) with check (public.is_clinic_admin() and id = public.my_clinic());
revoke update on public.clinics from anon, authenticated;
grant update (clinic_name_bn, clinic_name_en, clinic_phone, doctor_name, doctor_phone, owner_phone, weekly_call_day,
  weekly_call_hour, family_sms_days, reminder_hours, gateway_mode) on public.clinics to authenticated;

drop policy if exists "own clinic" on public.staff;
create policy "own clinic" on public.staff for select to authenticated using (public.is_clinic_staff() and clinic_id = public.my_clinic());
drop policy if exists "admin reads" on public.staff_invites;
create policy "admin reads" on public.staff_invites for select to authenticated using (public.is_clinic_admin() and clinic_id = public.my_clinic());

-- patients: the clinic's own
drop policy if exists "staff read" on public.patients;
create policy "staff read" on public.patients for select to authenticated using (public.is_clinic_staff() and clinic_id = public.my_clinic());
drop policy if exists "staff enrol" on public.patients;
create policy "staff enrol" on public.patients for insert to authenticated with check (public.is_clinic_staff() and clinic_id = public.my_clinic());
drop policy if exists "staff follow up" on public.patients;
create policy "staff follow up" on public.patients for update to authenticated
  using (public.is_clinic_staff() and clinic_id = public.my_clinic()) with check (public.is_clinic_staff() and clinic_id = public.my_clinic());
grant update (consent_calls, consent_family_sms) on public.patients to authenticated;

-- everything that hangs off a mother follows her clinic
do $$
declare t text;
begin
  foreach t in array array['bp_readings', 'checkins', 'alerts', 'messages', 'care_decisions', 'outcomes'] loop
    execute format('drop policy if exists "staff read" on public.%I', t);
    execute format('create policy "staff read" on public.%I for select to authenticated using (public.is_clinic_staff() and public.in_my_clinic(patient_id))', t);
  end loop;
end $$;
drop policy if exists "staff enrol" on public.bp_readings;
create policy "staff enrol" on public.bp_readings for insert to authenticated with check (public.is_clinic_staff() and public.in_my_clinic(patient_id));
drop policy if exists "staff log contact" on public.checkins;
create policy "staff log contact" on public.checkins for insert to authenticated with check (public.is_clinic_staff() and public.in_my_clinic(patient_id));
drop policy if exists "staff raise" on public.alerts;
create policy "staff raise" on public.alerts for insert to authenticated with check (public.is_clinic_staff() and status = 'open' and public.in_my_clinic(patient_id));
drop policy if exists "staff update status" on public.alerts;
create policy "staff update status" on public.alerts for update to authenticated
  using (public.is_clinic_staff() and public.in_my_clinic(patient_id)) with check (public.is_clinic_staff() and public.in_my_clinic(patient_id));
drop policy if exists "staff reply" on public.messages;
create policy "staff reply" on public.messages for insert to authenticated with check (public.is_clinic_staff() and sender = 'clinic' and public.in_my_clinic(patient_id));
drop policy if exists "staff mark read" on public.messages;
create policy "staff mark read" on public.messages for update to authenticated
  using (public.is_clinic_staff() and public.in_my_clinic(patient_id)) with check (public.is_clinic_staff() and public.in_my_clinic(patient_id));
-- the doctor decides on aspirin and records births; the front desk does not
drop policy if exists "staff decide" on public.care_decisions;
create policy "staff decide" on public.care_decisions for insert to authenticated
  with check (public.staff_role() in ('admin', 'doctor') and public.in_my_clinic(patient_id));
drop policy if exists "staff record" on public.outcomes;
create policy "staff record" on public.outcomes for insert to authenticated with check (public.staff_role() in ('admin', 'doctor') and public.in_my_clinic(patient_id));
drop policy if exists "staff correct" on public.outcomes;
create policy "staff correct" on public.outcomes for update to authenticated
  using (public.staff_role() in ('admin', 'doctor') and public.in_my_clinic(patient_id)) with check (public.staff_role() in ('admin', 'doctor') and public.in_my_clinic(patient_id));

drop policy if exists "staff read" on public.facilities;
create policy "staff read" on public.facilities for select to authenticated using (public.is_clinic_staff() and clinic_id = public.my_clinic());
drop policy if exists "admin edits" on public.facilities;
create policy "admin edits" on public.facilities for all to authenticated
  using (public.is_clinic_admin() and clinic_id = public.my_clinic()) with check (public.is_clinic_admin() and clinic_id = public.my_clinic());

drop policy if exists "staff read" on public.outbox;
create policy "staff read" on public.outbox for select to authenticated using (public.is_clinic_staff() and clinic_id = public.my_clinic());
drop policy if exists "staff queue" on public.outbox;
create policy "staff queue" on public.outbox for insert to authenticated
  with check (public.is_clinic_staff() and clinic_id = public.my_clinic() and purpose in ('weekly_call', 'callback', 'reply', 'family_tips'));
-- the browser's test gateway reports what happened to the calls it placed
drop policy if exists "test gateway reports" on public.outbox;
create policy "test gateway reports" on public.outbox for update to authenticated
  using (public.is_clinic_staff() and clinic_id = public.my_clinic() and provider = 'mock')
  with check (public.is_clinic_staff() and clinic_id = public.my_clinic() and provider = 'mock');
revoke update on public.outbox from anon, authenticated;
grant update (status, sent_at, delivered_at) on public.outbox to authenticated;

-- the old single-clinic settings table gives way to clinics
drop policy if exists "staff read" on public.clinic_settings;

-- ================================================================ audit log
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid default auth.uid(),
  actor_email text,
  clinic_id uuid,
  patient_id text,
  table_name text not null,
  row_id text,
  action text not null,
  changes jsonb
);
create index if not exists audit_clinic on public.audit_log (clinic_id, at desc);
alter table public.audit_log enable row level security;
drop policy if exists "admin reads" on public.audit_log;
create policy "admin reads" on public.audit_log for select to authenticated using (public.is_clinic_admin() and clinic_id = public.my_clinic());

create or replace function public.audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) - 'audio' end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) - 'audio' end;
  r jsonb := coalesce(n, o);
  pid text := case when tg_table_name = 'patients' then r ->> 'id' else r ->> 'patient_id' end;
  diff jsonb;
begin
  -- people's actions only: scheduled work and scripts are not edits
  if auth.uid() is null then return null; end if;
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, jsonb_build_array(o -> k, n -> k)) into diff
      from jsonb_object_keys(n) k where o -> k is distinct from n -> k;
    if diff is null then return null; end if;
  end if;
  insert into public.audit_log (actor, actor_email, clinic_id, patient_id, table_name, row_id, action, changes)
  values (auth.uid(), auth.jwt() ->> 'email',
    coalesce((r ->> 'clinic_id')::uuid, (select clinic_id from public.patients where id = pid),
      case when tg_table_name = 'clinics' then (r ->> 'id')::uuid end),
    pid, tg_table_name, coalesce(r ->> 'id', r ->> 'user_id', r ->> 'patient_id'), lower(tg_op),
    case tg_op when 'UPDATE' then diff when 'INSERT' then n else null end);
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['patients', 'bp_readings', 'alerts', 'care_decisions', 'outcomes', 'messages', 'clinics', 'staff', 'facilities'] loop
    execute format('drop trigger if exists audit on public.%I', t);
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function public.audit()', t);
  end loop;
end $$;

-- ================================================================ consent and erasure (PDPO 2025)
create or replace function public.erase_patient(p_patient text, p_confirm text)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.patients;
begin
  if not public.is_clinic_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  select * into p from public.patients where id = p_patient and clinic_id = public.my_clinic();
  if p.id is null then raise exception 'Not in this clinic' using errcode = '42501'; end if;
  if trim(p_confirm) not in (p.name_bn, p.name_en) then raise exception 'Name does not match' using errcode = '22023'; end if;
  delete from public.mother_sessions where patient_id = p.id;
  delete from public.mother_codes where patient_id = p.id;
  delete from public.patients where id = p.id;
  -- the log keeps that an erasure happened, and by whom, but nothing about her
  update public.audit_log set changes = null, patient_id = null where patient_id = p.id;
  insert into public.audit_log (actor, actor_email, clinic_id, table_name, action)
    values (auth.uid(), auth.jwt() ->> 'email', p.clinic_id, 'patients', 'erase');
end $$;

-- ================================================================ the dropout model
create table if not exists public.dropout_model (
  id boolean primary key default true check (id),
  weights jsonb not null,
  trained_at timestamptz,
  examples int,
  auc numeric(4, 3),
  note text
);
-- starting weights, until the clinic's own history is fitted (scripts/fit-dropout.mjs)
insert into public.dropout_model (weights, note) values (
  '{"bias": -2.4, "missed_calls": 0.55, "days_quiet": 0.045, "young_first": 0.5, "no_family_phone": 0.4, "missed_visit": 0.9, "lives_far": 0.3}',
  'Starting weights, set by hand'
) on conflict (id) do nothing;
alter table public.dropout_model enable row level security;
drop policy if exists "staff read" on public.dropout_model;
create policy "staff read" on public.dropout_model for select to authenticated using (public.is_clinic_staff());

-- the features of one mother today, the same ones the fitting script uses
create or replace function public.dropout_features(p public.patients, p_at timestamptz default now())
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'missed_calls', (select count(*) from public.checkins k where k.patient_id = p.id and k.path = 1
      and k.outcome = 'no_answer' and k.at between p_at - interval '28 days' and p_at),
    'days_quiet', least(60, extract(epoch from p_at - coalesce(
      (select max(k.at) from public.checkins k where k.patient_id = p.id and k.outcome <> 'no_answer' and k.at <= p_at), p.enrolled_at)) / 86400),
    'young_first', (p.age < 20 and p.gravida = 1)::int,
    'no_family_phone', (p.family_phone is null)::int,
    'missed_visit', (p.next_visit_at is not null and p.next_visit_at < p_at - interval '3 days'
      and not exists (select 1 from public.bp_readings b where b.patient_id = p.id and b.source = 'clinic' and b.taken_at >= p.next_visit_at))::int,
    'lives_far', ('lives_far' = any (p.dropout_reasons))::int
  )
$$;

create or replace function public.recompute_dropout(p_clinic uuid default null)
returns int language plpgsql security definer set search_path = '' as $$
declare
  w jsonb := (select weights from public.dropout_model where id);
  p public.patients;
  f jsonb;
  z numeric;
  reasons text[];
  n int := 0;
begin
  if p_clinic is not null and auth.uid() is not null and p_clinic <> public.my_clinic() then
    raise exception 'Not your clinic' using errcode = '42501';
  end if;
  for p in select pt.* from public.patients pt where (p_clinic is null or pt.clinic_id = p_clinic)
      and (now() - pt.lmp::timestamptz) < interval '41 weeks'
      and not exists (select 1 from public.outcomes o where o.patient_id = pt.id) loop
    f := public.dropout_features(p);
    z := (w ->> 'bias')::numeric;
    select z + coalesce(sum((w ->> k)::numeric * (f ->> k)::numeric), 0) into z from jsonb_object_keys(f) k where w ? k;
    reasons := array_remove(array[
      case when (f ->> 'missed_calls')::int >= 2 then 'missed_calls' end,
      case when (f ->> 'days_quiet')::numeric > 21 then 'no_contact' end,
      case when (f ->> 'young_first')::int = 1 then 'young_first' end,
      case when (f ->> 'no_family_phone')::int = 1 then 'no_family_phone' end,
      case when (f ->> 'missed_visit')::int = 1 then 'missed_visit' end,
      case when (f ->> 'lives_far')::int = 1 then 'lives_far' end], null);
    update public.patients set dropout_risk = round(1 / (1 + exp(-z)), 3), dropout_reasons = reasons where id = p.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- ================================================================ the doctor's alert, with its delivery time
create or replace function public.notify_on_alert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  c public.clinics;
  p public.patients;
  mock boolean;
  label text := case new.rule
    when 'severe_bp' then 'রক্তচাপ ১৬০/১১০ বা বেশি'
    when 'fits' then 'খিঁচুনি'
    when 'bleeding' then 'রক্তপাত'
    when 'preeclampsia_signs' then 'প্রি-এক্লাম্পসিয়ার লক্ষণ'
    when 'preterm_rupture' then '৩৭ সপ্তাহের আগে পানি ভাঙা'
    when 'raised_bp' then 'রক্তচাপ ১৪০/৯০ বা বেশি'
    else new.rule end;
begin
  if new.level <> 'red' then return new; end if;
  select * into p from public.patients where id = new.patient_id;
  select * into c from public.clinics where id = p.clinic_id;
  mock := c.gateway_mode = 'mock';
  if c.doctor_phone is not null then
    insert into public.outbox (clinic_id, alert_id, channel, purpose, to_phone, patient_id, body, status, sent_at, delivered_at)
    values (c.id, new.id, 'sms', 'doctor_alert', c.doctor_phone, p.id,
      'মাতৃছায়া লাল সতর্কতা: ' || p.name_bn || ' (' || p.phone || ') · ' || label,
      case when mock then 'simulated' else 'queued' end, case when mock then now() end, case when mock then now() end);
    -- a test gateway delivers at once; a real one reports back through the webhook
    if mock then update public.alerts set notified_at = coalesce(notified_at, now()) where id = new.id; end if;
  end if;
  if p.consent_family_sms and p.family_phone is not null then
    insert into public.outbox (clinic_id, alert_id, channel, purpose, to_phone, patient_id, body, status, sent_at, delivered_at)
    values (c.id, new.id, 'sms', 'family_alert', p.family_phone, p.id,
      p.name_bn || '-এর বিপদ সংকেত পাওয়া গেছে। ক্লিনিক যোগাযোগ করছে। দেরি না করে তাঁকে নিয়ে ক্লিনিক বা হাসপাতালে যান।',
      case when mock then 'simulated' else 'queued' end, case when mock then now() end, case when mock then now() end);
  end if;
  return new;
end $$;

-- ================================================================ the mother's side, per clinic
create or replace function public.request_login_code(p_phone text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v text := public.bd_phone(p_phone);
  p public.patients;
  code text;
  mock boolean;
begin
  if v !~ '^01[3-9][0-9]{8}$' then
    raise exception 'Invalid phone' using errcode = '22023';
  end if;
  select * into p from public.patients where public.bd_phone(phone) = v order by enrolled_at desc limit 1;
  if p.id is null then return jsonb_build_object('sent', true); end if;
  if exists (select 1 from public.mother_codes where phone = v and expires_at > now() + interval '9 minutes 30 seconds') then
    return jsonb_build_object('sent', true, 'wait', 30);
  end if;
  code := lpad((abs(hashtextextended(gen_random_uuid()::text, 0)) % 1000000)::text, 6, '0');
  insert into public.mother_codes (phone, patient_id, code_hash, expires_at, attempts)
    values (v, p.id, public.sha(code), now() + interval '10 minutes', 0)
    on conflict (phone) do update set patient_id = excluded.patient_id, code_hash = excluded.code_hash,
      expires_at = excluded.expires_at, attempts = 0;
  select gateway_mode = 'mock' into mock from public.clinics where id = p.clinic_id;
  -- a real gateway needs the code itself; it is cleared once the SMS has gone
  insert into public.outbox (clinic_id, channel, purpose, to_phone, patient_id, body, status)
    values (p.clinic_id, 'sms', 'login_code', v, p.id,
      case when mock then 'মাতৃছায়া প্রবেশ কোড: ••••••' else 'মাতৃছায়া প্রবেশ কোড: ' || code || '। কাউকে বলবেন না।' end,
      case when mock then 'simulated' else 'queued' end);
  return jsonb_build_object('sent', true, 'demo_code', case when mock then code end);
end $$;

create or replace function public.mother_home(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare pid text := public.mother_of(p_token);
begin
  return jsonb_build_object(
    'patient', (select jsonb_build_object('id', id, 'name_bn', name_bn, 'name_en', name_en, 'lmp', lmp,
        'next_visit_at', next_visit_at, 'phone', phone) from public.patients where id = pid),
    'bp', coalesce((select jsonb_agg(jsonb_build_object('taken_at', taken_at, 'systolic', systolic,
        'diastolic', diastolic, 'source', source) order by taken_at) from public.bp_readings where patient_id = pid), '[]'),
    'clinic', (select jsonb_build_object('name_bn', c.clinic_name_bn, 'name_en', c.clinic_name_en, 'phone', c.clinic_phone,
        'doctor', c.doctor_name, 'call_day', c.weekly_call_day, 'call_hour', c.weekly_call_hour)
      from public.clinics c join public.patients p on p.clinic_id = c.id where p.id = pid)
  );
end $$;

-- ================================================================ the schedule
-- What is due, put in the outbox. Each item has a key, so running this
-- again (or every quarter hour) never sends the same thing twice.
create or replace function public.queue_contacts(p_clinic uuid default null, p_force boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.clinics;
  local timestamp := now() at time zone 'Asia/Dhaka';
  week text := to_char(local, 'IYYY-IW');
  calls int := 0; tips int := 0; reminders int := 0; reports int := 0;
  n int;
begin
  if auth.uid() is not null and (not public.is_clinic_staff() or p_clinic is distinct from public.my_clinic()) then
    raise exception 'Not your clinic' using errcode = '42501';
  end if;
  for c in select * from public.clinics where p_clinic is null or id = p_clinic loop
    -- the weekly call, on the clinic's day and from its hour (or now, when staff start it)
    if p_force or (extract(dow from local) = c.weekly_call_day and extract(hour from local) >= c.weekly_call_hour) then
      insert into public.outbox (clinic_id, channel, purpose, to_phone, patient_id, body, status, provider, dedupe_key)
      select c.id, 'voice', 'weekly_call', p.phone, p.id,
        'সাপ্তাহিক কল · সপ্তাহ ' || floor(extract(epoch from now() - p.lmp::timestamptz) / 604800)::int || ': ১২টি বিপদ সংকেতের প্রশ্ন, উত্তর কি-প্যাডে',
        'queued', case when c.gateway_mode = 'mock' then 'mock' else 'provider' end, 'call:' || p.id || ':' || week
      from public.patients p
      where p.clinic_id = c.id and p.consent_calls and now() - p.lmp::timestamptz < interval '41 weeks'
        and not exists (select 1 from public.outcomes o where o.patient_id = p.id)
      on conflict (dedupe_key) do nothing;
      get diagnostics n = row_count; calls := calls + n;
    end if;
    -- the family's danger-sign SMS, every so many days
    insert into public.outbox (clinic_id, channel, purpose, to_phone, patient_id, body, status, provider, dedupe_key)
    select c.id, 'sms', 'family_tips', p.family_phone, p.id,
      p.name_bn || '-এর বিপদ সংকেত: রক্তপাত, খিঁচুনি, খুব মাথাব্যথা বা চোখে ঝাপসা, পানি ভাঙা, বাচ্চা কম নড়া। দেখলে দেরি না করে ' ||
        coalesce(c.clinic_phone, 'ক্লিনিকে') || ' নম্বরে মিসড কল দিন, আমরা ফোন করব।',
      'queued', case when c.gateway_mode = 'mock' then 'mock' else 'provider' end,
      'family:' || p.id || ':' || floor(extract(epoch from now()) / (c.family_sms_days * 86400))::bigint
    from public.patients p
    where p.clinic_id = c.id and p.consent_family_sms and p.family_phone is not null
      and now() - p.lmp::timestamptz < interval '41 weeks'
      and not exists (select 1 from public.outcomes o where o.patient_id = p.id)
    on conflict (dedupe_key) do nothing;
    get diagnostics n = row_count; tips := tips + n;
    -- a reminder the day before her visit
    insert into public.outbox (clinic_id, channel, purpose, to_phone, patient_id, body, status, provider, dedupe_key)
    select c.id, 'sms', 'visit_reminder', p.phone, p.id,
      c.clinic_name_bn || ': আপনার চেকআপ ' || to_char(p.next_visit_at at time zone 'Asia/Dhaka', 'DD/MM, HH24:MI') ||
        '। আসতে না পারলে মিসড কল দিন।',
      'queued', case when c.gateway_mode = 'mock' then 'mock' else 'provider' end, 'visit:' || p.id || ':' || p.next_visit_at
    from public.patients p
    where p.clinic_id = c.id and p.consent_calls and p.next_visit_at between now() and now() + make_interval(hours => c.reminder_hours)
    on conflict (dedupe_key) do nothing;
    get diagnostics n = row_count; reminders := reminders + n;
    -- the owner's report, Sunday morning
    if c.owner_phone is not null and extract(dow from local) = 0 and extract(hour from local) >= 9 then
      insert into public.outbox (clinic_id, channel, purpose, to_phone, body, status, provider, dedupe_key)
      values (c.id, 'sms', 'owner_report', c.owner_phone, public.owner_summary(c.id), 'queued',
        case when c.gateway_mode = 'mock' then 'mock' else 'provider' end, 'owner:' || c.id || ':' || week)
      on conflict (dedupe_key) do nothing;
      get diagnostics n = row_count; reports := reports + n;
    end if;
  end loop;
  return jsonb_build_object('calls', calls, 'family', tips, 'reminders', reminders, 'reports', reports);
end $$;

-- the week in one SMS, for the clinic owner
create or replace function public.owner_summary(p_clinic uuid)
returns text language sql stable security definer set search_path = '' as $$
  select 'মাতৃছায়া সাপ্তাহিক: ' ||
    (select count(*) from public.patients p where p.clinic_id = p_clinic and now() - p.lmp::timestamptz < interval '41 weeks'
      and not exists (select 1 from public.outcomes o where o.patient_id = p.id)) || ' জন মা ফলো-আপে; ' ||
    (select count(*) from public.patients p where p.clinic_id = p_clinic and p.enrolled_at > now() - interval '7 days') || ' জন নতুন; ' ||
    (select count(*) from public.alerts a join public.patients p on p.id = a.patient_id
      where p.clinic_id = p_clinic and a.level = 'red' and a.created_at > now() - interval '7 days') || 'টি লাল সতর্কতা; ' ||
    (select count(*) from public.outcomes o join public.patients p on p.id = o.patient_id
      where p.clinic_id = p_clinic and o.place = 'this_clinic' and o.delivered_on > current_date - 7) || 'টি প্রসব এই ক্লিনিকে।'
$$;

-- The test gateway, server side: it sends nothing, marks messages as
-- simulated and reports whether each call was answered (with no symptoms;
-- the clinic screen's test gateway also plays the keypad answers).
create or replace function public.process_mock_queue()
returns int language plpgsql security definer set search_path = '' as $$
declare
  o public.outbox;
  p public.patients;
  answered boolean;
  n int := 0;
begin
  for o in select x.* from public.outbox x join public.clinics c on c.id = x.clinic_id
      where x.status = 'queued' and x.provider = 'mock' and c.gateway_mode = 'mock' and x.scheduled_for <= now()
      order by x.scheduled_for limit 500 for update of x skip locked loop
    if o.channel = 'voice' and o.patient_id is not null then
      select * into p from public.patients where id = o.patient_id;
      answered := random() > least(0.85, p.dropout_risk);
      insert into public.checkins (patient_id, at, path, outcome, symptoms)
        values (p.id, now(), case when o.purpose = 'callback' then 2 else 1 end,
          case when not answered then 'no_answer' when o.purpose = 'callback' then 'callback' else 'answered' end, '{}');
      if answered then update public.patients set last_contact_at = now() where id = p.id; end if;
    end if;
    update public.outbox set status = 'simulated', sent_at = now(), delivered_at = now() where id = o.id;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.cron_tick()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  r := public.queue_contacts(null, false);
  r := r || jsonb_build_object('simulated', public.process_mock_queue());
  -- the dropout score, once a night
  if extract(hour from now() at time zone 'Asia/Dhaka') = 2 and extract(minute from now()) < 15 then
    r := r || jsonb_build_object('rescored', public.recompute_dropout(null));
  end if;
  return r;
end $$;

revoke execute on function public.cron_tick() from public, anon, authenticated;
revoke execute on function public.process_mock_queue() from public, anon, authenticated;
revoke execute on function public.owner_summary(uuid) from public, anon;
revoke execute on function public.dropout_features(public.patients, timestamptz) from public, anon;
revoke execute on function public.queue_contacts(uuid, boolean) from public, anon;
revoke execute on function public.recompute_dropout(uuid) from public, anon;
revoke execute on function public.invite_staff(text, text, text, text) from public, anon;
revoke execute on function public.set_staff_role(uuid, text) from public, anon;
revoke execute on function public.cancel_invite(text) from public, anon;
revoke execute on function public.erase_patient(text, text) from public, anon;
grant execute on function public.queue_contacts(uuid, boolean) to authenticated;
grant execute on function public.recompute_dropout(uuid) to authenticated;
grant execute on function public.owner_summary(uuid) to authenticated;
grant execute on function public.invite_staff(text, text, text, text) to authenticated;
grant execute on function public.set_staff_role(uuid, text) to authenticated;
grant execute on function public.cancel_invite(text) to authenticated;
grant execute on function public.erase_patient(text, text) to authenticated;

-- every quarter hour, if pg_cron is available (Database > Extensions in Supabase)
do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'mattrichhaya-tick';
  perform cron.schedule('mattrichhaya-tick', '*/15 * * * *', 'select public.cron_tick()');
exception when others then
  raise notice 'pg_cron is not enabled; enable it under Database > Extensions and run this file again (%).', sqlerrm;
end $$;

-- ================================================================ usage, for billing
create or replace view public.clinic_usage with (security_invoker = true) as
select p.clinic_id, date_trunc('month', p.enrolled_at at time zone 'Asia/Dhaka')::date as month,
  count(*) as enrolled,
  count(o.patient_id) filter (where o.place = 'this_clinic') as delivered_here
from public.patients p left join public.outcomes o on o.patient_id = p.id
group by 1, 2;
grant select on public.clinic_usage to authenticated;

do $$
declare t text;
begin
  foreach t in array array['staff', 'clinics'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object or undefined_object then null;
    end;
  end loop;
end $$;
