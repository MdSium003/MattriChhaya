-- Step 11: the platform owner's console (/admin).
--
--   * platform owners: the people who approve clinics, kept in their own table
--   * pilot applications get a decision: approved (a clinic is created in Test
--     mode and its first admin invited) or rejected, with the reason sent to
--     the applicant by SMS
--   * per-clinic overview: ongoing mothers, plan, this month's bill, payments
--   * the owner's own SMS (to applicants) goes through the same outbox, and
--     only when the platform gateway is switched to Live
--
-- Run after step10. Safe to run again. Then make yourself an owner (use the
-- email you sign in with):
--
--   insert into public.platform_owners (user_id, email)
--   select id, lower(email) from auth.users where lower(email) = lower('<your sign-in email>')
--   on conflict (user_id) do nothing;

-- ================================================================ who owns the platform
create table if not exists public.platform_owners (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  added_at timestamptz not null default now()
);
alter table public.platform_owners enable row level security;

create or replace function public.is_platform_owner()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_owners where user_id = auth.uid())
$$;
revoke execute on function public.is_platform_owner() from public, anon;
grant execute on function public.is_platform_owner() to authenticated;

-- one row: the owner's own gateway, and the address put in SMS links
create table if not exists public.platform (
  id boolean primary key default true check (id),
  gateway_mode text not null default 'mock' check (gateway_mode in ('mock', 'live')),
  site_url text not null default 'https://mattri-chhaya.vercel.app' check (site_url ~ '^https://[^/\s]+$')
);
insert into public.platform default values on conflict (id) do nothing;
alter table public.platform enable row level security;

-- ================================================================ applications get a decision
alter table public.pilot_requests add column if not exists status text not null default 'pending';
alter table public.pilot_requests drop constraint if exists pilot_requests_status_check;
alter table public.pilot_requests add constraint pilot_requests_status_check check (status in ('pending', 'approved', 'rejected'));
alter table public.pilot_requests add column if not exists decided_at timestamptz;
alter table public.pilot_requests add column if not exists decided_by uuid references auth.users (id) on delete set null;
alter table public.pilot_requests add column if not exists reason text check (char_length(reason) <= 300);
alter table public.pilot_requests add column if not exists clinic_id uuid references public.clinics (id) on delete set null;
alter table public.pilot_requests add column if not exists admin_email text check (char_length(admin_email) <= 200);

-- visitors still only apply; they cannot approve themselves
drop policy if exists "anyone can apply" on public.pilot_requests;
create policy "anyone can apply" on public.pilot_requests for insert to anon, authenticated
  with check (status = 'pending' and decided_at is null and decided_by is null and reason is null
    and clinic_id is null and admin_email is null);

