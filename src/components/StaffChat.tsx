import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../store/useAuth'
import { useStore } from '../store/useStore'
import { Button, Card, CardHeader, Field, cx, inputCls } from './ui'

type Row = { id: string; at: string; sender: 'staff' | 'agent' | 'admin'; sender_name: string | null; body: string; handled_at: string | null }
const when = (iso: string) => new Date(iso).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

/** Unanswered staff-app messages per staff id, refreshed every 20 s. */
export function useWaitingChats() {
  const [waiting, setWaiting] = useState<Record<string, number>>({})
  useEffect(() => {
    const load = async () => {
      const { data } = await supabase.from('staff_chat').select('staff_id').eq('sender', 'staff').is('handled_at', null)
      const out: Record<string, number> = {}
      for (const r of data ?? []) out[r.staff_id] = (out[r.staff_id] ?? 0) + 1
      setWaiting(out)
    }
    void load()
    const t = setInterval(load, 20000)
    return () => clearInterval(t)
  }, [])
  return waiting
}

/** A staff member's "Message Twista Bro’s" chat, in their panel on the Staff page. Admins can read it and reply. */
export function StaffChatSection({ staffId, firstName }: { staffId: string; firstName: string }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const email = useAuth((s) => s.email)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('staff_chat').select('id, at, sender, sender_name, body, handled_at').eq('staff_id', staffId).order('at', { ascending: false }).limit(30)
    if (error) setErr(error.message)
    else setRows(((data ?? []) as Row[]).reverse())
  }, [staffId])
  useEffect(() => {
    setRows(null)
    void load()
    const t = setInterval(load, 15000)
    return () => clearInterval(t)
  }, [load])

  const open = rows?.filter((r) => r.sender === 'staff' && !r.handled_at).length ?? 0
  const handle = async () => {
    await supabase.from('staff_chat').update({ handled_at: new Date().toISOString() }).eq('staff_id', staffId).eq('sender', 'staff').is('handled_at', null)
    void load()
  }
  const reply = async () => {
    const body = text.trim()
    if (!body) return
    setBusy(true)
    const { error } = await supabase.from('staff_chat').insert({ staff_id: staffId, sender: 'admin', sender_name: email ?? 'Admin', body })
    if (error) setErr(error.message)
    else {
      setText('')
      await handle()
    }
    setBusy(false)
  }

  return (
    <>
      <div className="flex items-center justify-between border-t border-line-2 px-4 pt-3.5 pb-1">
        <p className="text-[11px] font-semibold tracking-[.05em] text-muted uppercase">Messages from {firstName}</p>
        {open > 0 && <button type="button" onClick={handle} className="text-[12px] text-muted hover:text-ink">Mark {open} handled</button>}
      </div>
      <div className="flex flex-col gap-1.5 px-4 pb-3">
        {rows && !rows.length && <p className="py-1 text-[12.5px] text-muted">No messages yet. Staff write from "Message Twista Bro’s" in their app.</p>}
        {rows?.map((r) => {
          const mine = r.sender !== 'staff'
          return (
            <div key={r.id} className={cx('flex flex-col', mine ? 'items-end' : 'items-start')}>
              <p className={cx('max-w-[88%] rounded-xl px-2.5 py-1.5 text-[12.5px] whitespace-pre-wrap break-words', mine ? 'bg-ink text-white' : r.handled_at ? 'bg-surface-3' : 'border border-[#f3b4b4] bg-bad-tint')}>{r.body}</p>
              <span className="px-0.5 text-[10.5px] text-muted">
                {mine ? (r.sender === 'agent' ? 'Agent' : (r.sender_name ?? 'Admin')) : firstName} · {when(r.at)}
                {!mine && !r.handled_at && <b className="text-bad-ink"> · waiting</b>}
              </span>
            </div>
          )
        })}
        {err && <p className="text-[12px] text-bad-ink">{err}</p>}
        <form
          className="mt-1 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void reply()
          }}
        >
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Reply to ${firstName} in their app`} className={cx(inputCls, 'min-w-0 flex-1')} />
          <Button size="sm" variant="primary" disabled={busy || !text.trim()}>Send</Button>
        </form>
      </div>
    </>
  )
}

/** Where staff-app messages go: the agent (via Agent API tools) and optionally a webhook that wakes it. */
export function StaffMessagesCard() {
  const settings = useStore((s) => s.settings)
  const setSetting = useStore((s) => s.setSetting)
  const cur = (settings.agent_inbox as { webhook_url?: string } | undefined)?.webhook_url ?? ''
  const [url, setUrl] = useState(cur)
  useEffect(() => setUrl(cur), [cur])
  const waiting = useWaitingChats()
  const n = Object.values(waiting).reduce((a, b) => a + b, 0)
  const bad = !!url && !/^https:\/\//.test(url)
  return (
    <Card className="md:col-span-2">
      <CardHeader right={<span className={n ? 'font-semibold text-bad-ink' : 'text-muted'}>{n ? `${n} waiting for a reply` : 'nothing waiting'}</span>}>Staff messages</CardHeader>
      <div className="flex flex-col gap-3 px-4 py-4 text-[13px]">
        <p className="text-ink-2">
          "Message Twista Bro’s" in the staff app goes to your connected agent. It reads them with <code className="text-[12px]">get_staff_inbox</code> and answers with{' '}
          <code className="text-[12px]">reply_to_staff</code>, and the reply shows up in the staff member's app. You can read and answer any chat yourself on the Staff page.
        </p>
        <Field label="Wake the agent (optional webhook)">
          <div className="flex gap-2">
            <input value={url} onChange={(e) => setUrl(e.target.value.trim())} placeholder="https://… your GrokBot's webhook" className={cx(inputCls, 'min-w-0 flex-1')} />
            <Button size="sm" disabled={bad || url === cur} onClick={() => setSetting('agent_inbox', { webhook_url: url || null })}>Save</Button>
          </div>
        </Field>
        <p className="text-[11.5px] text-muted">
          {bad
            ? 'Must start with https://'
            : 'Each new staff message is POSTed here as JSON (staff_id, staff_name, body…) so the agent replies straight away. Without one, the agent picks messages up whenever it next checks get_staff_inbox, e.g. on a schedule.'}
        </p>
      </div>
    </Card>
  )
}
