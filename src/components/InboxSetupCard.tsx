import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'
import { useInbox, type InboxState } from '../store/useInbox'
import { Button, Card, CardHeader, cx } from './ui'

const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly'

/** Account page: connect the Gmail that holds a copy of the business mailbox. Read-only; HQ never sends from it. */
export function InboxSetupCard() {
  const inbox = (useStore((s) => s.settings.inbox) ?? {}) as InboxState
  const { connect, disconnect, syncNow, syncing } = useInbox()
  const [params, setParams] = useSearchParams()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const connected = !!inbox.email && !!inbox.connected_at && !inbox.disconnected_at
  const handled = useRef(false)

  // Back from Google with ?inbox=connect: the session carries the refresh token once. Save it, then pull mail.
  useEffect(() => {
    if (params.get('inbox') !== 'connect' || handled.current) return
    handled.current = true
    let done = false
    const finish = async (token: string | null | undefined, email: string | undefined) => {
      if (done) return
      done = true
      setBusy(true)
      const err = !token ? 'Google did not hand back a long-term permission. Try again and make sure you tick the Gmail box.' : await connect(token, email ?? '')
      if (err) setMsg({ ok: false, text: err })
      else {
        setMsg({ ok: true, text: `Connected ${email}. Pulling in your email…` })
        const s = await syncNow(true)
        setMsg(s ? { ok: false, text: `Connected, but the first sync failed: ${s}` } : { ok: true, text: `Connected ${email}. Your inbox is syncing.` })
      }
      setBusy(false)
      setParams({}, { replace: true })
    }
    void supabase.auth.getSession().then(({ data }) => {
      const s = data.session
      if (s?.provider_refresh_token) void finish(s.provider_refresh_token, s.user.email)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      if (s?.provider_refresh_token) void finish(s.provider_refresh_token, s.user.email)
    })
    const t = setTimeout(() => { if (!done) void finish(null, undefined) }, 6000)
    return () => { sub.subscription.unsubscribe(); clearTimeout(t) }
  }, [params, setParams, connect, syncNow])

  const start = async () => {
    setMsg(null)
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        scopes: GMAIL_SCOPE,
        redirectTo: `${window.location.origin}/account?inbox=connect`,
        queryParams: { access_type: 'offline', prompt: 'consent select_account', include_granted_scopes: 'true' },
      },
    })
    if (error) setMsg({ ok: false, text: error.message })
  }

  const onSync = async (full = false) => {
    setBusy(true)
    const err = await syncNow(full)
    setMsg(err ? { ok: false, text: `Sync failed: ${err}` } : { ok: true, text: 'Synced.' })
    setBusy(false)
  }
  const onDisconnect = async () => {
    if (!confirm('Disconnect the inbox? Emails already copied stay in HQ; nothing new comes in until you connect again.')) return
    setBusy(true)
    const err = await disconnect()
    setMsg(err ? { ok: false, text: err } : { ok: true, text: 'Disconnected.' })
    setBusy(false)
  }
  const last = inbox.last_sync_at ? new Date(inbox.last_sync_at).toLocaleString('en-AU', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Melbourne' }) : null

  return (
    <Card className="md:col-span-2" >
      <div id="inbox" />
      <CardHeader right={<span className={connected ? (inbox.last_error ? 'font-semibold text-bad-ink' : 'font-semibold text-ok-ink') : 'text-muted'}>{connected ? (inbox.last_error ? 'Needs attention' : 'Connected') : 'Not connected'}</span>}>Inbox</CardHeader>
      <div className="flex flex-col gap-3 px-4 py-4 text-[13px]">
        {connected ? (
          <>
            <p className="text-ink-2">
              Reading <b>{inbox.email}</b>{last && <> · last checked {last}</>}{inbox.threads != null && <> · {inbox.threads} conversations</>}. New email is pulled in every 2 minutes and shows under <b>Sales → Inbox</b>.
            </p>
            {inbox.last_error && <p className="rounded-lg bg-bad-tint px-3 py-2 text-bad-ink">{inbox.last_error}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => void onSync()} disabled={busy || syncing}>{syncing ? 'Syncing…' : 'Sync now'}</Button>
              <Button onClick={() => void onSync(true)} disabled={busy || syncing} title="Re-read the last 90 days">Full resync</Button>
              {inbox.last_error && <Button variant="primary" onClick={() => void start()} disabled={busy}>Connect again</Button>}
              <Button variant="ghost" onClick={() => void onDisconnect()} disabled={busy}>Disconnect</Button>
              {msg && <span className={cx('text-xs', msg.ok ? 'text-ok-ink' : 'text-bad-ink')}>{msg.text}</span>}
            </div>
          </>
        ) : (
          <>
            <p className="text-ink-2">
              HQ keeps a live, read-only copy of the business mailbox under <b>Sales → Inbox</b>: every sender is matched to Leads, enquiry details are pulled out, and an email becomes an event in one tap.
            </p>
            <ol className="list-decimal space-y-1 pl-5 text-ink-2">
              <li>In GoDaddy, forward a copy of every hello@ email to a Gmail address (keep a copy in Outlook).</li>
              <li>Press <b>Connect inbox</b> and sign in as <b>that Gmail</b>. Tick the Gmail permission when Google asks.</li>
            </ol>
            <p className="text-[11.5px] text-muted">The Gmail must be on the admin list above. HQ only reads; it never sends or deletes anything. You can disconnect here any time.</p>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" onClick={() => void start()} disabled={busy}>{busy ? 'Connecting…' : 'Connect inbox'}</Button>
              {msg && <span className={cx('text-xs', msg.ok ? 'text-ok-ink' : 'text-bad-ink')}>{msg.text}</span>}
            </div>
          </>
        )}
      </div>
    </Card>
  )
}
