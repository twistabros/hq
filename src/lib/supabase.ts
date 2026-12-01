import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabaseConfigured = !!url && !!key

/** Temporary: skip the admin sign-in entirely (the database has matching open policies). */
export const OPEN_ACCESS = import.meta.env.VITE_OPEN_ACCESS === '1'

export const supabase = createClient(url ?? 'https://unconfigured.supabase.co', key ?? 'unconfigured', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})

/** Public site origin for links we put in text messages. */
export const SITE = (import.meta.env.VITE_SITE_URL as string | undefined) ?? (typeof window !== 'undefined' ? window.location.origin : '')
