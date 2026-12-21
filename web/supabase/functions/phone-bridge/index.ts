// The demo gateway: an Android phone's own SIM, through the open-source
// "SMS Gateway for Android" app (sms-gate.app, cloud mode).
//
// Until a BTRC-approved provider is connected, this stands in as the
// provider bridge that gateway-dispatch talks to:
//
//   POST /phone-bridge/sms          from gateway-dispatch: send one SMS
//   POST /phone-bridge/calls        from gateway-dispatch: a phone cannot run an IVR,
//                                   so the weekly call goes out as a numbered SMS
//                                   questionnaire she answers by reply
//   POST /phone-bridge/incoming     from the app's webhooks (signed): sent, delivered,
//                                   failed and received SMS
//   POST /phone-bridge/missed-call  from MacroDroid on the same phone: a missed call
//
// Everything is turned into GatewayEvents and passed to gateway-webhook, so the
// clinic's records are written exactly as a real provider's would be.
//
// Secrets: SMSGATE_USER, SMSGATE_PASSWORD, SMSGATE_SIGNING_KEY, PROVIDER_BRIDGE_KEY,
// GATEWAY_WEBHOOK_SECRET (optional SMSGATE_URL for a private server).
//   supabase functions deploy phone-bridge --no-verify-jwt

import { createClient } from 'npm:@supabase/supabase-js@2'
import { bdPhone, equalSecret, phoneVariants, type CallScript, type GatewayEvent } from '../_shared/gateway.ts'
import { questionnaire, readAnswers } from '../_shared/phone.ts'

const env = (k: string) => Deno.env.get(k) ?? ''
const SMSGATE = (env('SMSGATE_URL') || 'https://api.sms-gate.app/3rdparty/v1').replace(/\/$/, '')
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

async function sendSms(to: string, text: string, id: string) {
  const r = await fetch(`${SMSGATE}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + btoa(`${env('SMSGATE_USER')}:${env('SMSGATE_PASSWORD')}`) },
    body: JSON.stringify({ id, textMessage: { text }, phoneNumbers: [to], withDeliveryReport: true, ttl: 3600 }),
    signal: AbortSignal.timeout(15_000),
  })
  if (!r.ok) throw new Error(`SMS gateway returned HTTP ${r.status}`)
  return { ref: id }
}

async function forward(events: GatewayEvent[]) {
  const r = await fetch(`${env('SUPABASE_URL')}/functions/v1/gateway-webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-gateway-secret': env('GATEWAY_WEBHOOK_SECRET') },
    body: JSON.stringify(events),
    signal: AbortSignal.timeout(25_000),
  })
  if (!r.ok) throw new Error(`gateway-webhook returned HTTP ${r.status}`)
  return r.json()
}

async function hmacHex(key: string, data: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(data))
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// the questionnaire she is answering: the latest one sent to her in three days, not yet answered
async function openQuestionnaire(phone: string) {
  const { data: rows } = await db.from('outbox').select('id, patient_id, sent_at')
    .in('purpose', ['weekly_call', 'callback']).eq('provider', 'provider').in('status', ['sent', 'delivered'])
    .in('to_phone', phoneVariants(phone)).gte('sent_at', new Date(Date.now() - 3 * 86_400_000).toISOString())
    .order('sent_at', { ascending: false }).limit(1)
  const row = rows?.[0]
  if (!row) return null
  const { count } = await db.from('checkins').select('*', { count: 'exact', head: true })
    .eq('patient_id', row.patient_id).in('outcome', ['answered', 'callback']).gt('at', row.sent_at)
  return count ? null : (row.id as number)
}

type SmsGateEvent = { event: string; payload: Record<string, unknown> }

async function incoming(e: SmsGateEvent) {
  const p = e.payload ?? {}
  const ref = String(p.messageId ?? '')
  switch (e.event) {
    case 'sms:sent':
      return forward([{ type: 'delivery', provider_ref: ref, status: 'sent', at: String(p.sentAt ?? '') || undefined }])
    case 'sms:delivered':
      return forward([{ type: 'delivery', provider_ref: ref, status: 'delivered', at: String(p.deliveredAt ?? '') || undefined }])
    case 'sms:failed':
      return forward([{ type: 'delivery', provider_ref: ref, status: 'failed', error: String(p.reason ?? 'failed').slice(0, 500) }])
    case 'sms:received': {
      const from = bdPhone(String(p.sender ?? ''))
      const text = String(p.message ?? '').trim()
      if (!from || !text) return { ignored: true }
      const answers = readAnswers(text)
      const open = answers ? await openQuestionnaire(from) : null
      if (answers && open) return forward([{ type: 'keypad', outbox_id: open, answers }])
      return forward([{ type: 'sms_in', from, text: text.slice(0, 2000), at: String(p.receivedAt ?? '') || undefined }])
    }
    default:
      return { ignored: e.event }
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  const route = new URL(req.url).pathname.split('/').filter(Boolean).pop()
  const raw = await req.text()
  try {
    // from gateway-dispatch, with the bridge key
    if (route === 'sms' || route === 'calls') {
      const auth = req.headers.get('authorization') ?? ''
      if (!env('PROVIDER_BRIDGE_KEY') || !equalSecret(auth, 'Bearer ' + env('PROVIDER_BRIDGE_KEY'))) return json({ error: 'unauthorised' }, 401)
      const body = JSON.parse(raw) as { to: string; outbox_id: number; text?: string; script?: CallScript }
      if (!Number.isSafeInteger(body.outbox_id) || !bdPhone(body.to)) return json({ error: 'invalid request' }, 400)
      const text = route === 'sms' ? String(body.text ?? '') : questionnaire(body.script!)
      if (!text) return json({ error: 'empty message' }, 400)
      return json(await sendSms(body.to, text, `mattrichhaya-${body.outbox_id}`))
    }
    // from the phone's SMS app, signed with its webhook key
    if (route === 'incoming') {
      const ts = req.headers.get('x-timestamp') ?? ''
      const sig = (req.headers.get('x-signature') ?? '').toLowerCase()
      if (!env('SMSGATE_SIGNING_KEY') || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return json({ error: 'unauthorised' }, 401)
      if (!equalSecret(sig, await hmacHex(env('SMSGATE_SIGNING_KEY'), raw + ts))) return json({ error: 'unauthorised' }, 401)
      return json(await incoming(JSON.parse(raw) as SmsGateEvent))
    }
    // from MacroDroid on the same phone, with the bridge key
    if (route === 'missed-call') {
      if (!env('PROVIDER_BRIDGE_KEY') || !equalSecret(req.headers.get('x-bridge-key') ?? '', env('PROVIDER_BRIDGE_KEY'))) return json({ error: 'unauthorised' }, 401)
      const from = bdPhone(String((JSON.parse(raw) as { from?: string }).from ?? ''))
      if (!from) return json({ error: 'invalid number' }, 400)
      return json(await forward([{ type: 'missed_call', from }]))
    }
    return json({ error: 'not found' }, 404)
  } catch (err) {
    return json({ error: (err as Error).message.slice(0, 300) }, 502)
  }
})
