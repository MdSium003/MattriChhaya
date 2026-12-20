/* ------------------------------------------------------------------ *
 *  The clinic's data: types, the rules that score risk, and a demo
 *  generator for the showcase.
 *
 *  Self-contained on purpose (type imports only), so the seed script can
 *  run it straight from Node and fill Supabase with the same data the app
 *  shows when it has no backend.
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
}

export type Store = { patients: Patient[]; bp: BpReading[]; checkins: Checkin[]; alerts: Alert[] }

// the twelve danger signs the voice line listens for
export const SYMPTOMS = [
  'headache',
  'blurred_vision',
  'swelling',
  'epigastric_pain',
  'fits',
  'bleeding',
  'water_breaking',
  'less_movement',
  'fever',
  'breathless',
  'vomiting',
  'belly_pain',
] as const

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

// NICE NG133: one high-risk factor, or two moderate ones, means aspirin from 12 weeks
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
  return { level, score, reasons, aspirin: highCount >= 1 || modCount >= 2 }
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
  if (s.has('fever') || s.has('breathless') || s.has('vomiting') || s.has('swelling') || s.has('headache') || s.has('belly_pain'))
    return { level: 'amber' as const, rule: 'symptom_review' }
  return null
}

/* ---------- the demo generator ---------- */

function mulberry32(a: number) {
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const NAMES: [string, string][] = [
  ['শাহানা বেগম', 'Shahana Begum'], ['রুমানা আক্তার', 'Rumana Akter'], ['মরিয়ম খাতুন', 'Moriom Khatun'],
  ['সুমি রানী দাস', 'Sumi Rani Das'], ['নাসরিন সুলতানা', 'Nasrin Sultana'], ['ফাতেমা জোহরা', 'Fatema Zohra'],
  ['তানজিলা ইসলাম', 'Tanjila Islam'], ['লাকী আক্তার', 'Lucky Akter'], ['শিউলি বেগম', 'Shiuli Begum'],
  ['পপি রায়', 'Popy Roy'], ['মুক্তা খাতুন', 'Mukta Khatun'], ['রাবেয়া বসরী', 'Rabeya Bosri'],
  ['জেসমিন নাহার', 'Jesmin Nahar'], ['আফরোজা পারভীন', 'Afroza Parvin'], ['সাথী আক্তার', 'Sathi Akter'],
  ['কল্পনা সরকার', 'Kalpana Sarkar'], ['হালিমা খাতুন', 'Halima Khatun'], ['শারমিন আক্তার', 'Sharmin Akter'],
  ['মাহমুদা হক', 'Mahmuda Haque'], ['রিনা বেগম', 'Rina Begum'], ['ঝুমা দেবনাথ', 'Jhuma Debnath'],
  ['নাজমা আক্তার', 'Najma Akter'], ['সুরাইয়া ইয়াসমিন', 'Suraiya Yasmin'], ['খাদিজা বেগম', 'Khadija Begum'],
  ['মৌসুমী আক্তার', 'Mousumi Akter'], ['বিথী রানী', 'Bithi Rani'], ['আসমা উল হুসনা', 'Asma Ul Husna'],
  ['রোকসানা পারভীন', 'Roksana Parvin'], ['তাসলিমা খাতুন', 'Taslima Khatun'], ['শিল্পী আক্তার', 'Shilpi Akter'],
  ['মিতু রায়', 'Mitu Roy'], ['সাবিনা ইয়াসমিন', 'Sabina Yasmin'], ['দিলরুবা আক্তার', 'Dilruba Akter'],
  ['আঞ্জুমান আরা', 'Anjuman Ara'], ['নূরজাহান বেগম', 'Nurjahan Begum'], ['লিপি বেগম', 'Lipi Begum'],
  ['সুমাইয়া আক্তার', 'Sumaiya Akter'], ['পারুল খাতুন', 'Parul Khatun'], ['রত্না দাস', 'Ratna Das'],
  ['ময়না বেগম', 'Moyna Begum'], ['ইসরাত জাহান', 'Israt Jahan'], ['হাসিনা আক্তার', 'Hasina Akter'],
  ['শাপলা খাতুন', 'Shapla Khatun'], ['জান্নাতুল ফেরদৌস', 'Jannatul Ferdous'], ['কোহিনুর বেগম', 'Kohinur Begum'],
  ['রেশমা আক্তার', 'Reshma Akter'], ['ফারজানা ইয়াসমিন', 'Farzana Yasmin'], ['মর্জিনা খাতুন', 'Morjina Khatun'],
]
const VILLAGES = ['Kaliakair', 'Sreepur', 'Tongi', 'Kapasia', 'Kaliganj', 'Joydebpur', 'Konabari', 'Mouchak']

const iso = (t: number) => new Date(t).toISOString()
const day = (t: number) => iso(t).slice(0, 10)

export function demoStore(now: number = Date.now(), seed = 7): Store {
  const rnd = mulberry32(seed)
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)]
  const between = (a: number, b: number) => a + rnd() * (b - a)
  const store: Store = { patients: [], bp: [], checkins: [], alerts: [] }
  let alertId = 1

  NAMES.forEach(([bn, en], i) => {
    const id = `p-${String(i + 1).padStart(3, '0')}`
    // the first is the showcase story: rising BP from week 20, headaches at 31
    const story = i === 0
    const week = story ? 32 : Math.round(between(9, 38))
    const lmp = now - week * WEEK - Math.floor(rnd() * 6) * DAY
    const enrollWeek = story ? 12 : Math.max(6, Math.min(week - 1, Math.round(between(7, 16))))
    const enrolled = lmp + enrollWeek * WEEK + Math.floor(rnd() * 5) * DAY
    const age = story ? 24 : Math.round(between(17, 38))
    const gravida = story ? 1 : Math.max(1, Math.round(between(0.6, 4.4)))
    const parity = Math.max(0, gravida - 1 - (rnd() < 0.15 ? 1 : 0))

    const history: string[] = []
    if (gravida === 1) history.push('first_pregnancy')
    if (!story) {
      if (rnd() < 0.08) history.push('prior_preeclampsia')
      if (rnd() < 0.07) history.push('chronic_htn')
      if (rnd() < 0.06) history.push('diabetes')
      if (rnd() < 0.03) history.push('twins')
      if (rnd() < 0.12) history.push('bmi_over_30')
      if (gravida > 1 && rnd() < 0.1) history.push('long_interval')
    } else history.push('bmi_over_30')

    // how she tends to answer: most do, some drift away
    const drift = story ? 0.1 : rnd() < 0.22 ? between(0.45, 0.85) : between(0.02, 0.25)
    // a few carry a pre-eclampsia trajectory
    const rising = story || (week > 22 && rnd() < 0.14)
    const sys0 = story ? 118 : Math.round(between(102, 124) + (history.includes('chronic_htn') ? 22 : 0))
    const dia0 = Math.round(sys0 * between(0.6, 0.68))

    // clinic readings every 3 to 5 weeks, and the odd home reading
    const readings: BpReading[] = []
    for (let t = enrolled; t <= now; t += (story ? 4 : between(3, 5)) * WEEK) {
      const w = (t - lmp) / WEEK
      const climb = rising && w > 20 ? (w - 20) * (story ? 2.6 : between(1.8, 3)) : 0
      // the usual mid-pregnancy dip
      const dip = w > 16 && w < 26 ? -3 : 0
      const sys = Math.round(sys0 + climb + dip + between(-4, 4))
      const dia = Math.round(dia0 + climb * 0.65 + dip + between(-3, 3))
      readings.push({ patient_id: id, taken_at: iso(t), systolic: sys, diastolic: dia, source: 'clinic' })
    }
    if (story) readings.push({ patient_id: id, taken_at: iso(now - 2 * DAY), systolic: 152, diastolic: 101, source: 'home' })
    store.bp.push(...readings)

    // weekly calls (path 1), missed calls (path 2), family SMS (path 3)
    let lastContact: number | null = null
    let missedRecent = 0
    for (let t = enrolled + WEEK; t <= now; t += WEEK) {
      const w = Math.floor((t - lmp) / WEEK)
      const recent = now - t < 4 * WEEK
      const fading = recent ? drift * 1.25 : drift
      const answered = rnd() > fading
      const at = t + Math.floor(between(9, 18)) * 3_600_000
      if (at > now) break
      let symptoms: string[] = []
      if (answered) {
        if (story && w >= 30) symptoms = w >= 31 ? ['headache', 'swelling', 'blurred_vision'] : ['headache', 'swelling']
        else if (rnd() < 0.12) symptoms = [pick(SYMPTOMS.filter((s) => s !== 'fits' && s !== 'bleeding'))]
        lastContact = at
      } else if (recent) missedRecent++
      store.checkins.push({ patient_id: id, at: iso(at), path: 1, outcome: answered ? 'answered' : 'no_answer', symptoms })
      const lastBp = readings.filter((r) => new Date(r.taken_at).getTime() <= at).pop() ?? null
      const tri = symptoms.length ? triage(symptoms, null, w) : null
      if (tri) {
        const age = now - at
        store.alerts.push({
          id: alertId++, patient_id: id, created_at: iso(at), level: tri.level, path: 1, symptoms,
          bp: lastBp ? `${lastBp.systolic}/${lastBp.diastolic}` : null, rule: tri.rule,
          status: age < 2 * DAY ? 'open' : age < 6 * DAY ? 'called' : tri.level === 'red' ? 'referred' : 'closed',
        })
      }
      // any-hour missed calls, and the family's SMS replies
      if (rnd() < 0.05 && !story) {
        const at2 = at + between(1, 5) * DAY
        if (at2 < now) {
          const sym = [pick(['less_movement', 'belly_pain', 'fever', 'headache', 'bleeding', 'water_breaking'] as const)]
          store.checkins.push({ patient_id: id, at: iso(at2), path: 2, outcome: 'callback', symptoms: sym })
          lastContact = Math.max(lastContact ?? 0, at2)
          const t2 = triage(sym, null, w)
          if (t2) {
            const a2 = now - at2
            store.alerts.push({ id: alertId++, patient_id: id, created_at: iso(at2), level: t2.level, path: 2, symptoms: sym, bp: null, rule: t2.rule,
              status: a2 < 2 * DAY ? 'open' : a2 < 6 * DAY ? 'called' : t2.level === 'red' ? 'referred' : 'closed' })
          }
        }
      }
      if (rnd() < 0.03 && !story) {
        const at3 = at + between(1, 4) * DAY
        if (at3 < now) {
          const sym = [pick(['swelling', 'vomiting', 'fever', 'breathless'] as const)]
          store.checkins.push({ patient_id: id, at: iso(at3), path: 3, outcome: 'sms_reply', symptoms: sym })
          const a3 = now - at3
          store.alerts.push({ id: alertId++, patient_id: id, created_at: iso(at3), level: 'amber', path: 3, symptoms: sym, bp: null, rule: 'symptom_review',
            status: a3 < 2 * DAY ? 'open' : 'closed' })
        }
      }
    }
    // the story's red alert came in on the missed-call line last night
    if (story) {
      const at = now - 9 * 3_600_000
      const sym = ['headache', 'blurred_vision', 'swelling']
      store.checkins.push({ patient_id: id, at: iso(at), path: 2, outcome: 'callback', symptoms: sym })
      store.alerts.push({ id: alertId++, patient_id: id, created_at: iso(at), level: 'red', path: 2, symptoms: sym, bp: '152/101', rule: 'preeclampsia_signs', status: 'open' })
      store.checkins.push({ patient_id: id, at: iso(at + 600_000), path: 3, outcome: 'sms_reply', symptoms: [] })
      lastContact = at
    }
    // a raised clinic reading is an alert of its own
    const lastR = readings[readings.length - 1]
    if (lastR && !story) {
      const tri = triage([], lastR, Math.floor((new Date(lastR.taken_at).getTime() - lmp) / WEEK))
      if (tri) {
        const a = now - new Date(lastR.taken_at).getTime()
        store.alerts.push({ id: alertId++, patient_id: id, created_at: lastR.taken_at, level: tri.level, path: null, symptoms: [], bp: `${lastR.systolic}/${lastR.diastolic}`, rule: tri.rule,
          status: a < 3 * DAY ? 'open' : 'called' })
      }
    }

    const risk = scoreRisk({ age, history }, readings)
    // the chance she drops out of follow-up, from how she has answered lately
    const dropoutReasons: string[] = []
    if (missedRecent >= 2) dropoutReasons.push('missed_calls')
    if (lastContact === null || now - lastContact > 3 * WEEK) dropoutReasons.push('no_contact')
    if (age < 20 && gravida === 1) dropoutReasons.push('young_first')
    const familyPhone = rnd() < 0.85 || story
    if (!familyPhone) dropoutReasons.push('no_family_phone')
    if (rnd() < 0.18) dropoutReasons.push('lives_far')
    const dropout = Math.min(0.94, Math.max(0.03, drift * 0.7 + missedRecent * 0.05 + dropoutReasons.length * 0.04 + between(-0.06, 0.06)))

    const phone = () => '01' + pick(['3', '5', '7', '8', '9']) + String(Math.floor(between(10_000_000, 99_999_999)))
    store.patients.push({
      id, name_bn: bn, name_en: en, age, phone: phone(), family_phone: familyPhone ? phone() : null,
      village: story ? 'Kaliakair' : pick(VILLAGES), lmp: day(lmp), enrolled_at: iso(enrolled), gravida, parity, history,
      risk_level: risk.level, risk_score: risk.score, risk_reasons: risk.reasons,
      dropout_risk: Math.round(dropout * 1000) / 1000, dropout_reasons: dropoutReasons,
      consent_calls: true, consent_family_sms: familyPhone, consent_data: true, consent_at: iso(enrolled),
      last_contact_at: lastContact === null ? null : iso(lastContact), is_demo: true,
    })
  })
  store.alerts.sort((a, b) => b.created_at.localeCompare(a.created_at))
  return store
}
