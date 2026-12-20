import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

/* ------------------------------------------------------------------ *
 *  Staff sign-in with Supabase Auth (email and password). The session
 *  is kept by supabase-js; the database only shows patients to users
 *  marked clinic_staff, so the check that matters lives there.
 * ------------------------------------------------------------------ */

export type Staff = { id: string; email: string; name: string; clinic: string; title: string; isStaff: boolean }

type Ctx = {
  ready: boolean
  staff: Staff | null
  signIn: (email: string, password: string) => Promise<string | null>
  signOut: () => Promise<void>
}

const AuthContext = createContext<Ctx | null>(null)

/* Without a Supabase project (local development, or a demo build with no
   keys) the dashboard runs on generated demo data, so any email signs in
   as a demo doctor for this browser tab. Nothing real is behind it. */
const DEMO_KEY = 'mattrichaya-demo-staff'
const demoStaff = (email: string): Staff => ({
  id: 'demo',
  email,
  name: 'Dr. Farhana Ahmed',
  clinic: 'Gazipur clinic',
  title: 'Doctor',
  isStaff: true,
})
const savedDemo = (): Staff | null => {
  try {
    const email = sessionStorage.getItem(DEMO_KEY)
    return email ? demoStaff(email) : null
  } catch {
    return null
  }
}

const toStaff = (s: Session | null): Staff | null => {
  const u = s?.user
  if (!u) return null
  const m = u.user_metadata ?? {}
  return {
    id: u.id,
    email: u.email ?? '',
    name: (m.full_name as string) || (u.email ?? '').split('@')[0],
    clinic: (m.clinic as string) || '',
    title: (m.title as string) || '',
    isStaff: u.app_metadata?.role === 'clinic_staff',
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!supabase)
  const [staff, setStaff] = useState<Staff | null>(() => (supabase ? null : savedDemo()))

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setStaff(toStaff(data.session))
      setReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_e, session) => setStaff(toStaff(session)))
    return () => data.subscription.unsubscribe()
  }, [])

  const signIn = async (email: string, password: string) => {
    if (!supabase) {
      sessionStorage.setItem(DEMO_KEY, email.trim())
      setStaff(demoStaff(email.trim()))
      return null
    }
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (!error) return null
    return error.message.toLowerCase().includes('invalid') ? 'invalid' : error.message
  }
  const signOut = async () => {
    if (!supabase) {
      sessionStorage.removeItem(DEMO_KEY)
      setStaff(null)
      return
    }
    await supabase.auth.signOut()
  }

  return <AuthContext.Provider value={{ ready, staff, signIn, signOut }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}

export function RequireStaff({ children }: { children: ReactNode }) {
  const { ready, staff } = useAuth()
  const loc = useLocation()
  if (!ready) return null
  if (!staff?.isStaff) return <Navigate to="/clinic/login" replace state={{ from: loc.pathname }} />
  return <>{children}</>
}
