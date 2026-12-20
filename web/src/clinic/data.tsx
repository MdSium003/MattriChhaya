import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { getLocalStore, listenLocalStore, localMessage, updateLocalStore } from './local-demo'
import { placeWeeklyCall } from '../lib/gateway'
import {
  gestWeek, triage,
  type Alert, type AlertStatus, type AuditEntry, type BpReading, type CareDecision, type Checkin, type DropoutModel, type Draft,
  type Facility, type Invite, type Msg, type Outcome, type OutboxItem, type Patient, type Settings, type StaffMember, type Store, type Usage,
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
  missedCall: (patientId: string) => Promise<{ answered: boolean; alert: boolean }>
  portalSession: (patientId: string) => Promise<string>
  saveSettings: (change: Partial<Settings>) => Promise<void>
  saveFacility: (f: Omit<Facility, 'id'> & { id?: number }) => Promise<void>
  removeFacility: (id: number) => Promise<void>
  invite: (email: string, role: StaffMember['role'], name: string, title: string) => Promise<'added' | 'invited'>
  setRole: (userId: string, role: StaffMember['role'] | null) => Promise<void>
  cancelInvite: (email: string) => Promise<void>
  setConsent: (patientId: string, change: { consent_calls?: boolean; consent_family_sms?: boolean }) => Promise<void>
  erase: (patientId: string, confirmName: string) => Promise<void>
  rescore: () => Promise<void>
  audit: (before?: number) => Promise<AuditEntry[]>
  // red alerts that arrived while this page was open, newest first
  incoming: Alert[]
  dismiss: (id: number) => void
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
    must(await db().from('clinics').select('*').single()) as Settings,
  ])
  // the clinic's team, invitations (admins only see these), usage and the dropout model
  const [staff, invites, usage, model] = await Promise.all([
    all<StaffMember>('staff', 'created_at'),
    all<Invite>('staff_invites', 'created_at'),
    must(await db().from('clinic_usage').select('month, enrolled, delivered_here').order('month', { ascending: false })) as Usage[],
    (await db().from('dropout_model').select('*').maybeSingle()).data as DropoutModel | null,
  ])
  return { patients, bp, checkins, alerts, messages, decisions, outcomes, facilities, outbox, settings, staff, invites, usage, model }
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
  const [incoming, setIncoming] = useState<Alert[]>([])
  const patch = useCallback((f: (s: Store) => Store) => setStore((s) => (s ? f(s) : s)), [])
  const dismiss = useCallback((id: number) => setIncoming((list) => list.filter((a) => a.id !== id)), [])

  useEffect(() => {
    if (!supabase) {
      const refresh = () => setStore(getLocalStore())
      refresh()
      return listenLocalStore(refresh)
    }
    let live = true
    load()
      .then((s) => live && setStore(s))
      .catch((e: Error) => live && setError(e.message))

    const channel = supabase
      // a fresh topic each time: a reused channel keeps the listeners it subscribed with
      .channel('clinic-' + crypto.randomUUID())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, ({ new: row }) =>
        row && 'id' in row && patch((s) => ({ ...s, messages: upsert(s.messages, row as Msg, (m) => m.id) })))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'alerts' }, ({ eventType, new: row }) => {
        if (!row || !('id' in row)) return
        patch((s) => ({ ...s, alerts: upsert(s.alerts, row as Alert, (a) => a.id, true) }))
        if (eventType === 'INSERT' && (row as Alert).level === 'red') setIncoming((list) => [row as Alert, ...list].slice(0, 5))
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'outbox' }, ({ new: row }) =>
        patch((s) => ({ ...s, outbox: upsert(s.outbox, row as OutboxItem, (o) => o.id, true) })))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'outbox' }, ({ new: row }) =>
        patch((s) => ({ ...s, outbox: upsert(s.outbox, row as OutboxItem, (o) => o.id, true) })))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'checkins' }, ({ new: row }) =>
        patch((s) => s.checkins.some((k) => k.patient_id === row.patient_id && Date.parse(k.at) === Date.parse(row.at)) ? s : { ...s, checkins: [...s.checkins, row as Checkin] }))
      // every table here must be in the supabase_realtime publication, or the whole channel is refused
      .subscribe((status, err) => {
        if (status === 'CHANNEL_ERROR') console.warn('Live updates unavailable', err?.message)
      })
    return () => {
      live = false
      void supabase?.removeChannel(channel)
    }
  }, [patch])

  const enroll = useCallback(async (p: Patient, bp: BpReading) => {
    if (!supabase) { updateLocalStore((s) => ({ ...s, patients: [...s.patients, p], bp: [...s.bp, bp] })); return }
    must(await db().rpc('enroll_demo_patient', { patient: p, reading: bp }))
    patch((s) => ({ ...s, patients: [...s.patients, p], bp: [...s.bp, bp] }))
  }, [patch])

  const setAlertStatus = useCallback(async (id: number, status: AlertStatus, referral?: { to: number; note: string }) => {
    const change = { status, ...(referral ? { referred_to: referral.to, referral_note: referral.note || null } : {}) }
    if (!supabase) { updateLocalStore((s) => ({ ...s, alerts: s.alerts.map((a) => a.id === id ? { ...a, ...change, handled_at: new Date().toISOString() } : a) })); return }
    // row level security turns a refused update into zero rows, not an error
    const rows = must(await db().from('alerts').update(change).eq('id', id).select('*')) as Alert[]
    if (!rows.length) throw new Error('not-allowed')
    patch((s) => ({ ...s, alerts: upsert(s.alerts, rows[0], (a) => a.id) }))
  }, [patch])

  const raiseAlert = useCallback(async (a: Omit<Alert, 'id'>) => {
    if (!supabase) { updateLocalStore((s) => ({ ...s, alerts: [{ ...a, id: Date.now() }, ...s.alerts] })); return }
    const row = must(await db().from('alerts').insert(a).select('*').single()) as Alert
    patch((s) => ({ ...s, alerts: upsert(s.alerts, row, (x) => x.id, true) }))
  }, [patch])

  const reply = useCallback(async (patientId: string, draft: Draft) => {
    if (!supabase) { localMessage(patientId, 'clinic', draft); return }
    const row = must(await db().from('messages').insert({ ...draft, patient_id: patientId, sender: 'clinic' }).select('*').single()) as Msg
    patch((s) => ({ ...s, messages: upsert(s.messages, row, (m) => m.id) }))
    // her reply also goes out as an SMS, through the gateway
    const p = store?.patients.find((x) => x.id === patientId)
    if (p && store) {
      await db().from('outbox').insert({
        channel: draft.kind === 'voice' ? 'voice' : 'sms', purpose: 'reply', to_phone: p.phone, patient_id: p.id,
        body: draft.kind === 'voice' ? 'ক্লিনিকের ভয়েস বার্তা' : (draft.body ?? '').slice(0, 1000),
        status: store.settings.gateway_mode === 'mock' ? 'simulated' : 'queued',
        provider: store.settings.gateway_mode === 'mock' ? 'mock' : 'provider',
      })
    }
  }, [patch, store])

  const markRead = useCallback(async (patientId: string) => {
    if (!supabase) {
      updateLocalStore((s) => ({ ...s, messages: s.messages.map((m) => m.patient_id === patientId && m.sender === 'mother' ? { ...m, read_at: new Date().toISOString() } : m) }))
      return
    }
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

  // the test gateway plays what the schedule queued: calls get keypad answers, messages are marked sent
  const play = useCallback(async (rows: OutboxItem[], onProgress?: (done: number, total: number) => void) => {
    if (!store) return { answered: 0, alerts: 0, total: 0 }
    let answered = 0
    let alerts = 0
    for (const [i, o] of rows.entries()) {
      const p = store.patients.find((x) => x.id === o.patient_id)
      const at = new Date().toISOString()
      if (o.channel === 'voice' && p) {
        const call = await placeWeeklyCall(p)
        const path = o.purpose === 'callback' ? 2 : 1
        const checkin: Checkin = { patient_id: p.id, at, path, outcome: call.outcome === 'no_answer' ? 'no_answer' : path === 2 ? 'callback' : 'answered', symptoms: call.symptoms }
        must(await db().from('checkins').insert(checkin))
        patch((s) => ({ ...s, checkins: [...s.checkins, checkin] }))
        if (call.outcome === 'answered') {
          answered++
          await db().from('patients').update({ last_contact_at: at }).eq('id', p.id)
          const t = call.symptoms.length ? triage(call.symptoms, null, gestWeek(p.lmp)) : null
          if (t) {
            alerts++
            await raiseAlert({ patient_id: p.id, created_at: at, level: t.level, path, symptoms: call.symptoms, bp: null, rule: t.rule, status: 'open' })
          }
        }
      }
      await db().from('outbox').update({ status: 'simulated', sent_at: at, delivered_at: at }).eq('id', o.id)
      patch((s) => ({ ...s, outbox: upsert(s.outbox, { ...o, status: 'simulated', sent_at: at, delivered_at: at }, (x) => x.id, true) }))
      onProgress?.(i + 1, rows.length)
    }
    return { answered, alerts, total: rows.length }
  }, [patch, raiseAlert, store])

  const queuedForTestGateway = async () =>
    must(await db().from('outbox').select('*').eq('status', 'queued').eq('provider', 'mock').order('scheduled_for')) as OutboxItem[]

  // this week's round, started by staff: the schedule queues it; in test mode it is played here
  const runWeeklyCalls = useCallback(async (onProgress: (done: number, total: number) => void) => {
    if (!store) return { answered: 0, alerts: 0, total: 0 }
    must(await db().rpc('queue_contacts', { p_clinic: store.settings.id, p_force: true }))
    const queued = await queuedForTestGateway()
    patch((s) => ({ ...s, outbox: [...queued.filter((q) => !s.outbox.some((o) => o.id === q.id)), ...s.outbox] }))
    if (store.settings.gateway_mode !== 'mock') return { answered: 0, alerts: 0, total: queued.length }
    const result = await play(queued, onProgress)
    await db().rpc('recompute_dropout', { p_clinic: store.settings.id })
    return result
  }, [patch, play, store])

  // what a missed call starts: a free call-back, placed through the gateway
  const missedCall = useCallback(async (patientId: string) => {
    if (!store) return { answered: false, alert: false }
    const p = store.patients.find((x) => x.id === patientId)!
    const row = must(await db().from('outbox').insert({
      channel: 'voice', purpose: 'callback', to_phone: p.phone, patient_id: p.id,
      body: 'মিসড কলের ফিরতি কল: ১২টি বিপদ সংকেতের প্রশ্ন', status: 'queued',
      provider: store.settings.gateway_mode === 'mock' ? 'mock' : 'provider',
    }).select('*').single()) as OutboxItem
    if (store.settings.gateway_mode !== 'mock') return { answered: false, alert: false }
    const r = await play([row])
    return { answered: r.answered > 0, alert: r.alerts > 0 }
  }, [play, store])

  const saveSettings = useCallback(async (change: Partial<Settings>) => {
    if (!store) return
    const rows = must(await db().from('clinics').update(change).eq('id', store.settings.id).select('*')) as Settings[]
    if (!rows.length) throw new Error('not-allowed')
    patch((s) => ({ ...s, settings: rows[0] }))
  }, [patch, store])

  const saveFacility = useCallback(async (f: Omit<Facility, 'id'> & { id?: number }) => {
    const row = must(await (f.id ? db().from('facilities').update(f).eq('id', f.id) : db().from('facilities').insert(f)).select('*').single()) as Facility
    patch((s) => ({ ...s, facilities: upsert(s.facilities, row, (x) => x.id).sort((a, b) => a.distance_km - b.distance_km) }))
  }, [patch])

  const removeFacility = useCallback(async (id: number) => {
    must(await db().from('facilities').delete().eq('id', id))
    patch((s) => ({ ...s, facilities: s.facilities.filter((f) => f.id !== id) }))
  }, [patch])

  const reloadTeam = useCallback(async () => {
    const [staff, invites] = await Promise.all([all<StaffMember>('staff', 'created_at'), all<Invite>('staff_invites', 'created_at')])
    patch((s) => ({ ...s, staff, invites }))
  }, [patch])

  const invite = useCallback(async (email: string, role: StaffMember['role'], name: string, title: string) => {
    const r = must(await db().rpc('invite_staff', { p_email: email, p_role: role, p_name: name, p_title: title })) as 'added' | 'invited'
    await reloadTeam()
    return r
  }, [reloadTeam])

  const setRole = useCallback(async (userId: string, role: StaffMember['role'] | null) => {
    must(await db().rpc('set_staff_role', { p_user: userId, p_role: role }))
    await reloadTeam()
  }, [reloadTeam])

  const cancelInvite = useCallback(async (email: string) => {
    must(await db().rpc('cancel_invite', { p_email: email }))
    await reloadTeam()
  }, [reloadTeam])

  const setConsent = useCallback(async (patientId: string, change: { consent_calls?: boolean; consent_family_sms?: boolean }) => {
    const rows = must(await db().from('patients').update(change).eq('id', patientId).select('*')) as Patient[]
    if (!rows.length) throw new Error('not-allowed')
    patch((s) => ({ ...s, patients: upsert(s.patients, rows[0], (p) => p.id) }))
  }, [patch])

  const erase = useCallback(async (patientId: string, confirmName: string) => {
    must(await db().rpc('erase_patient', { p_patient: patientId, p_confirm: confirmName }))
    const gone = (x: { patient_id: string | null }) => x.patient_id !== patientId
    patch((s) => ({
      ...s, patients: s.patients.filter((p) => p.id !== patientId), bp: s.bp.filter(gone), checkins: s.checkins.filter(gone),
      alerts: s.alerts.filter(gone), messages: s.messages.filter(gone), decisions: s.decisions.filter(gone),
      outcomes: s.outcomes.filter(gone), outbox: s.outbox.filter(gone),
    }))
  }, [patch])

  const rescore = useCallback(async () => {
    if (!store) return
    must(await db().rpc('recompute_dropout', { p_clinic: store.settings.id }))
    const patients = await all<Patient>('patients', 'enrolled_at')
    patch((s) => ({ ...s, patients }))
  }, [patch, store])

  const audit = useCallback(async (before?: number) => {
    let q = db().from('audit_log').select('*').order('id', { ascending: false }).limit(100)
    if (before) q = q.lt('id', before)
    return must(await q) as AuditEntry[]
  }, [])

  const portalSession = useCallback(async (patientId: string) => {
    return must(await db().rpc('staff_portal_session', { p_patient: patientId })) as string
  }, [])

  return (
    <DataContext.Provider value={{
      store, error, enroll, setAlertStatus, raiseAlert, reply, markRead, decide, recordOutcome, recordVisit, runWeeklyCalls, missedCall,
      portalSession, saveSettings, saveFacility, removeFacility, invite, setRole, cancelInvite, setConsent, erase, rescore, audit, incoming, dismiss,
    }}>
      {children}
    </DataContext.Provider>
  )
}

export function useData() {
  const ctx = useContext(DataContext)
  if (!ctx) throw new Error('useData must be used inside DataProvider')
  return ctx
}
