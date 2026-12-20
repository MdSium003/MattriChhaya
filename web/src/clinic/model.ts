import signCodes from '../triage/signs.json' with { type: 'json' }

/* ------------------------------------------------------------------ *
 *  The clinic's data: the shapes of its records and the rules that
 *  score risk and raise alerts. Every record lives in Supabase.
 *
 *  Self-contained on purpose (type imports only), so the seed script can
 *  use the same rules from Node.
 * ------------------------------------------------------------------ */

export type RiskLevel = 'high' | 'medium' | 'low'
export type Path = 1 | 2 | 3
export type AlertStatus = 'open' | 'called' | 'referred' | 'closed'

export type Patient = {
  id: string
  name_bn: string
  name_en: string
  age: number
  phone: string
  family_phone: string | null
  village: string
  lmp: string // yyyy-mm-dd
  enrolled_at: string
  gravida: number
  parity: number
  history: string[]
  risk_level: RiskLevel
  risk_score: number
  risk_reasons: { code: string; weight: number }[]
  dropout_risk: number
  dropout_reasons: string[]
  consent_calls: boolean
  consent_family_sms: boolean
  consent_data: boolean
  consent_at: string
  last_contact_at: string | null
  is_demo: boolean
  next_visit_at?: string | null
  clinic_id?: string
}

export type BpReading = {
  patient_id: string
  taken_at: string
  systolic: number
  diastolic: number
  source: 'clinic' | 'home'
}

export type Checkin = {
  patient_id: string
  at: string
  path: Path
  outcome: 'answered' | 'no_answer' | 'callback' | 'sms_reply'
  symptoms: string[]
}

export type Alert = {
  id: number
  patient_id: string
  created_at: string
  level: 'red' | 'amber'
  path: Path | null
  symptoms: string[]
  bp: string | null
  rule: string
  status: AlertStatus
  handled_at?: string | null
  referred_to?: number | null
  referral_note?: string | null
  notified_at?: string | null
}

export type Msg = {
  id: string
  patient_id: string
  created_at: string
  sender: 'mother' | 'clinic'
  kind: 'text' | 'voice'
  body: string | null
  audio: string | null
  secs: number | null
  transcript: string | null
  speech_model: string | null
  speech_review: boolean
  model_signs: { code: string; evidence: string }[]
  path: 1 | 2 | null
  read_at: string | null
}

// what a composer hands over before the database gives it an id and a time
export type Draft = Partial<Pick<Msg, 'body' | 'audio' | 'secs' | 'transcript' | 'speech_model' | 'speech_review' | 'model_signs' | 'path'>> & {
  kind: Msg['kind']
}

export type Facility = { id: number; name_bn: string; name_en: string; level: 'comprehensive' | 'basic'; phone: string | null; distance_km: number }

export type CareDecision = {
  id: number
  patient_id: string
  kind: 'aspirin'
  decision: 'prescribed' | 'not_indicated' | 'declined'
  note: string | null
  decided_at: string
}

export type Outcome = {
  patient_id: string
  delivered_on: string
  place: 'this_clinic' | 'other_facility' | 'home' | 'in_transit'
  mode: 'vaginal' | 'caesarean' | 'assisted'
  mother_status: 'well' | 'complication' | 'died'
  baby_status: 'alive' | 'stillbirth' | 'neonatal_death'
  note: string | null
  recorded_at?: string
}

export type OutboxItem = {
  id: number
  created_at: string
  channel: 'sms' | 'voice'
  purpose: 'login_code' | 'doctor_alert' | 'family_alert' | 'weekly_call' | 'callback' | 'reply' | 'family_tips' | 'visit_reminder' | 'owner_report'
  to_phone: string
  patient_id: string | null
  body: string
  status: 'queued' | 'simulated' | 'sent' | 'delivered' | 'failed'
  provider: string
  alert_id?: number | null
  scheduled_for?: string
  sent_at?: string | null
  delivered_at?: string | null
  error?: string | null
}

export type StaffMember = { user_id: string; email: string; name: string; title: string; role: 'admin' | 'doctor' | 'receptionist'; active: boolean; created_at: string }
export type Invite = { email: string; role: StaffMember['role']; name: string; title: string; created_at: string }
export type AuditEntry = { id: number; at: string; actor_email: string | null; patient_id: string | null; table_name: string; row_id: string | null; action: string; changes: Record<string, unknown> | null }
export type Usage = { month: string; enrolled: number; delivered_here: number }
export type DropoutModel = { weights: Record<string, number>; trained_at: string | null; examples: number | null; auc: number | null; note: string | null }

