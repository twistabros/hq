// Google Calendar → events table. Read-only on the calendar side.
// Runs the moment the calendar changes (Google push channel, renewed automatically), every 5 minutes from
// pg_cron as a backup, and on demand from the "Sync now" button. New and existing upcoming events get their
// run sheet filled in where empty: crowd, arrival, trailer, car, lights, leave time (see plan()).
//
// Secrets (Supabase → Edge Functions → Secrets):
//   GOOGLE_SA_EMAIL        service account email
//   GOOGLE_SA_PRIVATE_KEY  the "private_key" field of the service account JSON (keep the \n's)
//   GOOGLE_CALENDAR_ID     calendar to read, e.g. hello@twistabros.com.au or a shared calendar id
//   GOOGLE_MAPS_KEY        (optional) API key with the Routes API enabled, for km / drive time
//   SYNC_SECRET            shared secret the scheduler sends in x-sync-secret
import { createClient } from 'jsr:@supabase/supabase-js@2'

const TZ = 'Australia/Melbourne'
const env = (k: string) => Deno.env.get(k) ?? ''

/* ---------- Google auth (service account JWT → access token) ---------- */

function b64url(data: ArrayBuffer | string): string {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data)
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function googleToken(scope: string): Promise<string> {
  const email = env('GOOGLE_SA_EMAIL')
  const pem = env('GOOGLE_SA_PRIVATE_KEY').replace(/\\n/g, '\n')
  if (!email || !pem) throw new Error('Google service account not configured (GOOGLE_SA_EMAIL / GOOGLE_SA_PRIVATE_KEY)')
  const der = Uint8Array.from(atob(pem.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0))
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const now = Math.floor(Date.now() / 1000)
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claims = b64url(JSON.stringify({ iss: email, scope, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }))
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`))
  const assertion = `${header}.${claims}.${b64url(sig)}`
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  })
  const j = await r.json()
  if (!r.ok) throw new Error(`Google token: ${j.error_description ?? j.error ?? r.status}`)
  return j.access_token
}

/* ---------- caller checks ---------- */

/** True when the request carries a signed-in admin's session (the app's "Sync now" / "Recalculate" buttons).
 *  The public anon key alone is not enough: it ships in the web app, so anyone has it. */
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

/* ---------- helpers ---------- */

function localParts(iso: string): { date: string; time: string } {
  const d = new Date(iso)
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d).map((x) => [x.type, x.value]),
  )
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour === '24' ? '00' : p.hour}:${p.minute}` }
}

function guessType(title: string): string {
  const t = title.toLowerCase()
  if (/\b(ps|primary|college|school|fete|fair|kinder|uni)\b/.test(t)) return 'School'
  if (/\bwedding|engagement|birthday|private\b/.test(t)) return 'Private'
  if (/\bcorporate|staff day|family day|toyota|office\b/.test(t)) return 'Corporate'
  if (/\bmarket\b/.test(t)) return 'Market'
  if (/\bcouncil|carols|community\b/.test(t)) return 'Council'
  if (/\bfestival|fest\b/.test(t)) return 'Festival'
  if (/\bcarnevale|cultural|lunar|diwali|eid\b/.test(t)) return 'Cultural'
  return 'Market'
}

function splitLocation(loc: string): { venue: string; address: string; suburb: string } {
  const parts = loc.split(',').map((s) => s.trim()).filter(Boolean)
  if (parts.length === 0) return { venue: '', address: '', suburb: '' }
  const venue = /\d/.test(parts[0]) ? '' : parts[0]
  const address = venue ? parts.slice(1).join(', ') : loc
  // "… , Clyde North VIC 3978, Australia" → Clyde North
  const sub = [...parts].reverse().find((p) => /[A-Za-z]/.test(p) && !/australia/i.test(p) && !/^\d/.test(p)) ?? ''
  const suburb = sub.replace(/\b(VIC|NSW|QLD|SA|WA|TAS|NT|ACT)\b.*$/i, '').trim()
  return { venue: venue || suburb, address, suburb }
}

