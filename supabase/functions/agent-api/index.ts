// Agent API: one set of tools for bots (GrokBot and friends), served two ways.
//
//   GET  /agent-api/tools        tool schemas in OpenAI / xAI function-calling format
//   POST /agent-api/call         { "name": "...", "arguments": {...} | "<json string>" } → { ok, result | error }
//   POST /agent-api/mcp          MCP (streamable HTTP, stateless JSON-RPC): initialize, tools/list, tools/call
//
// Auth: `Authorization: Bearer hq_...`, `x-api-key: hq_...`, or `?key=hq_...` for connectors that only take a URL. Keys are minted on the Account page
// and carry scopes: read, write, message. Every call is written to agent_audit.
// Deploy with verify_jwt = false (the agent key is checked here, not by the gateway).
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2'

const env = (k: string) => Deno.env.get(k) ?? ''
const SERVER = { name: 'twista-hq', version: '1.0.0' }

type Scope = 'read' | 'write' | 'message'
type Key = { id: string; name: string; scopes: Scope[] }
type Args = Record<string, any>
type Ctx = { db: SupabaseClient; key: Key }
type Schema = { type: 'object'; properties: Record<string, any>; required?: string[] }
type Tool = { name: string; scope: Scope; description: string; parameters: Schema; run: (a: Args, c: Ctx) => Promise<unknown> }

class ToolError extends Error {}
const fail = (msg: string): never => { throw new ToolError(msg) }
/** Unwrap a supabase result. Typed non-null for convenience; single-row lookups still check `?? fail()`. */
const must = <T>(r: { data: T; error: { message: string } | null }): NonNullable<T> => {
  if (r.error) throw new ToolError(r.error.message)
  return r.data as NonNullable<T>
}

