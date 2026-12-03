-- Paste this whole file into Supabase: SQL Editor > New query > Run.
-- It is the two files in migrations/, in order.

-- Pilot applications from the landing page form.
create table if not exists public.pilot_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  clinic_name text not null check (char_length(clinic_name) between 1 and 200),
  contact_name text not null check (char_length(contact_name) between 1 and 120),
  phone text not null check (phone ~ '^(\+?88)?01[3-9][0-9]{8}$'),
  district text not null check (char_length(district) between 1 and 80),
  monthly_volume text not null check (char_length(monthly_volume) <= 40),
  lang text not null default 'bn' check (lang in ('bn', 'en'))
);

alter table public.pilot_requests enable row level security;

-- Visitors may submit an application but never read, change or delete any.
drop policy if exists "anyone can apply" on public.pilot_requests;
create policy "anyone can apply" on public.pilot_requests
  for insert
  to anon, authenticated
  with check (true);

-- Clinic side of Mattrichaya, for the showcase.
--
-- Every row here is generated demo data (scripts/seed.mjs), never a real
-- patient. That is why the anon key may read these tables without signing
-- in. Before any real patient is enrolled, replace the read policies with
-- ones scoped to signed-in clinic staff.

create table if not exists public.patients (
  id text primary key,
  created_at timestamptz not null default now(),
  name_bn text not null check (char_length(name_bn) between 1 and 120),
  name_en text not null check (char_length(name_en) between 1 and 120),
  age int not null check (age between 12 and 55),
  phone text not null check (phone ~ '^(\+?88)?01[3-9][0-9]{8}$'),
  family_phone text check (family_phone is null or family_phone ~ '^(\+?88)?01[3-9][0-9]{8}$'),
  village text not null check (char_length(village) between 1 and 80),
  lmp date not null,
  enrolled_at timestamptz not null default now(),
  gravida int not null default 1 check (gravida between 1 and 15),
  parity int not null default 0 check (parity between 0 and 14),
  history text[] not null default '{}',
  risk_level text not null check (risk_level in ('high', 'medium', 'low')),
  risk_score int not null check (risk_score between 0 and 100),
  risk_reasons jsonb not null default '[]',
  dropout_risk numeric(4, 3) not null default 0 check (dropout_risk between 0 and 1),
  dropout_reasons text[] not null default '{}',
  consent_calls boolean not null,
  consent_family_sms boolean not null,
  consent_data boolean not null,
  consent_at timestamptz not null default now(),
  last_contact_at timestamptz,
  is_demo boolean not null default true
);

create table if not exists public.bp_readings (
  id bigint generated always as identity primary key,
  patient_id text not null references public.patients (id) on delete cascade,
  taken_at timestamptz not null default now(),
  systolic int not null check (systolic between 60 and 260),
  diastolic int not null check (diastolic between 30 and 180),
  source text not null default 'clinic' check (source in ('clinic', 'home'))
);

-- path 1: weekly voice call, 2: missed call and call-back, 3: family SMS
create table if not exists public.checkins (
  id bigint generated always as identity primary key,
  patient_id text not null references public.patients (id) on delete cascade,
  at timestamptz not null,
  path smallint not null check (path in (1, 2, 3)),
  outcome text not null check (outcome in ('answered', 'no_answer', 'callback', 'sms_reply')),
  symptoms text[] not null default '{}'
);

create table if not exists public.alerts (
  id bigint generated always as identity primary key,
  patient_id text not null references public.patients (id) on delete cascade,
  created_at timestamptz not null,
  level text not null check (level in ('red', 'amber')),
  path smallint check (path in (1, 2, 3)),
  symptoms text[] not null default '{}',
  bp text,
  rule text not null,
  status text not null default 'open' check (status in ('open', 'called', 'referred', 'closed'))
);

create index if not exists bp_readings_patient on public.bp_readings (patient_id, taken_at);
create index if not exists checkins_patient on public.checkins (patient_id, at);
create index if not exists alerts_created on public.alerts (created_at desc);

alter table public.patients enable row level security;
alter table public.bp_readings enable row level security;
alter table public.checkins enable row level security;
alter table public.alerts enable row level security;

-- showcase only: the demo rows are public to read
drop policy if exists "demo rows are readable" on public.patients;
create policy "demo rows are readable" on public.patients for select to anon, authenticated using (is_demo);
drop policy if exists "demo rows are readable" on public.bp_readings;
create policy "demo rows are readable" on public.bp_readings for select to anon, authenticated using (true);
drop policy if exists "demo rows are readable" on public.checkins;
create policy "demo rows are readable" on public.checkins for select to anon, authenticated using (true);
drop policy if exists "demo rows are readable" on public.alerts;
create policy "demo rows are readable" on public.alerts for select to anon, authenticated using (true);

-- the enrolment form may add a demo patient and her first reading
drop policy if exists "demo enrolment" on public.patients;
create policy "demo enrolment" on public.patients for insert to anon, authenticated with check (is_demo);
drop policy if exists "demo enrolment" on public.bp_readings;
create policy "demo enrolment" on public.bp_readings for insert to anon, authenticated with check (true);
