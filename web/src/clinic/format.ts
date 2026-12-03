import type { Lang } from '../content'
import { clinicCopy } from './copy'
import type { Patient } from './model'

const loc = (lang: Lang) => (lang === 'bn' ? 'bn-BD' : 'en-GB')

export const num = (lang: Lang, n: number, digits = 0) =>
  new Intl.NumberFormat(loc(lang), { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n)

export const pct = (lang: Lang, share: number) => num(lang, Math.round(share * 100)) + (lang === 'bn' ? '%' : '%')

// Bangla digits for phone numbers and readings, kept as plain digit swaps
export const digits = (lang: Lang, s: string) =>
  lang === 'bn' ? s.replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]) : s

export function ago(lang: Lang, iso: string, now = Date.now()) {
  const s = (new Date(iso).getTime() - now) / 1000
  const rtf = new Intl.RelativeTimeFormat(loc(lang), { numeric: 'auto' })
  const a = Math.abs(s)
  if (a < 3600) return rtf.format(Math.round(s / 60), 'minute')
  if (a < 86400) return rtf.format(Math.round(s / 3600), 'hour')
  if (a < 86400 * 14) return rtf.format(Math.round(s / 86400), 'day')
  return rtf.format(Math.round(s / (86400 * 7)), 'week')
}

export const date = (lang: Lang, iso: string, withYear = false) =>
  new Intl.DateTimeFormat(loc(lang), { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) }).format(new Date(iso))

export const today = (lang: Lang) =>
  new Intl.DateTimeFormat(loc(lang), { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())

export const name = (lang: Lang, p: Patient) => (lang === 'bn' ? p.name_bn : p.name_en)
export const village = (lang: Lang, v: string) => clinicCopy[lang].village[v] ?? v