/* ---------- helpers ---------- */
const DATE = { type: 'string', description: 'YYYY-MM-DD', pattern: '^\\d{4}-\\d{2}-\\d{2}$' }
const TIME = { type: 'string', description: 'HH:MM, 24h', pattern: '^\\d{1,2}:\\d{2}$' }
const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : null)
const melToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Australia/Melbourne' })
const addDays = (d: string, n: number) => {
  const x = new Date(d + 'T00:00:00Z')
  x.setUTCDate(x.getUTCDate() + n)
  return x.toISOString().slice(0, 10)
}
const mondayOf = (d: string) => addDays(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7))
const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
const fromMin = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`
/** Same rule as the app: arrive minus drive minus 15, rounded down to 5. */
const leaveTime = (arrival: string, mins: number) => fromMin(Math.max(0, Math.floor((toMin(arrival) - mins - 15) / 5) * 5))
const first = (name: string) => name.split(' ')[0]
const fmtDay = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-AU', { day: '2-digit', month: 'short', timeZone: 'UTC' })

async function siteUrl(db: SupabaseClient) {
  const { data } = await db.from('settings').select('value').eq('key', 'site_url').maybeSingle()
  return (typeof data?.value === 'string' && data.value) || 'https://hq-zeta-woad.vercel.app'
}

async function getEvent(db: SupabaseClient, id: string) {
  const ev = must(await db.from('events').select('*').eq('id', id).maybeSingle())
  return ev ?? fail(`no event with id ${id}`)
}

async function queueMessages(c: Ctx, rows: { to_staff: string; kind: string; body: string; event_id?: string | null }[]) {
  if (!rows.length) return []
  return must(await c.db.from('messages').insert(rows.map((r) => ({ ...r, status: 'queued', sent_by: `agent:${c.key.name}` }))).select('id, to_staff, kind, body'))
}

const eventSummary = (e: any) => ({
  id: e.id, title: e.title, date: e.date, start: hhmm(e.start_time), end: hhmm(e.end_time),
  venue: e.venue, suburb: e.suburb, type: e.type, cancelled: e.cancelled, needed_crew: e.needed_crew,
  leave_time: hhmm(e.leave_time),
  trailer: e.trailer_custom ?? e.trailer?.name ?? null,
  car: e.car_custom ?? e.car?.name ?? null,
  roster_sent_at: e.roster_sent_at,
  crew: (e.crew ?? []).sort((a: any, b: any) => a.position - b.position).map((x: any) => ({ staff_id: x.staff_id, name: x.staff?.name, status: x.status })),
  crew_short: Math.max(0, e.needed_crew - (e.crew ?? []).filter((x: any) => x.status !== 'declined').length),
})
const EVENT_SELECT = '*, trailer:trailers(name), car:cars(name), crew:event_crew(staff_id, status, position, staff(name))'

/* ---------- sales leads ---------- */
const LEAD_STAGES = ['new', 'contacted', 'replied', 'won', 'lost']
const COMPANY_FIELDS = ['name', 'domain', 'website', 'type', 'suburb', 'phone', 'notes', 'stage']
const PERSON_FIELDS = ['first_name', 'last_name', 'email', 'phone', 'role', 'notes', 'stage', 'do_not_email', 'company_id']
/** Same rule as the database trigger: 'https://www.Example.com/x' → 'example.com'. */
const cleanDomain = (s: unknown) => (typeof s === 'string' ? s.trim().toLowerCase().replace(/^([a-z]+:\/\/)?(www\.)?/, '').split('/')[0] || null : null)
const nameKey = (s: unknown) => (typeof s === 'string' ? s.trim().toLowerCase().replace(/\s+/g, ' ') : '')
/** Only the fields that were actually given, so a match never loses data to a blank. */
const given = (r: Args, fields: string[]) =>
  Object.fromEntries(fields.filter((f) => r[f] !== undefined && r[f] !== null && !(typeof r[f] === 'string' && r[f].trim() === '')).map((f) => [f, typeof r[f] === 'string' ? r[f].trim() : r[f]]))
const chunks = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n))

type Skip = { row: Args; reason: string }
async function upsertLeads(db: SupabaseClient, companiesIn: Args[], peopleIn: Args[], origin: { source: string; source_detail: string | null }) {
  const skipped: Skip[] = []

  /* companies: the ones passed, plus any named only on a person */
  const wanted: Args[] = []
  for (const r of companiesIn) {
    if (!r || typeof r !== 'object') continue
    if (!nameKey(r.name)) { skipped.push({ row: r, reason: 'company needs a name' }); continue }
    if (r.stage && !LEAD_STAGES.includes(r.stage)) { skipped.push({ row: r, reason: `stage must be one of ${LEAD_STAGES.join(', ')}` }); continue }
    wanted.push({ ...given(r, COMPANY_FIELDS), domain: cleanDomain(r.domain ?? r.website) })
  }
  for (const p of peopleIn) {
    if (p && !p.company_id && nameKey(p.company_name)) wanted.push({ name: String(p.company_name).trim(), domain: cleanDomain(p.company_domain) })
  }
  // merge repeats within this call (same domain, or same name)
  const merged: Args[] = []
  for (const r of wanted) {
    const same = merged.find((m) => (r.domain && m.domain === r.domain) || (nameKey(m.name) === nameKey(r.name) && (!r.domain || !m.domain || r.domain === m.domain)))
    if (same) Object.assign(same, Object.fromEntries(Object.entries(r).filter(([, v]) => v != null)))
    else merged.push({ ...r })
  }

  const domains = [...new Set(merged.map((r) => r.domain).filter(Boolean))] as string[]
  const names = [...new Set(merged.map((r) => nameKey(r.name)))]
  const people_domains = [...new Set(peopleIn.map((p) => cleanDomain(p?.company_domain)).filter(Boolean))] as string[]
  const existing: any[] = []
  for (const part of chunks([...new Set([...domains, ...people_domains])], 200)) existing.push(...must(await db.from('companies').select('id, name, name_key, domain').in('domain', part)) as any[])
  for (const part of chunks(names, 200)) existing.push(...must(await db.from('companies').select('id, name, name_key, domain').in('name_key', part)) as any[])
  const byDomain = new Map<string, any>(), byName = new Map<string, any>()
  const remember = (co: any) => { if (co.domain) byDomain.set(co.domain, co); if (!byName.has(nameKey(co.name))) byName.set(nameKey(co.name), co) }
  existing.forEach(remember)
  const findCompany = (name: unknown, domain: string | null) => {
    if (domain && byDomain.has(domain)) return byDomain.get(domain)
    const n = byName.get(nameKey(name))
    return n && (!domain || !n.domain || n.domain === domain) ? n : null
  }

  const co = { created: [] as any[], updated: [] as any[] }
  const toInsert: Args[] = []
  for (const r of merged) {
    const hit = findCompany(r.name, r.domain)
    const fields = Object.fromEntries(Object.entries(r).filter(([, v]) => v != null))
    if (hit) {
      // keep the name and domain already in HQ (they're what matched); fill a missing domain
      const { name: _n, domain, ...patch } = fields
      if (domain && !hit.domain) patch.domain = domain
      if (Object.keys(patch).length) {
        must(await db.from('companies').update(patch).eq('id', hit.id))
        co.updated.push({ id: hit.id, name: hit.name })
      }
    } else toInsert.push({ ...fields, ...origin })
  }
  for (const part of chunks(toInsert, 200)) {
    const rows = must(await db.from('companies').insert(part).select('id, name, name_key, domain')) as any[]
    rows.forEach((x) => { remember(x); co.created.push({ id: x.id, name: x.name }) })
  }

  /* people */
  const ppl = { created: [] as any[], updated: [] as any[] }
  const rowsIn: Args[] = []
  for (const p of peopleIn) {
    if (!p || typeof p !== 'object') continue
    let { first_name, last_name } = p
    if (!first_name && !last_name && typeof p.name === 'string') {
      const parts = p.name.trim().split(/\s+/)
      first_name = parts.shift() ?? ''
      last_name = parts.join(' ')
    }
    const r: Args = given({ ...p, first_name, last_name }, PERSON_FIELDS)
    if (r.email) r.email = String(r.email).toLowerCase()
    if (r.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email)) { skipped.push({ row: p, reason: 'email does not look right' }); continue }
    if (!r.email && !nameKey(`${r.first_name ?? ''} ${r.last_name ?? ''}`)) { skipped.push({ row: p, reason: 'person needs a name or an email' }); continue }
    if (r.stage && !LEAD_STAGES.includes(r.stage)) { skipped.push({ row: p, reason: `stage must be one of ${LEAD_STAGES.join(', ')}` }); continue }
    if (!r.company_id && (p.company_domain || p.company_name)) {
      const hit = findCompany(p.company_name, cleanDomain(p.company_domain))
      if (hit) r.company_id = hit.id
      else { skipped.push({ row: p, reason: 'company_domain not found; pass company_name too so it can be created' }); continue }
    }
    rowsIn.push(r)
  }
  const emails = [...new Set(rowsIn.map((r) => r.email).filter(Boolean))] as string[]
  const nameKeys = [...new Set(rowsIn.filter((r) => !r.email).map((r) => nameKey(`${r.first_name ?? ''} ${r.last_name ?? ''}`)))]
  const found: any[] = []
  for (const part of chunks(emails, 200)) found.push(...must(await db.from('people').select('id, email, name_key, company_id, first_name, last_name').in('email', part)) as any[])
  for (const part of chunks(nameKeys, 200)) found.push(...must(await db.from('people').select('id, email, name_key, company_id, first_name, last_name').in('name_key', part)) as any[])
  const seen = new Map<string, any>()
  const newPeople: Args[] = []
  for (const r of rowsIn) {
    const nk = nameKey(`${r.first_name ?? ''} ${r.last_name ?? ''}`)
    const k = r.email ? `e:${r.email}` : `n:${nk}|${r.company_id ?? ''}`
    const hit = seen.get(k) ?? (r.email ? found.find((x) => x.email === r.email) : found.find((x) => !x.email && x.name_key === nk && (x.company_id ?? '') === (r.company_id ?? '')))
    if (hit?.pending) { Object.assign(hit.pending, r); continue } // repeat within this call
    if (hit) {
      must(await db.from('people').update(r).eq('id', hit.id))
      ppl.updated.push({ id: hit.id, name: `${r.first_name ?? hit.first_name} ${r.last_name ?? hit.last_name}`.trim(), email: r.email ?? hit.email })
      seen.set(k, hit)
    } else {
      const row = { ...r, ...origin }
      newPeople.push(row)
      seen.set(k, { pending: row })
    }
  }
  for (const part of chunks(newPeople, 200)) {
    const rows = must(await db.from('people').insert(part).select('id, first_name, last_name, email')) as any[]
    rows.forEach((x) => ppl.created.push({ id: x.id, name: `${x.first_name} ${x.last_name}`.trim(), email: x.email }))
  }

  return {
    companies: { created: co.created.length, updated: co.updated.length, rows: [...co.created.map((x) => ({ ...x, action: 'created' })), ...co.updated.map((x) => ({ ...x, action: 'updated' }))] },
    people: { created: ppl.created.length, updated: ppl.updated.length, rows: [...ppl.created.map((x) => ({ ...x, action: 'created' })), ...ppl.updated.map((x) => ({ ...x, action: 'updated' }))] },
    skipped,
  }
}

/* ---------- generic table access ---------- */
// Every app table. agent_keys and agent_audit are left out so an agent can't mint its own keys or erase its tracks.
const TABLE_COLUMNS: Record<string, string> = {
  staff: 'id, name, phone, email, link_emailed_at, suburb, km_to_warehouse, min_to_warehouse, roles (text[]: drive, english), since, licence, usual_days, notes, active, trial, reliability (0-100), photo_url, usual_avail (json: their usual answer per weekday, {"mon": same format as an availability day, ...}; fills in weeks they have not answered)',
  trailers: 'id, name, other_brand, gas_checked, oil_checked, oil_events_since, tyres_checked, rego_due, gas_compliance (dates), status (ready | gas-due | service), note, sort',
  cars: 'id, name, tows (large | small | none), rego_due, service_km, odometer, tyres (ok | worn), fuel_card, sort',
  equipment: 'id, name, kind (generator | lights), detail, where_now, returned, fuel, service (ok | due), note',
  events: 'id, title, date, start_time, end_time, venue, address, suburb, km, mins, type, crowd, arrival, closing, needed_crew, leave_time, trailer_id, trailer_custom, car_id, car_custom, potato, lights, generator, priority_notes, management_notes, map_url, roster_sent_at, multi_day_of, cancelled, source (manual | gcal | demo), gcal_id',
  event_crew: 'event_id + staff_id (key), status (unsent | sent | confirmed | declined), position, checklist (text[]), photo_urls, packup_urls, report_start, report_end, report_sales, report_notes, report_submitted_at, left_at, clock_on_at, clock_off_at',
  availability: 'week_start (Monday) + staff_id (key), days (json: {"YYYY-MM-DD": "yes" | "no" | list of "morning" / "afternoon" / "evening" or {"slot":"afternoon","from":"12:00","to":"15:00"} for exact times}), replied_at',
  availability_requests: 'week_start (key), requested_at',
  messages: 'id, at, to_staff, to_all, kind (roster | availability | reminder | nudge | report | eod | other), body, event_id, channel, status (queued | sent | failed | expired), sent_by, sent_at, error, claimed_at, claimed_by. The outbox: new rows are queued; a delivery bot takes them with get_outbox and reports back with mark_sent.',
  maintenance_log: 'id, at (date), what, target, by, cost, note',
  settings: 'key, value (json). Keys include automations and warehouse. admin_emails, site_url and agent_inbox are admin-only.',
  staff_chat: 'id, staff_id, at, sender (staff | agent | admin), sender_name, body, handled_at (staff messages: when answered), seen_at (replies: when the staff member saw it). Staff-app chat; prefer get_staff_inbox / reply_to_staff.',
  companies: 'id, name, domain (unique, e.g. example.com.au; filled from website), website, type, suburb, phone, notes, stage (new | contacted | replied | won | lost), source (manual | agent | csv), source_detail, created_at, updated_at. Sales leads; prefer find_leads / upsert_leads.',
  people: 'id, company_id, first_name, last_name, email (unique, lower-case), phone, role (job title), notes, stage (new | contacted | replied | won | lost), do_not_email, source (manual | agent | csv | email), source_detail, created_at, updated_at. Sales leads; prefer find_leads / upsert_leads.',
  mail_threads: 'id (Gmail thread id), subject, snippet, first_at, last_at, last_from, last_from_name, last_direction (in | out), last_inbound_at, last_outbound_at, contact_email, contact_name, person_id, company_id, stage (new | replied | quoted | booked | done | ignore), stage_set_by, event_id, enquiry (json: name, phone, email, date, suburb, crowd, org, details, call), notes, message_count, unread, labels. The business inbox; prefer get_inbox / get_thread / update_thread.',
  mail_messages: 'id (Gmail message id), thread_id, at, direction (in = from a customer, out = sent by Twista Bro’s or its bots), from_email, from_name, to_emails, cc_emails, subject, snippet, body (plain text, quoted history removed), has_attachments, labels. Read-only copy of email.',
}
const TABLES = Object.keys(TABLE_COLUMNS)
const TABLE_DOC = 'Tables and columns:\n' + TABLES.map((t) => `- ${t}: ${TABLE_COLUMNS[t]}`).join('\n')

// Staff links are the only key a staff member has, so an agent never sees or sets them: anyone holding one
// can clock on/off, change availability and chat as that person. They are hidden from every result
// (including links inside message bodies), and token columns can't be selected, filtered, sorted or written.
const SECRET_COLS = /token/i
const LINK_TOKEN = /\b[0-9a-f]{24}\b/g
function scrub(v: unknown): unknown {
  if (typeof v === 'string') return v.replace(LINK_TOKEN, '[link]')
  if (Array.isArray(v)) return v.map(scrub)
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([k]) => !SECRET_COLS.test(k)).map(([k, x]) => [k, scrub(x)]))
  return v
}
const noSecretCols = (what: string, cols: Iterable<string>) => {
  for (const c of cols) if (SECRET_COLS.test(c)) fail(`${what}: link tokens are off-limits to agents`)
}
// Settings an agent must not touch: who becomes an admin, where text-message links point, where staff messages are sent.
const PROTECTED_SETTINGS = ['admin_emails', 'site_url', 'agent_inbox']
function guardSettingsWrite(table: string, rows: Args[] | null, match: Args | null) {
  if (table !== 'settings') return
  for (const r of rows ?? []) if (typeof r.key !== 'string' || PROTECTED_SETTINGS.includes(r.key)) fail(`settings.${r.key} can only be changed by an admin in HQ`)
  if (match) {
    if (typeof match.key !== 'string' || Object.keys(match).length !== 1) fail('for settings, match must be exactly {"key": "<setting name>"}')
    if (PROTECTED_SETTINGS.includes(match.key)) fail(`settings.${match.key} can only be changed by an admin in HQ`)
  }
}

const OPS = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'in', 'is']
// deno-lint-ignore no-explicit-any
function applyFilters(q: any, filters?: Args) {
  for (const [col, v] of Object.entries(filters ?? {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && 'op' in v) {
      if (!OPS.includes(v.op)) fail(`unknown op ${v.op}; use one of ${OPS.join(', ')}`)
      q = q[v.op](col, v.value)
    } else if (Array.isArray(v)) q = q.in(col, v)
    else if (v === null) q = q.is(col, null)
    else q = q.eq(col, v)
  }
  return q
}

/* ---------- tools ---------- */
const tools: Tool[] = [
  // ----- read -----
  {
    name: 'list_events', scope: 'read',
    description: 'List events (markets, festivals, private functions) in a date range with their crew, trailer and car. Defaults to the next 7 days from today (Melbourne). crew_short = crew still needed.',
    parameters: { type: 'object', properties: {
      from: { ...DATE, description: 'First date, YYYY-MM-DD. Default today.' },
      to: { ...DATE, description: 'Last date inclusive, YYYY-MM-DD. Default from + 6 days.' },
      include_cancelled: { type: 'boolean' },
      search: { type: 'string', description: 'Case-insensitive match on title, venue or suburb.' },
    } },
    async run(a, { db }) {
      const from = a.from ?? melToday()
      const to = a.to ?? addDays(from, 6)
      let q = db.from('events').select(EVENT_SELECT).gte('date', from).lte('date', to).order('date').order('start_time').limit(5000)
      if (!a.include_cancelled) q = q.eq('cancelled', false)
      if (a.search) {
        const s = String(a.search).replace(/[%,()]/g, ' ')
        q = q.or(`title.ilike.%${s}%,venue.ilike.%${s}%,suburb.ilike.%${s}%`)
      }
      return { from, to, events: must(await q).map(eventSummary) }
    },
  },
  {
    name: 'get_event', scope: 'read',
    description: 'Full detail for one event: run sheet, notes, crew with confirm status and post-event reports, and messages sent about it.',
    parameters: { type: 'object', properties: { event_id: { type: 'string' } }, required: ['event_id'] },
    async run(a, { db }) {
      const e = must(await db.from('events').select(EVENT_SELECT.replace('position, staff(name)', 'position, checklist, photo_urls, report_start, report_end, report_sales, report_notes, report_submitted_at, left_at, clock_on_at, clock_on_distance_m, clock_off_at, clock_off_distance_m, staff(name, phone, roles)')).eq('id', a.event_id).maybeSingle()) as any
      if (!e) fail(`no event with id ${a.event_id}`)
      const msgs = must(await db.from('messages').select('at, to_staff, kind, body, status, sent_by').eq('event_id', a.event_id).order('at'))
      return {
        ...eventSummary(e),
        address: e.address, km: e.km, drive_mins: e.mins, crowd: e.crowd, arrival: hhmm(e.arrival), closing: hhmm(e.closing),
        potato: e.potato, lights: e.lights, generator: e.generator, priority_notes: e.priority_notes, management_notes: e.management_notes,
        source: e.source, multi_day_of: e.multi_day_of,
        crew: (e.crew ?? []).sort((x: any, y: any) => x.position - y.position).map((x: any) => ({
          staff_id: x.staff_id, name: x.staff?.name, phone: x.staff?.phone, roles: x.staff?.roles, status: x.status,
          checklist_done: x.checklist?.length ?? 0, photos: x.photo_urls?.length ?? 0, left_at: x.left_at,
          clock_on: x.clock_on_at ? { at: x.clock_on_at, metres_from_venue: x.clock_on_distance_m } : null,
          clock_off: x.clock_off_at ? { at: x.clock_off_at, metres_from_venue: x.clock_off_distance_m } : null,
          report: x.report_submitted_at ? { start: hhmm(x.report_start), end: hhmm(x.report_end), sales: x.report_sales, notes: x.report_notes, submitted_at: x.report_submitted_at } : null,
        })),
        messages: msgs,
      }
    },
  },
  {
    name: 'list_staff', scope: 'read',
    description: 'Staff directory: id, name, phone, suburb, roles (drive = can drive/tow, english = good English for the register), drive time to the warehouse, usual days, notes, reliability.',
    parameters: { type: 'object', properties: {
      include_inactive: { type: 'boolean' },
      role: { type: 'string', enum: ['drive', 'english'], description: 'Only staff with this role.' },
      search: { type: 'string', description: 'Case-insensitive match on name.' },
    } },
    async run(a, { db }) {
      let q = db.from('staff').select('id, name, phone, suburb, roles, km_to_warehouse, min_to_warehouse, usual_days, licence, since, notes, active, trial, reliability').order('name')
      if (!a.include_inactive) q = q.eq('active', true)
      if (a.role) q = q.contains('roles', [a.role])
      if (a.search) q = q.ilike('name', `%${String(a.search).replace(/%/g, '')}%`)
      return { staff: must(await q) }
    },
  },
  {
    name: 'get_staff_schedule', scope: 'read',
    description: "One staff member's shifts in a date range (default next 14 days) with status, plus their availability replies for the weeks covered.",
    parameters: { type: 'object', properties: { staff_id: { type: 'string' }, from: DATE, to: DATE }, required: ['staff_id'] },
    async run(a, { db }) {
      const from = a.from ?? melToday()
      const to = a.to ?? addDays(from, 13)
      const s = must(await db.from('staff').select('id, name, phone, roles, active').eq('id', a.staff_id).maybeSingle()) ?? fail(`no staff with id ${a.staff_id}`)
      const shifts = must(await db.from('event_crew').select('status, report_submitted_at, events!inner(id, title, date, start_time, end_time, leave_time, venue, cancelled)').eq('staff_id', a.staff_id).gte('events.date', from).lte('events.date', to)) as any[]
      const avail = must(await db.from('availability').select('week_start, days, replied_at').eq('staff_id', a.staff_id).gte('week_start', mondayOf(from)).lte('week_start', to))
      return {
        staff: s, from, to,
        shifts: shifts.map((x) => ({ event_id: x.events.id, title: x.events.title, date: x.events.date, start: hhmm(x.events.start_time), end: hhmm(x.events.end_time), leave_time: hhmm(x.events.leave_time), venue: x.events.venue, cancelled: x.events.cancelled, status: x.status, report_submitted: !!x.report_submitted_at }))
          .sort((x, y) => (x.date + x.start).localeCompare(y.date + y.start)),
        availability: avail,
      }
    },
  },
  {
    name: 'get_availability', scope: 'read',
    description: 'Availability replies for a week (weeks start Monday): each active staff member\'s answer per day ("yes", "no", or a list of morning / afternoon / evening), who has not replied, and whether the ask has gone out.',
    parameters: { type: 'object', properties: { week_start: { ...DATE, description: 'Any date in the week; snapped to its Monday. Default next week.' } } },
    async run(a, { db }) {
      const ws = mondayOf(a.week_start ?? addDays(melToday(), 7))
      const [staff, rows, req] = await Promise.all([
        db.from('staff').select('id, name').eq('active', true).order('name'),
        db.from('availability').select('staff_id, days, replied_at').eq('week_start', ws),
        db.from('availability_requests').select('requested_at').eq('week_start', ws).maybeSingle(),
      ])
      const byStaff = new Map(must(rows).map((r: any) => [r.staff_id, r]))
      const st = must(staff) as any[]
      return {
        week_start: ws, requested_at: req.data?.requested_at ?? null,
        replies: st.filter((s) => byStaff.has(s.id)).map((s) => ({ staff_id: s.id, name: s.name, days: byStaff.get(s.id).days, replied_at: byStaff.get(s.id).replied_at })),
        not_replied: st.filter((s) => !byStaff.has(s.id)).map((s) => ({ staff_id: s.id, name: s.name })),
      }
    },
  },
  {
    name: 'find_available_staff', scope: 'read',
    description: 'Who can work on a date: active staff grouped into available (said yes, all day), partial (only some of morning / afternoon / evening, see slots), unknown (no reply), unavailable (said no), and already_rostered (on another event that day). Use before assign_staff.',
    parameters: { type: 'object', properties: { date: DATE, role: { type: 'string', enum: ['drive', 'english'], description: 'Only staff with this role.' } }, required: ['date'] },
    async run(a, { db }) {
      let sq = db.from('staff').select('id, name, roles, suburb, min_to_warehouse, reliability, trial').eq('active', true).order('name')
      if (a.role) sq = sq.contains('roles', [a.role])
      const [staff, av, rostered] = await Promise.all([
        sq,
        db.from('availability').select('staff_id, days').eq('week_start', mondayOf(a.date)),
        db.from('event_crew').select('staff_id, status, events!inner(id, title, date, cancelled)').eq('events.date', a.date).eq('events.cancelled', false).neq('status', 'declined'),
      ])
      const said = new Map(must(av).map((r: any) => [r.staff_id, r.days?.[a.date]]))
      const on = new Map<string, any[]>()
      for (const r of must(rostered) as any[]) on.set(r.staff_id, [...(on.get(r.staff_id) ?? []), { event_id: r.events.id, title: r.events.title, status: r.status }])
      const out: Record<string, any[]> = { available: [], partial: [], unknown: [], unavailable: [], already_rostered: [] }
      for (const s of must(staff) as any[]) {
        if (on.has(s.id)) out.already_rostered.push({ ...s, events: on.get(s.id) })
        else if (said.get(s.id) === 'yes') out.available.push(s)
        else if (Array.isArray(said.get(s.id)) && said.get(s.id).length) out.partial.push({ ...s, slots: said.get(s.id) })
        else if (said.get(s.id) === 'no') out.unavailable.push(s)
        else out.unknown.push(s)
      }
      return { date: a.date, ...out }
    },
  },
  {
    name: 'list_fleet', scope: 'read',
    description: 'Trailers (with gas/oil/tyre/rego checks and status), cars (rego, service, odometer) and equipment (generators, lights: where they are, returned or not).',
    parameters: { type: 'object', properties: {} },
    async run(_a, { db }) {
      const [t, c, q] = await Promise.all([
        db.from('trailers').select('*').order('sort'),
        db.from('cars').select('*').order('sort'),
        db.from('equipment').select('*').order('name'),
      ])
      return { trailers: must(t), cars: must(c), equipment: must(q) }
    },
  },
  {
    name: 'get_reports', scope: 'read',
    description: 'Post-event reports (hours worked, sales, notes) from confirmed crew for events in a date range (default the last 7 days). missing_only lists who still owes a report.',
    parameters: { type: 'object', properties: { from: DATE, to: DATE, missing_only: { type: 'boolean' } } },
    async run(a, { db }) {
      const to = a.to ?? melToday()
      const from = a.from ?? addDays(to, -6)
      let q = db.from('event_crew').select('staff_id, report_start, report_end, report_sales, report_notes, report_submitted_at, staff(name), events!inner(id, title, date, cancelled)')
        .eq('status', 'confirmed').gte('events.date', from).lte('events.date', to).eq('events.cancelled', false)
      if (a.missing_only) q = q.is('report_submitted_at', null)
      const rows = must(await q) as any[]
      return {
        from, to,
        reports: rows.map((r) => ({
          event_id: r.events.id, title: r.events.title, date: r.events.date, staff_id: r.staff_id, name: r.staff?.name,
          submitted: !!r.report_submitted_at, start: hhmm(r.report_start), end: hhmm(r.report_end), sales: r.report_sales, notes: r.report_notes,
        })).sort((x, y) => x.date.localeCompare(y.date)),
      }
    },
  },
  {
    name: 'list_messages', scope: 'read',
    description: 'Message log (rosters, reminders, nudges, availability asks), newest first. Filter by event, staff member, kind or since.',
    parameters: { type: 'object', properties: {
      event_id: { type: 'string' }, staff_id: { type: 'string' },
      kind: { type: 'string', enum: ['roster', 'availability', 'reminder', 'nudge', 'report', 'other'] },
      since: { type: 'string', description: 'ISO date or timestamp.' },
      limit: { type: 'integer', minimum: 1, maximum: 5000, description: 'Default 50.' },
    } },
    async run(a, { db }) {
      let q = db.from('messages').select('id, at, to_staff, kind, body, event_id, status, sent_by').order('at', { ascending: false }).limit(a.limit ?? 50)
      if (a.event_id) q = q.eq('event_id', a.event_id)
      if (a.staff_id) q = q.eq('to_staff', a.staff_id)
      if (a.kind) q = q.eq('kind', a.kind)
      if (a.since) q = q.gte('at', a.since)
      return { messages: must(await q) }
    },
  },
  {
    name: 'get_maintenance_log', scope: 'read',
    description: 'Fleet maintenance log, newest first.',
    parameters: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 5000 } } },
    async run(a, { db }) {
      return { entries: must(await db.from('maintenance_log').select('*').order('at', { ascending: false }).limit(a.limit ?? 50)) }
    },
  },

  // ----- write -----
  {
    name: 'create_event', scope: 'write',
    description: 'Add an event by hand (not from Google Calendar).',
    parameters: { type: 'object', properties: {
      title: { type: 'string' }, date: DATE, start_time: TIME, end_time: TIME,
      venue: { type: 'string' }, address: { type: 'string' }, suburb: { type: 'string' },
      type: { type: 'string', description: 'e.g. Market, Festival, Private, Corporate. Default Market.' },
      crowd: { type: 'integer' }, arrival: { ...TIME, description: 'Arrival on site, HH:MM.' },
      needed_crew: { type: 'integer', minimum: 0, maximum: 20 },
      priority_notes: { type: 'string' }, management_notes: { type: 'string' },
    }, required: ['title', 'date', 'start_time', 'end_time'] },
    async run(a, { db }) {
      const row = must(await db.from('events').insert({ ...a, source: 'manual' }).select(EVENT_SELECT).single())
      return { created: eventSummary(row) }
    },
  },
  {
    name: 'update_event', scope: 'write',
    description: 'Change an event or its run sheet: times, venue, needed crew, leave time, trailer/car (ids from list_fleet), potato, lights, generator, notes, or cancel it. Only the fields you pass change.',
    parameters: { type: 'object', properties: {
      event_id: { type: 'string' },
      title: { type: 'string' }, date: DATE, start_time: TIME, end_time: TIME,
      venue: { type: 'string' }, address: { type: 'string' }, suburb: { type: 'string' }, type: { type: 'string' },
      crowd: { type: 'integer' }, arrival: TIME, closing: TIME, needed_crew: { type: 'integer', minimum: 0, maximum: 20 },
      leave_time: { ...TIME, description: 'When the crew leaves the warehouse.' },
      trailer_id: { type: ['string', 'null'] }, car_id: { type: ['string', 'null'] },
      potato: { type: ['integer', 'null'], description: 'Potato boxes to load.' },
      lights: { type: ['string', 'null'] }, generator: { type: ['string', 'null'] },
      priority_notes: { type: 'string' }, management_notes: { type: 'string' },
      cancelled: { type: 'boolean' },
    }, required: ['event_id'] },
    async run(a, { db }) {
      const { event_id, ...patch } = a
      if (!Object.keys(patch).length) fail('nothing to change')
      if ('trailer_id' in patch) patch.trailer_custom = null
      if ('car_id' in patch) patch.car_custom = null
      const row = must(await db.from('events').update(patch).eq('id', event_id).select(EVENT_SELECT).maybeSingle())
      return { updated: row ? eventSummary(row) : fail(`no event with id ${event_id}`) }
    },
  },
  {
    name: 'assign_staff', scope: 'write',
    description: 'Put a staff member on an event crew (status unsent: nothing is texted until send_roster). Assigns even if they said no to that day, are on another event that day, are inactive, or the event is cancelled; any of those come back as warnings. Sets the leave time if the event has none.',
    parameters: { type: 'object', properties: { event_id: { type: 'string' }, staff_id: { type: 'string' }, force: { type: 'boolean', description: 'Ignored; kept for older clients.' } }, required: ['event_id', 'staff_id'] },
    async run(a, { db }) {
      const ev = await getEvent(db, a.event_id)
      const s = must(await db.from('staff').select('id, name, active').eq('id', a.staff_id).maybeSingle()) ?? fail(`no staff with id ${a.staff_id}`)
      const crew = must(await db.from('event_crew').select('staff_id').eq('event_id', ev.id)) as any[]
      if (crew.some((c) => c.staff_id === s.id)) return { already_assigned: true, event_id: ev.id, staff_id: s.id }
      const warnings: string[] = []
      if (ev.cancelled) warnings.push('the event is cancelled')
      if (!s.active) warnings.push(`${s.name} is marked inactive`)
      const av = must(await db.from('availability').select('days').eq('week_start', mondayOf(ev.date)).eq('staff_id', s.id).maybeSingle()) as any
      if (av?.days?.[ev.date] === 'no') warnings.push(`${s.name} said they are not available on ${ev.date}`)
      const other = must(await db.from('event_crew').select('events!inner(title, date, cancelled)').eq('staff_id', s.id).eq('events.date', ev.date).eq('events.cancelled', false).neq('status', 'declined')) as any[]
      for (const o of other) warnings.push(`${s.name} is already on ${o.events.title} that day`)
      must(await db.from('event_crew').insert({ event_id: ev.id, staff_id: s.id, position: crew.length }))
      let leave = hhmm(ev.leave_time)
      if (!leave) {
        leave = leaveTime(hhmm(ev.arrival) ?? hhmm(ev.start_time)!, ev.mins ?? 0)
        must(await db.from('events').update({ leave_time: leave }).eq('id', ev.id))
      }
      return { assigned: { event_id: ev.id, staff_id: s.id, name: s.name, status: 'unsent' }, leave_time: leave, warnings, crew_count: crew.length + 1, needed_crew: ev.needed_crew }
    },
  },
  {
    name: 'unassign_staff', scope: 'write',
    description: 'Take a staff member off an event crew.',
    parameters: { type: 'object', properties: { event_id: { type: 'string' }, staff_id: { type: 'string' } }, required: ['event_id', 'staff_id'] },
    async run(a, { db }) {
      const gone = must(await db.from('event_crew').delete().match({ event_id: a.event_id, staff_id: a.staff_id }).select('staff_id'))
      if (!gone.length) fail('that staff member is not on this event')
      return { removed: { event_id: a.event_id, staff_id: a.staff_id } }
    },
  },
  {
    name: 'set_crew_status', scope: 'write',
    description: "Record a crew member's answer for them, e.g. when they reply by text or phone: confirmed or declined.",
    parameters: { type: 'object', properties: { event_id: { type: 'string' }, staff_id: { type: 'string' }, status: { type: 'string', enum: ['confirmed', 'declined', 'sent', 'unsent'] } }, required: ['event_id', 'staff_id', 'status'] },
    async run(a, { db }) {
      const r = must(await db.from('event_crew').update({ status: a.status }).match({ event_id: a.event_id, staff_id: a.staff_id }).select('event_id, staff_id, status'))
      return r.length ? { updated: r[0] } : fail('that staff member is not on this event')
    },
  },
  {
    name: 'add_maintenance_log', scope: 'write',
    description: 'Record fleet maintenance (gas check, oil change, tyres, service...).',
    parameters: { type: 'object', properties: {
      what: { type: 'string', description: 'What was done.' }, target: { type: 'string', description: 'Trailer, car or equipment name.' },
      by: { type: 'string' }, cost: { type: 'number' }, note: { type: 'string' }, at: { ...DATE, description: 'Default today.' },
    }, required: ['what', 'target'] },
    async run(a, { db }) {
      return { added: must(await db.from('maintenance_log').insert({ ...a, at: a.at ?? melToday(), by: a.by ?? '' }).select('*').single()) }
    },
  },

  // ----- message -----
  {
    name: 'send_roster', scope: 'message',
    description: "Text the roster for an event: each crew member gets a link to their shift page to confirm. Defaults to crew who haven't been sent it yet.",
    parameters: { type: 'object', properties: { event_id: { type: 'string' }, staff_ids: { type: 'array', items: { type: 'string' }, description: 'Only these crew members (re-sends if already sent).' } }, required: ['event_id'] },
    async run(a, c) {
      const ev = await getEvent(c.db, a.event_id)
      const crew = must(await c.db.from('event_crew').select('staff_id, status, token').eq('event_id', ev.id)) as any[]
      const pick = a.staff_ids ? crew.filter((x) => a.staff_ids.includes(x.staff_id)) : crew.filter((x) => x.status === 'unsent')
      if (a.staff_ids) for (const id of a.staff_ids) if (!crew.some((x) => x.staff_id === id)) fail(`${id} is not on this event`)
      if (!pick.length) return { sent: [], note: 'nobody to send to: everyone already has the roster' }
      const site = await siteUrl(c.db)
      const sent = await queueMessages(c, pick.map((x) => ({
        to_staff: x.staff_id, kind: 'roster', event_id: ev.id,
        body: `You're on a shift 🍟 ${ev.title} · LEAVE warehouse ${hhmm(ev.leave_time) ?? '—'} · details + confirm: ${site}/s/${x.token}`,
      })))
      must(await c.db.from('event_crew').update({ status: 'sent' }).eq('event_id', ev.id).in('staff_id', pick.map((x) => x.staff_id)).eq('status', 'unsent'))
      if (!ev.roster_sent_at) must(await c.db.from('events').update({ roster_sent_at: new Date().toISOString() }).eq('id', ev.id))
      return { sent }
    },
  },
  {
    name: 'nudge_crew', scope: 'message',
    description: 'Text a crew member who has not confirmed an event, asking them to confirm.',
    parameters: { type: 'object', properties: { event_id: { type: 'string' }, staff_id: { type: 'string' } }, required: ['event_id', 'staff_id'] },
    async run(a, c) {
      const ev = await getEvent(c.db, a.event_id)
      const x = must(await c.db.from('event_crew').select('token, status').match({ event_id: a.event_id, staff_id: a.staff_id }).maybeSingle()) as any
      if (!x) fail('that staff member is not on this event')
      const site = await siteUrl(c.db)
      return { sent: await queueMessages(c, [{ to_staff: a.staff_id, kind: 'nudge', event_id: ev.id, body: `Reminder: can you confirm ${ev.title}? Tap: ${site}/s/${x.token}` }]) }
    },
  },
  {
    name: 'request_report', scope: 'message',
    description: 'Text a confirmed crew member the link to submit their hours, sales and notes for an event.',
    parameters: { type: 'object', properties: { event_id: { type: 'string' }, staff_id: { type: 'string' } }, required: ['event_id', 'staff_id'] },
    async run(a, c) {
      const ev = await getEvent(c.db, a.event_id)
      const x = must(await c.db.from('event_crew').select('token').match({ event_id: a.event_id, staff_id: a.staff_id }).maybeSingle()) as any
      if (!x) fail('that staff member is not on this event')
      const site = await siteUrl(c.db)
      return { sent: await queueMessages(c, [{ to_staff: a.staff_id, kind: 'report', event_id: ev.id, body: `How did ${ev.title} go? Send your hours, sales and notes (30 sec): ${site}/r/${x.token}` }]) }
    },
  },
  {
    name: 'request_availability', scope: 'message',
    description: 'Text active staff asking which days they can work in a week (weeks start Monday). only_non_repliers nudges just those who have not answered yet.',
    parameters: { type: 'object', properties: { week_start: { ...DATE, description: 'Any date in the week; snapped to its Monday.' }, only_non_repliers: { type: 'boolean' } }, required: ['week_start'] },
    async run(a, c) {
      const ws = mondayOf(a.week_start)
      const site = await siteUrl(c.db)
      const staff = must(await c.db.from('staff').select('id, name, link_token').eq('active', true)) as any[]
      const replied = new Set((must(await c.db.from('availability').select('staff_id').eq('week_start', ws)) as any[]).map((r) => r.staff_id))
      const range = `${fmtDay(ws)} – ${fmtDay(addDays(ws, 6))}`
      const to = a.only_non_repliers ? staff.filter((s) => !replied.has(s.id)) : staff
      must(await c.db.from('availability_requests').upsert({ week_start: ws }, { onConflict: 'week_start', ignoreDuplicates: true }))
      const sent = await queueMessages(c, to.map((s) => ({
        to_staff: s.id, kind: a.only_non_repliers ? 'nudge' : 'availability',
        body: a.only_non_repliers
          ? `Quick one ${first(s.name)} — which days can you work the week of ${fmtDay(ws)}? ${site}/a/${ws}/${s.link_token}`
          : `Hey ${first(s.name)} 👋 Twista Bro’s here. Which days can you work next week (${range})? Tap to answer, takes 10 sec: ${site}/a/${ws}/${s.link_token}`,
      })))
      return { week_start: ws, sent_count: sent.length, to: sent.map((m: any) => m.to_staff) }
    },
  },
  {
    name: 'send_message', scope: 'message',
    description: 'Send a free-text SMS to specific staff, or to all active staff. Use the dedicated tools for rosters, nudges, reports and availability.',
    parameters: { type: 'object', properties: {
      body: { type: 'string' },
      staff_ids: { type: 'array', items: { type: 'string' } },
      to_all: { type: 'boolean', description: 'Send to every active staff member.' },
      event_id: { type: 'string', description: 'Link the message to an event in the log.' },
    }, required: ['body'] },
    async run(a, c) {
      let ids: string[] = a.staff_ids ?? []
      if (a.to_all) ids = (must(await c.db.from('staff').select('id').eq('active', true)) as any[]).map((s) => s.id)
      if (!ids.length) fail('give staff_ids, or to_all: true')
      const known = new Set((must(await c.db.from('staff').select('id').in('id', ids)) as any[]).map((s) => s.id))
      const unknown = ids.filter((i) => !known.has(i))
      if (unknown.length) fail(`unknown staff ids: ${unknown.join(', ')}`)
      return { sent: await queueMessages(c, ids.map((id) => ({ to_staff: id, kind: 'other', body: a.body, event_id: a.event_id ?? null }))) }
    },
  },

  // ----- outbox: a bot with a WhatsApp / SMS channel delivers HQ's messages -----
  {
    name: 'get_outbox', scope: 'message',
    description: 'Messages HQ wants delivered to staff (rosters, reminders, nudges, availability requests, end-of-day prompts) that no one has sent yet, oldest first, each with the person\'s name and phone in +61 format. Calling this CLAIMS the rows for 10 minutes so two pollers don\'t both send; deliver each one on your channel (WhatsApp, SMS…) exactly as written, then report with mark_sent. Poll every minute. Messages older than max_age_hours are skipped (they expire).',
    parameters: { type: 'object', properties: {
      limit: { type: 'integer', minimum: 1, maximum: 200, description: 'Default 50.' },
      max_age_hours: { type: 'number', minimum: 1, maximum: 168, description: 'Default 24: anything queued longer ago is marked expired instead of handed out.' },
      peek: { type: 'boolean', description: 'true = look without claiming.' },
    } },
    async run(a, c) {
      const hours = a.max_age_hours ?? 24
      const cutoff = new Date(Date.now() - hours * 3600e3).toISOString()
      await c.db.from('messages').update({ status: 'expired', error: `not delivered within ${hours} h` }).eq('status', 'queued').lt('at', cutoff)
      const freeBefore = new Date(Date.now() - 10 * 60e3).toISOString()
      const rows = must(await c.db.from('messages')
        .select('id, at, to_staff, kind, body, event_id, channel, claimed_at, claimed_by, staff:staff(name, phone), event:events(title, date)')
        .eq('status', 'queued').gte('at', cutoff).not('to_staff', 'is', null)
        .or(`claimed_at.is.null,claimed_at.lt.${freeBefore},claimed_by.eq."${c.key.name.replace(/["\\]/g, '')}"`)
        .order('at').limit(a.limit ?? 50)) as any[]
      if (rows.length && !a.peek) must(await c.db.from('messages').update({ claimed_at: new Date().toISOString(), claimed_by: c.key.name }).in('id', rows.map((r) => r.id)))
      const e164 = (p: string | null) => { const d = (p ?? '').replace(/[^\d+]/g, ''); return /^\+/.test(d) ? d : d.startsWith('61') && d.length === 11 ? `+${d}` : d.startsWith('0') ? `+61${d.slice(1)}` : d ? `+61${d}` : null }
      return {
        count: rows.length,
        messages: rows.map((r) => ({ id: r.id, queued_at: r.at, kind: r.kind, to_staff: r.to_staff, to_name: r.staff?.name ?? null, to_phone: e164(r.staff?.phone ?? null), body: r.body, event: r.event ? `${r.event.title} · ${r.event.date}` : null })),
        how_to_finish: 'Send each body to to_phone, then call mark_sent with [{id, status: "sent"}] or [{id, status: "failed", error}].',
      }
    },
  },
  {
    name: 'mark_sent', scope: 'message',
    description: 'Report what happened to messages taken from get_outbox: sent, failed (with the error), or queued again to retry later.',
    parameters: { type: 'object', properties: {
      results: { type: 'array', items: { type: 'object', properties: {
        id: { type: 'string' }, status: { type: 'string', enum: ['sent', 'failed', 'queued'] }, error: { type: 'string' }, channel: { type: 'string', description: 'whatsapp, sms…' },
      }, required: ['id', 'status'] } },
    }, required: ['results'] },
    async run(a, c) {
      const results: Args[] = a.results ?? []
      if (!results.length) fail('results is empty')
      if (results.length > 500) fail('at most 500 per call')
      let n = 0
      for (const r of results) {
        const patch: Args = { status: r.status, claimed_at: null, claimed_by: null }
        if (r.status === 'sent') { patch.sent_at = new Date().toISOString(); patch.error = null; patch.sent_by = `agent:${c.key.name}` }
        if (r.status === 'failed') patch.error = String(r.error ?? 'failed').slice(0, 500)
        if (r.channel) patch.channel = String(r.channel).slice(0, 20)
        const upd = must(await c.db.from('messages').update(patch).eq('id', r.id).select('id')) as any[]
        n += upd.length
      }
      return { updated: n }
    },
  },

  // ----- staff chat ("Message Twista Bro’s" in the staff app) -----
  {
    name: 'get_staff_inbox', scope: 'message',
    description: 'Messages staff have sent from the staff app ("Message Twista Bro’s") that nobody has answered yet, grouped by person, oldest first. Each person comes with their recent chat, their shifts today and in the next 7 days, and their phone. Answer each one with reply_to_staff, or mark_staff_messages_handled if no reply is needed.',
    parameters: { type: 'object', properties: {
      include_handled_since: { type: 'string', description: 'Optional ISO time: also list people who wrote since then even if already answered.' },
    } },
    async run(a, c) {
      let q = c.db.from('staff_chat').select('staff_id, at').eq('sender', 'staff')
      q = a.include_handled_since ? q.gte('at', a.include_handled_since) : q.is('handled_at', null)
      const open = must(await q.order('at')) as any[]
      const ids = [...new Set(open.map((m) => m.staff_id))]
      if (!ids.length) return { waiting: 0, people: [] }
      const today = melToday()
      const [staff, chat, crew] = await Promise.all([
        c.db.from('staff').select('id, name, phone, roles, active, trial').in('id', ids),
        c.db.from('staff_chat').select('id, staff_id, at, sender, sender_name, body, handled_at').in('staff_id', ids).order('at', { ascending: false }).limit(ids.length * 15),
        c.db.from('event_crew').select('staff_id, status, event:events!inner(id, title, date, start_time, end_time, leave_time, venue, suburb, cancelled)').in('staff_id', ids).gte('event.date', today).lte('event.date', addDays(today, 7)),
      ])
      const people = ids.map((id) => {
        const s = (must(staff) as any[]).find((x) => x.id === id)
        const thread = (must(chat) as any[]).filter((m) => m.staff_id === id).slice(0, 15).reverse()
        return {
          staff_id: id, name: s?.name, phone: s?.phone, roles: s?.roles, trial: s?.trial,
          waiting: thread.filter((m) => m.sender === 'staff' && !m.handled_at).map((m) => ({ id: m.id, at: m.at, body: m.body })),
          recent_chat: thread.map((m) => ({ at: m.at, from: m.sender === 'staff' ? s?.name ?? 'staff' : m.sender_name ?? m.sender, body: m.body })),
          shifts: (must(crew) as any[]).filter((x) => x.staff_id === id && !x.event.cancelled).map((x) => ({
            event_id: x.event.id, title: x.event.title, date: x.event.date, start: hhmm(x.event.start_time), end: hhmm(x.event.end_time),
            leave_time: hhmm(x.event.leave_time), venue: x.event.venue, suburb: x.event.suburb, status: x.status,
          })).sort((x, y) => (x.date + x.start).localeCompare(y.date + y.start)),
        }
      })
      return { today, waiting: people.reduce((n, p) => n + p.waiting.length, 0), people }
    },
  },
  {
    name: 'get_staff_chat', scope: 'read',
    description: "One staff member's whole chat with Twista Bro’s from the staff app, oldest first (last 100 messages).",
    parameters: { type: 'object', properties: { staff_id: { type: 'string' } }, required: ['staff_id'] },
    async run(a, c) {
      const rows = must(await c.db.from('staff_chat').select('id, at, sender, sender_name, body, handled_at, seen_at').eq('staff_id', a.staff_id).order('at', { ascending: false }).limit(100)) as any[]
      return { staff_id: a.staff_id, messages: rows.reverse() }
    },
  },
  {
    name: 'reply_to_staff', scope: 'message',
    description: 'Reply to a staff member in their staff-app chat. It shows up in the app straight away (no SMS). Marks everything they sent up to now as handled. Keep it short and friendly; sign off as Twista Bro’s, not as an AI.',
    parameters: { type: 'object', properties: {
      staff_id: { type: 'string' },
      body: { type: 'string', description: 'The reply, up to 2000 characters.' },
      keep_open: { type: 'boolean', description: 'Leave their messages waiting so an admin follows up (pay, complaints, injuries, anything you cannot sort out).' },
    }, required: ['staff_id', 'body'] },
    async run(a, c) {
      const body = String(a.body ?? '').trim()
      if (!body) fail('body is empty')
      const s = must(await c.db.from('staff').select('id, name').eq('id', a.staff_id).maybeSingle()) as any
      if (!s) fail(`no staff member with id ${a.staff_id}`)
      const row = must(await c.db.from('staff_chat').insert({ staff_id: s.id, sender: 'agent', sender_name: 'Twista Bro’s', body: body.slice(0, 2000) }).select('id, at').single()) as any
      if (a.keep_open) return { sent: { id: row.id, at: row.at, to: s.name }, marked_handled: 0, left_open_for_admins: true }
      const handled = must(await c.db.from('staff_chat').update({ handled_at: new Date().toISOString() }).eq('staff_id', s.id).eq('sender', 'staff').is('handled_at', null).lte('at', row.at).select('id')) as any[]
      return { sent: { id: row.id, at: row.at, to: s.name }, marked_handled: handled.length }
    },
  },
  {
    name: 'mark_staff_messages_handled', scope: 'message',
    description: "Mark a staff member's waiting messages as handled without replying (e.g. a thank-you, or you dealt with it another way).",
    parameters: { type: 'object', properties: { staff_id: { type: 'string' } }, required: ['staff_id'] },
    async run(a, c) {
      const rows = must(await c.db.from('staff_chat').update({ handled_at: new Date().toISOString() }).eq('staff_id', a.staff_id).eq('sender', 'staff').is('handled_at', null).select('id')) as any[]
      return { marked_handled: rows.length }
    },
  },

  // ----- sales leads -----
  {
    name: 'find_leads', scope: 'read',
    description: 'Search sales leads. kind "people" (default) returns people with their company; kind "companies" returns companies with how many people each has. search matches name and email (people) or name and domain (companies).',
    parameters: { type: 'object', properties: {
      kind: { type: 'string', enum: ['people', 'companies'] },
      search: { type: 'string', description: 'Part of a name, email or domain.' },
      stage: { type: 'string', enum: LEAD_STAGES },
      company_id: { type: 'string', description: 'kind people only: just the people at this company.' },
      limit: { type: 'integer', minimum: 1, maximum: 1000, description: 'Default 100.' },
    } },
    async run(a, { db }) {
      const s = (a.search ?? '').replace(/[,()%*]/g, ' ').trim()
      if (a.kind === 'companies') {
        let q = db.from('companies').select('*, people(count)').order('name')
        if (s) q = q.or(`name_key.ilike.*${s.toLowerCase()}*,domain.ilike.*${s.toLowerCase()}*`)
        if (a.stage) q = q.eq('stage', a.stage)
        const rows = must(await q.limit(a.limit ?? 100)) as any[]
        return { count: rows.length, companies: rows.map(({ people, name_key: _, ...c }) => ({ ...c, people: people?.[0]?.count ?? 0 })) }
      }
      let q = db.from('people').select('*, company:companies(id, name, domain)').order('first_name')
      if (s) q = q.or(`name_key.ilike.*${s.toLowerCase()}*,email.ilike.*${s.toLowerCase()}*`)
      if (a.stage) q = q.eq('stage', a.stage)
      if (a.company_id) q = q.eq('company_id', a.company_id)
      const rows = must(await q.limit(a.limit ?? 100)) as any[]
      return { count: rows.length, people: rows.map(({ name_key: _, ...p }) => p) }
    },
  },
  {
    name: 'upsert_leads', scope: 'write',
    description: 'Add or update sales leads in bulk (up to 500 companies and 500 people per call). Safe to re-run with the same list: people match on email (or on name + company when there is no email), companies match on website domain (or on name). Matched rows only get the fields you pass; blanks never overwrite. A person\'s company can be given as company_id, company_domain or company_name; a company that doesn\'t exist yet is created from company_name. Returns what was created, updated and skipped (with the reason).',
    parameters: { type: 'object', properties: {
      companies: { type: 'array', items: { type: 'object' }, description: 'Each: {name (required), domain, website, type (School, Council, Corporate…), suburb, phone, notes, stage}.' },
      people: { type: 'array', items: { type: 'object' }, description: 'Each: {first_name, last_name (or name), email, phone, role, notes, stage, do_not_email, company_id | company_domain | company_name}. Needs a name or an email.' },
      source: { type: 'string', enum: ['agent', 'csv'], description: 'Default agent. Use csv when the rows came from a spreadsheet.' },
      source_detail: { type: 'string', description: 'Where the list came from, e.g. "Inner-north primary schools". Stored on new rows.' },
    } },
    async run(a, c) {
      const companies: Args[] = a.companies ?? [], people: Args[] = a.people ?? []
      if (!companies.length && !people.length) fail('pass companies, people or both')
      if (companies.length > 500 || people.length > 500) fail('at most 500 companies and 500 people per call')
      const origin = { source: a.source ?? 'agent', source_detail: a.source_detail ?? (a.source === 'csv' ? null : `agent:${c.key.name}`) }
      return await upsertLeads(c.db, companies, people, origin)
    },
  },

  // ----- inbox (copy of the business mailbox) -----
  {
    name: 'get_inbox', scope: 'read',
    description: 'Conversations from the business inbox (hello@ copied to Gmail), newest first, with the parsed enquiry, the matched person / company and any linked event. filter "needs_you" = a customer wrote and nobody has replied for 2+ hours; "new" = latest message is from the customer; "replied" = latest is ours. Threads sync in every 2 minutes; HQ never sends email itself.',
    parameters: { type: 'object', properties: {
      filter: { type: 'string', enum: ['needs_you', 'new', 'replied', 'quoted', 'booked', 'done', 'all'], description: 'Default needs_you.' },
      search: { type: 'string', description: 'Part of a subject, name, email, school or suburb.' },
      since: { ...DATE, description: 'Only threads with activity on/after this date.' },
      limit: { type: 'integer', minimum: 1, maximum: 200, description: 'Default 50.' },
    } },
    async run(a, { db }) {
      const f = a.filter ?? 'needs_you'
      let q = db.from('mail_threads').select('*, person:people(id, first_name, last_name, phone), company:companies(id, name, type, suburb), event:events(id, title, date, start_time, suburb)').order('last_at', { ascending: false })
      if (f === 'needs_you') q = q.eq('stage', 'new').eq('last_direction', 'in').lt('last_inbound_at', new Date(Date.now() - 2 * 3600e3).toISOString())
      else if (f !== 'all') q = q.eq('stage', f)
      else q = q.neq('stage', 'ignore')
      if (a.since) q = q.gte('last_at', `${a.since}T00:00:00+10:00`)
      const s = (a.search ?? '').replace(/[,()%*]/g, ' ').trim().toLowerCase()
      if (s) q = q.or(`subject.ilike.*${s}*,contact_name.ilike.*${s}*,contact_email.ilike.*${s}*,snippet.ilike.*${s}*`)
      const rows = must(await q.limit(a.limit ?? 50)) as any[]
      return { count: rows.length, filter: f, threads: rows.map(({ labels: _l, ...t }) => t) }
    },
  },
  {
    name: 'get_thread', scope: 'read',
    description: 'One inbox conversation in full: the thread (enquiry, stage, notes, links) and every message with its text, oldest first.',
    parameters: { type: 'object', properties: { thread_id: { type: 'string' } }, required: ['thread_id'] },
    async run(a, { db }) {
      const t = must(await db.from('mail_threads').select('*, person:people(id, first_name, last_name, phone, email), company:companies(id, name, type, suburb, phone), event:events(id, title, date, start_time, end_time, suburb)').eq('id', a.thread_id).maybeSingle()) ?? fail('no such thread')
      const messages = must(await db.from('mail_messages').select('id, at, direction, from_email, from_name, to_emails, cc_emails, subject, body, has_attachments').eq('thread_id', a.thread_id).order('at'))
      return { thread: t, messages }
    },
  },
  {
    name: 'update_thread', scope: 'write',
    description: 'Update an inbox conversation: set its stage (quoted / booked / done / ignore…), add notes, link it to an event (event_id, e.g. one you just created with create_event), correct the parsed enquiry, or mark it read. Only the fields you pass change.',
    parameters: { type: 'object', properties: {
      thread_id: { type: 'string' },
      stage: { type: 'string', enum: ['new', 'replied', 'quoted', 'booked', 'done', 'ignore'] },
      notes: { type: 'string', description: 'Replaces the notes.' },
      event_id: { type: 'string', description: 'Link to this event; pass "" to unlink.' },
      enquiry: { type: 'object', description: 'Merged into the parsed enquiry: {name, phone, email, date (YYYY-MM-DD), suburb, crowd, org, details}.' },
      unread: { type: 'boolean' },
    }, required: ['thread_id'] },
    async run(a, c) {
      const cur = must(await c.db.from('mail_threads').select('id, enquiry').eq('id', a.thread_id).maybeSingle()) ?? fail('no such thread')
      const patch: Args = {}
      if (a.stage) { patch.stage = a.stage; patch.stage_set_by = `agent:${c.key.name}` }
      if (a.notes !== undefined) patch.notes = String(a.notes)
      if (a.event_id !== undefined) {
        if (a.event_id) await getEvent(c.db, a.event_id)
        patch.event_id = a.event_id || null
      }
      if (a.enquiry && typeof a.enquiry === 'object') patch.enquiry = { ...(cur.enquiry ?? {}), ...a.enquiry, manual: true }
      if (a.unread !== undefined) patch.unread = !!a.unread
      if (!Object.keys(patch).length) fail('nothing to change')
      return { thread: must(await c.db.from('mail_threads').update(patch).eq('id', a.thread_id).select('*').single()) }
    },
  },

  // ----- any table, any column -----
  {
    name: 'query_records', scope: 'read',
    description: `Read rows from any HQ table, with any columns and filters. Use it for anything the specific tools don't cover.\n${TABLE_DOC}`,
    parameters: { type: 'object', properties: {
      table: { type: 'string', enum: TABLES },
      filters: { type: 'object', description: 'Column → value for equality, or column → {"op": "eq|neq|gt|gte|lt|lte|like|ilike|in|is", "value": ...}. e.g. {"active": true, "name": {"op": "ilike", "value": "%sam%"}}' },
      select: { type: 'string', description: 'Columns, comma separated (PostgREST syntax, embeds allowed). Default *.' },
      order_by: { type: 'string' }, ascending: { type: 'boolean' },
      limit: { type: 'integer', minimum: 1, maximum: 5000, description: 'Default 200.' },
    }, required: ['table'] },
    async run(a, { db }) {
      noSecretCols('select', [a.select ?? '', a.order_by ?? ''])
      noSecretCols('filters', Object.keys(a.filters ?? {}))
      let q = applyFilters(db.from(a.table).select(a.select ?? '*'), a.filters)
      if (a.order_by) q = q.order(a.order_by, { ascending: a.ascending ?? true })
      const rows = must(await q.limit(a.limit ?? 200)) as unknown[]
      return { table: a.table, count: rows.length, rows }
    },
  },
  {
    name: 'create_records', scope: 'write',
    description: `Add rows to any HQ table: new staff, trailers, cars, equipment, events, crew, availability, settings and so on. Pass on_conflict (the key columns) to upsert, i.e. update the row if it already exists. Ids are generated when left out.\n${TABLE_DOC}`,
    parameters: { type: 'object', properties: {
      table: { type: 'string', enum: TABLES },
      values: { type: ['object', 'array'], items: { type: 'object' }, description: 'One row as an object, or several as an array of objects.' },
      on_conflict: { type: 'string', description: 'Comma-separated key columns to upsert on, e.g. "id" or "week_start,staff_id".' },
    }, required: ['table', 'values'] },
    async run(a, c) {
      let rows: Args[] = Array.isArray(a.values) ? a.values : [a.values]
      for (const r of rows) noSecretCols('values', Object.keys(r ?? {}))
      noSecretCols('on_conflict', [a.on_conflict ?? ''])
      guardSettingsWrite(a.table, rows, null)
      if (a.table === 'messages') rows = rows.map((r) => ({ status: 'queued', ...r, sent_by: `agent:${c.key.name}` }))
      const q = a.on_conflict ? c.db.from(a.table).upsert(rows, { onConflict: a.on_conflict }) : c.db.from(a.table).insert(rows)
      const out = must(await q.select('*'))
      return { table: a.table, created: out.length, rows: out }
    },
  },
  {
    name: 'update_records', scope: 'write',
    description: `Change any columns on rows of any HQ table. match picks the rows (same format as query_records filters) and must not be empty, e.g. {"id": "sp"}; values holds the new column values.\n${TABLE_DOC}`,
    parameters: { type: 'object', properties: {
      table: { type: 'string', enum: TABLES },
      match: { type: 'object', description: 'Which rows: column → value, or column → {"op", "value"}.' },
      values: { type: 'object', description: 'Column → new value.' },
    }, required: ['table', 'match', 'values'] },
    async run(a, { db }) {
      if (!Object.keys(a.match).length) fail('match is empty: name the rows to change, e.g. {"id": "..."}')
      noSecretCols('match', Object.keys(a.match))
      noSecretCols('values', Object.keys(a.values))
      guardSettingsWrite(a.table, a.table === 'settings' && 'key' in a.values ? [a.values] : null, a.match)
      const out = must(await applyFilters(db.from(a.table).update(a.values), a.match).select('*')) as unknown[]
      return { table: a.table, updated: out.length, rows: out }
    },
  },
  {
    name: 'delete_records', scope: 'write',
    description: `Delete rows from any HQ table. match picks the rows (same format as query_records filters) and must not be empty. Deleting an event or staff member also removes their crew rows and availability.\n${TABLE_DOC}`,
    parameters: { type: 'object', properties: {
      table: { type: 'string', enum: TABLES },
      match: { type: 'object', description: 'Which rows: column → value, or column → {"op", "value"}.' },
    }, required: ['table', 'match'] },
    async run(a, { db }) {
      if (!Object.keys(a.match).length) fail('match is empty: name the rows to delete, e.g. {"id": "..."}')
      noSecretCols('match', Object.keys(a.match))
      guardSettingsWrite(a.table, null, a.match)
      const out = must(await applyFilters(db.from(a.table).delete(), a.match).select('*')) as unknown[]
      return { table: a.table, deleted: out.length, rows: out }
    },
  },
]

