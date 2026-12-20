// What the SMS/voice provider reports, written into the clinic's records.
//
// The provider's adapter POSTs one GatewayEvent, or an array of them, with
// the header x-gateway-secret. Deploy with:
//   npm run sync:functions
//   supabase functions deploy gateway-webhook --no-verify-jwt
//   supabase secrets set GATEWAY_WEBHOOK_SECRET=... AI_SERVER_URL=... AI_SERVER_KEY=...

import { createClient } from 'npm:@supabase/supabase-js@2'
import { readMessage } from '../_shared/app/triage/bangla.ts'
import { gestWeek, triage } from '../_shared/app/clinic/model.ts'
import { answersToSymptoms, bdPhone, equalSecret, isGatewayEvent, phoneVariants, type GatewayEvent } from '../_shared/gateway.ts'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const SECRET = Deno.env.get('GATEWAY_WEBHOOK_SECRET') ?? ''
const AI_URL = Deno.env.get('AI_SERVER_URL')
const AI_KEY = Deno.env.get('AI_SERVER_KEY') ?? ''

type Patient = { id: string; clinic_id: string; lmp: string; phone: string; family_phone: string | null }
const COLS = 'id, clinic_id, lmp, phone, family_phone'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

async function byPhone(raw: string, column: 'phone' | 'family_phone'): Promise<Patient | null> {
  const p = bdPhone(raw)
  if (!p) return null
  const { data } = await db.from('patients').select(COLS).in(column, phoneVariants(p)).order('enrolled_at', { ascending: false }).limit(1)
  return (data?.[0] as Patient | undefined) ?? null
}

async function outboxRow(id: number) {
  const { data } = await db.from('outbox').select('*').eq('id', id).single()
  return data as { id: number; purpose: string; patient_id: string | null; alert_id: number | null; clinic_id: string } | null
}

async function patient(id: string) {
  const { data } = await db.from('patients').select(COLS).eq('id', id).single()
  return data as Patient | null
}

// a rule match becomes an alert; the database texts the doctor and family
async function alertIf(p: Patient, symptoms: string[], bp: { systolic: number; diastolic: number } | null, path: 1 | 2 | 3 | null, at: string) {
  const t = symptoms.length || bp ? triage(symptoms, bp, gestWeek(p.lmp, Date.parse(at))) : null
  if (!t) return null
  const { data, error } = await db.from('alerts').insert({
    patient_id: p.id, created_at: at, level: t.level, path, symptoms,
    bp: bp ? `${bp.systolic}/${bp.diastolic}` : null, rule: t.rule, status: 'open',
  }).select('id').single()
  if (error) throw error
  return { id: data.id, ...t }
}

const contacted = (p: Patient, at: string) => db.from('patients').update({ last_contact_at: at }).eq('id', p.id)

async function transcribe(url: string) {
  if (!AI_URL) return { status: 'review', transcript: '', model: 'none' }
  let target: URL
  try { target = new URL(url) } catch { return { status: 'review', transcript: '', model: 'none' } }
  const allowed = (Deno.env.get('PROVIDER_AUDIO_HOSTS') ?? '').split(',').map((host) => host.trim().toLowerCase())
  if (target.protocol !== 'https:' || !allowed.includes(target.hostname) || target.username || target.password) {
    return { status: 'review', transcript: '', model: 'none' }
  }
  const audio = await fetch(target, { redirect: 'error', signal: AbortSignal.timeout(10000) })
  if (!audio.ok || !audio.body) throw new Error('Could not fetch the recording')
  const reader = audio.body.getReader()
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > 3 * 1024 * 1024) {
      await reader.cancel()
      return { status: 'review', transcript: '', model: 'none' }
    }
    chunks.push(new Uint8Array(value))
  }
  const r = await fetch(new URL('/api/ai/transcribe', AI_URL), {
    method: 'POST',
    headers: { 'Content-Type': audio.headers.get('content-type') ?? 'audio/wav', 'X-Mattri-Demo': '1', 'X-Mattri-Key': AI_KEY },
    body: new Blob(chunks),
    redirect: 'error', signal: AbortSignal.timeout(120_000),
  })
  if (!r.ok) return { status: 'review', transcript: '', model: 'unavailable' }
  return (await r.json()) as { status: 'ok' | 'review'; transcript: string; model: string }
}

