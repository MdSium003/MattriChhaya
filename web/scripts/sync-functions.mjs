// Copy the danger-sign reader and the triage rules into the Edge Functions,
// so the server reads a mother's words exactly as the app does.
//   npm run sync:functions   (run before deploying the functions)
import { cpSync, mkdirSync } from 'node:fs'

const to = 'supabase/functions/_shared/app'
for (const [from, dest] of [
  ['src/triage/bangla.ts', `${to}/triage/bangla.ts`],
  ['src/triage/signs.json', `${to}/triage/signs.json`],
  ['src/clinic/model.ts', `${to}/clinic/model.ts`],
]) {
  mkdirSync(dest.slice(0, dest.lastIndexOf('/')), { recursive: true })
  cpSync(from, dest)
}
console.log('Copied the triage rules into supabase/functions/_shared/app.')
