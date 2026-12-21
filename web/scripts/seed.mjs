// Fill Supabase with the showcase clinic.
//
//   npm run seed
//
// Reads VITE_SUPABASE_URL and SUPABASE_SECRET_KEY from .env.local. The
// secret key bypasses row level security, so it stays on this machine and
// is never given a VITE_ prefix (which would ship it to the browser).
// Run the SQL in supabase/ first (setup.sql, step2, step6, step8).
// Re-running replaces every synthetic row.

import { createClient } from '@supabase/supabase-js'
import { CLINIC_ID, FACILITIES, SETTINGS, alertSms, seedData } from './demo-data.ts'

const url = process.env.VITE_SUPABASE_URL
const key = process.env.SUPABASE_SECRET_KEY
if (!url || !key) {
  console.error('Missing VITE_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local')
  process.exit(1)
}

const db = createClient(url, key, { auth: { persistSession: false } })
const data = seedData()

const must = (label, { error }) => {
  if (error) {
    console.error(`${label}: ${error.message}`)
    process.exit(1)
  }
}
const chunks = (rows, n = 500) => Array.from({ length: Math.ceil(rows.length / n) }, (_, i) => rows.slice(i * n, i * n + n))

// children go with their patient (on delete cascade)
// only the showcase clinic: a live test clinic, if there is one, is left alone
must('clear demo patients', await db.from('patients').delete().eq('clinic_id', CLINIC_ID))
must('clear facilities', await db.from('facilities').delete().eq('clinic_id', CLINIC_ID))
must('clinic', await db.from('clinics').upsert(SETTINGS))
must('facilities', await db.from('facilities').insert(FACILITIES.map((f) => ({ ...f, clinic_id: CLINIC_ID }))))

must('patients', await db.from('patients').insert(data.patients))
for (const c of chunks(data.bp)) must('bp_readings', await db.from('bp_readings').insert(c))
for (const c of chunks(data.checkins)) must('checkins', await db.from('checkins').insert(c))
const alerts = []
for (const c of chunks(data.alerts.map(({ id: _id, ...a }) => a))) {
  const { data: rows, error } = await db.from('alerts').insert(c).select('*')
  must('alerts', { error })
  alerts.push(...rows)
}
must('care decisions', await db.from('care_decisions').insert(data.decisions))
must('outcomes', await db.from('outcomes').insert(data.outcomes))
must('messages', await db.from('messages').insert(data.messages))
// the alert trigger has just texted the doctor for every red alert, stamped
// with today's time; replace those with the history, at the alerts' own times
must('clear outbox', await db.from('outbox').delete().eq('clinic_id', CLINIC_ID))
for (const c of chunks(alertSms(data.patients, alerts))) must('outbox', await db.from('outbox').insert(c))
// the dropout score from each mother's own history, with the current model
must('dropout', await db.rpc('recompute_dropout', { p_clinic: null }))

console.log(
  `Seeded ${data.patients.length} patients, ${data.bp.length} BP readings, ${data.checkins.length} check-ins, ` +
    `${data.alerts.length} alerts, ${data.messages.length} messages, ${data.outcomes.length} outcomes, ` +
    `${data.decisions.length} aspirin reviews, ${FACILITIES.length} facilities.`,
)
