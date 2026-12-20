// Hands what the schedule queued to the SMS/voice provider.
//
// Runs every few minutes (see the cron snippet in supabase/README.md) for
// clinics whose gateway_mode is 'live'. Each row is tried up to three
// times; the provider's reports then arrive at gateway-webhook.
//   supabase functions deploy gateway-dispatch --no-verify-jwt

import { createClient } from 'npm:@supabase/supabase-js@2'
import { callScript, equalSecret } from '../_shared/gateway.ts'
import { provider } from '../_shared/provider.ts'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const SECRET = Deno.env.get('GATEWAY_WEBHOOK_SECRET') ?? ''
const TRIES = 3

type Row = {
  id: number; clinic_id: string; channel: 'sms' | 'voice'; purpose: string; to_phone: string
  patient_id: string | null; body: string; attempts: number
}

Deno.serve(async (req) => {
  if (!SECRET || !equalSecret(req.headers.get('x-gateway-secret') ?? '', SECRET)) {
    return new Response('unauthorised', { status: 401 })
  }
  const { data: clinics } = await db.from('clinics').select('id, clinic_name_bn').eq('gateway_mode', 'live')
  const names = new Map((clinics ?? []).map((c) => [c.id, c.clinic_name_bn as string]))
  if (!names.size) return Response.json({ sent: 0, failed: 0 })

  const { data } = await db.from('outbox').select('*')
    .eq('status', 'queued').eq('provider', 'provider').lte('scheduled_for', new Date().toISOString())
    .in('clinic_id', [...names.keys()]).order('scheduled_for').limit(100)

  let sent = 0
  let failed = 0
  for (const row of (data ?? []) as Row[]) {
    try {
      let ref: string
      if (row.channel === 'sms') {
        ref = (await provider.sendSms(row.to_phone, row.body, row.id)).ref
      } else {
        const { data: p } = await db.from('patients').select('name_bn').eq('id', row.patient_id).single()
        ref = (await provider.startCall(row.to_phone, callScript(row.id, names.get(row.clinic_id) ?? '', p?.name_bn ?? ''))).ref
      }
      await db.from('outbox').update({
        status: 'sent', provider_ref: ref, sent_at: new Date().toISOString(), attempts: row.attempts + 1,
        // the sign-in code leaves the database once it has gone to her phone
        ...(row.purpose === 'login_code' ? { body: 'মাতৃছায়া প্রবেশ কোড: ••••••' } : {}),
      }).eq('id', row.id)
      sent++
    } catch (err) {
      const attempts = row.attempts + 1
      await db.from('outbox').update({
        attempts, error: (err as Error).message.slice(0, 500),
        // try again in five minutes, until the third failure
        ...(attempts >= TRIES ? { status: 'failed' } : { scheduled_for: new Date(Date.now() + 5 * 60_000).toISOString() }),
      }).eq('id', row.id)
      failed++
    }
  }
  return Response.json({ sent, failed })
})
