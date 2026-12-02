// Staff → warehouse drive times via the Google Routes API.
// Called by the app when a staff member's suburb changes, or for everyone with "Recalculate".
// Needs GOOGLE_MAPS_KEY and settings.warehouse.address.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const env = (k: string) => Deno.env.get(k) ?? ''

let lastRouteError: string | null = null

/** True when the request carries a signed-in admin's session (the app's "Sync now" / "Recalculate" buttons).
 *  The public anon key alone is not enough: it ships in the web app, so anyone has it. */
async function isAdminCaller(req: Request): Promise<boolean> {
  const auth = req.headers.get('authorization') ?? ''
  if (!/^Bearer\s+\S+$/i.test(auth)) return false
  const asCaller = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } })
  const { data, error } = await asCaller.rpc('is_admin')
  return !error && data === true
}

/** Google Routes API. */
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

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-sync-secret', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Content-Type': 'application/json' }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  // Admins only: every call is paid Google Routes lookups.
  if (!(await isAdminCaller(req))) return new Response('unauthorized', { status: 401, headers: cors })
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))
  const key = env('GOOGLE_MAPS_KEY')
  if (!key) return new Response(JSON.stringify({ error: 'GOOGLE_MAPS_KEY not set' }), { status: 500, headers: cors })
  const { data: wh } = await db.from('settings').select('value').eq('key', 'warehouse').maybeSingle()
  const origin: string = wh?.value?.address || ''
  if (!origin) return new Response(JSON.stringify({ error: 'warehouse address not set' }), { status: 500, headers: cors })

  const body = await req.json().catch(() => ({}))
  if (body.staff_id != null && typeof body.staff_id !== 'string') return new Response(JSON.stringify({ error: 'bad staff_id' }), { status: 400, headers: cors })
  let q = db.from('staff').select('id, suburb, address').eq('active', true)
  if (body.staff_id) q = q.eq('id', body.staff_id)
  const { data: staff } = await q
  let done = 0
  for (const s of staff ?? []) {
    const from = (s.address && s.address.trim()) || (s.suburb ? `${s.suburb} VIC, Australia` : '')
    if (!from) continue
    const d = await routeMatrix(key, from, origin)
    if (d) {
      await db.from('staff').update({ km_to_warehouse: d.km, min_to_warehouse: d.mins }).eq('id', s.id)
      done++
    }
  }
  return new Response(JSON.stringify({ updated: done, error: done === 0 ? lastRouteError : undefined }), { headers: cors })
})
