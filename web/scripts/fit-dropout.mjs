// Fit the dropout model to the clinic's own history.
//
//   npm run fit:dropout
//
// For every mother, every week of her follow-up becomes one example: her
// features that week (the same ones public.dropout_features computes) and
// whether she then went four weeks without answering anyone. A logistic
// regression is fitted on 80% of mothers, checked on the other 20% (AUC),
// and its weights are written to public.dropout_model, which the nightly
// public.recompute_dropout() uses. On synthetic data the result is only a
// demonstration; refit on real pilot data before trusting it.

import { createClient } from '@supabase/supabase-js'

const db = createClient(process.env.VITE_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } })
const DAY = 86_400_000
const FEATURES = ['missed_calls', 'days_quiet', 'young_first', 'no_family_phone', 'lives_far']

async function all(table, columns) {
  const rows = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select(columns).range(from, from + 999)
    if (error) throw new Error(`${table}: ${error.message}`)
    rows.push(...data)
    if (data.length < 1000) return rows
  }
}

const [patients, checkins, outcomes, current] = await Promise.all([
  all('patients', 'id, enrolled_at, age, gravida, family_phone, dropout_reasons'),
  all('checkins', 'patient_id, at, path, outcome'),
  all('outcomes', 'patient_id, delivered_on'),
  db.from('dropout_model').select('weights').single(),
])
const ended = new Map(outcomes.map((o) => [o.patient_id, Date.parse(o.delivered_on)]))
const byPatient = Map.groupBy(checkins.map((k) => ({ ...k, t: Date.parse(k.at) })), (k) => k.patient_id)

function features(p, t) {
  const ks = byPatient.get(p.id) ?? []
  const lastHeard = Math.max(Date.parse(p.enrolled_at), ...ks.filter((k) => k.outcome !== 'no_answer' && k.t <= t).map((k) => k.t))
  return {
    missed_calls: ks.filter((k) => k.path === 1 && k.outcome === 'no_answer' && k.t > t - 28 * DAY && k.t <= t).length,
    days_quiet: Math.min(60, (t - lastHeard) / DAY),
    young_first: Number(p.age < 20 && p.gravida === 1),
    no_family_phone: Number(!p.family_phone),
    lives_far: Number(p.dropout_reasons.includes('lives_far')),
  }
}

// one example per mother per week, while the following four weeks are known
const examples = []
const now = Date.now()
for (const p of patients) {
  const end = Math.min(now, ended.get(p.id) ?? now) - 28 * DAY
  const ks = byPatient.get(p.id) ?? []
  for (let t = Date.parse(p.enrolled_at) + 28 * DAY; t <= end; t += 7 * DAY) {
    const heard = ks.some((k) => k.outcome !== 'no_answer' && k.t > t && k.t <= t + 28 * DAY)
    examples.push({ id: p.id, x: features(p, t), y: heard ? 0 : 1 })
  }
}
if (examples.length < 50) {
  console.error(`Only ${examples.length} examples; the model needs more history.`)
  process.exit(1)
}

// split by mother, so her weeks never sit on both sides
// and stratify: every fifth mother who ever dropped out, and every fifth who never did
const ids = [...new Set(examples.map((e) => e.id))].sort()
const everOut = new Set(examples.filter((e) => e.y).map((e) => e.id))
const test = new Set([...ids.filter((id) => everOut.has(id)), ...ids.filter((id) => !everOut.has(id))].filter((_, i) => i % 5 === 2))
const train = examples.filter((e) => !test.has(e.id))
const held = examples.filter((e) => test.has(e.id))

// scale each feature for the fit, then fold the scaling back into the weights
const stats = Object.fromEntries(FEATURES.map((f) => {
  const v = train.map((e) => e.x[f])
  const mean = v.reduce((a, b) => a + b, 0) / v.length
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length) || 1
  return [f, { mean, sd }]
}))
const z = (e) => FEATURES.map((f) => (e.x[f] - stats[f].mean) / stats[f].sd)
const sigmoid = (s) => 1 / (1 + Math.exp(-s))

let w = FEATURES.map(() => 0)
let b = 0
const rate = 0.1
// a firm penalty: there are few dropouts to learn from
const l2 = 0.1
for (let epoch = 0; epoch < 2000; epoch++) {
  const gw = w.map(() => 0)
  let gb = 0
  for (const e of train) {
    const x = z(e)
    const err = sigmoid(b + x.reduce((s, v, i) => s + v * w[i], 0)) - e.y
    x.forEach((v, i) => (gw[i] += err * v))
    gb += err
  }
  w = w.map((wi, i) => wi - rate * (gw[i] / train.length + l2 * wi))
  b -= rate * (gb / train.length)
}

// AUC on the held-out mothers: the chance a dropout is scored above a stayer
function auc(rows) {
  const scored = rows.map((e) => ({ s: b + z(e).reduce((s, v, i) => s + v * w[i], 0), y: e.y }))
  const pos = scored.filter((r) => r.y === 1)
  const neg = scored.filter((r) => r.y === 0)
  if (!pos.length || !neg.length) return null
  let wins = 0
  for (const p of pos) for (const n of neg) wins += p.s > n.s ? 1 : p.s === n.s ? 0.5 : 0
  return wins / (pos.length * neg.length)
}

const weights = { ...(current.data?.weights ?? {}) }
weights.bias = b - FEATURES.reduce((s, f, i) => s + (w[i] * stats[f].mean) / stats[f].sd, 0)
FEATURES.forEach((f, i) => (weights[f] = w[i] / stats[f].sd))
const score = auc(held)
const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v * 1000) / 1000]))

const { error } = await db.from('dropout_model').upsert({
  id: true, weights: round(weights), trained_at: new Date().toISOString(), examples: examples.length,
  auc: score === null ? null : Math.round(score * 1000) / 1000,
  note: `Fitted on ${train.length} weeks from ${ids.length - test.size} mothers; missed_visit keeps its starting weight (no history of past appointments).`,
})
if (error) throw new Error(error.message)
const { data: rescored } = await db.rpc('recompute_dropout', { p_clinic: null })
console.log({ examples: examples.length, dropouts: examples.filter((e) => e.y).length, auc: score, weights: round(weights), rescored })
