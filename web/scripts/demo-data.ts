// Synthetic records for the showcase clinic. Used only by scripts/seed.mjs
// to fill Supabase; the app never generates data of its own.

import { gestWeek, scoreRisk, SYMPTOMS, triage, type Alert, type BpReading, type Checkin, type Patient } from '../src/clinic/model.ts'

type Store = { patients: Patient[]; bp: BpReading[]; checkins: Checkin[]; alerts: Alert[] }
const DAY = 86_400_000
const WEEK = 7 * DAY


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

/* ---------- everything else the showcase clinic keeps ---------- */

const DELIVERED: [string, string][] = [
  ['আয়েশা সিদ্দিকা', 'Ayesha Siddika'], ['মনিরা বেগম', 'Monira Begum'], ['সালমা খাতুন', 'Salma Khatun'],
  ['প্রিয়াঙ্কা সাহা', 'Priyanka Saha'], ['রুবিনা আক্তার', 'Rubina Akter'], ['তাহমিনা হক', 'Tahmina Haque'],
  ['নাসিমা বেগম', 'Nasima Begum'], ['শম্পা রানী', 'Shampa Rani'], ['লায়লা আরজুমান', 'Laila Arjuman'],
  ['মাসুমা খানম', 'Masuma Khanam'],
]

// [patient, minutes ago, who, what she or the clinic wrote]
const CONVERSATIONS: [string, number, 'mother' | 'clinic', string | null, number?][] = [
  ['p-001', 3 * 24 * 60, 'clinic', 'শাহানা আপা, গত সপ্তাহের চেকআপে রক্তচাপ একটু বেশি ছিল। মাথাব্যথা বা চোখে ঝাপসা দেখলে সাথে সাথে জানাবেন।'],
  ['p-001', 3 * 24 * 60 - 40, 'mother', 'জি, ঠিক আছে। এখন ভালো আছি।'],
  ['p-001', 150, 'mother', null, 24],
  ['p-001', 146, 'mother', 'সকাল থেকে মাথা খুব ব্যথা করছে, চোখে একটু ঝাপসা লাগছে।'],
  ['p-001', 120, 'clinic', 'আপা, আজই ক্লিনিকে চলে আসুন। ডাক্তার আপনার জন্য অপেক্ষা করছেন। আসার পথে পরিবারের কাউকে সাথে রাখুন।'],
  ['p-002', 300, 'mother', null, 41],
  ['p-002', 296, 'mother', 'অল্প রক্ত যাচ্ছে, কী করব?'],
  ['p-005', 22 * 60, 'mother', 'আজ বাচ্চা আগের মতো নড়ছে না মনে হচ্ছে।'],
  ['p-005', 21 * 60, 'clinic', 'বাম পাশ ফিরে শুয়ে দুই ঘণ্টা গুনে দেখুন। ১০ বারের কম নড়লে এখনই আসুন।'],
  ['p-005', 19 * 60, 'mother', '১২ বার নড়েছে। ধন্যবাদ আপা।'],
  ['p-029', 2 * 24 * 60, 'mother', 'এই মাসের চেকআপে আসতে পারব না, শ্বশুরবাড়ি গেছি। পরের সপ্তাহে আসলে হবে?'],
  ['p-003', 26 * 60, 'mother', null, 18],
  ['p-003', 25 * 60, 'clinic', 'পা উঁচু করে বিশ্রাম নিন। কাল সকালে এসে রক্তচাপ মাপিয়ে যাবেন।'],
]

const RULE_BN: Record<string, string> = {
  severe_bp: 'রক্তচাপ ১৬০/১১০ বা বেশি', fits: 'খিঁচুনি', bleeding: 'রক্তপাত', preeclampsia_signs: 'প্রি-এক্লাম্পসিয়ার লক্ষণ',
  preterm_rupture: '৩৭ সপ্তাহের আগে পানি ভাঙা', raised_bp: 'রক্তচাপ ১৪০/৯০ বা বেশি',
}

export const CLINIC_ID = '00000000-0000-4000-8000-000000000001'