async function handle(e: GatewayEvent) {
  const now = new Date().toISOString()
  switch (e.type) {
    case 'delivery': {
      const change: Record<string, unknown> = { status: e.status, error: e.error ?? null }
      if (e.status === 'sent') change.sent_at = e.at ?? now
      if (e.status === 'delivered') change.delivered_at = e.at ?? now
      const q = db.from('outbox').update(change).eq('provider', 'provider')
        .in('status', e.status === 'delivered' ? ['queued', 'sent', 'failed'] : ['queued', 'sent'])
      const { data, error } = await (e.outbox_id ? q.eq('id', e.outbox_id) : q.eq('provider_ref', e.provider_ref ?? '')).select('id, purpose, alert_id')
      if (error) throw error
      // the measure behind "doctor alerted in under five minutes"
      for (const row of data ?? []) {
        if (e.status === 'delivered' && row.purpose === 'doctor_alert' && row.alert_id) {
          await db.from('alerts').update({ notified_at: e.at ?? now }).eq('id', row.alert_id).is('notified_at', null)
        }
      }
      return { updated: data?.length ?? 0 }
    }
    case 'missed_call': {
      const p = await byPhone(e.from, 'phone')
      if (!p) return { unknown: true }
      // one call-back per ten minutes, however many times she rings
      const bucket = Math.floor(Date.parse(e.at ?? now) / 600_000)
      const { data: c } = await db.from('clinics').select('gateway_mode').eq('id', p.clinic_id).single()
      await db.from('outbox').insert({
        clinic_id: p.clinic_id, channel: 'voice', purpose: 'callback', to_phone: p.phone, patient_id: p.id,
        body: 'মিসড কলের ফিরতি কল: ১২টি বিপদ সংকেতের প্রশ্ন', status: 'queued',
        provider: c?.gateway_mode === 'mock' ? 'mock' : 'provider', dedupe_key: `callback:${p.id}:${bucket}`,
      })
      return { callback: p.id }
    }
    case 'no_answer': {
      const o = await outboxRow(e.outbox_id)
      if (!o?.patient_id) return { unknown: true }
      await db.from('checkins').insert({ patient_id: o.patient_id, at: now, path: o.purpose === 'callback' ? 2 : 1, outcome: 'no_answer', symptoms: [] })
      await db.from('outbox').update({ status: 'delivered', delivered_at: now }).eq('id', o.id)
      return { no_answer: o.patient_id }
    }
    case 'keypad': {
      const o = await outboxRow(e.outbox_id)
      const p = o?.patient_id ? await patient(o.patient_id) : null
      if (!o || !p) return { unknown: true }
      const symptoms = answersToSymptoms(e.answers)
      const path = o.purpose === 'callback' ? 2 : 1
      await db.from('checkins').insert({ patient_id: p.id, at: now, path, outcome: path === 2 ? 'callback' : 'answered', symptoms })
      await db.from('outbox').update({ status: 'delivered', delivered_at: now }).eq('id', o.id)
      await contacted(p, now)
      return { symptoms, alert: await alertIf(p, symptoms, null, path, now) }
    }
    case 'sms_in': {
      const at = e.at ?? now
      const mother = await byPhone(e.from, 'phone')
      if (mother) {
        const reading = readMessage(e.text, gestWeek(mother.lmp, Date.parse(at)))
        await db.from('messages').insert({ patient_id: mother.id, sender: 'mother', kind: 'text', body: e.text.slice(0, 2000), created_at: at })
        await contacted(mother, at)
        return { from: 'mother', alert: await alertIf(mother, reading.signs.map((s) => s.code), reading.bp, null, at) }
      }
      // her family, answering the danger-sign SMS
      const family = await byPhone(e.from, 'family_phone')
      if (!family) return { unknown: true }
      const reading = readMessage(e.text, gestWeek(family.lmp, Date.parse(at)))
      const symptoms = reading.signs.map((s) => s.code)
      await db.from('checkins').insert({ patient_id: family.id, at, path: 3, outcome: 'sms_reply', symptoms })
      return { from: 'family', alert: await alertIf(family, symptoms, reading.bp, 3, at) }
    }
    case 'recording': {
      const o = e.outbox_id ? await outboxRow(e.outbox_id) : null
      const p = o?.patient_id ? await patient(o.patient_id) : await byPhone(e.from, 'phone')
      if (!p) return { unknown: true }
      const audioUrl = new URL(e.audio_url)
      const hosts = (Deno.env.get('PROVIDER_AUDIO_HOSTS') ?? '').split(',').map((host) => host.trim().toLowerCase())
      if (audioUrl.protocol !== 'https:' || !hosts.includes(audioUrl.hostname) || audioUrl.username || audioUrl.password) {
        throw new Error('Unapproved recording host')
      }
      const speech = await transcribe(audioUrl.href)
      const said = speech.status === 'ok' ? speech.transcript : ''
      await db.from('messages').insert({
        patient_id: p.id, sender: 'mother', kind: 'voice', audio: e.audio_url, secs: e.secs ?? null,
        transcript: said || null, speech_model: speech.model, speech_review: speech.status !== 'ok',
        path: o?.purpose === 'callback' ? 2 : o ? 1 : null,
      })
      if (!said) return { review: true }
      const reading = readMessage(said, gestWeek(p.lmp))
      return { alert: await alertIf(p, reading.signs.map((s) => s.code), reading.bp, o?.purpose === 'callback' ? 2 : o ? 1 : null, now) }
    }
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  if (!SECRET || !equalSecret(req.headers.get('x-gateway-secret') ?? '', SECRET)) return json({ error: 'unauthorised' }, 401)
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return json({ error: 'invalid JSON' }, 400)
  }
  const events = Array.isArray(body) ? body : [body]
  if (events.length < 1 || events.length > 25 || !events.every(isGatewayEvent)) return json({ error: 'invalid gateway event' }, 400)
  const results = []
  for (const e of events) {
    try {
      results.push({ ok: true, ...(await handle(e)) })
    } catch (err) {
      results.push({ ok: false, error: (err as Error).message })
    }
  }
  return json(results)
})