/* ---------- argument checking (enough JSON Schema for the schemas above) ---------- */
function check(schema: Schema, a: unknown): Args {
  if (a == null) a = {}
  if (typeof a === 'string') { try { a = JSON.parse(a || '{}') } catch { fail('arguments is not valid JSON') } }
  if (typeof a !== 'object' || Array.isArray(a)) fail('arguments must be an object')
  const args = a as Args
  for (const r of schema.required ?? []) if (args[r] == null || args[r] === '') fail(`missing required argument: ${r}`)
  for (const [k, v] of Object.entries(args)) {
    const p = schema.properties[k]
    if (!p) fail(`unknown argument: ${k}`)
    if (v === null) { if (!([] as string[]).concat(p.type).includes('null')) delete args[k]; continue }
    const types = ([] as string[]).concat(p.type).filter((t) => t !== 'null')
    const ok = types.some((t) =>
      t === 'integer' ? Number.isInteger(v) : t === 'array' ? Array.isArray(v) && v.every((x) => typeof x === p.items.type) : t === 'object' ? typeof v === 'object' && !Array.isArray(v) : typeof v === t)
    if (!ok) fail(`${k} must be ${types.join(' or ')}`)
    if (p.enum && !p.enum.includes(v)) fail(`${k} must be one of ${p.enum.join(', ')}`)
    if (p.pattern && !new RegExp(p.pattern).test(v as string)) fail(`${k} must look like ${p.pattern === DATE.pattern ? 'YYYY-MM-DD' : p.pattern === TIME.pattern ? 'HH:MM' : p.pattern}`)
    if (p.minimum != null && (v as number) < p.minimum) fail(`${k} must be ≥ ${p.minimum}`)
    if (p.maximum != null && (v as number) > p.maximum) fail(`${k} must be ≤ ${p.maximum}`)
    if (p.maxLength != null && (v as string).length > p.maxLength) fail(`${k} is too long (max ${p.maxLength})`)
  }
  return args
}