export const SETTINGS = {
  id: CLINIC_ID,
  owner_phone: '01300000003',
  plan: 'pilot',
  pilot_ends: new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10),
  clinic_name_bn: 'গাজীপুর মাতৃসেবা ক্লিনিক',
  clinic_name_en: 'Gazipur Maternity Clinic',
  clinic_phone: '01300000001',
  doctor_name: 'ডা. ফারহানা আহমেদ',
  doctor_phone: '01300000002',
  weekly_call_day: 4,
  weekly_call_hour: 19,
  gateway_mode: 'mock',
}

// referral destinations; distances are approximate, from the clinic
export const FACILITIES = [
  { name_bn: 'শহীদ তাজউদ্দীন আহমদ মেডিকেল কলেজ হাসপাতাল', name_en: 'Shaheed Tajuddin Ahmad Medical College Hospital', level: 'comprehensive', phone: null, distance_km: 6.5 },
  { name_bn: 'কালিয়াকৈর উপজেলা স্বাস্থ্য কমপ্লেক্স', name_en: 'Kaliakair Upazila Health Complex', level: 'basic', phone: null, distance_km: 18 },
  { name_bn: 'শ্রীপুর উপজেলা স্বাস্থ্য কমপ্লেক্স', name_en: 'Sreepur Upazila Health Complex', level: 'basic', phone: null, distance_km: 27 },
  { name_bn: 'কাপাসিয়া উপজেলা স্বাস্থ্য কমপ্লেক্স', name_en: 'Kapasia Upazila Health Complex', level: 'basic', phone: null, distance_km: 34 },
]

// what the gateway sent for each red alert, once the alerts have their ids
export const alertSms = (patients: Patient[], alerts: (Alert & { id: number })[]) => alerts
  .filter((a) => a.level === 'red')
  .map((a) => ({
    clinic_id: CLINIC_ID, alert_id: a.id, created_at: a.created_at, channel: 'sms', purpose: 'doctor_alert', to_phone: SETTINGS.doctor_phone,
    patient_id: a.patient_id, status: 'simulated', provider: 'mock', sent_at: a.notified_at, delivered_at: a.notified_at,
    body: 'মাতৃছায়া লাল সতর্কতা: ' + (patients.find((p) => p.id === a.patient_id)?.name_bn ?? '') + ' · ' + (RULE_BN[a.rule] ?? a.rule),
  }))

