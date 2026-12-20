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
    insert into public.outbox (clinic_id, alert_id, channel, purpose, to_phone, patient_id, body, status, provider, sent_at, delivered_at)
    values (c.id, new.id, 'sms', 'doctor_alert', c.doctor_phone, p.id,
      'মাতৃছায়া লাল সতর্কতা: ' || p.name_bn || ' (' || p.phone || ') · ' || label,
      case when mock then 'simulated' else 'queued' end, case when mock then 'mock' else 'provider' end, case when mock then now() end, case when mock then now() end);
    -- a test gateway delivers at once; a real one reports back through the webhook
    if mock then update public.alerts set notified_at = coalesce(notified_at, now()) where id = new.id; end if;
  end if;
  if p.consent_family_sms and p.family_phone is not null then
    insert into public.outbox (clinic_id, alert_id, channel, purpose, to_phone, patient_id, body, status, provider, sent_at, delivered_at)
    values (c.id, new.id, 'sms', 'family_alert', p.family_phone, p.id,
      p.name_bn || '-এর বিপদ সংকেত পাওয়া গেছে। ক্লিনিক যোগাযোগ করছে। দেরি না করে তাঁকে নিয়ে ক্লিনিক বা হাসপাতালে যান।',
      case when mock then 'simulated' else 'queued' end, case when mock then 'mock' else 'provider' end, case when mock then now() end, case when mock then now() end);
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
  perform pg_advisory_xact_lock(hashtext(v));
  if exists (select 1 from public.mother_codes where phone = v and expires_at > now() + interval '9 minutes 30 seconds') then
    return jsonb_build_object('sent', true, 'wait', 30);
  end if;
  -- Retire earlier unsent codes so an old SMS cannot arrive after a replacement.
  update public.outbox set status = 'failed', body = 'মাতৃছায়া প্রবেশ কোড: ••••••'
  where patient_id = p.id and purpose = 'login_code' and status = 'queued';
  code := lpad((abs(hashtextextended(gen_random_uuid()::text, 0)) % 1000000)::text, 6, '0');
  insert into public.mother_codes (phone, patient_id, code_hash, expires_at, attempts)
    values (v, p.id, public.sha(code), now() + interval '10 minutes', 0)
    on conflict (phone) do update set patient_id = excluded.patient_id, code_hash = excluded.code_hash,
      expires_at = excluded.expires_at, attempts = 0;
  select gateway_mode = 'mock' into mock from public.clinics where id = p.clinic_id;
  -- a real gateway needs the code itself; it is cleared once the SMS has gone
  insert into public.outbox (clinic_id, channel, purpose, to_phone, patient_id, body, status, provider)
    values (p.clinic_id, 'sms', 'login_code', v, p.id,
      case when mock then 'মাতৃছায়া প্রবেশ কোড: ••••••' else 'মাতৃছায়া প্রবেশ কোড: ' || code || '। কাউকে বলবেন না।' end,
      case when mock then 'simulated' else 'queued' end, case when mock then 'mock' else 'provider' end);
  return jsonb_build_object('sent', true, 'demo_code', case when mock then code end);
end $$;

-- Repair queued live rows produced by older trigger/function definitions.
update public.outbox o set provider = 'provider'
from public.clinics c
where c.id = o.clinic_id and c.gateway_mode = 'live'
  and o.status = 'queued' and o.provider = 'mock'
  and o.purpose in ('doctor_alert', 'family_alert');

-- Lease rows atomically so overlapping timer runs cannot send the same row.
create or replace function public.claim_gateway_outbox(p_limit integer)
returns setof public.outbox
language sql security invoker set search_path = '' as $$
  update public.outbox o
  set scheduled_for = now() + interval '5 minutes', attempts = o.attempts + 1
  where o.id in (
    select q.id from public.outbox q join public.clinics c on c.id = q.clinic_id
    where q.status = 'queued' and q.provider = 'provider' and c.gateway_mode = 'live'
      and q.scheduled_for <= now() and q.attempts < 3
    order by q.scheduled_for, q.id
    limit greatest(1, least(p_limit, 10)) for update of q skip locked
  )
  returning o.*;
$$;
revoke execute on function public.claim_gateway_outbox(integer) from public, anon, authenticated;
grant execute on function public.claim_gateway_outbox(integer) to service_role;
