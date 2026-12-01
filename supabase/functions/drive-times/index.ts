// Staff → warehouse drive times via Google Distance Matrix.
// Called by the app when a staff member's suburb changes, or for everyone with "Recalculate".
// Needs GOOGLE_MAPS_KEY and settings.warehouse.address.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const env = (k: string) => Deno.env.get(k) ?? ''

Deno.serve(async (req) => {
  const auth = req.headers.get('authorization') ?? ''
  const apikey = req.headers.get('apikey') ?? ''
  const publicKeys = [env('SUPABASE_ANON_KEY'), env('PUBLISHABLE_KEY')].filter(Boolean)
  if (!publicKeys.includes(apikey) && !publicKeys.some((k) => auth === `Bearer ${k}`)) return new Response('unauthorized', { status: 401 })
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))
  const key = env('GOOGLE_MAPS_KEY')
  if (!key) return new Response(JSON.stringify({ error: 'GOOGLE_MAPS_KEY not set' }), { status: 500 })
  const { data: wh } = await db.from('settings').select('value').eq('key', 'warehouse').maybeSingle()
  const origin: string = wh?.value?.address || ''
  if (!origin) return new Response(JSON.stringify({ error: 'warehouse address not set' }), { status: 500 })

  const body = await req.json().catch(() => ({}))
  let q = db.from('staff').select('id, suburb').eq('active', true)
  if (body.staff_id) q = q.eq('id', body.staff_id)
  const { data: staff } = await q
  let done = 0
  for (const s of staff ?? []) {
    if (!s.suburb) continue
    const u = new URL('https://maps.googleapis.com/maps/api/distancematrix/json')
    u.searchParams.set('origins', `${s.suburb} VIC, Australia`)
    u.searchParams.set('destinations', origin)
    u.searchParams.set('key', key)
    const j = await fetch(u).then((r) => r.json())
    const el = j?.rows?.[0]?.elements?.[0]
    if (el?.status === 'OK') {
      await db.from('staff').update({ km_to_warehouse: Math.round(el.distance.value / 1000), min_to_warehouse: Math.round(el.duration.value / 60) }).eq('id', s.id)
      done++
    }
  }
  return new Response(JSON.stringify({ updated: done }), { headers: { 'Content-Type': 'application/json' } })
})
