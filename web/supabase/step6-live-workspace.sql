-- Step 6, with steps 3 to 5 included so one run brings any project up to
-- date. Everything below is safe to run again.

-- ================================================================ from step3-alert-actions.sql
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

-- ================================================================ from step4-message-alerts.sql
-- Staff raise an alert from a mother's message that the danger-sign reader
-- flagged. Run after step3-alert-actions.sql. Safe to run again.

drop policy if exists "staff raise" on public.alerts;
create policy "staff raise" on public.alerts
  for insert to authenticated
  with check (public.is_clinic_staff() and status = 'open');

-- ================================================================ from step5-atomic-enrolment.sql
-- Keep the patient and the first BP measurement in one transaction.
create or replace function public.enroll_demo_patient(patient jsonb, reading jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  p public.patients;
  b public.bp_readings;
begin
  if not public.is_clinic_staff() then
    raise exception 'Staff access required' using errcode = '42501';
  end if;

  p := jsonb_populate_record(null::public.patients, patient);
  b := jsonb_populate_record(null::public.bp_readings, reading);
  if p.consent_data is distinct from true or p.consent_calls is distinct from true
    or p.is_demo is distinct from true or b.patient_id is distinct from p.id
    or b.diastolic >= b.systolic or p.parity >= p.gravida then
    raise exception 'Invalid demo enrollment' using errcode = '22023';
  end if;

  insert into public.patients (
    id, name_bn, name_en, age, phone, family_phone, village, lmp, enrolled_at, gravida,
    parity, history, risk_level, risk_score, risk_reasons, dropout_risk, dropout_reasons,
    consent_calls, consent_family_sms, consent_data, consent_at, last_contact_at, is_demo
  ) values (
    p.id, p.name_bn, p.name_en, p.age, p.phone, p.family_phone, p.village, p.lmp, p.enrolled_at,
    p.gravida, p.parity, p.history, p.risk_level, p.risk_score, p.risk_reasons, p.dropout_risk,
    p.dropout_reasons, p.consent_calls, p.consent_family_sms, p.consent_data, p.consent_at,
    p.last_contact_at, true
  );
  insert into public.bp_readings (patient_id, taken_at, systolic, diastolic, source)
    values (p.id, b.taken_at, b.systolic, b.diastolic, 'clinic');
end
$$;

revoke execute on function public.enroll_demo_patient(jsonb, jsonb) from public, anon;
grant execute on function public.enroll_demo_patient(jsonb, jsonb) to authenticated;

-- ================================================================ step 6
-- Step 6: everything the app keeps lives in the database.
--
-- Messages between mothers and the clinic, the mother's sign-in by SMS code,
-- the gateway outbox (simulated until an SMS/voice provider is connected),
-- the aspirin review, referrals to EmONC facilities and birth outcomes.
--
-- Run after step5-atomic-enrolment.sql. Safe to run again.

-- ---------------------------------------------------------------- settings
create table if not exists public.clinic_settings (
  id boolean primary key default true check (id),
  clinic_name_bn text not null default 'ক্লিনিক',
  clinic_name_en text not null default 'Clinic',
  clinic_phone text,
  doctor_name text,
  doctor_phone text,
  weekly_call_day smallint not null default 4 check (weekly_call_day between 0 and 6),
  weekly_call_hour smallint not null default 19 check (weekly_call_hour between 0 and 23),
  -- 'mock' until a licensed SMS/IVR provider is connected: nothing leaves the
  -- database, and the outbox shows what would have been sent
  gateway_mode text not null default 'mock' check (gateway_mode in ('mock', 'live')),
  updated_at timestamptz not null default now()
);
insert into public.clinic_settings (id) values (true) on conflict do nothing;

alter table public.patients add column if not exists next_visit_at timestamptz;

-- ---------------------------------------------------------------- facilities
create table if not exists public.facilities (
  id bigint generated always as identity primary key,
  name_bn text not null,
  name_en text not null,
  level text not null check (level in ('comprehensive', 'basic')),
  phone text,
  distance_km numeric(5, 1) not null check (distance_km >= 0)
);

alter table public.alerts add column if not exists referred_to bigint references public.facilities (id);
alter table public.alerts add column if not exists referral_note text check (char_length(referral_note) <= 500);

-- ---------------------------------------------------------------- messages
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  patient_id text not null references public.patients (id) on delete cascade,
  created_at timestamptz not null default now(),
  sender text not null check (sender in ('mother', 'clinic')),
  kind text not null check (kind in ('text', 'voice')),
  body text check (char_length(body) <= 2000),
  -- a short voice note as a data URL; 3 MiB of audio is about 4 MB of text
  audio text check (char_length(audio) <= 4500000),
  secs smallint check (secs between 0 and 120),
  transcript text check (char_length(transcript) <= 2000),
  speech_model text check (char_length(speech_model) <= 120),
  speech_review boolean not null default false,
  model_signs jsonb not null default '[]',
  path smallint check (path in (1, 2)),
  read_at timestamptz,
  sent_by uuid references auth.users (id),
  check (kind = 'voice' or char_length(body) >= 1)
);
create index if not exists messages_patient on public.messages (patient_id, created_at);

