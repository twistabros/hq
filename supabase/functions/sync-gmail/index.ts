// Gmail → mail_threads / mail_messages. Read-only on the Gmail side (scope gmail.readonly).
// Runs every 2 minutes from pg_cron, and on demand from the Inbox page ("Sync now") / right after connecting.
//
// The mailbox is connected on the Account page: an admin signs in with Google asking for Gmail access, and the
// refresh token Google hands back is stored in app_secrets by inbox_connect(). Nothing here writes to Gmail.
//
// Secrets (Supabase → Edge Functions → Secrets):
//   GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET   the same OAuth client Supabase Auth uses for Google sign-in
//   SYNC_SECRET                                           shared secret the scheduler sends in x-sync-secret
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2'

const env = (k: string) => Deno.env.get(k) ?? ''
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me'
const FIRST_RUN_DAYS = 90
const FIRST_RUN_CAP = 800
const FREEMAIL = /(^|\.)(gmail|googlemail|hotmail|outlook|live|yahoo|icloud|me|bigpond|optusnet|protonmail|aol|msn|y7mail|iinet|tpg|internode|westnet|dodo)\.(com|net|org)?(\.au)?$/i
const SKIP_LABELS = new Set(['SPAM', 'TRASH', 'DRAFT', 'CATEGORY_PROMOTIONS', 'CATEGORY_SOCIAL'])

/* ---------- caller checks (same as sync-calendar) ---------- */
async function isAdminCaller(req: Request): Promise<boolean> {
  const auth = req.headers.get('authorization') ?? ''
  if (!/^Bearer\s+\S+$/i.test(auth)) return false
  const asCaller = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } })
  const { data, error } = await asCaller.rpc('is_admin')
  return !error && data === true
}
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

/* ---------- Google ---------- */
class GoogleGone extends Error {} // refresh token revoked / expired → needs reconnecting

async function accessToken(refresh: string): Promise<string> {
  const id = env('GOOGLE_OAUTH_CLIENT_ID'), secret = env('GOOGLE_OAUTH_CLIENT_SECRET')
  if (!id || !secret) throw new Error('GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET not set')
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh, client_id: id, client_secret: secret }),
  })
  const j = await r.json()
  if (!r.ok) {
    if (j.error === 'invalid_grant') throw new GoogleGone('Google no longer accepts the saved permission. Connect the inbox again.')
    throw new Error(`Google token: ${j.error_description ?? j.error ?? r.status}`)
  }
  return j.access_token
}

async function gmail(token: string, path: string, params: Record<string, string | undefined> = {}): Promise<any> {
  const u = new URL(`${GMAIL}/${path}`)
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') u.searchParams.set(k, v)
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(u, { headers: { Authorization: `Bearer ${token}` } })
    if (r.status === 429 || r.status >= 500) {
      if (attempt < 3) { await new Promise((res) => setTimeout(res, 400 * 2 ** attempt)); continue }
    }
    const j = await r.json().catch(() => ({}))
    if (!r.ok) {
      const e = new Error(`Gmail ${path}: ${j.error?.message ?? r.status}`) as Error & { status: number }
      e.status = r.status
      throw e
    }
    return j
  }
}

