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
