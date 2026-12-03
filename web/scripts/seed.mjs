// Fill Supabase with the showcase's demo clinic.
//
//   npm run seed
//
// Reads VITE_SUPABASE_URL and SUPABASE_SECRET_KEY from .env.local. The
// secret key bypasses row level security, so it stays on this machine and
// is never given a VITE_ prefix (which would ship it to the browser).
// Run the SQL in supabase/migrations first. Re-running replaces the demo rows.

import { createClient } from '@supabase/supabase-js'
import { demoStore } from '../src/clinic/model.ts'

const url = process.env.VITE_SUPABASE_URL
const key = process.env.SUPABASE_SECRET_KEY
if (!url || !key) {
  console.error('Missing VITE_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local')
  process.exit(1)
}

const db = createClient(url, key, { auth: { persistSession: false } })
const store = demoStore()

const must = (label, { error }) => {
  if (error) {
    console.error(`${label}: ${error.message}`)
    process.exit(1)
  }
}

// children go with their patient (on delete cascade)
must('clear demo patients', await db.from('patients').delete().eq('is_demo', true))

must('patients', await db.from('patients').insert(store.patients))
const chunks = (rows, n = 500) => Array.from({ length: Math.ceil(rows.length / n) }, (_, i) => rows.slice(i * n, i * n + n))
for (const c of chunks(store.bp)) must('bp_readings', await db.from('bp_readings').insert(c))
for (const c of chunks(store.checkins)) must('checkins', await db.from('checkins').insert(c))
for (const c of chunks(store.alerts.map(({ id: _id, ...a }) => a))) must('alerts', await db.from('alerts').insert(c))

console.log(
  `Seeded ${store.patients.length} patients, ${store.bp.length} BP readings, ` +
    `${store.checkins.length} check-ins, ${store.alerts.length} alerts.`,
)
