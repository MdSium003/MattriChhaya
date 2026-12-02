import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

// null until .env.local holds the project's URL and anon key
export const supabase: SupabaseClient | null = url && anonKey ? createClient(url, anonKey) : null

export type PilotRequest = {
  clinic_name: string
  contact_name: string
  phone: string
  district: string
  monthly_volume: string
  lang: string
}
