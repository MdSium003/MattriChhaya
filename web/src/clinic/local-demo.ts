import { demoStore, SETTINGS } from '../../scripts/demo-data'
import { gestWeek, type Alert, type Draft, type Msg, type Store } from './model'
import { readMessage } from '../triage/bangla'

export const LOCAL_MOTHER = 'p-001'
export const LOCAL_SESSION = 'local-synthetic-mother'
export const LOCAL_STORE_KEY = 'mattrichhaya-workspace-demo'
const EVENT = 'mattrichhaya-local-workspace'

export function getLocalStore(): Store {
  try {
    const saved = localStorage.getItem(LOCAL_STORE_KEY)
    if (saved) return JSON.parse(saved) as Store
  } catch { /* keep the synthetic demo usable with read-only storage */ }
  return {
    ...demoStore(), messages: [], decisions: [], outcomes: [], facilities: [], outbox: [],
    settings: {
      ...SETTINGS, plan: 'pilot', gateway_mode: 'mock', family_sms_days: 7, reminder_hours: 24,
      pilot_limit: 50, price_per_pregnancy: 250, monthly_fee: 9999, monthly_included: 50, success_fee: 0,
    },
    staff: [], invites: [], usage: [], model: null,
  }
}

export function updateLocalStore(update: (store: Store) => Store) {
  const next = update(getLocalStore())
  localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify(next))
  window.dispatchEvent(new Event(EVENT))
  return next
}

export function listenLocalStore(load: () => void) {
  const storage = (event: StorageEvent) => { if (event.key === LOCAL_STORE_KEY) load() }
  window.addEventListener('storage', storage)
  window.addEventListener(EVENT, load)
  return () => {
    window.removeEventListener('storage', storage)
    window.removeEventListener(EVENT, load)
  }
}

export function localMessage(patientId: string, sender: Msg['sender'], draft: Draft) {
  let level: Alert['level'] | null = null
  updateLocalStore((store) => {
    const patient = store.patients.find((p) => p.id === patientId)
    if (!patient) throw new Error('Demo profile unavailable')
    const at = new Date().toISOString()
    const alertId = Math.max(Date.now(), ...store.alerts.map((a) => a.id + 1))
    const row: Msg = {
      id: crypto.randomUUID(), patient_id: patientId, sender, kind: draft.kind, body: draft.body ?? null,
      audio: draft.audio ?? null, secs: draft.secs ?? null, transcript: draft.transcript ?? null,
      speech_model: draft.speech_model ?? null, speech_review: draft.speech_review ?? false,
      model_signs: draft.model_signs ?? [], path: draft.path ?? null, read_at: null, created_at: at,
    }
    const text = draft.kind === 'text' ? draft.body : draft.speech_review ? null : draft.transcript
    const reading = sender === 'mother' && text ? readMessage(text, gestWeek(patient.lmp)) : null
    const next = reading?.result
    if (next) level = next.level
    return {
      ...store, messages: [...store.messages, row],
      alerts: next ? [{
        ...next, id: alertId, patient_id: patientId, created_at: at, level: next.level, status: 'open',
        path: null, symptoms: reading.signs.map((sign) => sign.code),
        bp: reading.bp ? `${reading.bp.systolic}/${reading.bp.diastolic}` : null,
      }, ...store.alerts] : store.alerts,
    }
  })
  return level
}