/** Twista's calendar conventions: ❌ = cancelled/postponed, brand emoji and "(Crown 4)" style trailer hints. */
function parseHints(title: string, trailers: { id: string; name: string }[]): { cancelled: boolean; trailerIds: string[]; vans: number } {
  const t = title.toLowerCase()
  const cancelled = title.includes('❌') || /\b(postponed|cancelled|canceled)\b/i.test(title)
  const found: string[] = []
  // short names people use in titles → fleet name
  const aliases: Record<string, string[]> = { 'Small Trailer': ['small trailer', 'small'], '2 Fryer': ['2 fryer', '2fryer', 'two fryer'], 'Werribee Big': ['werribee big', 'wbig'], 'Werribee Small': ['werribee small', 'wsmall'] }
  let rest = ' ' + t + ' '
  const candidates = trailers.flatMap((tr) => [tr.name.toLowerCase(), ...(aliases[tr.name] ?? [])].map((n) => ({ id: tr.id, n }))).sort((x, y) => y.n.length - x.n.length)
  for (const c of candidates) {
    const re = new RegExp(`(^|[^a-z0-9])(${c.n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?![a-z0-9])`, 'i')
    const m = re.exec(rest)
    if (m) {
      if (!found.includes(c.id)) found.push(c.id)
      rest = rest.slice(0, m.index + m[1].length) + ' '.repeat(m[2].length) + rest.slice(m.index + m[0].length)
    }
  }
  const brand = (emoji: string, name: string) => {
    if (title.includes(emoji) || t.includes(name.toLowerCase().split(' ')[0])) {
      const tr = trailers.find((x) => x.name.toLowerCase() === name.toLowerCase())
      if (tr && !found.includes(tr.id)) found.push(tr.id)
    }
  }
  brand('💕', 'Chubby Spuds')
  brand('👽', 'Alien Fries')
  brand('🥤', 'Juice Box')
  brand('🧃', 'Juice Box')
  const vans = Math.max(1, (title.match(/🥔/g) ?? []).length, found.length)
  return { cancelled, trailerIds: found, vans }
}

function stripHtml(s: string): string {
  return s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6])>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim()
}

async function driveFromWarehouse(origin: string, dest: string): Promise<{ km: number; mins: number } | null> {
  const key = env('GOOGLE_MAPS_KEY')
  if (!key || !origin || !dest) return null
  return routeMatrix(key, origin, dest)
}

let lastRouteError: string | null = null

/** Google Routes API (the replacement for Distance Matrix). */
async function routeMatrix(key: string, origin: string, dest: string): Promise<{ km: number; mins: number } | null> {
  const r = await fetch('https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'originIndex,destinationIndex,duration,distanceMeters,status,condition' },
    body: JSON.stringify({
      origins: [{ waypoint: { address: origin } }],
      destinations: [{ waypoint: { address: dest } }],
      travelMode: 'DRIVE',
      routingPreference: 'TRAFFIC_UNAWARE',
      regionCode: 'AU',
    }),
  })
  const j = await r.json().catch(() => null)
  const el = Array.isArray(j) ? j[0] : null
  if (!r.ok || !el || el.condition !== 'ROUTE_EXISTS') {
    lastRouteError = `routes api ${r.status}: ${JSON.stringify(j).slice(0, 300)}`
    console.error(lastRouteError)
    return null
  }
  return { km: Math.round((el.distanceMeters ?? 0) / 1000), mins: Math.round(parseFloat(String(el.duration ?? '0s').replace('s', '')) / 60) }
}

/* ---------- auto-plan: fill the run sheet from the calendar text, then from free fleet ---------- */

