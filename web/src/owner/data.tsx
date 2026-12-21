import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import type { Terms } from '../clinic/bills'
import type { Usage } from '../clinic/model'

/* Everything the owner sees comes from one call, owner_overview(), which the
   database answers only for platform owners; each action is its own call. */

export type SmsState = { status: 'simulated' | 'queued' | 'sent' | 'delivered' | 'failed'; at: string; error: string | null }

export type Application = {
  id: string
  created_at: string
  clinic_name: string
  contact_name: string
  phone: string
  district: string
  monthly_volume: string
  lang: 'bn' | 'en'
  status: 'pending' | 'approved' | 'rejected'
  decided_at: string | null
  reason: string | null
  clinic_id: string | null
  admin_email: string | null
  sms: SmsState | null
}

export type OwnerClinic = Terms & {
  id: string
  created_at: string
  clinic_name_bn: string
  clinic_name_en: string
  owner_phone: string | null
  doctor_phone: string | null
  gateway_mode: 'mock' | 'live'
  pilot_ends: string | null
  mothers: number
  ongoing: number
  open_red: number
  staff: number
  admins: string[]
  invited: string[]
  usage: Usage[]
  paid: number
  last_paid_on: string | null
}

export type Overview = {
  platform: { gateway_mode: 'mock' | 'live'; site_url: string }
  applications: Application[]
  clinics: OwnerClinic[]
}

type Ctx = {
  data: Overview | null
  error: boolean
  reload: () => Promise<void>
  approve: (id: string, email: string) => Promise<void>
  reject: (id: string, reason: string) => Promise<void>
  setPlan: (clinic: string, plan: Terms['plan'], pilotEnds: string | null) => Promise<void>
  recordPayment: (clinic: string, amount: number, note: string) => Promise<void>
  setGateway: (mode: 'mock' | 'live') => Promise<void>
}

const OwnerContext = createContext<Ctx | null>(null)

// the database's own words become a short code the page can translate
export class OwnerError extends Error {}
const call = async (fn: string, args?: Record<string, unknown>) => {
  const { data, error } = await supabase!.rpc(fn, args)
  if (error) {
    const m = error.message
    throw new OwnerError(m.includes('another clinic') ? 'taken' : m.includes('Already decided') ? 'decided' : 'failed')
  }
  return data
}

export function OwnerData({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Overview | null>(null)
  const [error, setError] = useState(false)

  const reload = useCallback(async () => {
    try {
      setData((await call('owner_overview')) as Overview)
      setError(false)
    } catch {
      setError(true)
    }
  }, [])
  useEffect(() => {
    reload()
  }, [reload])

  const act = (fn: string) => async (args: Record<string, unknown>) => {
    await call(fn, args)
    await reload()
  }
  const value: Ctx = {
    data,
    error,
    reload,
    approve: (id, email) => act('owner_approve')({ p_request: id, p_email: email }),
    reject: (id, reason) => act('owner_reject')({ p_request: id, p_reason: reason }),
    setPlan: (clinic, plan, pilotEnds) => act('owner_set_plan')({ p_clinic: clinic, p_plan: plan, p_pilot_ends: pilotEnds }),
    recordPayment: (clinic, amount, note) => act('owner_record_payment')({ p_clinic: clinic, p_amount: amount, p_note: note }),
    setGateway: (mode) => act('owner_set_gateway')({ p_mode: mode }),
  }
  return <OwnerContext.Provider value={value}>{children}</OwnerContext.Provider>
}

export function useOwner() {
  const ctx = useContext(OwnerContext)
  if (!ctx) throw new Error('useOwner must be used inside OwnerData')
  return ctx
}

// the SMS the database will send, shown before the owner decides (same words as step11)
export function approvalSms(a: Application, email: string, site: string) {
  const name = a.clinic_name.slice(0, 80)
  return a.lang === 'en'
    ? `MattriChhaya: the pilot for "${name}" is approved. Create your account at ${site}/clinic/signup with ${email || '…'}.`
    : `মাতৃছায়া: "${name}"-এর পাইলট আবেদন অনুমোদিত হয়েছে। ${site}/clinic/signup খুলে ${email || '…'} দিয়ে অ্যাকাউন্ট খুলুন।`
}
export function rejectionSms(a: Application, reason: string) {
  const name = a.clinic_name.slice(0, 80)
  const why = reason.trim().replace(/\s+/g, ' ') || '…'
  return a.lang === 'en'
    ? `MattriChhaya: sorry, we cannot start the pilot for "${name}" now. Reason: ${why}`
    : `মাতৃছায়া: দুঃখিত, "${name}"-এর পাইলট এখন শুরু করা যাচ্ছে না। কারণ: ${why}`
}