/* ---------- parsing ---------- */
type Addr = { email: string; name: string }
function parseAddrs(s: string | undefined): Addr[] {
  if (!s) return []
  const out: Addr[] = []
  // split on commas that are not inside quotes
  for (const part of s.match(/(?:[^,"]|"[^"]*")+/g) ?? []) {
    const m = part.trim().match(/^(?:"?([^"<]*?)"?\s*)?<([^>]+)>$/) ?? part.trim().match(/^()([^\s@]+@[^\s@]+)$/)
    if (!m) continue
    const email = m[2].trim().toLowerCase()
    const name = (m[1] ?? '').trim().replace(/^'+|'+$/g, '')
    if (/@/.test(email)) out.push({ email, name })
  }
  return out
}
function b64(data: string): string {
  const bin = atob(data.replace(/-/g, '+').replace(/_/g, '/'))
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  return new TextDecoder('utf-8').decode(bytes)
}
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }
function htmlToText(h: string): string {
  return h
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6]|blockquote|table)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m }
      return ENT[e.toLowerCase()] ?? m
    })
    .replace(/\r/g, '')
    .replace(/[ \t ]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
/** Drop the quoted history under a reply. */
function trimQuoted(t: string): string {
  const cuts = [
    /^On .{5,200}wrote:\s*$/m,
    /^-{2,}\s*Original Message\s*-{2,}$/mi,
    /^_{10,}\s*$/m,
    /^From:\s.+\n(Sent|Date):\s.+$/mi,
    /^Sent from my (iPhone|iPad|Galaxy|Samsung)/mi,
  ]
  let end = t.length
  for (const re of cuts) { const m = re.exec(t); if (m && m.index > 0 && m.index < end) end = m.index }
  let out = t.slice(0, end)
  out = out.split('\n').filter((l) => !/^\s*>/.test(l)).join('\n')
  return out.replace(/\n{3,}/g, '\n\n').trim().slice(0, 20000)
}
type Part = { mimeType?: string; filename?: string; body?: { data?: string; attachmentId?: string; size?: number }; parts?: Part[]; headers?: { name: string; value: string }[] }
function walk(p: Part | undefined, acc: { plain: string[]; html: string[]; attachments: number }) {
  if (!p) return
  if (p.filename && p.body?.attachmentId) acc.attachments++
  if (p.body?.data) {
    if (p.mimeType === 'text/plain') acc.plain.push(b64(p.body.data))
    else if (p.mimeType === 'text/html') acc.html.push(b64(p.body.data))
  }
  for (const c of p.parts ?? []) walk(c, acc)
}

const AU_PHONE = /(?:\+?61|0)[ .-]?(?:4\d{2}|[2378]\d?)[ .-]?\d{3,4}[ .-]?\d{3,4}\b/
const MONTHS = 'jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec'
function parseDate(s: string, ref = new Date()): string | null {
  const y0 = ref.getFullYear()
  const iso = (y: number, m: number, d: number) => {
    const dt = new Date(Date.UTC(y, m - 1, d))
    if (dt.getUTCMonth() !== m - 1) return null
    return dt.toISOString().slice(0, 10)
  }
  let m = s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/)
  if (m) return iso(+m[1], +m[2], +m[3])
  m = s.match(/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})\b/)
  if (m) { const y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; return iso(y, +m[2], +m[1]) }
  const mi = (x: string) => ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(x.slice(0, 3).toLowerCase()) + 1
  m = s.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTHS})[a-z]*\\.?,?(?:\\s+(\\d{4}))?\\b`, 'i'))
  if (!m) { const m2 = s.match(new RegExp(`\\b(${MONTHS})[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?(?:\\s+(\\d{4}))?\\b`, 'i')); if (m2) m = [m2[0], m2[2], m2[1], m2[3]] as any }
  if (m) {
    const d = +m[1], mo = mi(m[2])
    let y = m[3] ? +m[3] : y0
    const r = iso(y, mo, d)
    if (!m[3] && r && r < ref.toISOString().slice(0, 10)) y++ // no year given and it's past → next year
    return iso(y, mo, d)
  }
  return null
}
type Enquiry = { name?: string; phone?: string; email?: string; date?: string; date_text?: string; suburb?: string; crowd?: number; org?: string; details?: string; call?: string }
/** Pull the useful bits out of an enquiry email: website-form emails have "Label: value" lines; anything else gets a best effort. */
function parseEnquiry(body: string, subject: string, from: Addr): Enquiry {
  const e: Enquiry = {}
  const lines = body.split('\n').map((l) => l.trim())
  const take = (k: keyof Enquiry, v: string) => { if (v && !(k in e)) (e as any)[k] = v.trim().replace(/\s+/g, ' ').slice(0, 300) }
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\*{0,2}([A-Za-z][A-Za-z /&'?,.-]{1,60}?)\*{0,2}\s*[:：]\s*(.*)$/)
    if (!m) continue
    const label = m[1].toLowerCase(), val = m[2] || (lines[i + 1] && !/[:：]/.test(lines[i + 1]) ? lines[i + 1] : '')
    if (/\b(name|cutie)\b/.test(label) && !/school|company|business|organi[sz]ation|event|venue/.test(label)) take('name', val)
    else if (/phone|mobile|tel|contact number/.test(label)) take('phone', val)
    else if (/^e-?mail/.test(label)) take('email', val)
    else if (/date|when|day of/.test(label)) take('date_text', val)
    else if (/suburb|location|address|venue|where/.test(label)) take('suburb', val)
    else if (/crowd|guests|people|attend|size|pax|numbers|how many/.test(label)) take('crowd', val as any)
    else if (/school|company|business|organi[sz]ation|org|council|club/.test(label)) take('org', val)
    else if (/quick call|call me|call you/.test(label)) take('call', val)
    else if (/details|message|tell us|comments|notes|event\b/.test(label)) take('details', val)
  }
  if (!e.phone) { const m = body.match(AU_PHONE); if (m) e.phone = m[0] }
  if (e.phone) e.phone = e.phone.replace(/[^\d+]/g, '').replace(/^\+?61/, '0')
  if (!e.email) { const m = body.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/); e.email = (m && m[0].toLowerCase() !== from.email ? m[0] : from.email).toLowerCase() }
  if (!e.name && from.name && !/no-?reply|notification|wordpress|website/i.test(from.name)) e.name = from.name
  if (e.crowd !== undefined) {
    const n = parseInt(String(e.crowd).replace(/[^\d]/g, ''), 10)
    if (Number.isFinite(n) && n > 0) e.crowd = n; else delete e.crowd
  }
  if (e.crowd === undefined) { const m = body.match(/\b(\d{2,5})\s*(?:\+\s*)?(?:people|kids|students|guests|pax|attendees|families|staff)\b/i); if (m) e.crowd = +m[1] }
  const dateSrc = e.date_text ?? `${subject}\n${e.details ?? ''}\n${body.slice(0, 3000)}`
  const d = parseDate(dateSrc)
  if (d) e.date = d
  if (!e.org) {
    const dom = from.email.split('@')[1] ?? ''
    if (dom && !FREEMAIL.test(dom) && !/wordpress|squarespace|wix|godaddy|google|microsoft|facebook|instagram|meta\.com|apple\.com/.test(dom)) {
      const m = `${subject}\n${body.slice(0, 1500)}`.match(/\b([A-Z][\w'&.-]*(?:\s+[A-Z][\w'&.-]*){0,5}\s+(?:Primary School|Secondary College|College|School|Kindergarten|Kinder|Council|Church|Club|Market|Festival|Pty Ltd|Group|Association|University|TAFE))\b/)
      if (m) e.org = m[1]
    }
  }
  if (!e.details && body) e.details = body.slice(0, 400)
  return e
}

/* ---------- sync ---------- */
type Msg = {
  id: string; thread_id: string; at: string; direction: 'in' | 'out'; from_email: string | null; from_name: string | null
  to_emails: string[]; cc_emails: string[]; subject: string; snippet: string; body: string; has_attachments: boolean; labels: string[]
}
function toMsg(raw: any, ours: Set<string>): Msg | null {
  const labels: string[] = raw.labelIds ?? []
  const h = Object.fromEntries(((raw.payload?.headers ?? []) as { name: string; value: string }[]).map((x) => [x.name.toLowerCase(), x.value]))
  const from = parseAddrs(h.from)[0] ?? { email: '', name: '' }
  const out = labels.includes('SENT') || ours.has(from.email)
  if (!out && labels.some((l) => SKIP_LABELS.has(l))) return null
  if (out && labels.some((l) => l === 'DRAFT' || l === 'TRASH')) return null
  const acc = { plain: [] as string[], html: [] as string[], attachments: 0 }
  walk(raw.payload, acc)
  const text = acc.plain.length ? acc.plain.join('\n') : acc.html.length ? htmlToText(acc.html.join('\n')) : raw.snippet ?? ''
  return {
    id: raw.id, thread_id: raw.threadId, at: new Date(Number(raw.internalDate)).toISOString(), direction: out ? 'out' : 'in',
    from_email: from.email || null, from_name: from.name || null,
    to_emails: parseAddrs(h.to).map((a) => a.email), cc_emails: parseAddrs(h.cc).map((a) => a.email),
    subject: (h.subject ?? '').replace(/^\s*((re|fwd?|fw)\s*:\s*)+/i, '').trim().slice(0, 300), snippet: htmlToText(raw.snippet ?? '').slice(0, 300),
    body: trimQuoted(text.replace(/\r/g, '')), has_attachments: acc.attachments > 0, labels,
  }
}

async function pool<T, R>(xs: T[], n: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(xs.length)
  let i = 0
  await Promise.all(Array.from({ length: Math.min(n, xs.length) }, async () => {
    for (;;) { const k = i++; if (k >= xs.length) return; out[k] = await f(xs[k]) }
  }))
  return out
}

async function sync(db: SupabaseClient, opts: { full?: boolean }) {
  const { data: sec } = await db.from('app_secrets').select('value').eq('key', 'gmail_refresh_token').maybeSingle()
  const { data: st } = await db.from('settings').select('value').eq('key', 'inbox').maybeSingle()
  const inbox: Record<string, any> = st?.value ?? {}
  if (!sec?.value || !inbox.email) return { ok: false, error: 'Inbox not connected (Account → Inbox)' }
  const saveState = (patch: Record<string, unknown>) => db.from('settings').upsert({ key: 'inbox', value: { ...inbox, ...patch } })

  // addresses that count as "us" → outgoing
  const { data: emailCfg } = await db.from('settings').select('value').eq('key', 'email').maybeSingle()
  const ours = new Set<string>([inbox.email, ...(inbox.our_addresses ?? [])].map((x: string) => String(x).toLowerCase()))
  for (const k of ['from', 'reply_to']) for (const a of parseAddrs(emailCfg?.value?.[k])) ours.add(a.email)

  let token: string
  try { token = await accessToken(sec.value) } catch (e) {
    await saveState({ last_error: (e as Error).message, last_sync_at: new Date().toISOString() })
    return { ok: false, error: (e as Error).message }
  }

  // which message ids are new?
  let ids: string[] = []
  let nextHistory: string | undefined
  let mode: 'history' | 'full' = inbox.history_id && !opts.full ? 'history' : 'full'
  if (mode === 'history') {
    try {
      let pageToken: string | undefined
      do {
        const r = await gmail(token, 'history', { startHistoryId: String(inbox.history_id), historyTypes: 'messageAdded', maxResults: '500', pageToken })
        for (const hst of r.history ?? []) for (const m of hst.messagesAdded ?? []) ids.push(m.message.id)
        nextHistory = r.historyId ?? nextHistory
        pageToken = r.nextPageToken
      } while (pageToken)
    } catch (e) {
      if ((e as any).status === 404) mode = 'full' // history too old → resync
      else throw e
    }
  }
  if (mode === 'full') {
    const prof = await gmail(token, 'profile')
    nextHistory = String(prof.historyId)
    let pageToken: string | undefined
    ids = []
    do {
      const r = await gmail(token, 'messages', { q: `newer_than:${FIRST_RUN_DAYS}d -in:spam -in:trash -in:drafts`, maxResults: '100', pageToken, includeSpamTrash: 'false' })
      for (const m of r.messages ?? []) ids.push(m.id)
      pageToken = r.nextPageToken
    } while (pageToken && ids.length < FIRST_RUN_CAP)
  }
  ids = Array.from(new Set(ids))

  // skip the ones we already have
  const have = new Set<string>()
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await db.from('mail_messages').select('id').in('id', ids.slice(i, i + 200))
    for (const r of data ?? []) have.add(r.id)
  }
  const fresh = ids.filter((id) => !have.has(id))

  const msgs: Msg[] = []
  await pool(fresh, 6, async (id) => {
    try {
      const raw = await gmail(token, `messages/${id}`, { format: 'full' })
      const m = toMsg(raw, ours)
      if (m) msgs.push(m)
    } catch (e) {
      if ((e as any).status !== 404) throw e // deleted between list and get → fine
    }
  })

  const touched = new Set<string>(msgs.map((m) => m.thread_id))
  if (msgs.length) {
    // threads must exist before messages (fk)
    const stubs = Array.from(touched).map((id) => ({ id }))
    const r1 = await db.from('mail_threads').upsert(stubs, { onConflict: 'id', ignoreDuplicates: true })
    if (r1.error) throw new Error(r1.error.message)
    for (let i = 0; i < msgs.length; i += 100) {
      const r = await db.from('mail_messages').upsert(msgs.slice(i, i + 100), { onConflict: 'id' })
      if (r.error) throw new Error(r.error.message)
    }
  }

  // recompute each touched thread
  let created = 0
  for (const tid of touched) {
    const { data: rows } = await db.from('mail_messages').select('*').eq('thread_id', tid).order('at')
    const all = (rows ?? []) as Msg[]
    if (!all.length) continue
    const { data: cur } = await db.from('mail_threads').select('*').eq('id', tid).maybeSingle()
    const first = all[0], last = all[all.length - 1]
    const firstIn = all.find((m) => m.direction === 'in')
    const lastIn = [...all].reverse().find((m) => m.direction === 'in')
    const lastOut = [...all].reverse().find((m) => m.direction === 'out')
    // the outside party: whoever wrote to us first, else whoever we wrote to
    let contact: Addr | null = firstIn ? { email: firstIn.from_email ?? '', name: firstIn.from_name ?? '' } : null
    if (!contact) {
      const to = [...first.to_emails, ...first.cc_emails].find((a) => !ours.has(a))
      if (to) contact = { email: to, name: '' }
    }
    const enquiry: Enquiry = cur?.enquiry?.manual ? cur.enquiry : firstIn ? parseEnquiry(firstIn.body, firstIn.subject, { email: firstIn.from_email ?? '', name: firstIn.from_name ?? '' }) : (cur?.enquiry ?? {})
    if (contact && enquiry.email && enquiry.email !== contact.email && /wordpress|website|noreply|no-reply|forms?@|notification/i.test(contact.email + ' ' + (contact.name ?? '')))
      contact = { email: enquiry.email, name: enquiry.name ?? '' } // website form: the real person is inside the email

    // match / create the person
    let personId: string | null = cur?.person_id ?? null, companyId: string | null = cur?.company_id ?? null
    if (contact?.email && !personId && !/noreply|no-reply|donotreply|mailer-daemon|notification|postmaster/i.test(contact.email)) {
      const { data: p } = await db.from('people').select('id, company_id').eq('email', contact.email).maybeSingle()
      if (p) { personId = p.id; companyId = companyId ?? p.company_id }
      else {
        const dom = contact.email.split('@')[1] ?? ''
        if (!companyId && dom && !FREEMAIL.test(dom)) {
          const { data: c } = await db.from('companies').select('id').eq('domain', dom).maybeSingle()
          if (c) companyId = c.id
          else if (enquiry.org) {
            const ins = await db.from('companies').insert({ name: enquiry.org, domain: dom, source: 'email', source_detail: 'inbox', stage: 'replied' }).select('id').single()
            if (!ins.error) companyId = ins.data.id
          }
        }
        const nm = (contact.name || enquiry.name || '').replace(/["']/g, '').trim()
        const [firstName, ...rest] = nm.split(/\s+/)
        const ins = await db.from('people').insert({
          first_name: firstName ?? '', last_name: rest.join(' '), email: contact.email, phone: enquiry.phone ?? null, company_id: companyId,
          source: 'email', source_detail: 'inbox', stage: 'replied',
        }).select('id').single()
        if (!ins.error) { personId = ins.data.id; created++ }
        else { const { data: p2 } = await db.from('people').select('id, company_id').eq('email', contact.email).maybeSingle(); if (p2) { personId = p2.id; companyId = companyId ?? p2.company_id } }
      }
    }

    const manual = cur?.stage_set_by && cur.stage_set_by !== 'auto'
    const autoStage = last.direction === 'out' ? 'replied' : 'new'
    const newInbound = !!lastIn && (!cur?.last_inbound_at || new Date(lastIn.at) > new Date(cur.last_inbound_at))
    const patch = {
      id: tid,
      subject: (first.subject || last.subject || '(no subject)').slice(0, 300),
      snippet: (last.snippet || last.body.slice(0, 200)).slice(0, 300),
      first_at: first.at, last_at: last.at,
      last_from: last.from_email, last_from_name: last.from_name, last_direction: last.direction,
      last_inbound_at: lastIn?.at ?? null, last_outbound_at: lastOut?.at ?? null,
      contact_email: contact?.email || cur?.contact_email || null,
      contact_name: (contact?.name || enquiry.name || cur?.contact_name || null),
      person_id: personId, company_id: companyId,
      stage: manual ? cur.stage : autoStage,
      stage_set_by: manual ? cur.stage_set_by : 'auto',
      enquiry, message_count: all.length,
      unread: cur ? (cur.unread || newInbound) : !!lastIn,
      labels: Array.from(new Set(all.flatMap((m) => m.labels))).filter((l) => !/^Label_/.test(l)),
    }
    const r = await db.from('mail_threads').upsert(patch, { onConflict: 'id' })
    if (r.error) throw new Error(r.error.message)
  }

  const { count } = await db.from('mail_threads').select('id', { count: 'exact', head: true })
  await saveState({ history_id: nextHistory ?? inbox.history_id, last_sync_at: new Date().toISOString(), last_error: null, threads: count ?? 0, last_added: msgs.length, mode })
  return { ok: true, mode, checked: ids.length, added: msgs.length, threads_touched: touched.size, people_created: created }
}

/* ---------- HTTP ---------- */
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-sync-secret', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Content-Type': 'application/json' }
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const secret = env('SYNC_SECRET')
  const sent = req.headers.get('x-sync-secret') ?? ''
  const ok = (secret && safeEqual(sent, secret)) || (await isAdminCaller(req))
  if (!ok) return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: cors })
  const body = await req.json().catch(() => ({}))
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
  try {
    const r = await sync(db, { full: body?.full === true })
    return new Response(JSON.stringify(r), { headers: cors })
  } catch (e) {
    const msg = (e as Error).message
    console.error('sync-gmail', msg)
    const { data: st } = await db.from('settings').select('value').eq('key', 'inbox').maybeSingle()
    await db.from('settings').upsert({ key: 'inbox', value: { ...(st?.value ?? {}), last_error: msg, last_sync_at: new Date().toISOString() } })
    return new Response(JSON.stringify({ ok: false, error: msg }), { status: 500, headers: cors })
  }
})
