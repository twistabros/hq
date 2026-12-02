// Google Calendar → events table. Read-only on the calendar side.
// Runs every 5 minutes from pg_cron, and on demand from the "Sync now" button.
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

function stripHtml(s: string): string {
  return s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim()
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
  if (!r.ok || !el || el.condition !== 'ROUTE_EXISTS' || !el.distanceMeters) {
    lastRouteError = `routes api ${r.status}: ${JSON.stringify(j).slice(0, 300)}`
    console.error(lastRouteError)
    return null
  }
  return { km: Math.round(el.distanceMeters / 1000), mins: Math.round(parseFloat(String(el.duration).replace('s', '')) / 60) }
}

/* ---------- main ---------- */

Deno.serve(async (req) => {
  const secret = env('SYNC_SECRET')
  const auth = req.headers.get('authorization') ?? ''
  const apikey = req.headers.get('apikey') ?? ''
  const publicKeys = [env('SUPABASE_ANON_KEY'), env('PUBLISHABLE_KEY')].filter(Boolean)
  const ok = (secret && req.headers.get('x-sync-secret') === secret) || publicKeys.includes(apikey) || publicKeys.some((k) => auth === `Bearer ${k}`)
  if (!ok) return new Response('unauthorized', { status: 401 })

  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))
  const started = new Date().toISOString()
  const state = { last_at: started, status: 'running', added: 0, updated: 0, cancelled: 0, error: null as string | null }

  try {
    const { data: wh0 } = await db.from('settings').select('value').eq('key', 'warehouse').maybeSingle()
    const warehouseAddr: string = wh0?.value?.address || ''
    // drive times for events missing them (manual ones too); independent of the calendar
    if (warehouseAddr && env('GOOGLE_MAPS_KEY')) {
      const { data: missing } = await db.from('events').select('id, address').eq('km', 0).neq('address', '').eq('cancelled', false).limit(20)
      for (const m of missing ?? []) {
        const d = await driveFromWarehouse(warehouseAddr, m.address)
        if (d) await db.from('events').update(d).eq('id', m.id)
      }
    }

    const calendarId = env('GOOGLE_CALENDAR_ID')
    if (!calendarId) throw new Error('GOOGLE_CALENDAR_ID not set')
    const token = await googleToken('https://www.googleapis.com/auth/calendar.readonly')

    // ?debug=probe → try to subscribe to the configured calendar and read it, returning Google's exact answers
    if (new URL(req.url).searchParams.get('debug') === 'probe') {
      const h = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
      const sub = await fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList', { method: 'POST', headers: h, body: JSON.stringify({ id: calendarId }) })
      const subJ = await sub.json().catch(() => null)
      const get = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}`, { headers: h })
      const getJ = await get.json().catch(() => null)
      const ev = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?maxResults=3&singleEvents=true&timeMin=${new Date().toISOString()}`, { headers: h })
      const evJ = await ev.json().catch(() => null)
      return new Response(JSON.stringify({ calendar_id: calendarId, subscribe: { status: sub.status, body: subJ }, get: { status: get.status, body: getJ }, events: { status: ev.status, count: evJ?.items?.length, error: evJ?.error?.message } }, null, 1), { headers: { 'Content-Type': 'application/json' } })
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

    const { data: existing } = await db.from('events').select('id, gcal_id, title, date, start_time, end_time, venue, address, km, cancelled').not('gcal_id', 'is', null)
    const byG = new Map((existing ?? []).map((e: any) => [e.gcal_id, e]))

    for (const it of items) {
      const gid = it.id as string
      const prev = byG.get(gid)
      if (it.status === 'cancelled') {
        if (prev && !prev.cancelled) {
          await db.from('events').update({ cancelled: true }).eq('id', prev.id)
          state.cancelled++
        }
        continue
      }
      const allDay = !it.start?.dateTime
      const s = allDay ? { date: it.start.date, time: '09:00' } : localParts(it.start.dateTime)
      const e = allDay ? { date: it.end.date, time: '17:00' } : localParts(it.end.dateTime)
      const loc = splitLocation(it.location ?? '')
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
        cancelled: false,
      }
      if (!prev) {
        if (warehouseAddr && loc.address) {
          const d = await driveFromWarehouse(warehouseAddr, loc.address)
          if (d) Object.assign(row, d)
        }
        const { error } = await db.from('events').insert(row)
        if (error) throw new Error(`insert ${row.title}: ${error.message}`)
        state.added++
      } else {
        const changed = prev.title !== row.title || prev.date !== row.date || String(prev.start_time).slice(0, 5) !== row.start_time || String(prev.end_time).slice(0, 5) !== row.end_time || prev.address !== row.address || prev.cancelled
        if (changed) {
          // never touch the run sheet; refresh what the calendar owns
          const patch: Record<string, unknown> = { title: row.title, date: row.date, start_time: row.start_time, end_time: row.end_time, venue: row.venue, address: row.address, suburb: row.suburb, cancelled: false }
          if (prev.address !== row.address && warehouseAddr && loc.address) {
            const d = await driveFromWarehouse(warehouseAddr, loc.address)
            if (d) Object.assign(patch, d)
          }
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
  await db.from('settings').upsert({ key: 'gcal_sync', value: state })
  return new Response(JSON.stringify(state), { status: state.status === 'error' ? 500 : 200, headers: { 'Content-Type': 'application/json' } })
})
