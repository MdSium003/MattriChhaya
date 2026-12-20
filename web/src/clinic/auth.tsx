import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

/* ------------------------------------------------------------------ *
 *  Staff sign-in with Supabase Auth (email and password). The session
 *  is kept by supabase-js; the database only shows patients to users
 *  marked clinic_staff, so the check that matters lives there.
 * ------------------------------------------------------------------ */

export type Role = 'admin' | 'doctor' | 'receptionist'
export type Staff = { id: string; email: string; name: string; clinic: string; clinicId: string | null; title: string; role: Role; isStaff: boolean }

type Ctx = {
  ready: boolean
  staff: Staff | null
  signIn: (email: string, password: string) => Promise<string | null>
  signUp: (email: string, password: string, name: string) => Promise<'confirm' | 'ok' | string>
  signOut: () => Promise<void>
}

const DEMO_KEY = 'mattrichhaya-local-staff'
const demoStaff: Staff = {
  id: 'local', email: 'demo@example.test', name: 'Demo clinician', clinic: 'Gazipur Maternity Clinic',
  clinicId: null, title: 'Demo', role: 'doctor', isStaff: true,
}

const AuthContext = createContext<Ctx | null>(null)

const toStaff = (s: Session | null): Staff | null => {
  const u = s?.user
  if (!u) return null
  const m = u.user_metadata ?? {}
  return {
    id: u.id,
    email: u.email ?? '',
    name: (m.full_name as string) || (u.email ?? '').split('@')[0],
    clinic: (m.clinic as string) || '',
    clinicId: (u.app_metadata?.clinic_id as string) || null,
    title: (m.title as string) || '',
    role: ((u.app_metadata?.staff_role as Role) || 'doctor'),
    isStaff: u.app_metadata?.role === 'clinic_staff',
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!supabase)
  const [staff, setStaff] = useState<Staff | null>(() => !supabase && sessionStorage.getItem(DEMO_KEY) ? demoStaff : null)

  useEffect(() => {
    if (!supabase) return
    // refresh once, so a role or clinic granted since the last visit applies now
    supabase.auth.getSession().then(async ({ data }) => {
      const fresh = data.session ? (await supabase!.auth.refreshSession()).data.session ?? data.session : null
      setStaff(toStaff(fresh))
      setReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_e, session) => setStaff(toStaff(session)))
    return () => data.subscription.unsubscribe()
  }, [])

  const signIn = async (email: string, password: string) => {
    if (!supabase) {
      sessionStorage.setItem(DEMO_KEY, '1')
      setStaff(demoStaff)
      return null
    }
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (!error) return null
    return error.message.toLowerCase().includes('invalid') ? 'invalid' : error.message
  }
  // an invited staff member creates their own password; the invitation grants the access
  const signUp = async (email: string, password: string, name: string) => {
    if (!supabase) return 'not-configured'
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { full_name: name.trim() } } })
    if (error) return error.message
    return data.session ? 'ok' : 'confirm'
  }
  const signOut = async () => {
    if (!supabase) {
      sessionStorage.removeItem(DEMO_KEY)
      setStaff(null)
    } else await supabase.auth.signOut()
  }

  return <AuthContext.Provider value={{ ready, staff, signIn, signUp, signOut }}>{children}</AuthContext.Provider>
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
