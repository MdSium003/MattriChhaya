import { readFile } from 'node:fs/promises'
import { findSigns } from '../src/triage/bangla.ts'

const endpoint = process.env.EVAL_AI_URL || 'http://127.0.0.1:5173'
const rows = JSON.parse(await readFile(new URL('../tests/fixtures/bangla-reports.json', import.meta.url)))
const metrics = Object.fromEntries(['rules', 'llm', 'agreement'].map((key) => [key, { tp: 0, fp: 0, fn: 0 }]))

async function post(path, body, type) {
  const headers = { 'Content-Type': type, 'X-Mattri-Demo': '1' }
  if (process.env.MATRI_AI_KEY) headers['X-Mattri-Key'] = process.env.MATRI_AI_KEY
  const response = await fetch(new URL('/api/ai/' + path, endpoint), {
    method: 'POST', headers, body, signal: AbortSignal.timeout(175000),
  })
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`)
  return response.json()
}

function count(method, predictions, labels) {
  const counts = metrics[method]
  for (const code of predictions) counts[labels.includes(code) ? 'tp' : 'fp']++
  for (const code of labels) if (!predictions.includes(code)) counts.fn++
}

const words = (text) => text.normalize('NFC').toLowerCase().replace(/[\p{P}\p{S}]/gu, ' ').trim().split(/\s+/).filter(Boolean)
function edits(reference, hypothesis) {
  let previous = Array.from({ length: hypothesis.length + 1 }, (_, i) => i)
  for (const word of reference) {
    const next = [previous[0] + 1]
    for (let j = 0; j < hypothesis.length; j++) {
      next.push(Math.min(previous[j] + Number(word !== hypothesis[j]), previous[j + 1] + 1, next[j] + 1))
    }
    previous = next
  }
  return previous.at(-1)
}

const audioTask = async () => {
  if (!process.env.EVAL_AUDIO_DIR) return null
  let errors = 0
  let referenceWords = 0
  let review = 0
  let samples = 0
  for (const row of rows.filter((item) => item.audio)) {
    const bytes = await readFile(`${process.env.EVAL_AUDIO_DIR}/${row.id}.wav`)
    const speech = await post('transcribe', bytes, 'audio/wav')
    if (speech.status === 'review') review++
    const reference = words(row.text)
    errors += edits(reference, words(speech.transcript))
    referenceWords += reference.length
    samples++
  }
  return { samples, errors, referenceWords, wer: errors / referenceWords, review }
}

const textTask = async () => {
  for (const row of rows) {
    const local = findSigns(row.text).map((s) => s.code)
    const remote = await post('extract', JSON.stringify({ text: row.text }), 'application/json')
    if (remote.status !== 'ok') throw new Error(`LLM unavailable for ${row.id}`)
    const llm = [...new Set(remote.signs.map((sign) => sign.code))]
    count('rules', local, row.signs)
    count('llm', llm, row.signs)
    count('agreement', local.filter((code) => llm.includes(code)), row.signs)
  }
}

const [audio] = await Promise.all([audioTask(), textTask()])
for (const result of Object.values(metrics)) {
  result.precision = result.tp / (result.tp + result.fp || 1)
  result.recall = result.tp / (result.tp + result.fn || 1)
}
console.log(JSON.stringify({ messages: rows.length, symptoms: metrics, audio }, null, 2))
