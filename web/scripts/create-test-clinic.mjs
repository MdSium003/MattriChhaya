// A separate clinic for live phone tests: one fictional mother whose phones
// are the team's own, and a staff login for that clinic only. Switching this
// clinic to Live can never message the showcase clinic's sample numbers.
//
//   node --env-file=.env.local scripts/create-test-clinic.mjs \
//     --sim 01XXXXXXXXX --mother 01XXXXXXXXX --doctor 01XXXXXXXXX --family 01XXXXXXXXX
//
//   --sim     the gateway phone's own number (the clinic's missed-call number)
//   --mother  a team phone that plays the mother
//   --doctor  a team phone that gets red-alert SMS
//   --family  a team phone that plays her family (optional)
//
// The staff login is written to .env.local (TEST_STAFF_EMAIL, TEST_STAFF_PASSWORD),
// never printed. Re-running updates the same clinic, mother and login.

import { readFileSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const CLINIC = '00000000-0000-4000-8000-0000000000a1'
const MOTHER = 'p-live-test'
const EMAIL = 'live-test-staff@mattrichhaya.test'

const arg = (k) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : undefined }
const phone = (k, required = true) => {
  const v = (arg(k) ?? '').replace(/\D/g, '').replace(/^88/, '')
  if (!v && !required) return null
  if (!/^01[3-9]\d{8}$/.test(v)) { console.error(`--${k} needs an 11-digit number starting 01`); process.exit(1) }
  return v
}
const sim = phone('sim'), mother = phone('mother'), doctor = phone('doctor'), family = phone('family', false)
if (new Set([sim, mother, doctor]).size < 3) { console.error('The SIM, mother and doctor need three different phones.'); process.exit(1) }

const db = createClient(process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } })
const must = (label, { error }) => { if (error) { console.error(`${label}: ${error.message}`); process.exit(1) } }

must('clinic', await db.from('clinics').upsert({
  id: CLINIC, clinic_name_bn: 'মাতৃছায়া লাইভ টেস্ট ক্লিনিক', clinic_name_en: 'MattriChhaya live test clinic',
  clinic_phone: sim, doctor_name: 'টেস্ট ডাক্তার', doctor_phone: doctor, owner_phone: null,
  weekly_call_day: 4, weekly_call_hour: 19, gateway_mode: 'mock', plan: 'pilot',
}))
must('referral hospital', await db.from('facilities').delete().eq('clinic_id', CLINIC))
must('referral hospital', await db.from('facilities').insert({
  clinic_id: CLINIC, name_bn: 'শহীদ তাজউদ্দীন আহমদ মেডিকেল কলেজ হাসপাতাল', name_en: 'Shaheed Tajuddin Ahmad Medical College Hospital',
  level: 'comprehensive', phone: null, distance_km: 6.5,
}))

// a fictional mother at 30 weeks; only her phone numbers are real (the team's)
const now = Date.now()
const lmp = new Date(now - 30 * 7 * 86_400_000).toISOString().slice(0, 10)
must('clear mother', await db.from('patients').delete().eq('id', MOTHER))
must('mother', await db.from('patients').insert({
  id: MOTHER, clinic_id: CLINIC, name_bn: 'টেস্ট মা', name_en: 'Test Mother', age: 26, phone: mother, family_phone: family,
  village: 'Kaliakair', lmp, enrolled_at: new Date(now - 18 * 7 * 86_400_000).toISOString(), gravida: 2, parity: 1, history: [],
  risk_level: 'low', risk_score: 8, risk_reasons: [], dropout_risk: 0.1, dropout_reasons: [],
  consent_calls: true, consent_family_sms: !!family, consent_data: true, consent_at: new Date().toISOString(),
  last_contact_at: null, is_demo: true, next_visit_at: new Date(now + 7 * 86_400_000).toISOString(),
}))
must('reading', await db.from('bp_readings').insert({ patient_id: MOTHER, taken_at: new Date(now - 14 * 86_400_000).toISOString(), systolic: 118, diastolic: 76, source: 'clinic' }))

// the staff login, for this clinic only
const password = randomBytes(18).toString('base64url')
const meta = { role: 'clinic_staff', clinic_id: CLINIC, staff_role: 'admin' }
const { data: list } = await db.auth.admin.listUsers({ perPage: 1000 })
let user = list.users.find((u) => u.email === EMAIL)
if (user) {
  must('staff login', await db.auth.admin.updateUserById(user.id, { password, app_metadata: meta }))
} else {
  const r = await db.auth.admin.createUser({ email: EMAIL, password, email_confirm: true, app_metadata: meta, user_metadata: { full_name: 'Live test staff' } })
  must('staff login', r)
  user = r.data.user
}
must('staff row', await db.from('staff').upsert({ user_id: user.id, clinic_id: CLINIC, email: EMAIL, name: 'Live test staff', title: 'Test', role: 'admin', active: true }))

const envFile = '.env.local'
const kept = readFileSync(envFile, 'utf8').split(/\r?\n/).filter((l) => !/^TEST_STAFF_(EMAIL|PASSWORD)=/.test(l)).join('\n').replace(/\n*$/, '\n')
writeFileSync(envFile, kept + `TEST_STAFF_EMAIL=${EMAIL}\nTEST_STAFF_PASSWORD=${password}\n`)

console.log(`Test clinic ready (Test mode). Mother ${MOTHER}; staff login saved to .env.local as TEST_STAFF_EMAIL / TEST_STAFF_PASSWORD.`)
