import { useEffect, useState } from 'react'
import { useAuth } from '../../store/useAuth'
import { useStore } from '../../store/useStore'
import { supabase, OPEN_ACCESS } from '../../lib/supabase'
import { Button, Card, CardHeader, Chip, Field, inputCls } from '../../components/ui'
import { AgentKeysCard } from '../../components/AgentKeysCard'
import { StaffMessagesCard } from '../../components/StaffChat'
import { EmailSetupCard } from '../../components/EmailSetupCard'
import { InboxSetupCard } from '../../components/InboxSetupCard'

type Msg = { ok: boolean; text: string } | null

export function AccountPage() {
  const session = useAuth((s) => s.session)
  const email = useAuth((s) => s.email)
  const signOut = useAuth((s) => s.signOut)
  const settings = useStore((s) => s.settings)
  const load = useStore((s) => s.load)
  const adminEmails = (settings.admin_emails as string[] | undefined) ?? []

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [pw1, setPw1] = useState('')
  const [pw2, setPw2] = useState('')
  const [addEmail, setAddEmail] = useState('')
  const [profileMsg, setProfileMsg] = useState<Msg>(null)
  const [emailMsg, setEmailMsg] = useState<Msg>(null)
  const [pwMsg, setPwMsg] = useState<Msg>(null)
  const [adminMsg, setAdminMsg] = useState<Msg>(null)
  const providers: string[] = (session?.user.app_metadata?.providers as string[] | undefined) ?? []
  const hasPassword = providers.includes('email') && !!session?.user.user_metadata?.has_password

  useEffect(() => {
    if (!session) return
    void supabase.from('admin_users').select('name, phone').eq('user_id', session.user.id).maybeSingle().then(({ data }) => {
      setName(data?.name ?? '')
      setPhone(data?.phone ?? '')
    })
  }, [session])

  if (OPEN_ACCESS || !session) {
    return (
      <div className="p-8 text-[13px] text-muted">
        Account settings are available once sign-in is on. The app is currently in open-access mode.
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 md:px-6">
        <h1 className="text-[16px] font-semibold tracking-tight">Account</h1>
        <Button onClick={() => void signOut()}>Sign out</Button>
      </header>

      <section className="grid items-start gap-4 px-4 py-4 md:grid-cols-2 md:px-6">
        <Card>
          <CardHeader>Your details</CardHeader>
          <form
            className="flex flex-col gap-3 px-4 py-4"
            onSubmit={async (e) => {
              e.preventDefault()
              const { error } = await supabase.from('admin_users').update({ name, phone }).eq('user_id', session.user.id)
              setProfileMsg(error ? { ok: false, text: error.message } : { ok: true, text: 'Saved' })
            }}
          >
            <Field label="Name"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" /></Field>
            <Field label="Phone"><input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="04xx xxx xxx" /></Field>
            <div className="flex items-center gap-3">
              <Button type="submit" variant="primary">Save</Button>
              {profileMsg && <span className={profileMsg.ok ? 'text-xs text-ok-ink' : 'text-xs text-bad-ink'}>{profileMsg.text}</span>}
            </div>
          </form>
        </Card>

        <Card>
          <CardHeader right={<span className="text-muted">{providers.map((p) => (p === 'email' ? 'email link / password' : p)).join(' · ') || 'email'}</span>}>Sign-in</CardHeader>
          <div className="flex flex-col gap-4 px-4 py-4">
            <form
              className="flex flex-col gap-2"
              onSubmit={async (e) => {
                e.preventDefault()
                if (!newEmail.trim()) return
                const { error } = await supabase.auth.updateUser({ email: newEmail.trim() })
                setEmailMsg(error ? { ok: false, text: error.message } : { ok: true, text: `Check both inboxes: Supabase emails a confirmation link to ${email} and to ${newEmail.trim()}. The change applies after you click them.` })
              }}
            >
              <Field label={`Email · currently ${email}`}><input type="email" className={inputCls} value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="new@email.com" /></Field>
              <div className="flex items-center gap-3">
                <Button type="submit" disabled={!newEmail.trim()}>Change email</Button>
                {emailMsg && <span className={emailMsg.ok ? 'text-xs text-ok-ink' : 'text-xs text-bad-ink'}>{emailMsg.text}</span>}
              </div>
              <p className="text-[11.5px] text-muted">The new address also needs to be on the admin list below, or you'll be locked out after confirming.</p>
            </form>

            <form
              className="flex flex-col gap-2 border-t border-line-2 pt-4"
              onSubmit={async (e) => {
                e.preventDefault()
                if (pw1.length < 8) return setPwMsg({ ok: false, text: 'At least 8 characters.' })
                if (pw1 !== pw2) return setPwMsg({ ok: false, text: "Passwords don't match." })
                const { error } = await supabase.auth.updateUser({ password: pw1, data: { has_password: true } })
                setPwMsg(error ? { ok: false, text: error.message } : { ok: true, text: 'Password set. You can now sign in with email + password too.' })
                if (!error) { setPw1(''); setPw2('') }
              }}
            >
              <p className="text-[13px] font-medium">{hasPassword ? 'Change password' : 'Set a password'}</p>
              <p className="text-[11.5px] text-muted">Optional. Google sign-in and the email link keep working either way.</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <Field label="New password"><input type="password" autoComplete="new-password" className={inputCls} value={pw1} onChange={(e) => setPw1(e.target.value)} /></Field>
                <Field label="Repeat"><input type="password" autoComplete="new-password" className={inputCls} value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
              </div>
              <div className="flex items-center gap-3">
                <Button type="submit" disabled={!pw1}>{hasPassword ? 'Change password' : 'Set password'}</Button>
                {pwMsg && <span className={pwMsg.ok ? 'text-xs text-ok-ink' : 'text-xs text-bad-ink'}>{pwMsg.text}</span>}
              </div>
            </form>
          </div>
        </Card>

        <Card className="md:col-span-2">
          <CardHeader right={<span className="text-muted">Anyone on this list can sign in and change everything</span>}>Admins</CardHeader>
          <div className="flex flex-col gap-3 px-4 py-4">
            <div className="flex flex-wrap gap-2">
              {adminEmails.map((a) => (
                <span key={a} className="inline-flex items-center gap-2 rounded-full border border-line bg-surface-2 py-1 pr-1.5 pl-3 text-[13px]">
                  {a}
                  {a.toLowerCase() === email?.toLowerCase() ? (
                    <Chip tone="dark" dot={false}>you</Chip>
                  ) : (
                    <button
                      type="button"
                      className="rounded-full px-1.5 text-muted hover:bg-bad-tint hover:text-bad-ink"
                      aria-label={`Remove ${a}`}
                      onClick={async () => {
                        if (!confirm(`Remove ${a} as an admin?`)) return
                        const { error } = await supabase.rpc('remove_admin', { p_email: a })
                        setAdminMsg(error ? { ok: false, text: error.message } : { ok: true, text: `${a} removed` })
                        await load()
                      }}
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
            </div>
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={async (e) => {
                e.preventDefault()
                const v = addEmail.trim().toLowerCase()
                if (!v) return
                const { error } = await supabase.rpc('add_admin', { p_email: v })
                setAdminMsg(error ? { ok: false, text: error.message } : { ok: true, text: `${v} added. They sign in with Google or the email link.` })
                if (!error) setAddEmail('')
                await load()
              }}
            >
              <Field label="Add an admin by email"><input type="email" className={inputCls} value={addEmail} onChange={(e) => setAddEmail(e.target.value)} placeholder="name@twistabros.com.au" /></Field>
              <Button type="submit" variant="primary" disabled={!addEmail.trim()}>Add</Button>
              {adminMsg && <span className={adminMsg.ok ? 'text-xs text-ok-ink' : 'text-xs text-bad-ink'}>{adminMsg.text}</span>}
            </form>
          </div>
        </Card>

        <InboxSetupCard />
        <EmailSetupCard />
        <StaffMessagesCard />
        <AgentKeysCard />
      </section>
    </div>
  )
}