/* ---------- auth, dispatch, audit ---------- */
async function sha256(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
}

async function authenticate(req: Request, db: SupabaseClient): Promise<Key | null> {
  const h = req.headers.get('authorization') ?? ''
  // Header first; `?key=` is for connector UIs (e.g. Grok's custom MCP connector) that only take a URL.
  const raw = (h.toLowerCase().startsWith('bearer ') ? h.slice(7) : req.headers.get('x-api-key') ?? new URL(req.url).searchParams.get('key') ?? '').trim()
  if (!raw.startsWith('hq_')) return null
  const { data } = await db.from('agent_keys').select('id, name, scopes').eq('key_hash', await sha256(raw)).eq('active', true).maybeSingle()
  if (!data) return null
  void db.from('agent_keys').update({ last_used_at: new Date().toISOString() }).eq('id', data.id).then(() => {})
  return data as Key
}

const visible = (k: Key) => tools.filter((t) => k.scopes.includes(t.scope))

async function callTool(c: Ctx, name: string, rawArgs: unknown): Promise<{ ok: true; result: unknown } | { ok: false; error: string; status: number }> {
  const tool = tools.find((t) => t.name === name)
  let out: { ok: true; result: unknown } | { ok: false; error: string; status: number }
  let args: Args = {}
  if (!tool) out = { ok: false, error: `unknown tool: ${name}`, status: 404 }
  else if (!c.key.scopes.includes(tool.scope)) out = { ok: false, error: `this key lacks the "${tool.scope}" scope needed for ${name}`, status: 403 }
  else {
    try {
      args = check(tool.parameters, rawArgs)
      out = { ok: true, result: scrub(await tool.run(args, c)) }
    } catch (e) {
      out = e instanceof ToolError ? { ok: false, error: e.message, status: 400 } : { ok: false, error: 'internal error', status: 500 }
      if (!(e instanceof ToolError)) console.error(name, e)
    }
  }
  await c.db.from('agent_audit').insert({ key_id: c.key.id, key_name: c.key.name, tool: String(name).slice(0, 100), args, ok: out.ok, error: out.ok ? null : out.error })
  return out
}