export function seedData(now: number = Date.now()) {
  const store = demoStore(now)
  const rnd = mulberry32(19)
  const between = (a: number, b: number) => a + rnd() * (b - a)
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)]
  const phone = () => '01' + pick(['3', '5', '7', '8', '9']) + String(Math.floor(between(10_000_000, 99_999_999)))
  const at10 = (t: number) => { const d = new Date(t); d.setHours(10, 0, 0, 0); return d.toISOString() }

  // mothers followed to the end of pregnancy, and how each birth went
  const outcomes: Record<string, unknown>[] = []
  DELIVERED.forEach(([bn, en], i) => {
    const id = `p-${String(NAMES.length + i + 1).padStart(3, '0')}`
    const lmp = now - Math.round(between(42, 50)) * WEEK
    const enrolled = lmp + Math.round(between(8, 17)) * WEEK
    const age = Math.round(between(19, 36))
    const gravida = Math.max(1, Math.round(between(0.6, 3.4)))
    const history = gravida === 1 ? ['first_pregnancy'] : rnd() < 0.15 ? ['chronic_htn'] : []
    const delivered = lmp + Math.round(between(37, 41)) * WEEK
    const readings: BpReading[] = []
    const sys0 = Math.round(between(104, 122)) + (history.includes('chronic_htn') ? 20 : 0)
    // a full course of care for most, a few who dropped away after the first visits
    const visits = rnd() < 0.75 ? 6 : 2
    for (let v = 0, t = enrolled; v < visits && t < delivered; v++, t += 4 * WEEK) {
      readings.push({ patient_id: id, taken_at: new Date(t).toISOString(), systolic: Math.round(sys0 + between(-4, 6)), diastolic: Math.round(sys0 * 0.64 + between(-3, 3)), source: 'clinic' })
    }
    store.bp.push(...readings)
    for (let t = enrolled + WEEK; t < delivered; t += WEEK) {
      store.checkins.push({ patient_id: id, at: new Date(t + 19 * 3_600_000).toISOString(), path: 1, outcome: rnd() < 0.8 ? 'answered' : 'no_answer', symptoms: [] })
    }
    const risk = scoreRisk({ age, history }, readings)
    store.patients.push({
      id, name_bn: bn, name_en: en, age, phone: phone(), family_phone: phone(), village: pick(['Kaliakair', 'Sreepur', 'Tongi', 'Kapasia']),
      lmp: new Date(lmp).toISOString().slice(0, 10), enrolled_at: new Date(enrolled).toISOString(), gravida, parity: gravida - 1, history,
      risk_level: risk.level, risk_score: risk.score, risk_reasons: risk.reasons, dropout_risk: 0.05, dropout_reasons: [],
      consent_calls: true, consent_family_sms: true, consent_data: true, consent_at: new Date(enrolled).toISOString(),
      last_contact_at: new Date(delivered - WEEK).toISOString(), is_demo: true,
    })
    const r = rnd()
    outcomes.push({
      patient_id: id, delivered_on: new Date(delivered).toISOString().slice(0, 10),
      place: r < 0.7 ? 'this_clinic' : r < 0.9 ? 'other_facility' : 'home',
      mode: rnd() < 0.45 ? 'caesarean' : 'vaginal',
      mother_status: i === 3 ? 'complication' : 'well', baby_status: 'alive', note: null,
      recorded_at: new Date(delivered + 2 * DAY).toISOString(),
    })
  })

  // the next clinic visit: four weeks after the last one, in the morning
  const next: Record<string, string> = {}
  for (const p of store.patients) {
    if (gestWeek(p.lmp, now) >= 41) continue
    const last = store.bp.filter((r) => r.patient_id === p.id && r.source === 'clinic').map((r) => Date.parse(r.taken_at)).sort().at(-1) ?? now
    let t = last + 28 * DAY
    if (t < now) t = now + Math.round(between(1, 6)) * DAY
    next[p.id] = at10(t)
  }
  for (const p of store.patients) p.next_visit_at = next[p.id] ?? null

  // aspirin, considered for every high-risk mother enrolled before 16 weeks
  // who is past that window now; the ones still inside it are left for the doctor
  const decisions = store.patients
    .filter((p) => p.risk_level === 'high' && gestWeek(p.lmp, Date.parse(p.enrolled_at)) < 16 && gestWeek(p.lmp, now) >= 16)
    .map((p) => ({
      patient_id: p.id, kind: 'aspirin', decision: rnd() < 0.8 ? 'prescribed' : 'not_indicated', note: null,
      decided_at: new Date(Date.parse(p.enrolled_at) + Math.round(between(0, 3)) * DAY).toISOString(),
    }))

  const messages = CONVERSATIONS.map(([patient_id, ago, sender, body, secs]) => ({
    patient_id, sender, kind: body === null ? 'voice' : 'text', body, secs: secs ?? null,
    created_at: new Date(now - ago * 60_000).toISOString(),
    // the clinic has already answered the mothers whose last word is older than its reply
    read_at: ['p-005', 'p-003'].includes(patient_id) || sender === 'clinic' ? new Date(now - 18 * 60 * 60_000).toISOString() : null,
  }))

  // the doctor's phone got each red alert within a few minutes
  for (const a of store.alerts) {
    if (a.level === 'red') a.notified_at = new Date(Date.parse(a.created_at) + between(0.3, 4) * 60_000).toISOString()
  }
  for (const p of store.patients) p.clinic_id = CLINIC_ID

  // when the clinic acted on each alert it has closed: within hours, mostly
  for (const a of store.alerts) {
    if (a.status !== 'open') a.handled_at = new Date(Date.parse(a.created_at) + between(0.3, a.level === 'red' ? 5 : 20) * 3_600_000).toISOString()
  }

  return { ...store, outcomes, decisions, messages }
}