const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0) }
const fromMin = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`

/** A field line from the description, e.g. "Expected Attendees: 2,000". */
function field(desc: string, re: RegExp): string | null {
  for (const line of desc.split('\n')) {
    const m = /^\s*([^:]{2,40}):\s*(.+)$/.exec(line)
    if (m && re.test(m[1])) return m[2].trim()
  }
  return null
}

/** "3,500 - 5,000" → 5000; "380 students plus" → 380; "to be confirmed" → null. */
function parseCrowd(desc: string): number | null {
  const v = field(desc, /expected attendees|attendance|crowd/i)
  const nums = (v ?? '').replace(/(\d),(\d{3})/g, '$1$2').match(/\d+(?:\.\d+)?\s*k?/gi) ?? []
  const n = nums.map((x) => (/k/i.test(x) ? parseFloat(x) * 1000 : parseFloat(x))).filter((x) => x >= 20 && x <= 500000)
  return n.length ? Math.round(Math.max(...n)) : null
}

/** First clock time in a string: "4.30pm", "5:00 PM", "16:30". */
function parseTime(v: string): string | null {
  const m = /(\d{1,2})(?:[.:](\d{2}))?\s*(am|pm)\b/i.exec(v) ?? /\b(\d{1,2})[:.](\d{2})\b/.exec(v)
  if (!m) return null
  let h = Number(m[1]) % 12
  if (!m[3]) h = Number(m[1])
  else if (m[3].toLowerCase() === 'pm') h += 12
  if (h > 23) return null
  return fromMin(h * 60 + Number(m[2] ?? 0))
}

/** Vendor arrival from lines like "Arrive and Sign In: 4.30pm" or "Vendor arrival / gate opens: 3pm". */
function parseArrival(desc: string, start: string): string | null {
  const v = field(desc, /arriv|sign in|bump.?in|set.?up|vendor/i)
  const t = v ? parseTime(v) : null
  if (!t) return null
  const gap = toMin(start) - toMin(t)
  return gap > 0 && gap <= 240 ? t : null
}

/** Trailer named in the description: only "SOT:", "Trailer:" or "Van:" lines, so ordinary words don't match. */
function descTrailer(desc: string, trailers: { id: string; name: string }[]): string | null {
  const v = field(desc, /^(sot|trailer|van|truck)$/i)
  if (!v) return null
  return parseHints(v, trailers).trailerIds[0] ?? null
}

/** Rough Melbourne sunset (minutes after midnight, local clock) by month. */
const SUNSET = [20 * 60 + 45, 20 * 60 + 20, 19 * 60 + 45, 17 * 60 + 55, 17 * 60 + 20, 17 * 60 + 8, 17 * 60 + 18, 17 * 60 + 45, 18 * 60 + 10, 19 * 60 + 40, 20 * 60 + 10, 20 * 60 + 38]
const needsLights = (date: string, end: string) => toMin(end) >= SUNSET[Number(date.slice(5, 7)) - 1] - 30

/** Small trailers can go behind any towing car; the rest need a large tow. */
const towNeed = (name: string): 'small' | 'large' => (/small/i.test(name) ? 'small' : 'large')

/* ---------- push channel ---------- */

/** Make sure a Google push channel points at this function. Returns a short status for the sync log. */
async function ensureWatch(db: any, token: string, calendarId: string, secret: string, force: boolean): Promise<string> {
  if (!secret) return 'off: SYNC_SECRET not set'
  const { data } = await db.from('settings').select('value').eq('key', 'gcal_watch').maybeSingle()
  const cur = data?.value as { id?: string; resourceId?: string; expiration?: number } | undefined
  const left = cur?.expiration ? cur.expiration - Date.now() : 0
  if (!force && cur?.id && left > 86400e3) return `on until ${new Date(cur.expiration!).toISOString()}`
  const h = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
  const r = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/watch`, {
    method: 'POST', headers: h,
    body: JSON.stringify({ id: crypto.randomUUID(), type: 'web_hook', address: `${env('SUPABASE_URL')}/functions/v1/sync-calendar`, token: secret, params: { ttl: String(7 * 86400) } }),
  })
  const j = await r.json().catch(() => null)
  if (!r.ok) {
    await db.from('settings').upsert({ key: 'gcal_watch', value: { ...(cur ?? {}), error: j?.error?.message ?? `HTTP ${r.status}`, tried_at: new Date().toISOString() } })
    return `error: ${j?.error?.message ?? r.status}`
  }
  // close the old channel so Google doesn't send everything twice
  if (cur?.id && cur.resourceId) await fetch('https://www.googleapis.com/calendar/v3/channels/stop', { method: 'POST', headers: h, body: JSON.stringify({ id: cur.id, resourceId: cur.resourceId }) }).catch(() => null)
  const value = { id: j.id, resourceId: j.resourceId, expiration: Number(j.expiration), created_at: new Date().toISOString() }
  await db.from('settings').upsert({ key: 'gcal_watch', value })
  return `on until ${new Date(value.expiration).toISOString()}`
}

