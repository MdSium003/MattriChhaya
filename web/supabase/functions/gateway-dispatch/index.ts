// Hands what the schedule queued to the SMS/voice provider.
//
// Runs every few minutes (see the cron snippet in supabase/README.md) for
// clinics whose gateway_mode is 'live'. Each row is tried up to three
// times; the provider's reports then arrive at gateway-webhook.
//   supabase functions deploy gateway-dispatch --no-verify-jwt

import { createClient } from 'npm:@supabase/supabase-js@2'
import { callScript, equalSecret } from '../_shared/gateway.ts'
import { createProvider } from '../_shared/provider.ts'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const SECRET = Deno.env.get('GATEWAY_WEBHOOK_SECRET') ?? ''
const TRIES = 3

type Row = {
  id: number; clinic_id: string | null; channel: 'sms' | 'voice'; purpose: string; to_phone: string
  patient_id: string | null; body: string; attempts: number
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('POST only', { status: 405 })
  if (!SECRET || !equalSecret(req.headers.get('x-gateway-secret') ?? '', SECRET)) {
    return new Response('unauthorised', { status: 401 })
  }
  const { data: clinics } = await db.from('clinics').select('id, clinic_name_bn').eq('gateway_mode', 'live')
  const names = new Map((clinics ?? []).map((c) => [c.id, c.clinic_name_bn as string]))
  // the owner's own SMS to applicants has no clinic; it goes when the platform is live
  const { data: platform } = await db.from('platform').select('gateway_mode').maybeSingle()
  if (!names.size && platform?.gateway_mode !== 'live') return Response.json({ sent: 0, failed: 0 })

  const url = Deno.env.get('PROVIDER_BRIDGE_URL')
  const key = Deno.env.get('PROVIDER_BRIDGE_KEY')
  if (!url || !key) return Response.json({ error: 'Gateway bridge has not been configured' }, { status: 503 })
  const provider = createProvider(url, key)
  const { data, error } = await db.rpc('claim_gateway_outbox', { p_limit: 8 })
  if (error) return Response.json({ error: 'Could not claim the outbox' }, { status: 502 })

  let sent = 0
  let failed = 0
  for (const row of (data ?? []) as Row[]) {
    try {
      let ref: string
      if (row.channel === 'sms') {
        ref = (await provider.sendSms(row.to_phone, row.body, row.id)).ref
      } else {
        const { data: p } = await db.from('patients').select('name_bn').eq('id', row.patient_id).single()
        ref = (await provider.startCall(row.to_phone, callScript(row.id, names.get(row.clinic_id ?? '') ?? '', p?.name_bn ?? ''))).ref
      }
      await db.from('outbox').update({
        status: 'sent', provider_ref: ref, sent_at: new Date().toISOString(), attempts: row.attempts,
        // the sign-in code leaves the database once it has gone to her phone
        ...(row.purpose === 'login_code' ? { body: 'মাতৃছায়া প্রবেশ কোড: ••••••' } : {}),
      }).eq('id', row.id).eq('status', 'queued')
      sent++
    } catch (err) {
      const attempts = row.attempts
      await db.from('outbox').update({
        attempts, error: (err as Error).message.slice(0, 500),
        // try again in five minutes, until the third failure
        ...(attempts >= TRIES ? { status: 'failed' } : { scheduled_for: new Date(Date.now() + 5 * 60_000).toISOString() }),
      }).eq('id', row.id).eq('status', 'queued')
      failed++
    }
  }
  return Response.json({ sent, failed })
})
