import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useInbox, type InboxState } from '../../../store/useInbox'
import { useSales, personName } from '../../../store/useSales'
import { useStore, type EventInput } from '../../../store/useStore'
import { MAIL_STAGES, type Enquiry, type MailStage, type MailThread } from '../../../data/types'
import { Button, Tag, cx, inputCls } from '../../../components/ui'
import { EventForm } from '../../../components/EventForm'
import { ExternalIcon, RefreshIcon, SearchIcon, XIcon } from '../../../components/icons'

const stageLabel: Record<MailStage, string> = { new: 'New', replied: 'Replied', quoted: 'Quoted', booked: 'Booked', done: 'Done', ignore: 'Ignore' }
const stageCls: Record<MailStage, string> = {
  new: 'bg-[#fff1cc] text-[#7a5200]',
  replied: 'bg-[#dbeafe] text-[#1e40af]',
  quoted: 'bg-[#ede7fb] text-[#4b2a99]',
  booked: 'bg-ok-tint text-ok-ink',
  done: 'bg-surface-3 text-ink-2',
  ignore: 'bg-surface-3 text-muted',
}
type Filter = 'needs_you' | 'new' | 'replied' | 'quoted' | 'booked' | 'all'
const NEEDS_YOU_AFTER = 2 * 3600e3

const needsYou = (t: MailThread, now: number) => t.stage === 'new' && t.lastDirection === 'in' && !!t.lastInboundAt && now - new Date(t.lastInboundAt).getTime() > NEEDS_YOU_AFTER

function when(iso: string | null, now = Date.now()) {
  if (!iso) return ''
  const d = new Date(iso), diff = now - d.getTime()
  if (diff < 60e3) return 'now'
  if (diff < 3600e3) return `${Math.floor(diff / 60e3)} min`
  const sameDay = d.toDateString() === new Date(now).toDateString()
  if (sameDay) return d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Melbourne' }).toLowerCase()
  if (diff < 6 * 86400e3) return d.toLocaleDateString('en-AU', { weekday: 'short', timeZone: 'Australia/Melbourne' })
  return d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'Australia/Melbourne' })
}
const stamp = (iso: string) => new Date(iso).toLocaleString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Melbourne' }).replace(/\s?(am|pm)/i, (m) => m.toLowerCase())
const niceDate = (ymd: string) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) }

function StageChip({ stage }: { stage: MailStage }) {
  return (
    <span className={cx('inline-flex h-[20px] items-center gap-1.5 rounded-full px-2 text-[11px] font-medium whitespace-nowrap', stageCls[stage])}>
      <span className="size-[6px] rounded-full bg-current opacity-70" />
      {stageLabel[stage]}
    </span>
  )
}
function Initials({ name, email, out }: { name: string | null; email: string | null; out?: boolean }) {
  const src = (name || email || '?').trim()
  const parts = src.split(/[\s@._-]+/).filter(Boolean)
  const txt = (parts.length > 1 ? parts[0][0] + parts[1][0] : src.slice(0, 2)).toUpperCase()
  let h = 0
  for (const c of src) h = (h * 31 + c.charCodeAt(0)) % 360
  return (
    <span className={cx('flex size-9 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold', out ? 'bg-ink text-white' : 'text-white')} style={out ? undefined : { background: `hsl(${h} 45% 48%)` }}>
      {out ? '🍟' : txt}
    </span>
  )
}

