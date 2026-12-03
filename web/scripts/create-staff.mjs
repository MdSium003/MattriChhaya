// Create (or update) a clinic staff login.
//
//   npm run staff -- <email> <password> "<full name>" "<clinic name>" [role]
//
// role is how the person shows in the app, e.g. Doctor or Receptionist.
// Uses SUPABASE_SECRET_KEY from .env.local, so it runs on this machine only.
// The account is marked clinic_staff in app_metadata, which is what the
// database checks before showing any patient.

import { createClient } from '@supabase/supabase-js'

const [email, password, fullName, clinic, title = 'Doctor'] = process.argv.slice(2)
if (!email || !password || !fullName || !clinic) {
  console.error('Usage: npm run staff -- <email> <password> "<full name>" "<clinic name>" [role]')
  process.exit(1)
}
if (password.length < 8) {
  console.error('Use a password of at least 8 characters.')
  process.exit(1)
}

const url = process.env.VITE_SUPABASE_URL
const key = process.env.SUPABASE_SECRET_KEY
if (!url || !key) {
  console.error('Missing VITE_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local')
  process.exit(1)
}
const db = createClient(url, key, { auth: { persistSession: false } })

const attrs = {
  password,
  email_confirm: true,
  app_metadata: { role: 'clinic_staff' },
  user_metadata: { full_name: fullName, clinic, title },
}

// update the account if this email already has one
let existing = null
for (let page = 1; !existing; page++) {
  const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 })
  if (error) throw error
  existing = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase()) ?? null
  if (data.users.length < 200) break
}

const res = existing
  ? await db.auth.admin.updateUserById(existing.id, attrs)
  : await db.auth.admin.createUser({ email, ...attrs })
if (res.error) {
  console.error(res.error.message)
  process.exit(1)
}
console.log(`${existing ? 'Updated' : 'Created'} staff login for ${email} (${fullName}, ${clinic}).`)
