import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { placeWeeklyCall, callScript } from '../lib/gateway'
import {
  gestWeek, triage,
  type Alert, type AlertStatus, type BpReading, type CareDecision, type Checkin, type Draft, type Msg,
  type Outcome, type OutboxItem, type Patient, type Settings, type Store,
} from './model'

/* ------------------------------------------------------------------ *
 *  The clinic's records, loaded once for every page and kept current
 *  with Supabase Realtime, read and written as the signed-in staff
 *  member. Row level security decides what that person may touch.
 * ------------------------------------------------------------------ */

type Ctx = {
  store: Store | null
  error: string | null
  enroll: (p: Patient, bp: BpReading) => Promise<void>
  setAlertStatus: (id: number, status: AlertStatus, referral?: { to: number; note: string }) => Promise<void>
  raiseAlert: (a: Omit<Alert, 'id'>) => Promise<void>
  reply: (patientId: string, draft: Draft) => Promise<void>
  markRead: (patientId: string) => Promise<void>
  decide: (d: Omit<CareDecision, 'id' | 'decided_at'>) => Promise<void>
  recordOutcome: (o: Outcome) => Promise<void>
  recordVisit: (patientId: string, reading: { systolic: number; diastolic: number } | null, nextVisit: string | null) => Promise<void>
  runWeeklyCalls: (onProgress: (done: number, total: number) => void) => Promise<{ answered: number; alerts: number; total: number }>
  portalSession: (patientId: string) => Promise<string>
}

const DataContext = createContext<Ctx | null>(null)
const db = () => {
  if (!supabase) throw new Error('Supabase is not configured')
  return supabase
}
const must = <T,>({ data, error }: { data: T; error: { message: string } | null }) => {
  if (error) throw new Error(error.message)
  return data
}

async function all<T>(table: string, order: string, ascending = true): Promise<T[]> {
  const rows: T[] = []
  const size = 1000
  for (let offset = 0; ; offset += size) {
    const data = must(await db().from(table).select('*').order(order, { ascending }).range(offset, offset + size - 1)) as T[]
    rows.push(...data)
    if (data.length < size) return rows
  }
}

async function load(): Promise<Store> {
  const [patients, bp, checkins, alerts, messages, decisions, outcomes, facilities, outbox, settings] = await Promise.all([
    all<Patient>('patients', 'enrolled_at'),
    all<BpReading>('bp_readings', 'taken_at'),
    all<Checkin>('checkins', 'at'),
    all<Alert>('alerts', 'created_at', false),
    all<Msg>('messages', 'created_at'),
    all<CareDecision>('care_decisions', 'decided_at'),
    all<Outcome>('outcomes', 'delivered_on'),
    all<Store['facilities'][number]>('facilities', 'distance_km'),
    must(await db().from('outbox').select('*').order('created_at', { ascending: false }).limit(300)) as OutboxItem[],
    must(await db().from('clinic_settings').select('*').single()) as Settings,
  ])
  return { patients, bp, checkins, alerts, messages, decisions, outcomes, facilities, outbox, settings }
}

// a row the realtime feed sends, put where it belongs
const upsert = <T,>(list: T[], row: T, key: (x: T) => unknown, first = false) => {
  const i = list.findIndex((x) => key(x) === key(row))
  if (i >= 0) return list.map((x, j) => (j === i ? { ...x, ...row } : x))
  return first ? [row, ...list] : [...list, row]
}

