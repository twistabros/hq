// Address autocomplete for the admin app, proxied through Google Places (New) so the key never
// reaches the browser. Admin session required. Needs GOOGLE_MAPS_KEY with "Places API (New)" enabled.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const env = (k: string) => Deno.env.get(k) ?? ''

async function isAdminCaller(req: Request): Promise<boolean> {
  const auth = req.headers.get('authorization') ?? ''
  if (!/^Bearer\s+\S+$/i.test(auth)) return false
  const asCaller = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } })
  const { data, error } = await asCaller.rpc('is_admin')
  return !error && data === true
}

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-sync-secret', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Content-Type': 'application/json' }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (!(await isAdminCaller(req))) return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: cors })
  const key = env('GOOGLE_MAPS_KEY')
  if (!key) return new Response(JSON.stringify({ error: 'GOOGLE_MAPS_KEY not set' }), { status: 500, headers: cors })
  const { input, session } = await req.json().catch(() => ({}))
  const q = String(input ?? '').trim()
  if (q.length < 3) return new Response(JSON.stringify({ suggestions: [] }), { headers: cors })

  const r = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key },
    body: JSON.stringify({
      input: q,
      sessionToken: session || undefined,
      includedRegionCodes: ['au'],
      languageCode: 'en-AU',
      // bias towards greater Melbourne
      locationBias: { circle: { center: { latitude: -37.9, longitude: 145.0 }, radius: 120000 } },
    }),
  })
  const j = await r.json().catch(() => null)
  if (!r.ok) {
    const msg = j?.error?.message ?? `Places API ${r.status}`
    return new Response(JSON.stringify({ error: msg, suggestions: [] }), { status: 200, headers: cors })
  }
  const suggestions = (j?.suggestions ?? [])
    .map((s: any) => s.placePrediction)
    .filter(Boolean)
    .map((p: any) => ({ text: p.text?.text ?? '', main: p.structuredFormat?.mainText?.text ?? '', secondary: p.structuredFormat?.secondaryText?.text ?? '', placeId: p.placeId }))
  return new Response(JSON.stringify({ suggestions }), { headers: cors })
})