/* ---------- main ---------- */

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-sync-secret', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Content-Type': 'application/json' }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  // The scheduler sends the shared secret; people need an admin session (the public anon key alone is not enough).
  const secret = env('SYNC_SECRET')
  const sent = (h: string) => secret.length >= 16 && safeEqual(req.headers.get(h) ?? '', secret)
  // Google Calendar push: every change to the calendar POSTs here with the token we set on the channel
  const push = !!req.headers.get('x-goog-channel-id')
  if (push && req.headers.get('x-goog-resource-state') === 'sync') return new Response('ok') // channel created, nothing changed
  const ok = sent('x-sync-secret') || (push && sent('x-goog-channel-token')) || (await isAdminCaller(req))
  if (!ok) return new Response('unauthorized', { status: 401, headers: cors })
  // ?dry=1 → work out the auto-plan and report it, writing nothing
  const dry = new URL(req.url).searchParams.get('dry') === '1'
  const trigger = push ? 'push' : req.headers.get('x-sync-secret') ? 'schedule' : 'manual'

  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))
  const started = new Date().toISOString()
  const state = { last_at: started, status: 'running', trigger, added: 0, updated: 0, cancelled: 0, planned: 0, error: null as string | null, watch: null as string | null, preview: [] as unknown[] }

  try {
    const { data: wh0 } = await db.from('settings').select('value').eq('key', 'warehouse').maybeSingle()
    const warehouseAddr: string = wh0?.value?.address || ''
    // drive times for events missing them (manual ones too); independent of the calendar
    if (warehouseAddr && env('GOOGLE_MAPS_KEY') && !dry) {
      const { data: missing } = await db.from('events').select('id, address').eq('km', 0).neq('address', '').eq('cancelled', false).limit(20)
      for (const m of missing ?? []) {
        const d = await driveFromWarehouse(warehouseAddr, m.address)
        if (d) await db.from('events').update(d).eq('id', m.id)
      }
    }

    const calendarId = env('GOOGLE_CALENDAR_ID')
    if (!calendarId) throw new Error('GOOGLE_CALENDAR_ID not set')
    const token = await googleToken('https://www.googleapis.com/auth/calendar.readonly')

    // Keep a push channel open so calendar changes arrive in seconds. Google channels expire (we ask for 7 days),
    // so any scheduled run renews it when it has under a day left. The 5-minute schedule stays as the backup.
    if (trigger !== 'push' && !dry) state.watch = await ensureWatch(db, token, calendarId, secret, new URL(req.url).searchParams.get('rewatch') === '1')

    // ?debug=probe → try to subscribe to the configured calendar and read it, returning Google's exact answers
    if (new URL(req.url).searchParams.get('debug') === 'probe') {
      const h = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
      const sub = await fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList', { method: 'POST', headers: h, body: JSON.stringify({ id: calendarId }) })
      const subJ = await sub.json().catch(() => null)
      const get = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}`, { headers: h })
      const getJ = await get.json().catch(() => null)
      const ev = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?maxResults=3&singleEvents=true&timeMin=${new Date().toISOString()}`, { headers: h })
      const evJ = await ev.json().catch(() => null)
      return new Response(JSON.stringify({ calendar_id: calendarId, subscribe: { status: sub.status, body: subJ }, get: { status: get.status, body: getJ }, events: { status: ev.status, count: evJ?.items?.length, error: evJ?.error?.message } }, null, 1), { headers: cors })
    }
    // ?debug=calendars → which calendars the service account can see (sharing check)
    if (new URL(req.url).searchParams.get('debug') === 'calendars') {
      const r = await fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList', { headers: { Authorization: `Bearer ${token}` } })
      const j = await r.json()
      const list = (j.items ?? []).map((c: any) => ({ id: c.id, summary: c.summary, accessRole: c.accessRole }))
      return new Response(JSON.stringify({ service_account: env('GOOGLE_SA_EMAIL'), calendar_id_configured: calendarId, visible_calendars: list }, null, 1), { headers: { 'Content-Type': 'application/json' } })
    }

    const timeMin = new Date(Date.now() - 14 * 86400e3).toISOString()
    const timeMax = new Date(Date.now() + 120 * 86400e3).toISOString()
    const items: any[] = []
    let pageToken = ''
    do {
      const u = new URL(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`)
      u.searchParams.set('timeMin', timeMin)
      u.searchParams.set('timeMax', timeMax)
      u.searchParams.set('singleEvents', 'true')
      u.searchParams.set('showDeleted', 'true')
      u.searchParams.set('maxResults', '250')
      if (pageToken) u.searchParams.set('pageToken', pageToken)
      const r = await fetch(u, { headers: { Authorization: `Bearer ${token}` } })
      const j = await r.json()
      if (!r.ok) throw new Error(`Calendar: ${j.error?.message ?? r.status}`)
      items.push(...(j.items ?? []))
      pageToken = j.nextPageToken ?? ''
    } while (pageToken)

    const { data: trailerRows } = await db.from('trailers').select('id, name, other_brand, status, sort').order('sort')
    const trailers = (trailerRows ?? []) as { id: string; name: string; other_brand: boolean; status: string }[]
    const { data: carRows } = await db.from('cars').select('id, name, tows').order('sort')
    const cars = (carRows ?? []) as { id: string; name: string; tows: 'large' | 'small' | 'none' }[]
    const { data: lightRows } = await db.from('equipment').select('id, name').eq('kind', 'lights').order('name')
    const lightsKit = (lightRows ?? []) as { id: string; name: string }[]
    const { data: existing } = await db.from('events').select('id, gcal_id, title, date, start_time, end_time, venue, address, km, mins, cancelled, removed_at, trailer_id, trailer_custom, car_id, car_custom, crowd, arrival, leave_time, lights, priority_notes, management_notes, needed_crew, auto_plan').not('gcal_id', 'is', null)
    const byG = new Map((existing ?? []).map((e: any) => [e.gcal_id, e]))

    // what each day already has booked, so auto-picks never double up (manual events count too)
    const today = localParts(new Date().toISOString()).date
    const { data: booked } = await db.from('events').select('id, date, trailer_id, car_id, lights').eq('cancelled', false).gte('date', today)
    const used = new Map<string, { trailers: Set<string>; cars: Set<string>; lights: Set<string> }>()
    const day = (d: string) => used.get(d) ?? (used.set(d, { trailers: new Set(), cars: new Set(), lights: new Set() }), used.get(d)!)
    for (const b of booked ?? []) {
      if (b.trailer_id) day(b.date).trailers.add(b.trailer_id)
      if (b.car_id) day(b.date).cars.add(b.car_id)
      if (b.lights) day(b.date).lights.add(String(b.lights).toLowerCase())
    }

    // Automations → Google Calendar → "Fill in run sheets automatically" (a dry run always plans, to preview)
    const { data: apSetting } = await db.from('settings').select('value').eq('key', 'calendar_auto_plan').maybeSingle()
    const autoPlanOn = dry || apSetting?.value?.on === true
    // second level: also hand out free trailers, cars and lights. Off unless turned on, because the calendar holds
    // more than the jobs Twista runs (enquiries, other brands), so it needs a rule for which events get fleet.
    const assignMode: 'off' | 'booked' | 'all' = dry ? ((new URL(req.url).searchParams.get('assign') as any) ?? 'off') : (apSetting?.value?.assign ?? 'off')
    const isBooked = (desc: string, title: string) => /we are booked in|booked in|confirmed|paid/i.test(desc) || /🥔|✅/.test(title)

    /** Fill what's still empty, once per field (auto_plan remembers), so admin edits are never overwritten. */
    const plan = (cur: any, row: Record<string, unknown>, desc: string): Record<string, unknown> => {
      const date = String(row.date)
      if (!autoPlanOn || date < today) return {}
      const allDay = String(row.end_time ?? '').startsWith('23:59') // calendar placeholder times, not real ones
      const mayAssign = assignMode === 'all' || (assignMode === 'booked' && isBooked(desc, String(row.title ?? '')))
      const done: Record<string, string> = { ...(cur?.auto_plan ?? {}) }
      const out: Record<string, unknown> = {}
      const d = day(date)
      const has = (k: string) => (cur ? cur[k] != null && cur[k] !== '' : row[k] != null && row[k] !== '')
      // from the calendar text
      if (!done.crowd && !has('crowd')) { const n = parseCrowd(desc); if (n) { out.crowd = n; done.crowd = 'calendar' } }
      if (!done.arrival && !has('arrival')) { const a = parseArrival(desc, String(row.start_time)); if (a) { out.arrival = a; done.arrival = 'calendar' } }
      const crowd = (out.crowd ?? cur?.crowd ?? null) as number | null
      if (!done.crew && crowd && crowd >= 5000 && ((cur?.needed_crew ?? row.needed_crew ?? 2) === 2)) { out.needed_crew = 3; done.crew = 'big crowd' }
      // trailer: calendar first, then the first ready Twista trailer free that day (big crowds get the 2 Fryer first)
      let trailerId = (cur?.trailer_id ?? row.trailer_id ?? null) as string | null
      if (!trailerId && !cur?.trailer_custom && !done.trailer) {
        const named = descTrailer(desc, trailers)
        const pool = trailers.filter((t) => !t.other_brand && t.status === 'ready' && !d.trailers.has(t.id))
        if (crowd && crowd >= 3000) pool.sort((a, b) => Number(b.id === '2fryer') - Number(a.id === '2fryer'))
        trailerId = named ?? (mayAssign ? pool[0]?.id : null) ?? null
        if (trailerId) { out.trailer_id = trailerId; done.trailer = named ? 'calendar' : 'free that day' }
      }
      if (trailerId) d.trailers.add(trailerId)
      const tr = trailers.find((t) => t.id === trailerId)
      // car: a free car that can tow it (other brands bring their own)
      if (tr && !tr.other_brand && mayAssign && !cur?.car_id && !cur?.car_custom && !done.car) {
        const need = towNeed(tr.name)
        const car = cars.find((c) => !d.cars.has(c.id) && (c.tows === 'large' || (need === 'small' && c.tows === 'small')))
        if (car) { out.car_id = car.id; done.car = `tows ${need}, free that day`; d.cars.add(car.id) }
      } else if (cur?.car_id) d.cars.add(cur.car_id)
      // lights: needed if it runs past about sunset
      const end = String(row.end_time ?? cur?.end_time ?? '').slice(0, 5)
      if (!done.lights && !has('lights') && end && !allDay) {
        if (needsLights(date, end)) {
          if (!mayAssign) { /* leave it for the admin: it needs a kit */ } else {
          const kit = lightsKit.find((l) => !d.lights.has(l.name.toLowerCase()))
          if (kit) { out.lights = kit.name; d.lights.add(kit.name.toLowerCase()); done.lights = 'runs after sunset' }
          }
        } else { out.lights = 'No'; done.lights = 'finishes before dark' }
      }
      // leave time from arrival and drive time
      const mins = Number(row.mins ?? cur?.mins ?? 0)
      const arrival = String(out.arrival ?? cur?.arrival ?? row.start_time ?? '').slice(0, 5)
      if (!done.leave && !allDay && !cur?.leave_time && mins > 0 && arrival) { out.leave_time = fromMin(Math.max(0, Math.floor((toMin(arrival) - mins - 15) / 5) * 5)); done.leave = 'arrival − drive − 15 min' }
      if (Object.keys(out).length) out.auto_plan = { ...done, at: new Date().toISOString() }
      return out
    }

    for (const it of items) {
      const gid = it.id as string
      const prev = byG.get(gid)
      // deleted in HQ: leave it hidden whatever the calendar says
      if (prev?.removed_at) continue
      if (it.status === 'cancelled') {
        if (prev && !prev.cancelled) {
          if (!dry) await db.from('events').update({ cancelled: true }).eq('id', prev.id)
          state.cancelled++
        }
        continue
      }
      const allDay = !it.start?.dateTime
      const s = allDay ? { date: it.start.date, time: '09:00' } : localParts(it.start.dateTime)
      const e = allDay ? { date: it.end.date, time: '17:00' } : localParts(it.end.dateTime)
      const loc = splitLocation(it.location ?? '')
      const hints = parseHints(it.summary ?? '', trailers)
      const row: Record<string, unknown> = {
        gcal_id: gid,
        source: 'gcal',
        title: (it.summary ?? '(no title)').trim(),
        date: s.date,
        start_time: s.time,
        end_time: e.date === s.date ? e.time : '23:59',
        venue: loc.venue,
        address: loc.address,
        suburb: loc.suburb,
        type: guessType(it.summary ?? ''),
        management_notes: stripHtml(it.description ?? ''),
        cancelled: hints.cancelled,
      }
      if (hints.trailerIds.length) { row.trailer_id = hints.trailerIds[0]; row.trailer_extra = hints.trailerIds.slice(1) }
      if (hints.vans > 1) {
        const names = hints.trailerIds.map((id) => trailers.find((x) => x.id === id)?.name).filter(Boolean).join(' + ')
        if (hints.vans > hints.trailerIds.length) row.priority_notes = `Calendar says ${hints.vans} vans${names ? ' (' + names + ')' : ''}. Add the other trailer${hints.vans - hints.trailerIds.length > 1 ? 's' : ''} as extra slots on the run sheet.`
        row.needed_crew = Math.max(2, hints.vans * 2)
      }
      if (!prev) {
        if (warehouseAddr && loc.address) {
          const d = await driveFromWarehouse(warehouseAddr, loc.address)
          if (d) Object.assign(row, d)
        }
        const p = plan(null, row, String(row.management_notes ?? ''))
        if (Object.keys(p).length) { Object.assign(row, p); state.planned++ }
        if (dry) { state.preview.push({ new: true, title: row.title, date: row.date, ...p }); continue }
        const { error } = await db.from('events').insert(row)
        if (error) throw new Error(`insert ${row.title}: ${error.message}`)
        state.added++
      } else {
        const changed = prev.title !== row.title || prev.date !== row.date || String(prev.start_time).slice(0, 5) !== row.start_time || String(prev.end_time).slice(0, 5) !== row.end_time || prev.address !== row.address || String(prev.management_notes ?? '') !== String(row.management_notes ?? '') || prev.cancelled !== hints.cancelled || (!prev.trailer_id && !prev.trailer_custom && hints.trailerIds.length > 0) || (hints.vans > 1 && (prev.needed_crew ?? 3) === 3)
        const filled = plan(prev, { ...row, mins: prev.mins }, String(row.management_notes ?? ''))
        if (dry) { if (Object.keys(filled).length) { state.planned++; state.preview.push({ title: row.title, date: row.date, ...filled }) } continue }
        if (!changed && Object.keys(filled).length) {
          const { error } = await db.from('events').update(filled).eq('id', prev.id)
          if (error) throw new Error(`plan ${row.title}: ${error.message}`)
          state.planned++
        }
        if (changed) {
          // never touch the run sheet; refresh what the calendar owns (auto-plan only fills empty fields)
          const patch: Record<string, unknown> = { title: row.title, date: row.date, start_time: row.start_time, end_time: row.end_time, venue: row.venue, address: row.address, suburb: row.suburb, management_notes: row.management_notes, cancelled: hints.cancelled }
          if (!prev.trailer_id && !prev.trailer_custom && hints.trailerIds.length) { patch.trailer_id = hints.trailerIds[0]; patch.trailer_extra = hints.trailerIds.slice(1) }
          if (!prev.priority_notes && row.priority_notes) patch.priority_notes = row.priority_notes
          if (row.needed_crew && (prev.needed_crew ?? 2) === 2) patch.needed_crew = row.needed_crew
          if (prev.address !== row.address && warehouseAddr && loc.address) {
            const d = await driveFromWarehouse(warehouseAddr, loc.address)
            if (d) Object.assign(patch, d)
          }
          Object.assign(patch, filled)
          if (Object.keys(filled).length) state.planned++
          const { error } = await db.from('events').update(patch).eq('id', prev.id)
          if (error) throw new Error(`update ${row.title}: ${error.message}`)
          state.updated++
        }
      }
    }

    state.status = 'ok'
  } catch (err) {
    state.status = 'error'
    state.error = (err as Error).message
  }
  if (dry) return new Response(JSON.stringify(state), { headers: cors })
  const { preview: _p, ...log } = state
  await db.from('settings').upsert({ key: 'gcal_sync', value: log })
  return new Response(JSON.stringify(state), { status: state.status === 'error' ? 500 : 200, headers: cors })
})