-- ================================================================ what clinics have paid
create table if not exists public.clinic_payments (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references public.clinics (id) on delete cascade,
  paid_on date not null default (now() at time zone 'Asia/Dhaka')::date,
  amount int not null check (amount between 1 and 10000000),
  note text not null default '' check (char_length(note) <= 200),
  recorded_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists clinic_payments_clinic on public.clinic_payments (clinic_id, paid_on desc);
alter table public.clinic_payments enable row level security;
drop policy if exists "admin reads" on public.clinic_payments;
create policy "admin reads" on public.clinic_payments for select to authenticated
  using (public.is_clinic_admin() and clinic_id = public.my_clinic());

-- ================================================================ the owner's SMS
alter table public.outbox add column if not exists pilot_request_id uuid references public.pilot_requests (id) on delete set null;
alter table public.outbox drop constraint if exists outbox_purpose_check;
alter table public.outbox add constraint outbox_purpose_check check (purpose in
  ('login_code', 'doctor_alert', 'family_alert', 'weekly_call', 'callback', 'reply', 'family_tips', 'visit_reminder',
   'owner_report', 'applicant'));

create or replace function public.queue_applicant_sms(p_request uuid, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.pilot_requests;
  mock boolean := coalesce((select gateway_mode from public.platform) <> 'live', true);
begin
  select * into r from public.pilot_requests where id = p_request;
  insert into public.outbox (clinic_id, channel, purpose, to_phone, pilot_request_id, body, status, provider, sent_at, delivered_at)
  values (null, 'sms', 'applicant', public.bd_phone(r.phone), r.id, left(p_body, 1000),
    case when mock then 'simulated' else 'queued' end, case when mock then 'mock' else 'provider' end,
    case when mock then now() end, case when mock then now() end);
end $$;
revoke execute on function public.queue_applicant_sms(uuid, text) from public, anon, authenticated;

-- the dispatcher also takes the owner's rows (no clinic) when the platform is live
create or replace function public.claim_gateway_outbox(p_limit integer)
returns setof public.outbox
language sql security invoker set search_path = '' as $$
  update public.outbox o
  set scheduled_for = now() + interval '5 minutes', attempts = o.attempts + 1
  where o.id in (
    select q.id from public.outbox q left join public.clinics c on c.id = q.clinic_id
    where q.status = 'queued' and q.provider = 'provider'
      and (c.gateway_mode = 'live'
        or (q.clinic_id is null and (select p.gateway_mode from public.platform p) = 'live'))
      and q.scheduled_for <= now() and q.attempts < 3
    order by q.scheduled_for, q.id
    limit greatest(1, least(p_limit, 10)) for update of q skip locked
  )
  returning o.*;
$$;
revoke execute on function public.claim_gateway_outbox(integer) from public, anon, authenticated;
grant execute on function public.claim_gateway_outbox(integer) to service_role;

-- ================================================================ the owner's view
create or replace function public.owner_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_owner() then raise exception 'Owners only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'platform', (select to_jsonb(p) - 'id' from public.platform p),
    'applications', coalesce((
      select jsonb_agg(to_jsonb(r) || jsonb_build_object('sms', (
          select jsonb_build_object('status', o.status, 'at', o.created_at, 'error', o.error)
          from public.outbox o where o.pilot_request_id = r.id order by o.id desc limit 1))
        order by r.created_at desc)
      from public.pilot_requests r), '[]'),
    'clinics', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', c.id, 'created_at', c.created_at, 'clinic_name_bn', c.clinic_name_bn, 'clinic_name_en', c.clinic_name_en,
          'owner_phone', c.owner_phone, 'doctor_phone', c.doctor_phone, 'gateway_mode', c.gateway_mode,
          'plan', c.plan, 'pilot_ends', c.pilot_ends, 'pilot_limit', c.pilot_limit,
          'price_per_pregnancy', c.price_per_pregnancy, 'monthly_fee', c.monthly_fee,
          'monthly_included', c.monthly_included, 'success_fee', c.success_fee,
          'mothers', (select count(*) from public.patients p where p.clinic_id = c.id),
          'ongoing', (select count(*) from public.patients p where p.clinic_id = c.id
            and p.lmp > current_date - 294 and not exists (select 1 from public.outcomes x where x.patient_id = p.id)),
          'open_red', (select count(*) from public.alerts a join public.patients p on p.id = a.patient_id
            where p.clinic_id = c.id and a.level = 'red' and a.status = 'open'),
          'staff', (select count(*) from public.staff s where s.clinic_id = c.id and s.active),
          'admins', coalesce((select jsonb_agg(s.email order by s.created_at) from public.staff s
            where s.clinic_id = c.id and s.active and s.role = 'admin'), '[]'),
          'invited', coalesce((select jsonb_agg(i.email order by i.created_at) from public.staff_invites i
            where i.clinic_id = c.id), '[]'),
          'usage', coalesce((select jsonb_agg(jsonb_build_object('month', u.month, 'enrolled', u.enrolled,
            'delivered_here', u.delivered_here)) from public.clinic_usage u where u.clinic_id = c.id), '[]'),
          'paid', coalesce((select sum(x.amount) from public.clinic_payments x where x.clinic_id = c.id), 0),
          'last_paid_on', (select max(x.paid_on) from public.clinic_payments x where x.clinic_id = c.id))
        order by c.created_at)
      from public.clinics c), '[]'));
end $$;