const json = (body: unknown, status = 200, extra: HeadersInit = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS, ...extra } })
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-api-key, content-type, mcp-protocol-version, mcp-session-id', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' }

/* ---------- MCP (JSON-RPC 2.0 over streamable HTTP, stateless) ---------- */
const MCP_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05']
async function mcp(c: Ctx, msg: any): Promise<unknown | null> {
  const id = msg?.id ?? null
  const ok = (result: unknown) => ({ jsonrpc: '2.0', id, result })
  const err = (code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } })
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return err(-32600, 'invalid request')
  if (msg.id === undefined) return null // notification
  switch (msg.method) {
    case 'initialize': {
      const v = msg.params?.protocolVersion
      return ok({
        protocolVersion: MCP_VERSIONS.includes(v) ? v : MCP_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER,
        instructions: 'Twista Bro’s HQ: rostering for a hot-chip food-truck business in Melbourne. Dates are YYYY-MM-DD, times HH:MM, Melbourne local. Use the specific tools for everyday rostering; query_records / create_records / update_records / delete_records reach every table and column (staff, trailers, cars, equipment, events, crew, availability, messages, maintenance, settings). Messaging tools and new messages rows queue texts for real staff; nothing is delivered until a bot with a WhatsApp or SMS channel takes them with get_outbox every minute and reports back with mark_sent. Customer email lives in the Inbox (get_inbox / get_thread / update_thread): HQ only reads it, so reply through your own email channel, then set the thread’s stage and link the event. Staff message Twista Bro’s from the staff app: check get_staff_inbox and answer each person with reply_to_staff (it appears in their app). For anything you cannot sort out (pay, complaints, emergencies, injuries), tell them a manager will be in touch and reply with keep_open: true so the admins follow up.',
      })
    }
    case 'ping': return ok({})
    case 'tools/list':
      return ok({ tools: visible(c.key).map((t) => ({ name: t.name, description: t.description, inputSchema: t.parameters, annotations: { readOnlyHint: t.scope === 'read', destructiveHint: t.scope !== 'read', openWorldHint: t.scope === 'message' } })) })
    case 'tools/call': {
      const r = await callTool(c, msg.params?.name, msg.params?.arguments)
      if (!r.ok && (r.status === 404 || r.status === 403)) return err(-32602, r.error)
      return ok(r.ok
        ? { content: [{ type: 'text', text: JSON.stringify(r.result) }], structuredContent: r.result, isError: false }
        : { content: [{ type: 'text', text: r.error }], isError: true })
    }
    default: return err(-32601, `method not found: ${msg.method}`)
  }
}