export function DataProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<Store | null>(null)
  const [error, setError] = useState<string | null>(null)
  const patch = useCallback((f: (s: Store) => Store) => setStore((s) => (s ? f(s) : s)), [])

  useEffect(() => {
    if (!supabase) {
      setError('not-configured')
      return
    }
    let live = true
    load()
      .then((s) => live && setStore(s))
      .catch((e: Error) => live && setError(e.message))

    const channel = supabase
      .channel('clinic')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, ({ new: row }) =>
        row && 'id' in row && patch((s) => ({ ...s, messages: upsert(s.messages, row as Msg, (m) => m.id) })))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'alerts' }, ({ new: row }) =>
        row && 'id' in row && patch((s) => ({ ...s, alerts: upsert(s.alerts, row as Alert, (a) => a.id, true) })))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'outbox' }, ({ new: row }) =>
        patch((s) => ({ ...s, outbox: upsert(s.outbox, row as OutboxItem, (o) => o.id, true) })))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'checkins' }, ({ new: row }) =>
        patch((s) => s.checkins.some((k) => k.patient_id === row.patient_id && Date.parse(k.at) === Date.parse(row.at)) ? s : { ...s, checkins: [...s.checkins, row as Checkin] }))
      .subscribe()
    return () => {
      live = false
      void supabase?.removeChannel(channel)
    }
  }, [patch])

  const enroll = useCallback(async (p: Patient, bp: BpReading) => {
    must(await db().rpc('enroll_demo_patient', { patient: p, reading: bp }))
    patch((s) => ({ ...s, patients: [...s.patients, p], bp: [...s.bp, bp] }))
  }, [patch])

  const setAlertStatus = useCallback(async (id: number, status: AlertStatus, referral?: { to: number; note: string }) => {
    const change = { status, ...(referral ? { referred_to: referral.to, referral_note: referral.note || null } : {}) }
    // row level security turns a refused update into zero rows, not an error
    const rows = must(await db().from('alerts').update(change).eq('id', id).select('*')) as Alert[]
    if (!rows.length) throw new Error('not-allowed')
    patch((s) => ({ ...s, alerts: upsert(s.alerts, rows[0], (a) => a.id) }))
  }, [patch])

  const raiseAlert = useCallback(async (a: Omit<Alert, 'id'>) => {
    const row = must(await db().from('alerts').insert(a).select('*').single()) as Alert
    patch((s) => ({ ...s, alerts: upsert(s.alerts, row, (x) => x.id, true) }))
  }, [patch])

  const reply = useCallback(async (patientId: string, draft: Draft) => {
    const row = must(await db().from('messages').insert({ ...draft, patient_id: patientId, sender: 'clinic' }).select('*').single()) as Msg
    patch((s) => ({ ...s, messages: upsert(s.messages, row, (m) => m.id) }))
    // her reply also goes out as an SMS, through the gateway
    const p = store?.patients.find((x) => x.id === patientId)
    if (p && store) {
      await db().from('outbox').insert({
        channel: draft.kind === 'voice' ? 'voice' : 'sms', purpose: 'reply', to_phone: p.phone, patient_id: p.id,
        body: draft.kind === 'voice' ? 'ক্লিনিকের ভয়েস বার্তা' : (draft.body ?? '').slice(0, 1000),
        status: store.settings.gateway_mode === 'mock' ? 'simulated' : 'queued',
      })
    }
  }, [patch, store])

  const markRead = useCallback(async (patientId: string) => {
    const at = new Date().toISOString()
    patch((s) => ({ ...s, messages: s.messages.map((m) => (m.patient_id === patientId && m.sender === 'mother' && !m.read_at ? { ...m, read_at: at } : m)) }))
    await db().from('messages').update({ read_at: at }).eq('patient_id', patientId).eq('sender', 'mother').is('read_at', null)
  }, [patch])

  const decide = useCallback(async (d: Omit<CareDecision, 'id' | 'decided_at'>) => {
    const row = must(await db().from('care_decisions').insert(d).select('*').single()) as CareDecision
    patch((s) => ({ ...s, decisions: [...s.decisions, row] }))
  }, [patch])

  const recordOutcome = useCallback(async (o: Outcome) => {
    const row = must(await db().from('outcomes').upsert(o).select('*').single()) as Outcome
    patch((s) => ({ ...s, outcomes: upsert(s.outcomes, row, (x) => x.patient_id) }))
  }, [patch])

  const recordVisit = useCallback(async (patientId: string, reading: { systolic: number; diastolic: number } | null, nextVisit: string | null) => {
    const now = new Date().toISOString()
    if (reading) {
      const bp: BpReading = { patient_id: patientId, taken_at: now, source: 'clinic', ...reading }
      must(await db().from('bp_readings').insert(bp))
      patch((s) => ({ ...s, bp: [...s.bp, bp] }))
      // a high reading at the clinic is an alert of its own
      const p = store?.patients.find((x) => x.id === patientId)
      const t = p && triage([], reading, gestWeek(p.lmp))
      if (t) await raiseAlert({ patient_id: patientId, created_at: now, level: t.level, path: null, symptoms: [], bp: `${reading.systolic}/${reading.diastolic}`, rule: t.rule, status: 'open' })
    }
    const change = { last_contact_at: now, ...(nextVisit !== null ? { next_visit_at: nextVisit } : {}) }
    const rows = must(await db().from('patients').update(change).eq('id', patientId).select('*')) as Patient[]
    if (rows[0]) patch((s) => ({ ...s, patients: upsert(s.patients, rows[0], (p) => p.id) }))
  }, [patch, raiseAlert, store])

  // this week's IVR round: every active mother who agreed to calls and has not been called in six days
  const runWeeklyCalls = useCallback(async (onProgress: (done: number, total: number) => void) => {
    if (!store) return { answered: 0, alerts: 0, total: 0 }
    const now = Date.now()
    const recent = new Set(store.checkins.filter((k) => k.path === 1 && now - Date.parse(k.at) < 6 * 86_400_000).map((k) => k.patient_id))
    const outcomeIds = new Set(store.outcomes.map((o) => o.patient_id))
    const due = store.patients.filter((p) => p.consent_calls && gestWeek(p.lmp, now) < 41 && !outcomeIds.has(p.id) && !recent.has(p.id))
    const status = store.settings.gateway_mode === 'mock' ? 'simulated' : 'queued'
    let answered = 0
    let alerts = 0
    for (const [i, p] of due.entries()) {
      const week = gestWeek(p.lmp, now)
      const call = await placeWeeklyCall(p)
      const at = new Date().toISOString()
      await db().from('outbox').insert({ channel: 'voice', purpose: 'weekly_call', to_phone: p.phone, patient_id: p.id, body: callScript(week), status })
      const checkin: Checkin = { patient_id: p.id, at, path: 1, outcome: call.outcome, symptoms: call.symptoms }
      must(await db().from('checkins').insert(checkin))
      patch((s) => ({ ...s, checkins: [...s.checkins, checkin] }))
      if (call.outcome === 'answered') {
        answered++
        const rows = must(await db().from('patients').update({ last_contact_at: at }).eq('id', p.id).select('*')) as Patient[]
        if (rows[0]) patch((s) => ({ ...s, patients: upsert(s.patients, rows[0], (x) => x.id) }))
        const t = call.symptoms.length ? triage(call.symptoms, null, week) : null
        if (t) {
          alerts++
          await raiseAlert({ patient_id: p.id, created_at: at, level: t.level, path: 1, symptoms: call.symptoms, bp: null, rule: t.rule, status: 'open' })
        }
      }
      onProgress(i + 1, due.length)
    }
    return { answered, alerts, total: due.length }
  }, [patch, raiseAlert, store])

  const portalSession = useCallback(async (patientId: string) => {
    return must(await db().rpc('staff_portal_session', { p_patient: patientId })) as string
  }, [])

  return (
    <DataContext.Provider value={{ store, error, enroll, setAlertStatus, raiseAlert, reply, markRead, decide, recordOutcome, recordVisit, runWeeklyCalls, portalSession }}>
      {children}
    </DataContext.Provider>
  )
}

export function useData() {
  const ctx = useContext(DataContext)
  if (!ctx) throw new Error('useData must be used inside DataProvider')
  return ctx
}
