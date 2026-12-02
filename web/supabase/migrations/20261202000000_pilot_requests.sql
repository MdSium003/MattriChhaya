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
create policy "anyone can apply"
  on public.pilot_requests
  for insert
  to anon, authenticated
  with check (true);