/* ---------- HTTP ---------- */
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  const path = new URL(req.url).pathname.replace(/^.*?\/agent-api/, '').replace(/\/+$/, '') || '/'
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
  const key = await authenticate(req, db)
  if (!key) return json({ ok: false, error: 'missing or invalid API key (Authorization: Bearer hq_...)' }, 401, { 'WWW-Authenticate': 'Bearer' })
  const c: Ctx = { db, key }

  if (path === '/' && req.method === 'GET')
    return json({ server: SERVER, agent: key.name, scopes: key.scopes, today: melToday(), endpoints: { tools: 'GET /tools', call: 'POST /call', mcp: 'POST /mcp' } })

  if (path === '/tools' && req.method === 'GET')
    return json({ tools: visible(key).map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })) })

  if (path === '/call' && req.method === 'POST') {
    const body = await req.json().catch(() => null)
    if (!body?.name) return json({ ok: false, error: 'body must be { "name": "...", "arguments": {...} }' }, 400)
    const r = await callTool(c, body.name, body.arguments)
    return r.ok ? json({ ok: true, result: r.result }) : json({ ok: false, error: r.error }, r.status)
  }

  if (path === '/mcp') {
    if (req.method !== 'POST') return json({ error: 'this server does not open SSE streams; POST JSON-RPC instead' }, 405, { Allow: 'POST' })
    const body = await req.json().catch(() => undefined)
    if (body === undefined) return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }, 400)
    if (Array.isArray(body)) {
      const out = (await Promise.all(body.map((m) => mcp(c, m)))).filter((x) => x !== null)
      return out.length ? json(out) : new Response(null, { status: 202, headers: CORS })
    }
    const out = await mcp(c, body)
    return out === null ? new Response(null, { status: 202, headers: CORS }) : json(out)
  }

  return json({ ok: false, error: `no route ${req.method} ${path}` }, 404)
})
