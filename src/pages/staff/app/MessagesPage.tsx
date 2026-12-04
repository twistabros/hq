import { useCallback, useEffect, useRef, useState } from 'react'
import { cx } from '../../../components/ui'
import { toLocal } from '../../../lib/date'
import { OFFICE_PHONE, staffApi, type ChatMsg } from '../../../lib/staffApi'
import { useStaff } from './StaffApp'
import { addDay } from './shift'
import { Spinner } from './ui'

const QUICK = ["I'm running late", "I can't find the site", 'Can I swap a shift?', 'Something is broken']

/** "Message Twista Bro’s": a chat that goes to the Twista Bro’s agent, who answers in here. */
export function MessagesPage() {
  const { home, token, refresh } = useStaff()
  const [msgs, setMsgs] = useState<ChatMsg[] | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const unread = home.me.chat_unread ?? 0

  const load = useCallback(async () => {
    try {
      setMsgs(await staffApi.chat(token))
      setErr(null)
    } catch (e) {
      setErr((e as Error).message)
    }
  }, [token])

  // keep it fresh while open: every 6 s when the page is visible
  useEffect(() => {
    void load()
    const t = setInterval(() => document.visibilityState === 'visible' && void load(), 6000)
    return () => clearInterval(t)
  }, [load])
  // opening the chat marks replies as seen, so clear the menu badge
  useEffect(() => {
    if (msgs && unread) void refresh()
  }, [msgs, unread, refresh])
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [msgs?.length])

  const send = async (body: string) => {
    const b = body.trim()
    if (!b || busy) return
    setBusy(true)
    try {
      const m = await staffApi.chatSend(token, b)
      if (m) setMsgs((x) => [...(x ?? []), m])
      setText('')
      setErr(null)
    } catch (e) {
      setErr((e as Error).message)
    }
    setBusy(false)
  }

  const waiting = !!msgs?.length && msgs[msgs.length - 1].sender === 'staff'

  return (
    <>
      <h1 className="hidden text-[32px] font-extrabold tracking-tight lg:block">Message Twista Bro’s</h1>
      <div className="flex max-w-xl flex-col gap-3">
        <div className="flex min-h-[calc(100dvh-230px)] flex-col gap-2 rounded-[18px] border border-line bg-surface p-3 lg:min-h-[480px]">
          {!msgs && !err && <div className="flex flex-1 items-center justify-center text-muted"><Spinner /></div>}
          {msgs && !msgs.length && (
            <div className="flex flex-1 flex-col items-center justify-center gap-1 px-4 text-center">
              <p className="text-[17px] font-bold">Need something?</p>
              <p className="text-[14px] text-muted">Send us a message here and we'll reply in this chat.</p>
            </div>
          )}
          {msgs?.map((m, i) => {
            const mine = m.sender === 'staff'
            const day = dayOf(m.at)
            const newDay = i === 0 || dayOf(msgs[i - 1].at) !== day
            return (
              <div key={m.id} className="flex flex-col gap-2">
                {newDay && <p className="pt-1 text-center text-[11.5px] font-semibold text-muted">{dayLabel(day, home.today)}</p>}
                <div className={cx('flex flex-col', mine ? 'items-end' : 'items-start')}>
                  {!mine && <span className="px-1 pb-0.5 text-[11.5px] font-semibold text-muted">Twista Bro’s</span>}
                  <p className={cx('max-w-[85%] rounded-[18px] px-3.5 py-2.5 text-[15px] leading-snug whitespace-pre-wrap break-words', mine ? 'rounded-br-md bg-ink text-white' : 'rounded-bl-md bg-surface-3 text-ink')}>{m.body}</p>
                  <span className="px-1 pt-0.5 text-[11px] text-muted">{timeOf(m.at)}</span>
                </div>
              </div>
            )
          })}
          {waiting && <p className="text-center text-[12.5px] text-muted">Sent. We'll reply here, usually within a few minutes.</p>}
          <div ref={end} />
        </div>

        {msgs && !msgs.length && (
          <div className="flex flex-wrap gap-2">
            {QUICK.map((q) => (
              <button key={q} type="button" onClick={() => setText(q)} className="rounded-full border border-line bg-surface px-3.5 py-2 text-[14px] font-medium">
                {q}
              </button>
            ))}
          </div>
        )}

        {err && <p className="px-1 text-[13px] text-bad-ink">Couldn't {busy ? 'send' : 'load'}: {err}</p>}
        <form
          className="sticky bottom-3 flex items-end gap-2 rounded-[18px] border border-line bg-surface p-2 shadow-sm"
          onSubmit={(e) => {
            e.preventDefault()
            void send(text)
          }}
        >
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(hover: hover)').matches) {
                e.preventDefault()
                void send(text)
              }
            }}
            rows={1}
            maxLength={2000}
            placeholder="Type a message"
            aria-label="Message"
            className="max-h-36 min-h-11 flex-1 resize-none bg-transparent px-2.5 py-2.5 text-[16px] outline-none [field-sizing:content]"
          />
          <button type="submit" disabled={!text.trim() || busy} className="inline-flex h-11 shrink-0 items-center rounded-xl bg-ink px-4 text-[15px] font-semibold text-white disabled:opacity-40">
            {busy ? <Spinner /> : 'Send'}
          </button>
        </form>
        <p className="text-center text-[12.5px] text-muted">
          Emergency or can't wait? <a href={`tel:${OFFICE_PHONE}`} className="font-semibold text-ink underline">Call us</a>
        </p>
      </div>
    </>
  )
}

const dayOf = (ts: string) => toLocal(ts)?.slice(0, 10) ?? ''
const timeOf = (ts: string) => {
  const t = toLocal(ts)?.slice(11, 16) ?? ''
  const [h, m] = t.split(':').map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')}${h >= 12 ? 'pm' : 'am'}`
}
const dayLabel = (d: string, today: string) => {
  if (d === today) return 'Today'
  if (d === addDay(today, -1)) return 'Yesterday'
  return new Date(d + 'T00:00:00').toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })
}
