import { useState } from 'react'
import { useAuth } from '../store/useAuth'
import { supabaseConfigured } from '../lib/supabase'
import { Button, cx } from '../components/ui'

export function Login() {
  const signIn = useAuth((s) => s.signInWithEmail)
  const signInGoogle = useAuth((s) => s.signInWithGoogle)
  const signInPassword = useAuth((s) => s.signInWithPassword)
  const [password, setPassword] = useState('')
  const [usePw, setUsePw] = useState(false)
  const status = useAuth((s) => s.status)
  const email0 = useAuth((s) => s.email)
  const signOut = useAuth((s) => s.signOut)
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  return (
    <div className="flex min-h-screen items-center justify-center bg-ground px-4">
      <div className="w-full max-w-[380px] rounded-2xl border border-line bg-surface p-6">
        <div className="mb-5 flex items-center gap-3">
          <img src="/logo.png" alt="" className="size-10 object-contain" />
          <div>
            <p className="text-[15px] font-bold tracking-tight">Twista Bro’s HQ</p>
            <p className="text-xs text-muted">Admin sign in</p>
          </div>
        </div>

        {!supabaseConfigured && (
          <p className="rounded-lg bg-bad-tint px-3 py-2 text-[13px] text-bad-ink">The app isn't connected to a database yet (missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).</p>
        )}

        {status === 'no-access' ? (
          <div className="flex flex-col gap-3">
            <p className="text-[13.5px] leading-relaxed">
              <b className="font-semibold">{email0}</b> is signed in but isn't on the admin list. Ask an admin to add the email in Settings → admins, then sign in again.
            </p>
            <Button onClick={() => void signOut()}>Sign out</Button>
          </div>
        ) : sent ? (
          <div className="flex flex-col gap-2">
            <p className="text-[15px] font-semibold">Check your email</p>
            <p className="text-[13.5px] leading-relaxed text-ink-2">
              We sent a sign-in link to <b className="font-semibold">{email}</b>. Open it on this device and you're in. It can take a minute to arrive.
            </p>
            <button type="button" className="mt-2 self-start text-xs text-muted underline" onClick={() => setSent(false)}>
              Use a different email
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
          <Button
            type="button"
            size="lg"
            disabled={busy || !supabaseConfigured}
            onClick={async () => {
              setError(null)
              const r = await signInGoogle()
              if (r.error) setError(r.error)
            }}
          >
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.3l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.2 5.5-4.7 7.2l7.6 5.9c4.4-4.1 6.9-10.1 6.9-17.6z"/><path fill="#FBBC05" d="M10.5 28.6A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.6l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.3 0 11.7-2.1 15.6-5.7l-7.6-5.9c-2.1 1.4-4.8 2.3-8 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>
            Sign in with Google
          </Button>
          <div className="flex items-center gap-2 text-[11px] text-faint"><span className="h-px flex-1 bg-line" />or email a link<span className="h-px flex-1 bg-line" /></div>
          <form
            className="flex flex-col gap-3"
            onSubmit={async (e) => {
              e.preventDefault()
              setBusy(true)
              setError(null)
              const r = usePw ? await signInPassword(email.trim(), password) : await signIn(email.trim())
              setBusy(false)
              if (r.error) setError(r.error)
              else if (!usePw) setSent(true)
            }}
          >
            <label className="flex flex-col gap-1 text-xs text-muted">
              Email
              <input
                type="email"
                required
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@twistabros.com.au"
                className="h-10 rounded-lg border border-[#dcdcd9] px-3 text-[14px] text-ink outline-none focus:border-ink"
              />
            </label>
            {usePw && (
              <label className="flex flex-col gap-1 text-xs text-muted">
                Password
                <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="h-10 rounded-lg border border-[#dcdcd9] px-3 text-[14px] text-ink outline-none focus:border-ink" />
              </label>
            )}
            {error && <p className="text-[12.5px] text-bad-ink">{error}</p>}
            <Button type="submit" variant="primary" size="lg" disabled={busy || !supabaseConfigured} className={cx(busy && 'opacity-70')}>
              {busy ? (usePw ? 'Signing in…' : 'Sending…') : usePw ? 'Sign in' : 'Email me a sign-in link'}
            </Button>
            <button type="button" className="self-start text-[11.5px] text-muted underline" onClick={() => { setUsePw((v) => !v); setError(null) }}>
              {usePw ? 'Use an emailed link instead' : 'I have a password'}
            </button>
            <p className="text-[11.5px] leading-relaxed text-muted">Staff don't sign in here, they get links by text.</p>
          </form>
          </div>
        )}
      </div>
    </div>
  )
}
