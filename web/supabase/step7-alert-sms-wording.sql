-- The doctor's alert SMS names the rule in Bangla, not by its code.
-- Run after step6. Safe to run again. (Already included in step6 for new projects.)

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
