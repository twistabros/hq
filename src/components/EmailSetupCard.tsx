import { useEffect, useState } from 'react'
import { useStore } from '../store/useStore'
import { Button, Card, CardHeader, Field, cx, inputCls } from './ui'

type EmailCfg = { from?: string; reply_to?: string; key_last4?: string }

/** Account page: the email service used for "Email their link" on the Staff page. */
export function EmailSetupCard() {
  const cfg = (useStore((s) => s.settings.email) ?? {}) as EmailCfg
  const save = useStore((s) => s.saveEmailSettings)
  const test = useStore((s) => s.emailTest)
  const [key, setKey] = useState('')
  const [from, setFrom] = useState(cfg.from ?? '')
  const [reply, setReply] = useState(cfg.reply_to ?? '')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => {
    setFrom(cfg.from ?? '')
    setReply(cfg.reply_to ?? '')
  }, [cfg.from, cfg.reply_to])

  const ready = !!cfg.key_last4 && !!cfg.from
  const changed = !!key.trim() || from !== (cfg.from ?? '') || reply !== (cfg.reply_to ?? '')
  const fromOk = !from || /@/.test(from)

  const onSave = async () => {
    setBusy(true)
    const err = await save(key.trim(), from.trim(), reply.trim())
    setMsg(err ? { ok: false, text: err } : { ok: true, text: 'Saved.' })
    if (!err) setKey('')
    setBusy(false)
  }
  const onTest = async () => {
    setBusy(true)
    const r = await test()
    setMsg(r.error ? { ok: false, text: `Test didn't send: ${r.error}` } : { ok: true, text: `✓ Test sent to ${r.sent?.[0]?.to}. Check your inbox (and spam).` })
    setBusy(false)
  }

  return (
    <Card className="md:col-span-2">
      <CardHeader right={<span className={ready ? 'font-semibold text-ok-ink' : 'text-muted'}>{ready ? 'Ready' : 'Not set up'}</span>}>Email</CardHeader>
      <div className="flex flex-col gap-3 px-4 py-4 text-[13px]">
        <p className="text-ink-2">
          Used by the <b>Email link</b> button on the Staff page. Emails go out through{' '}
          <a href="https://resend.com" target="_blank" rel="noreferrer" className="font-medium underline">Resend</a> (free for up to 3,000 a month). Sign up, add and verify your domain (e.g. twistabros.com.au), then
          create an API key and paste it here.
        </p>
        <div className="grid gap-3 md:grid-cols-3">
          <Field label={cfg.key_last4 ? `Resend API key (saved, ends …${cfg.key_last4})` : 'Resend API key'}>
            <input type="password" autoComplete="off" className={inputCls} value={key} onChange={(e) => setKey(e.target.value)} placeholder={cfg.key_last4 ? 'Paste a new key to replace it' : 're_…'} />
          </Field>
          <Field label="Send from">
            <input className={cx(inputCls, !fromOk && 'border-bad')} value={from} onChange={(e) => setFrom(e.target.value)} placeholder="Twista Bro’s <hello@twistabros.com.au>" />
          </Field>
          <Field label="Replies go to (optional)">
            <input type="email" className={inputCls} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="your inbox" />
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" size="sm" disabled={busy || !changed || !fromOk} onClick={onSave}>Save</Button>
          <Button size="sm" disabled={busy || !ready || changed} onClick={onTest} title={changed ? 'Save first' : undefined}>Send me a test</Button>
          {msg && <span className={msg.ok ? 'text-xs text-ok-ink' : 'text-xs text-bad-ink'}>{msg.text}</span>}
        </div>
        <p className="text-[11.5px] text-muted">The key is stored privately on the server. Nobody can read it back, including agents. The "send from" address must be on the domain you verified in Resend.</p>
      </div>
    </Card>
  )
}
