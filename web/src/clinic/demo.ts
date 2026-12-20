import { ME, saidOf, type Msg } from '../messages'
import { readMessage } from '../triage/bangla'
import { demoStore, gestWeek, type Alert, type AlertStatus, type Store } from './model'

const KEY = 'mattrichaya-clinic-demo-v1'
type Demo = { store: Store; statuses: Record<number, { status: AlertStatus; handled_at: string }> }

export function readDemo(): Demo {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved) return JSON.parse(saved) as Demo
  } catch {
    // Storage can be unavailable in a private browser.
  }
  return { store: demoStore(Math.floor(Date.now() / 86_400_000) * 86_400_000), statuses: {} }
}

export function saveDemo(demo: Demo) {
  localStorage.setItem(KEY, JSON.stringify(demo))
}

export function withDemoReports(demo: Demo, messages: Msg[]): Store {
  const patient = demo.store.patients.find((p) => p.id === ME)
  const reports: Alert[] = []
  const checkins = [...demo.store.checkins]
  for (const message of messages) {
    if (!patient || message.thread !== ME || message.from !== 'mother' || !message.demoEvent) continue
    const reading = readMessage(saidOf(message), gestWeek(patient.lmp, Date.parse(message.at)))
    const symptoms = reading.signs.map((sign) => sign.code)
    if (message.path) {
      checkins.push({
        patient_id: ME, at: message.at, path: message.path,
        outcome: message.path === 1 ? 'answered' : 'callback', symptoms,
      })
    }
    if (!reading.result) continue
    const id = -message.demoEvent
    reports.push({
      id, patient_id: ME, created_at: message.at, ...reading.result,
      path: message.path ?? null, symptoms,
      bp: reading.bp ? `${reading.bp.systolic}/${reading.bp.diastolic}` : null,
      status: 'open',
    })
  }
  return {
    ...demo.store, checkins,
    alerts: [...demo.store.alerts, ...reports].map((alert) => ({ ...alert, ...demo.statuses[alert.id] }))
      .sort((a, b) => b.created_at.localeCompare(a.created_at)),
  }
}
