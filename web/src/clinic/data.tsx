import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { demoStore, type Alert, type AlertStatus, type BpReading, type Patient, type Store } from './model'

/* ------------------------------------------------------------------ *
 *  One load of the whole clinic, shared by every page, read as the
 *  signed-in staff member. Without a Supabase project configured (local
 *  development only) it builds the same records in the browser.
 * ------------------------------------------------------------------ */

type Ctx = {
  store: Store | null
  error: string | null
  enroll: (p: Patient, bp: BpReading) => Promise<void>
  setAlertStatus: (id: number, status: AlertStatus) => Promise<void>
  raiseAlert: (a: Omit<Alert, 'id'>) => Promise<void>
}

const DataContext = createContext<Ctx | null>(null)

async function load(): Promise<Store> {
  const db = supabase!
  const all = async <T,>(table: string, order: string) => {
    const { data, error } = await db.from(table).select('*').order(order).range(0, 9999)
    if (error) throw new Error(error.message)
    return data as T[]
  }
  const [patients, bp, checkins, alerts] = await Promise.all([
    all<Store['patients'][number]>('patients', 'id'),
    all<BpReading>('bp_readings', 'taken_at'),
    all<Store['checkins'][number]>('checkins', 'at'),
    all<Store['alerts'][number]>('alerts', 'created_at'),
  ])
  alerts.reverse()
  return { patients, bp, checkins, alerts }
}

export function DataProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<Store | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    if (!supabase) {
      setStore(demoStore())
      return
    }
    load()
      .then((s) => live && setStore(s))
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [])

  const enroll = useCallback(async (p: Patient, bp: BpReading) => {
    if (supabase) {
      const a = await supabase.from('patients').insert(p)
      if (a.error) throw new Error(a.error.message)
      const b = await supabase.from('bp_readings').insert(bp)
      if (b.error) throw new Error(b.error.message)
    }
    setStore((s) => (s ? { ...s, patients: [...s.patients, p], bp: [...s.bp, bp] } : s))
  }, [])

  const setAlertStatus = useCallback(async (id: number, status: AlertStatus) => {
    let handledAt = new Date().toISOString()
    if (supabase) {
      // row level security turns a refused update into zero rows, not an error
      const { data, error } = await supabase.from('alerts').update({ status }).eq('id', id).select('handled_at')
      if (error) throw new Error(error.message)
      if (!data?.length) throw new Error('not-allowed')
      handledAt = (data[0].handled_at as string | null) ?? handledAt
    }
    setStore((s) => (s ? { ...s, alerts: s.alerts.map((a) => (a.id === id ? { ...a, status, handled_at: handledAt } : a)) } : s))
  }, [])

  const raiseAlert = useCallback(async (a: Omit<Alert, 'id'>) => {
    let id = Date.now()
    if (supabase) {
      const { data, error } = await supabase.from('alerts').insert(a).select('id').single()
      if (error) throw new Error(error.message)
      id = data.id as number
    }
    setStore((s) => (s ? { ...s, alerts: [{ ...a, id }, ...s.alerts] } : s))
  }, [])

  return <DataContext.Provider value={{ store, error, enroll, setAlertStatus, raiseAlert }}>{children}</DataContext.Provider>
}

export function useData() {
  const ctx = useContext(DataContext)
  if (!ctx) throw new Error('useData must be used inside DataProvider')
  return ctx
}