-- ---------------------------------------------------------------- outbox
create table if not exists public.outbox (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  channel text not null check (channel in ('sms', 'voice')),
  purpose text not null check (purpose in ('login_code', 'doctor_alert', 'family_alert', 'weekly_call', 'callback', 'reply', 'family_tips')),
  to_phone text not null,
  patient_id text references public.patients (id) on delete cascade,
  body text not null check (char_length(body) <= 1000),
  status text not null default 'queued' check (status in ('queued', 'simulated', 'sent', 'delivered', 'failed')),
  provider text not null default 'mock',
  provider_ref text
);
create index if not exists outbox_created on public.outbox (created_at desc);

-- ---------------------------------------------------------------- care
create table if not exists public.care_decisions (
  id bigint generated always as identity primary key,
  patient_id text not null references public.patients (id) on delete cascade,
  kind text not null check (kind in ('aspirin')),
  decision text not null check (decision in ('prescribed', 'not_indicated', 'declined')),
  note text check (char_length(note) <= 500),
  decided_by uuid references auth.users (id) default auth.uid(),
  decided_at timestamptz not null default now()
);
create index if not exists care_decisions_patient on public.care_decisions (patient_id, decided_at);

create table if not exists public.outcomes (
  patient_id text primary key references public.patients (id) on delete cascade,
  delivered_on date not null,
  place text not null check (place in ('this_clinic', 'other_facility', 'home', 'in_transit')),
  mode text not null check (mode in ('vaginal', 'caesarean', 'assisted')),
  mother_status text not null check (mother_status in ('well', 'complication', 'died')),
  baby_status text not null check (baby_status in ('alive', 'stillbirth', 'neonatal_death')),
  note text check (char_length(note) <= 500),
  recorded_by uuid references auth.users (id) default auth.uid(),
  recorded_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- mother sign-in
-- No table here is readable from the browser: mothers reach their own
-- records only through the functions below, with a session token.
create table if not exists public.mother_codes (
  phone text primary key,
  patient_id text not null references public.patients (id) on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts smallint not null default 0
);
create table if not exists public.mother_sessions (
  token_hash text primary key,
  patient_id text not null references public.patients (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

-- ---------------------------------------------------------------- row level security
alter table public.clinic_settings enable row level security;
alter table public.facilities enable row level security;
alter table public.messages enable row level security;
alter table public.outbox enable row level security;
alter table public.care_decisions enable row level security;
alter table public.outcomes enable row level security;
alter table public.mother_codes enable row level security;
alter table public.mother_sessions enable row level security;

drop policy if exists "staff read" on public.clinic_settings;
create policy "staff read" on public.clinic_settings for select to authenticated using (public.is_clinic_staff());
drop policy if exists "staff read" on public.facilities;
create policy "staff read" on public.facilities for select to authenticated using (public.is_clinic_staff());

drop policy if exists "staff read" on public.messages;
create policy "staff read" on public.messages for select to authenticated using (public.is_clinic_staff());
drop policy if exists "staff reply" on public.messages;
create policy "staff reply" on public.messages for insert to authenticated
  with check (public.is_clinic_staff() and sender = 'clinic');
drop policy if exists "staff mark read" on public.messages;
create policy "staff mark read" on public.messages for update to authenticated
  using (public.is_clinic_staff()) with check (public.is_clinic_staff());
revoke update on public.messages from anon, authenticated;
grant update (read_at) on public.messages to authenticated;

drop policy if exists "staff read" on public.outbox;
create policy "staff read" on public.outbox for select to authenticated using (public.is_clinic_staff());
drop policy if exists "staff queue" on public.outbox;
create policy "staff queue" on public.outbox for insert to authenticated
  with check (public.is_clinic_staff() and purpose in ('weekly_call', 'callback', 'reply', 'family_tips'));

drop policy if exists "staff read" on public.care_decisions;
create policy "staff read" on public.care_decisions for select to authenticated using (public.is_clinic_staff());
drop policy if exists "staff decide" on public.care_decisions;
create policy "staff decide" on public.care_decisions for insert to authenticated with check (public.is_clinic_staff());

drop policy if exists "staff read" on public.outcomes;
create policy "staff read" on public.outcomes for select to authenticated using (public.is_clinic_staff());
drop policy if exists "staff record" on public.outcomes;
create policy "staff record" on public.outcomes for insert to authenticated with check (public.is_clinic_staff());
drop policy if exists "staff correct" on public.outcomes;
create policy "staff correct" on public.outcomes for update to authenticated
  using (public.is_clinic_staff()) with check (public.is_clinic_staff());

-- the weekly call and missed-call line write their results
drop policy if exists "staff log contact" on public.checkins;
create policy "staff log contact" on public.checkins for insert to authenticated with check (public.is_clinic_staff());

-- staff keep a mother's contact and next visit current
drop policy if exists "staff follow up" on public.patients;
create policy "staff follow up" on public.patients for update to authenticated
  using (public.is_clinic_staff()) with check (public.is_clinic_staff());
revoke update on public.patients from anon, authenticated;
grant update (last_contact_at, next_visit_at, dropout_risk, dropout_reasons, risk_level, risk_score, risk_reasons)
  on public.patients to authenticated;

-- an alert's status, and where she was referred
revoke update on public.alerts from anon, authenticated;
grant update (status, referred_to, referral_note) on public.alerts to authenticated;

-- ---------------------------------------------------------------- helpers
create or replace function public.bd_phone(p text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g'), '^88', '')
$$;

create or replace function public.sha(p text)
returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(p, 'UTF8')), 'hex')
$$;

-- the patient behind a mother's session token, or an error
create or replace function public.mother_of(p_token text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare pid text;
begin
  select patient_id into pid from public.mother_sessions
    where token_hash = public.sha(p_token) and expires_at > now();
  if pid is null then
    raise exception 'Session expired' using errcode = '28000';
  end if;
  return pid;
end $$;
revoke execute on function public.mother_of(text) from public, anon, authenticated;

-- ---------------------------------------------------------------- gateway
-- every red alert texts the doctor on duty, and her family if she agreed
create or replace function public.notify_on_alert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  s public.clinic_settings;
  p public.patients;
  st text;
begin
  if new.level <> 'red' then return new; end if;
  select * into s from public.clinic_settings where id;
  select * into p from public.patients where id = new.patient_id;
  st := case when s.gateway_mode = 'mock' then 'simulated' else 'queued' end;
  if s.doctor_phone is not null then
    insert into public.outbox (channel, purpose, to_phone, patient_id, body, status)
    values ('sms', 'doctor_alert', s.doctor_phone, p.id,
      'মাতৃছায়া লাল সতর্কতা: ' || p.name_bn || ' (' || p.phone || ') · ' || case new.rule
    when 'severe_bp' then 'রক্তচাপ ১৬০/১১০ বা বেশি'
    when 'fits' then 'খিঁচুনি'
    when 'bleeding' then 'রক্তপাত'
    when 'preeclampsia_signs' then 'প্রি-এক্লাম্পসিয়ার লক্ষণ'
    when 'preterm_rupture' then '৩৭ সপ্তাহের আগে পানি ভাঙা'
    when 'raised_bp' then 'রক্তচাপ ১৪০/৯০ বা বেশি'
    else new.rule end, st);
  end if;
  if p.consent_family_sms and p.family_phone is not null then
    insert into public.outbox (channel, purpose, to_phone, patient_id, body, status)
    values ('sms', 'family_alert', p.family_phone, p.id,
      p.name_bn || '-এর বিপদ সংকেত পাওয়া গেছে। ক্লিনিক যোগাযোগ করছে। দেরি না করে তাঁকে নিয়ে ক্লিনিক বা হাসপাতালে যান।', st);
  end if;
  return new;
end $$;

drop trigger if exists notify_on_alert on public.alerts;
create trigger notify_on_alert after insert on public.alerts
  for each row execute function public.notify_on_alert();

-- ---------------------------------------------------------------- mother functions
create or replace function public.request_login_code(p_phone text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v text := public.bd_phone(p_phone);
  pid text;
  code text;
  mode text;
begin
  if v !~ '^01[3-9][0-9]{8}$' then
    raise exception 'Invalid phone' using errcode = '22023';
  end if;
  select id into pid from public.patients where public.bd_phone(phone) = v order by enrolled_at desc limit 1;
  -- the same answer whether or not the number is enrolled
  if pid is null then return jsonb_build_object('sent', true); end if;
  if exists (select 1 from public.mother_codes where phone = v and expires_at > now() + interval '9 minutes 30 seconds') then
    return jsonb_build_object('sent', true, 'wait', 30);
  end if;
  code := lpad((abs(hashtextextended(gen_random_uuid()::text, 0)) % 1000000)::text, 6, '0');
  insert into public.mother_codes (phone, patient_id, code_hash, expires_at, attempts)
    values (v, pid, public.sha(code), now() + interval '10 minutes', 0)
    on conflict (phone) do update set patient_id = excluded.patient_id, code_hash = excluded.code_hash,
      expires_at = excluded.expires_at, attempts = 0;
  select gateway_mode into mode from public.clinic_settings where id;
  insert into public.outbox (channel, purpose, to_phone, patient_id, body, status)
    values ('sms', 'login_code', v, pid, 'মাতৃছায়া প্রবেশ কোড: ••••••', case when mode = 'mock' then 'simulated' else 'queued' end);
  -- the mock gateway hands the code back, as if the SMS had arrived
  return jsonb_build_object('sent', true, 'demo_code', case when mode = 'mock' then code end);
end $$;

create or replace function public.verify_login_code(p_phone text, p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v text := public.bd_phone(p_phone);
  r public.mother_codes;
  token text;
begin
  select * into r from public.mother_codes where phone = v;
  if r.phone is null or r.expires_at < now() or r.attempts >= 5 then
    return jsonb_build_object('error', 'expired');
  end if;
  if r.code_hash <> public.sha(trim(coalesce(p_code, ''))) then
    update public.mother_codes set attempts = attempts + 1 where phone = v;
    return jsonb_build_object('error', 'invalid');
  end if;
  delete from public.mother_codes where phone = v;
  token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.mother_sessions (token_hash, patient_id, expires_at)
    values (public.sha(token), r.patient_id, now() + interval '30 days');
  return jsonb_build_object('token', token);
end $$;

-- staff open a mother's page as she would see it (demo and support)
create or replace function public.staff_portal_session(p_patient text)
returns text language plpgsql security definer set search_path = '' as $$
declare token text;
begin
  if not public.is_clinic_staff() then
    raise exception 'Staff access required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.patients where id = p_patient) then
    raise exception 'No such patient' using errcode = '22023';
  end if;
  token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.mother_sessions (token_hash, patient_id, expires_at)
    values (public.sha(token), p_patient, now() + interval '2 hours');
  return token;
end $$;

create or replace function public.mother_sign_out(p_token text)
returns void language sql security definer set search_path = '' as $$
  delete from public.mother_sessions where token_hash = public.sha(p_token)
$$;

create or replace function public.mother_home(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare pid text := public.mother_of(p_token);
begin
  return jsonb_build_object(
    'patient', (select jsonb_build_object('id', id, 'name_bn', name_bn, 'name_en', name_en, 'lmp', lmp,
        'next_visit_at', next_visit_at, 'phone', phone) from public.patients where id = pid),
    'bp', coalesce((select jsonb_agg(jsonb_build_object('taken_at', taken_at, 'systolic', systolic,
        'diastolic', diastolic, 'source', source) order by taken_at) from public.bp_readings where patient_id = pid), '[]'),
    'clinic', (select jsonb_build_object('name_bn', clinic_name_bn, 'name_en', clinic_name_en, 'phone', clinic_phone,
        'doctor', doctor_name, 'call_day', weekly_call_day, 'call_hour', weekly_call_hour) from public.clinic_settings where id)
  );
end $$;

drop function if exists public.mother_messages(text);
create or replace function public.mother_messages(p_token text, p_since timestamptz default null)
returns setof public.messages language sql stable security definer set search_path = '' as $$
  select * from public.messages where patient_id = public.mother_of(p_token)
    and (p_since is null or created_at > p_since) order by created_at
$$;

-- what she sends, and the alert the danger-sign reader found in it
create or replace function public.mother_send(p_token text, p_msg jsonb, p_alert jsonb default null)
returns public.messages language plpgsql security definer set search_path = '' as $$
declare
  pid text := public.mother_of(p_token);
  m public.messages;
  signs text[] := array['headache', 'blurred_vision', 'swelling', 'epigastric_pain', 'fits', 'bleeding',
    'water_breaking', 'less_movement', 'fever', 'breathless', 'vomiting', 'belly_pain'];
  rules text[] := array['severe_bp', 'fits', 'bleeding', 'preeclampsia_signs', 'preterm_rupture', 'raised_bp',
    'less_movement', 'symptom_review'];
  sym text[];
  p smallint := nullif(p_msg ->> 'path', '')::smallint;
begin
  insert into public.messages (patient_id, sender, kind, body, audio, secs, transcript, speech_model, speech_review, model_signs, path)
  values (pid, 'mother', p_msg ->> 'kind', p_msg ->> 'body', p_msg ->> 'audio', nullif(p_msg ->> 'secs', '')::smallint,
    p_msg ->> 'transcript', p_msg ->> 'speech_model', coalesce((p_msg ->> 'speech_review')::boolean, false),
    coalesce(p_msg -> 'model_signs', '[]'), p)
  returning * into m;

  sym := array(select jsonb_array_elements_text(coalesce(p_alert -> 'symptoms', '[]')));
  if p is not null then
    insert into public.checkins (patient_id, at, path, outcome, symptoms)
      values (pid, m.created_at, p, case when p = 1 then 'answered' else 'callback' end, sym);
  end if;
  if p_alert is not null then
    if p_alert ->> 'level' not in ('red', 'amber') or not (p_alert ->> 'rule' = any (rules)) or not (sym <@ signs) then
      raise exception 'Invalid alert' using errcode = '22023';
    end if;
    insert into public.alerts (patient_id, created_at, level, path, symptoms, bp, rule, status)
      values (pid, m.created_at, p_alert ->> 'level', p, sym, left(p_alert ->> 'bp', 9), p_alert ->> 'rule', 'open');
  end if;
  update public.patients set last_contact_at = m.created_at where id = pid;
  return m;
end $$;

revoke execute on function public.request_login_code(text) from public;
revoke execute on function public.verify_login_code(text, text) from public;
revoke execute on function public.mother_sign_out(text) from public;
revoke execute on function public.mother_home(text) from public;
revoke execute on function public.mother_messages(text, timestamptz) from public;
revoke execute on function public.mother_send(text, jsonb, jsonb) from public;
revoke execute on function public.staff_portal_session(text) from public, anon;
grant execute on function public.request_login_code(text) to anon, authenticated;
grant execute on function public.verify_login_code(text, text) to anon, authenticated;
grant execute on function public.mother_sign_out(text) to anon, authenticated;
grant execute on function public.mother_home(text) to anon, authenticated;
grant execute on function public.mother_messages(text, timestamptz) to anon, authenticated;
grant execute on function public.mother_send(text, jsonb, jsonb) to anon, authenticated;
grant execute on function public.staff_portal_session(text) to authenticated;

-- ---------------------------------------------------------------- live updates
do $$
declare t text;
begin
  foreach t in array array['messages', 'alerts', 'outbox', 'checkins'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object or undefined_object then null;
    end;
  end loop;
end $$;
