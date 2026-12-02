import { create } from 'zustand'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

interface AuthState {
  status: 'loading' | 'signed-out' | 'checking' | 'admin' | 'no-access'
  session: Session | null
  email: string | null
  init: () => () => void
  signInWithEmail: (email: string) => Promise<{ error: string | null }>
  signInWithGoogle: () => Promise<{ error: string | null }>
  signInWithPassword: (email: string, password: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
}

export const useAuth = create<AuthState>()((set) => {
  const resolve = async (session: Session | null) => {
    if (!session) {
      set({ status: 'signed-out', session: null, email: null })
      return
    }
    set({ status: 'checking', session, email: session.user.email ?? null })
    // RLS only lets admins read admin_users, so a row back means "you're in".
    const { data, error } = await supabase.from('admin_users').select('user_id').eq('user_id', session.user.id).maybeSingle()
    set({ status: !error && data ? 'admin' : 'no-access' })
  }
  return {
    status: 'loading',
    session: null,
    email: null,
    init: () => {
      void supabase.auth.getSession().then(({ data }) => resolve(data.session))
      const { data: sub } = supabase.auth.onAuthStateChange((_evt, session) => void resolve(session))
      return () => sub.subscription.unsubscribe()
    },
    signInWithEmail: async (email) => {
      const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } })
      return { error: error?.message ?? null }
    },
    signInWithPassword: async (email, password) => {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      return { error: error?.message ?? null }
    },
    signInWithGoogle: async () => {
      const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin, queryParams: { prompt: 'select_account' } } })
      return { error: error?.message ?? null }
    },
    signOut: async () => {
      await supabase.auth.signOut()
    },
  }
})