export function InboxPage() {
  const [params, setParams] = useSearchParams()
  const { threads, messages, status, error, syncing, load, loadMessages, subscribe, update, syncNow } = useInbox()
  const sales = useSales()
  const settings = useStore((s) => s.settings)
  const inbox = (settings.inbox ?? {}) as InboxState
  const connected = !!inbox.email && !!inbox.connected_at && !inbox.disconnected_at

  useEffect(() => {
    void load()
    void sales.load()
    return subscribe()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t) }, [])

  const selectedId = params.get('t')
  const filter = (params.get('f') as Filter | null) ?? 'all'
  const go = (patch: { t?: string | null; f?: Filter }) => {
    const next: Record<string, string> = {}
    const f = patch.f ?? filter
    const t = patch.t === undefined ? selectedId : patch.t
    if (f !== 'all') next.f = f
    if (t) next.t = t
    setParams(next, { replace: true })
  }
  const [q, setQ] = useState('')
  const [syncMsg, setSyncMsg] = useState<string | null>(null)

  const selected = threads.find((t) => t.id === selectedId) ?? null
  useEffect(() => {
    if (!selectedId) return
    void loadMessages(selectedId)
    const t = threads.find((x) => x.id === selectedId)
    if (t?.unread) void update(selectedId, { unread: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId])

  const companyById = useMemo(() => new Map(sales.companies.map((c) => [c.id, c])), [sales.companies])
  const personById = useMemo(() => new Map(sales.people.map((p) => [p.id, p])), [sales.people])

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { needs_you: 0, new: 0, replied: 0, quoted: 0, booked: 0, all: 0 }
    for (const t of threads) {
      if (t.stage === 'ignore') continue
      c.all++
      if (needsYou(t, now)) c.needs_you++
      if (t.stage in c) c[t.stage as Filter]++
    }
    return c
  }, [threads, now])

  const needle = q.trim().toLowerCase()
  const shown = useMemo(
    () =>
      threads.filter((t) => {
        if (filter === 'all' ? t.stage === 'ignore' && !needle : false) return false
        if (filter === 'needs_you' && !needsYou(t, now)) return false
        if (filter !== 'all' && filter !== 'needs_you' && t.stage !== filter) return false
        if (!needle) return true
        const hay = [t.subject, t.snippet, t.contactName, t.contactEmail, t.enquiry.org, t.enquiry.phone, t.enquiry.suburb, t.companyId && companyById.get(t.companyId)?.name]
        return hay.some((x) => x?.toLowerCase().includes(needle))
      }),
    [threads, filter, needle, now, companyById],
  )

  const tab = (f: Filter, label: string) => (
    <button
      key={f}
      type="button"
      onClick={() => go({ f, t: null })}
      className={cx('rounded-md px-2.5 py-[5px] text-[12.5px] font-medium whitespace-nowrap', filter === f ? 'bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,.08)]' : 'text-muted hover:text-ink')}
    >
      {label}
      {counts[f] > 0 && <span className={cx('ml-1.5 rounded-full px-1.5 text-[11px]', f === 'needs_you' && filter !== f ? 'bg-brand text-white' : 'bg-surface-3 text-ink-2')}>{counts[f]}</span>}
    </button>
  )

  const onSync = async () => {
    setSyncMsg(null)
    const err = await syncNow()
    setSyncMsg(err ? `Sync failed: ${err}` : 'Up to date')
    setTimeout(() => setSyncMsg(null), 4000)
  }

  return (
    <div className="flex min-h-screen md:h-full md:min-h-0">
      <div className={cx('flex min-w-0 flex-1 flex-col', selected && 'max-md:hidden')}>
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 md:px-6">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <h1 className="text-[16px] font-semibold tracking-tight">Inbox</h1>
            {connected ? (
              <span className="truncate text-[12px] text-muted" title={inbox.email}>
                {inbox.email}
                {inbox.last_sync_at && <> · synced {when(inbox.last_sync_at, now)} ago</>}
                {inbox.last_error && <span className="text-bad-ink"> · {inbox.last_error}</span>}
              </span>
            ) : (
              <span className="text-[12px] text-muted">Not connected</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {syncMsg && <span className={cx('text-[12px]', /failed/.test(syncMsg) ? 'text-bad-ink' : 'text-ok-ink')}>{syncMsg}</span>}
            {connected ? (
              <Button onClick={() => void onSync()} disabled={syncing} title="Check for new email now">
                <RefreshIcon width={14} height={14} className={syncing ? 'animate-spin' : undefined} /> {syncing ? 'Syncing…' : 'Sync now'}
              </Button>
            ) : (
              <Link to="/account#inbox"><Button variant="primary">Connect inbox</Button></Link>
            )}
          </div>
        </header>

        <div className="flex flex-wrap items-center gap-2 border-b border-line-2 bg-surface px-4 py-2 md:px-6">
          <div className="inline-flex max-w-full gap-0.5 overflow-x-auto rounded-lg bg-surface-3 p-[3px]">
            {tab('needs_you', 'Needs you')}
            {tab('new', 'New')}
            {tab('replied', 'Replied')}
            {tab('quoted', 'Quoted')}
            {tab('booked', 'Booked')}
            {tab('all', 'All')}
          </div>
          <label className="flex h-[30px] min-w-[180px] flex-1 items-center gap-2 rounded-md border border-[#dcdcd9] bg-surface px-2.5 text-muted focus-within:border-ink sm:max-w-[300px] sm:flex-none">
            <SearchIcon width={14} height={14} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, school, suburb…" className="min-w-0 flex-1 bg-transparent text-[12.5px] text-ink outline-none" />
            {q && <button type="button" onClick={() => setQ('')} aria-label="Clear"><XIcon width={12} height={12} /></button>}
          </label>
        </div>

        <section className="min-h-0 flex-1 overflow-auto">
          {status === 'error' && <p className="m-4 rounded-lg bg-bad-tint px-3 py-2 text-[13px] text-bad-ink">Couldn't load the inbox: {error}</p>}
          {!connected && status === 'ready' && threads.length === 0 ? (
            <div className="m-4 rounded-[10px] border border-dashed border-[#cfcfca] bg-surface px-6 py-10 text-center md:m-6">
              <p className="text-[14px] font-semibold">Connect your inbox</p>
              <p className="mx-auto mt-1 max-w-[520px] text-[13px] text-muted">
                HQ keeps a live copy of the business mailbox here, matches every sender to Leads, pulls the event details out of enquiries and turns them into events.
                Forward a copy of hello@ to the Gmail, then connect that Gmail on the Account page.
              </p>
              <Link to="/account#inbox" className="mt-4 inline-block"><Button variant="primary">Go to Account → Inbox</Button></Link>
            </div>
          ) : status === 'loading' ? (
            <p className="py-10 text-center text-[13px] text-muted">Loading…</p>
          ) : shown.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-muted">{needle ? 'Nothing matches.' : filter === 'needs_you' ? 'Nothing waiting on you 🎉' : 'Nothing here yet.'}</p>
          ) : (
            <ul className="divide-y divide-line-2">
              {shown.map((t) => {
                const company = t.companyId ? companyById.get(t.companyId) : null
                const name = t.contactName || (t.personId && personById.get(t.personId) ? personName(personById.get(t.personId)!) : null) || t.contactEmail || 'Unknown'
                const ny = needsYou(t, now)
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => go({ t: t.id === selectedId ? null : t.id })}
                      className={cx('flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-surface-2 md:px-6', t.id === selectedId && 'bg-[#fff6b8]/60 hover:bg-[#fff6b8]/60')}
                    >
                      <Initials name={t.contactName} email={t.contactEmail} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-2">
                          <span className={cx('truncate text-[13.5px]', t.unread ? 'font-semibold text-ink' : 'font-medium text-ink-2')}>{name}</span>
                          {company && <span className="truncate text-[12px] text-muted">{company.name}</span>}
                          <span className="ml-auto shrink-0 text-[11.5px] text-muted">{when(t.lastAt, now)}</span>
                        </span>
                        <span className={cx('mt-0.5 block truncate text-[13px]', t.unread ? 'font-medium text-ink' : 'text-ink-2')}>{t.subject || '(no subject)'}</span>
                        <span className="mt-0.5 flex items-center gap-2">
                          <span className="truncate text-[12px] text-muted">
                            {t.lastDirection === 'out' && <span className="text-ink-2">You: </span>}
                            {t.snippet}
                          </span>
                          <span className="ml-auto flex shrink-0 items-center gap-1.5">
                            {t.enquiry.date && <Tag className="bg-surface-3 text-ink-2">{niceDate(t.enquiry.date).replace(/,? \d{4}$/, '')}</Tag>}
                            {ny ? <span className="inline-flex h-[20px] items-center rounded-full bg-brand px-2 text-[11px] font-semibold text-white">Needs you</span> : <StageChip stage={t.stage} />}
                            {t.unread && <span className="size-2 rounded-full bg-brand" />}
                          </span>
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>

      {selected && (
        <aside className="flex w-full shrink-0 flex-col border-l border-line bg-surface md:w-[520px] lg:w-[580px] max-md:min-h-screen">
          <ThreadPanel key={selected.id} t={selected} msgs={messages[selected.id] ?? null} onClose={() => go({ t: null })} />
        </aside>
      )}
    </div>
  )
}

/* ---------- one conversation ---------- */

function ThreadPanel({ t, msgs, onClose }: { t: MailThread; msgs: ReturnType<typeof useInbox.getState>['messages'][string] | null; onClose: () => void }) {
  const { update, setEnquiry } = useInbox()
  const { companies, people } = useSales()
  const events = useStore((s) => s.events)
  const company = t.companyId ? companies.find((c) => c.id === t.companyId) : null
  const person = t.personId ? people.find((p) => p.id === t.personId) : null
  const event = t.eventId ? events.find((e) => e.id === t.eventId) : null
  const e = t.enquiry
  const [notes, setNotes] = useState(t.notes)
  const [form, setForm] = useState(false)
  const [linking, setLinking] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const name = t.contactName || (person ? personName(person) : null) || t.contactEmail || 'Unknown'
  const saveEnq = async (patch: Partial<Enquiry>) => { const r = await setEnquiry(t.id, { ...e, ...patch }); if (r) setErr(r) }

  const prefill: Partial<EventInput> = {
    title: e.org || company?.name || name,
    date: e.date, suburb: e.suburb ?? company?.suburb ?? '', crowd: e.crowd ?? null,
    type: /school|college|kinder|primary|\.edu\./i.test(`${e.org ?? ''} ${company?.type ?? ''} ${t.contactEmail ?? ''}`) ? 'School' : undefined,
  }
  const upcoming = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10)
    return [...events].filter((x) => x.date >= today).sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start)).slice(0, 120)
  }, [events])

  return (
    <div className="flex h-full flex-col overflow-auto">
      <div className="flex items-start gap-3 border-b border-line-2 px-4 py-3">
        <button type="button" onClick={onClose} className="mt-0.5 rounded-md p-1 text-muted hover:bg-surface-3 hover:text-ink md:hidden" aria-label="Back">‹</button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold">{t.subject || '(no subject)'}</h2>
          <p className="truncate text-[12px] text-muted">
            {name}
            {t.contactEmail && t.contactEmail !== name && <> · <a className="hover:underline" href={`mailto:${t.contactEmail}`}>{t.contactEmail}</a></>}
            {company && <> · <Link className="hover:underline" to={`/sales/leads?tab=companies&id=${company.id}`}>{company.name}</Link></>}
            {!company && person && <> · <Link className="hover:underline" to={`/sales/leads?id=${person.id}`}>Open in Leads</Link></>}
          </p>
        </div>
        <select
          className={cx('h-[28px] rounded-full border-0 px-2.5 text-[12px] font-medium outline-none', stageCls[t.stage])}
          value={t.stage}
          onChange={(ev) => void update(t.id, { stage: ev.target.value as MailStage })}
          title="Stage"
        >
          {MAIL_STAGES.map((s) => <option key={s} value={s}>{stageLabel[s]}</option>)}
        </select>
        <Button variant="ghost" onClick={onClose} aria-label="Close" className="max-md:hidden"><XIcon /></Button>
      </div>

      {/* enquiry card */}
      <div className="border-b border-line-2 bg-surface-2 px-4 py-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11.5px] font-semibold tracking-wide text-muted uppercase">Enquiry</span>
          {e.manual && <span className="text-[11px] text-muted">edited</span>}
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3">
          <Fact label="Name" value={e.name} onSave={(v) => saveEnq({ name: v })} />
          <Fact label="Phone" value={e.phone} href={e.phone ? `tel:${e.phone}` : undefined} onSave={(v) => saveEnq({ phone: v })} />
          <Fact label="Email" value={e.email ?? t.contactEmail ?? undefined} href={e.email ? `mailto:${e.email}` : undefined} onSave={(v) => saveEnq({ email: v })} />
          <Fact label="Event date" value={e.date} display={e.date ? niceDate(e.date) : e.date_text} type="date" onSave={(v) => saveEnq({ date: v })} />
          <Fact label="Suburb" value={e.suburb} onSave={(v) => saveEnq({ suburb: v })} />
          <Fact label="Crowd" value={e.crowd != null ? String(e.crowd) : undefined} type="number" onSave={(v) => saveEnq({ crowd: v ? Number(v) : undefined })} />
          <Fact label="School / company" value={e.org ?? company?.name} onSave={(v) => saveEnq({ org: v })} className="col-span-2" />
          {e.call && <Fact label="Wants a call?" value={e.call} onSave={(v) => saveEnq({ call: v })} />}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {event ? (
            <>
              <Link to={`/events/${event.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-md bg-ok-tint px-3 text-[12.5px] font-semibold text-ok-ink hover:brightness-95">
                ✓ {event.title} · {niceDate(event.date).replace(/,? \d{4}$/, '')} <ExternalIcon width={12} height={12} />
              </Link>
              <button type="button" className="text-[12px] text-muted hover:text-ink" onClick={() => void update(t.id, { eventId: null })}>Unlink</button>
            </>
          ) : (
            <>
              <Button variant="primary" size="sm" onClick={() => setForm(true)}>+ Create event</Button>
              {linking ? (
                <select
                  autoFocus
                  className={cx(inputCls, 'h-8 max-w-[320px]')}
                  defaultValue=""
                  onBlur={() => setLinking(false)}
                  onChange={(ev) => { if (ev.target.value) { void update(t.id, { eventId: ev.target.value, ...(t.stage === 'new' || t.stage === 'replied' ? { stage: 'booked' as MailStage } : {}) }); setLinking(false) } }}
                >
                  <option value="">Pick an event…</option>
                  {upcoming.map((x) => <option key={x.id} value={x.id}>{niceDate(x.date).replace(/,? \d{4}$/, '')} · {x.title}</option>)}
                </select>
              ) : (
                <Button size="sm" onClick={() => setLinking(true)}>Link to an event</Button>
              )}
            </>
          )}
          {err && <span className="text-[12px] text-bad-ink">{err}</span>}
        </div>
      </div>

      {/* notes */}
      <div className="border-b border-line-2 px-4 py-2.5">
        <textarea
          className={cx(inputCls, 'min-h-[38px] w-full resize-y py-1.5 text-[12.5px]')}
          placeholder="Notes for the team (not sent to anyone)"
          value={notes}
          rows={notes ? Math.min(6, notes.split('\n').length + 1) : 1}
          onChange={(ev) => setNotes(ev.target.value)}
          onBlur={() => { if (notes !== t.notes) void update(t.id, { notes }) }}
        />
      </div>

      {/* messages */}
      <div className="flex flex-1 flex-col gap-3 px-4 py-4">
        {msgs === null ? (
          <p className="text-center text-[12.5px] text-muted">Loading…</p>
        ) : msgs.length === 0 ? (
          <p className="text-center text-[12.5px] text-muted">No messages stored yet.</p>
        ) : (
          msgs.map((m) => <Bubble key={m.id} m={m} />)
        )}
      </div>

      {form && (
        <EventForm
          initial={prefill}
          onClose={() => setForm(false)}
          onSaved={(id) => void update(t.id, { eventId: id, ...(t.stage === 'done' || t.stage === 'ignore' ? {} : { stage: 'booked' as MailStage }) })}
        />
      )}
    </div>
  )
}

function Fact({ label, value, display, href, type, onSave, className }: { label: string; value?: string; display?: string; href?: string; type?: 'text' | 'date' | 'number'; onSave: (v: string) => void; className?: string }) {
  const [edit, setEdit] = useState(false)
  const [v, setV] = useState(value ?? '')
  useEffect(() => setV(value ?? ''), [value])
  return (
    <div className={cx('min-w-0', className)}>
      <div className="text-[10.5px] font-medium tracking-wide text-muted uppercase">{label}</div>
      {edit ? (
        <input
          autoFocus
          type={type ?? 'text'}
          className={cx(inputCls, 'mt-0.5 h-7 w-full text-[12.5px]')}
          value={v}
          onChange={(ev) => setV(ev.target.value)}
          onBlur={() => { setEdit(false); if (v !== (value ?? '')) onSave(v.trim()) }}
          onKeyDown={(ev) => { if (ev.key === 'Enter') (ev.target as HTMLInputElement).blur(); if (ev.key === 'Escape') { setV(value ?? ''); setEdit(false) } }}
        />
      ) : (
        <div className="flex min-w-0 items-center gap-1.5">
          {value || display ? (
            href ? <a href={href} className="truncate text-[13px] font-medium text-ink hover:underline">{display ?? value}</a> : <span className="truncate text-[13px] font-medium text-ink">{display ?? value}</span>
          ) : (
            <span className="text-[13px] text-faint">—</span>
          )}
          <button type="button" className="shrink-0 text-[11px] text-muted hover:text-ink" onClick={() => setEdit(true)} aria-label={`Edit ${label}`}>✎</button>
        </div>
      )}
    </div>
  )
}

function Bubble({ m }: { m: NonNullable<ReturnType<typeof useInbox.getState>['messages'][string]>[number] }) {
  const out = m.direction === 'out'
  const [more, setMore] = useState(false)
  const long = m.body.length > 1400
  const body = long && !more ? m.body.slice(0, 1400).replace(/\s+\S*$/, '') + '…' : m.body
  return (
    <div className={cx('flex gap-2.5', out && 'flex-row-reverse')}>
      <Initials name={m.fromName} email={m.fromEmail} out={out} />
      <div className={cx('min-w-0 max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-[1.45]', out ? 'rounded-tr-sm bg-[#fff6b8] text-ink' : 'rounded-tl-sm bg-surface-2 text-ink')}>
        <div className={cx('mb-1 flex flex-wrap items-baseline gap-x-2 text-[11.5px] text-muted', out && 'justify-end')}>
          <span className="font-medium text-ink-2">{out ? "Twista Bro's" : m.fromName || m.fromEmail}</span>
          {out && m.fromEmail && <span>{m.fromEmail}</span>}
          <span>{stamp(m.at)}</span>
          {m.hasAttachments && <span title="Has attachments">📎</span>}
        </div>
        <div className="whitespace-pre-wrap break-words">{body || <span className="text-muted">(empty)</span>}</div>
        {long && <button type="button" className="mt-1 text-[12px] font-medium text-ink-2 hover:underline" onClick={() => setMore(!more)}>{more ? 'Show less' : 'Show more'}</button>}
      </div>
    </div>
  )
}