-- approve: a new clinic in Test mode, its first admin invited, the applicant told
create or replace function public.owner_approve(p_request uuid, p_email text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.pilot_requests;
  e text := lower(trim(p_email));
  v text;
  cid uuid;
  u uuid;
  other uuid;
  site text := (select site_url from public.platform);
  how text;
begin
  if not public.is_platform_owner() then raise exception 'Owners only' using errcode = '42501'; end if;
  select * into r from public.pilot_requests where id = p_request for update;
  if r.id is null then raise exception 'Application not found' using errcode = 'P0002'; end if;
  if r.status <> 'pending' then raise exception 'Already decided' using errcode = '22023'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(e) > 200 then raise exception 'Invalid email' using errcode = '22023'; end if;

  -- one person, one clinic: never pull someone off another clinic's team
  select id into u from auth.users where lower(email) = e;
  select clinic_id into other from public.staff where user_id = u and active;
  if other is null then select clinic_id into other from public.staff_invites where email = e; end if;
  if other is not null then raise exception 'This email is already on another clinic''s team' using errcode = '23505'; end if;

  v := public.bd_phone(r.phone);
  insert into public.clinics (clinic_name_bn, clinic_name_en, owner_phone, gateway_mode, plan, pilot_ends)
    values (left(r.clinic_name, 120), left(r.clinic_name, 120), case when v ~ '^01[3-9][0-9]{8}$' then v end,
      'mock', 'pilot', ((now() at time zone 'Asia/Dhaka') + interval '90 days')::date)
    returning id into cid;

  if u is not null then
    perform public.grant_staff(u, cid, 'admin');
    insert into public.staff (user_id, clinic_id, email, name, role)
      values (u, cid, e, r.contact_name, 'admin')
      on conflict (user_id) do update set clinic_id = excluded.clinic_id, role = 'admin', active = true;
    how := 'added';
  else
    insert into public.staff_invites (email, clinic_id, role, name) values (e, cid, 'admin', r.contact_name);
    how := 'invited';
  end if;

  update public.pilot_requests set status = 'approved', decided_at = now(), decided_by = auth.uid(),
    clinic_id = cid, admin_email = e where id = r.id;

  perform public.queue_applicant_sms(r.id, case when r.lang = 'en' then
      'MattriChhaya: the pilot for "' || left(r.clinic_name, 80) || '" is approved. '
      || case when how = 'added' then 'Sign in at ' || site || '/clinic/login'
         else 'Create your account at ' || site || '/clinic/signup' end || ' with ' || e || '.'
    else
      'মাতৃছায়া: "' || left(r.clinic_name, 80) || '"-এর পাইলট আবেদন অনুমোদিত হয়েছে। '
      || case when how = 'added' then site || '/clinic/login খুলে ' else site || '/clinic/signup খুলে ' end
      || e || ' দিয়ে ' || case when how = 'added' then 'সাইন ইন করুন।' else 'অ্যাকাউন্ট খুলুন।' end
    end);
  return jsonb_build_object('clinic_id', cid, 'staff', how);
end $$;

-- reject: the reason goes to the applicant by SMS
create or replace function public.owner_reject(p_request uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.pilot_requests;
  why text := btrim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g'));
begin
  if not public.is_platform_owner() then raise exception 'Owners only' using errcode = '42501'; end if;
  if char_length(why) not between 3 and 300 then raise exception 'Give a reason' using errcode = '22023'; end if;
  select * into r from public.pilot_requests where id = p_request for update;
  if r.id is null then raise exception 'Application not found' using errcode = 'P0002'; end if;
  if r.status <> 'pending' then raise exception 'Already decided' using errcode = '22023'; end if;
  update public.pilot_requests set status = 'rejected', decided_at = now(), decided_by = auth.uid(), reason = why
    where id = r.id;
  perform public.queue_applicant_sms(r.id, case when r.lang = 'en' then
      'MattriChhaya: sorry, we cannot start the pilot for "' || left(r.clinic_name, 80) || '" now. Reason: ' || why
    else
      'মাতৃছায়া: দুঃখিত, "' || left(r.clinic_name, 80) || '"-এর পাইলট এখন শুরু করা যাচ্ছে না। কারণ: ' || why
    end);
end $$;

create or replace function public.owner_set_plan(p_clinic uuid, p_plan text, p_pilot_ends date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_owner() then raise exception 'Owners only' using errcode = '42501'; end if;
  if p_plan not in ('pilot', 'per_pregnancy', 'monthly') then raise exception 'Invalid plan' using errcode = '22023'; end if;
  update public.clinics set plan = p_plan, pilot_ends = coalesce(p_pilot_ends, pilot_ends) where id = p_clinic;
end $$;

create or replace function public.owner_record_payment(p_clinic uuid, p_amount int, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_owner() then raise exception 'Owners only' using errcode = '42501'; end if;
  insert into public.clinic_payments (clinic_id, amount, note) values (p_clinic, p_amount, left(coalesce(btrim(p_note), ''), 200));
end $$;

create or replace function public.owner_set_gateway(p_mode text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_owner() then raise exception 'Owners only' using errcode = '42501'; end if;
  if p_mode not in ('mock', 'live') then raise exception 'Invalid mode' using errcode = '22023'; end if;
  update public.platform set gateway_mode = p_mode;
end $$;

do $$
declare f text;
begin
  foreach f in array array['owner_overview()', 'owner_approve(uuid, text)', 'owner_reject(uuid, text)',
    'owner_set_plan(uuid, text, date)', 'owner_record_payment(uuid, int, text)', 'owner_set_gateway(text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