export type Settings = {
  id: string
  owner_phone: string | null
  family_sms_days: number
  reminder_hours: number
  plan: 'pilot' | 'per_pregnancy' | 'monthly'
  pilot_ends: string | null
  pilot_limit: number
  price_per_pregnancy: number
  monthly_fee: number
  monthly_included: number
  success_fee: number
  clinic_name_bn: string
  clinic_name_en: string
  clinic_phone: string | null
  doctor_name: string | null
  doctor_phone: string | null
  weekly_call_day: number
  weekly_call_hour: number
  gateway_mode: 'mock' | 'live'
}

export type Store = {
  patients: Patient[]
  bp: BpReading[]
  checkins: Checkin[]
  alerts: Alert[]
  messages: Msg[]
  decisions: CareDecision[]
  outcomes: Outcome[]
  facilities: Facility[]
  outbox: OutboxItem[]
  settings: Settings
  staff: StaffMember[]
  invites: Invite[]
  usage: Usage[]
  model: DropoutModel | null
}

// the twelve danger signs the voice line listens for
export const SYMPTOMS = signCodes

export const HISTORY = [
  'prior_preeclampsia',
  'chronic_htn',
  'diabetes',
  'kidney',
  'twins',
  'first_pregnancy',
  'bmi_over_30',
  'long_interval',
] as const

const DAY = 86_400_000
const WEEK = 7 * DAY

export const gestWeek = (lmp: string, at: number = Date.now()) =>
  Math.floor((at - new Date(lmp + 'T00:00:00').getTime()) / WEEK)

/* ---------- rules: WHO / NICE style, the reasons always shown ---------- */

// Illustrative risk factors for prioritizing staff review.
const HIGH = new Set(['prior_preeclampsia', 'chronic_htn', 'diabetes', 'kidney'])
const MODERATE = new Set(['first_pregnancy', 'age_over_35', 'bmi_over_30', 'twins', 'long_interval'])

export function scoreRisk(p: { age: number; history: string[] }, bp: { systolic: number; diastolic: number }[]) {
  const reasons: { code: string; weight: number }[] = []
  const hist = new Set(p.history)
  if (p.age >= 35) hist.add('age_over_35')
  if (p.age < 18) hist.add('under_18')
  for (const h of hist) {
    if (HIGH.has(h)) reasons.push({ code: h, weight: 0.3 })
    else if (MODERATE.has(h)) reasons.push({ code: h, weight: 0.12 })
    else if (h === 'under_18') reasons.push({ code: h, weight: 0.1 })
  }
  const last = bp[bp.length - 1]
  const first = bp[0]
  if (last && (last.systolic >= 140 || last.diastolic >= 90)) reasons.push({ code: 'bp_high', weight: 0.35 })
  else if (first && last && bp.length > 1 && last.systolic - first.systolic >= 15) reasons.push({ code: 'bp_rising', weight: 0.2 })
  reasons.sort((a, b) => b.weight - a.weight)
  const score = Math.min(97, Math.round(8 + reasons.reduce((s, r) => s + r.weight, 0) * 100))
  const highCount = reasons.filter((r) => HIGH.has(r.code) || r.code === 'bp_high').length
  const modCount = reasons.filter((r) => MODERATE.has(r.code)).length
  const level: RiskLevel = highCount >= 1 || modCount >= 2 ? 'high' : modCount === 1 || reasons.length > 0 ? 'medium' : 'low'
  return { level, score, reasons }
}

// a red alert needs a rule match; the rule's name is stored with it
export function triage(symptoms: string[], bp: { systolic: number; diastolic: number } | null, week: number) {
  const s = new Set(symptoms)
  if (bp && (bp.systolic >= 160 || bp.diastolic >= 110)) return { level: 'red' as const, rule: 'severe_bp' }
  if (s.has('fits')) return { level: 'red' as const, rule: 'fits' }
  if (s.has('bleeding')) return { level: 'red' as const, rule: 'bleeding' }
  if (week >= 20 && s.has('headache') && (s.has('blurred_vision') || s.has('epigastric_pain'))) return { level: 'red' as const, rule: 'preeclampsia_signs' }
  if (s.has('water_breaking') && week < 37) return { level: 'red' as const, rule: 'preterm_rupture' }
  if (bp && (bp.systolic >= 140 || bp.diastolic >= 90)) return { level: 'amber' as const, rule: 'raised_bp' }
  if (s.has('less_movement')) return { level: 'amber' as const, rule: 'less_movement' }
  if (SYMPTOMS.some((symptom) => s.has(symptom)))
    return { level: 'amber' as const, rule: 'symptom_review' }
  return null
}

// high risk found before 16 weeks: the window for low-dose aspirin (ASPRE, NICE NG133)
export const aspirinDue = (p: Patient, decisions: CareDecision[], now = Date.now()) =>
  p.risk_level === 'high' && gestWeek(p.lmp, now) < 16 && !decisions.some((d) => d.patient_id === p.id && d.kind === 'aspirin')
