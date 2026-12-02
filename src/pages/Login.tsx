import { useState } from 'react'
import { useAuth } from '../store/useAuth'
import { supabaseConfigured } from '../lib/supabase'
import { Button, cx } from '../components/ui'

export function Login() {
  const signIn = useAuth((s) => s.signInWithEmail)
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
            <p className="text-[15px] font-bold tracking-tight">Twista Bros HQ</p>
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
          <form
            className="flex flex-col gap-3"
            onSubmit={async (e) => {
              e.preventDefault()
              setBusy(true)
              setError(null)
              const r = await signIn(email.trim())
              setBusy(false)
              if (r.error) setError(r.error)
              else setSent(true)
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
            {error && <p className="text-[12.5px] text-bad-ink">{error}</p>}
            <Button type="submit" variant="primary" size="lg" disabled={busy || !supabaseConfigured} className={cx(busy && 'opacity-70')}>
              {busy ? 'Sending…' : 'Email me a sign-in link'}
            </Button>
            <p className="text-[11.5px] leading-relaxed text-muted">No password. Staff don't sign in here, they get links by text.</p>
          </form>
        )}
      </div>
    </div>
  )
}
