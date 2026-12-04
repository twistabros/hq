// "Email their link": emails staff members their personal staff-app link through Resend.
// Admins only (checked from the caller's sign-in). Body: { staff_ids: string[] } or { test: true } (sends a sample to the caller).
// The Resend key lives in app_secrets (set on the Account page); from / reply-to in settings.email.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const env = (k: string) => Deno.env.get(k) ?? ''
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const okEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)

function compose(first: string, link: string) {
  const subject = 'Your Twista Bro’s staff app'
  const text = `Hi ${first},

Here's your link to the Twista Bro’s staff app:
${link}

No login or password. Just open the link on your phone and save it to your home screen. It's your personal link, so please don't share it.

In the app you can:
- See your shifts and confirm them
- Tell us when you can work
- Clock on and off at the warehouse
- Take the setup and pack-up photos
- Message us

Please add a photo of yourself too: tap your name at the bottom of the menu.

Thanks,
Twista Bro’s`
  const li = ['See your shifts and confirm them', 'Tell us when you can work', 'Clock on and off at the warehouse', 'Take the setup and pack-up photos', 'Message us']
  const html = `<!doctype html><html><body style="margin:0;background:#f4f4f2;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#151515">
<div style="max-width:480px;margin:0 auto;padding:28px 20px">
<div style="background:#fff;border-radius:18px;padding:26px 22px;border:1px solid #e6e6e3">
<p style="margin:0 0 6px;font-size:13px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#d6301f">Twista Bro’s</p>
<h1 style="margin:0 0 14px;font-size:24px;line-height:1.2">Hi ${esc(first)}, here's your staff app</h1>
<p style="margin:0 0 20px;font-size:15.5px;line-height:1.5">No login or password. Open it on your phone and save it to your home screen.</p>
<a href="${esc(link)}" style="display:block;text-align:center;background:#151515;color:#fff;text-decoration:none;font-weight:700;font-size:17px;padding:16px;border-radius:14px">Open my staff app</a>
<p style="margin:14px 0 22px;font-size:12.5px;color:#777;word-break:break-all">${esc(link)}</p>
<p style="margin:0 0 8px;font-size:15px;font-weight:700">In the app you can:</p>
<ul style="margin:0 0 18px;padding-left:20px;font-size:15px;line-height:1.6">${li.map((x) => `<li>${x}</li>`).join('')}</ul>
<p style="margin:0 0 18px;font-size:15px;line-height:1.5">Please add a photo of yourself too: tap your name at the bottom of the menu.</p>
<p style="margin:0;font-size:13px;color:#777">It's your personal link, so please don't share it.</p>
</div></div></body></html>`
  return { subject, text, html }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))

  // admins only: same check as the rest of the app (is_admin, which needs a confirmed admin email)
  const auth = req.headers.get('authorization') ?? ''
  if (!/^Bearer\s+\S+$/i.test(auth)) return json({ error: 'Sign in as an admin first' }, 401)
  const asCaller = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } })
  const { data: isAdmin, error: adminErr } = await asCaller.rpc('is_admin')
  if (adminErr || isAdmin !== true) return json({ error: 'Admins only' }, 403)
  const { data: u } = await asCaller.auth.getUser(auth.replace(/^Bearer\s+/i, ''))

  const { data: sec } = await db.from('app_secrets').select('value').eq('key', 'resend_api_key').maybeSingle()
  const { data: cfg } = await db.from('settings').select('value').eq('key', 'email').maybeSingle()
  const { data: site } = await db.from('settings').select('value').eq('key', 'site_url').maybeSingle()
  const key: string = sec?.value ?? ''
  const from: string = cfg?.value?.from ?? ''
  const replyTo: string = cfg?.value?.reply_to ?? ''
  const base = String(site?.value || 'https://hq-zeta-woad.vercel.app').replace(/\/+$/, '')
  if (!key) return json({ error: 'Add your Resend key on the Account page first' }, 400)
  if (!from) return json({ error: 'Add a "from" address on the Account page first' }, 400)

  const send = async (to: string, first: string, link: string) => {
    const m = compose(first, link)
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject: m.subject, html: m.html, text: m.text, ...(replyTo ? { reply_to: replyTo } : {}) }),
    })
    if (r.ok) return null
    const j = await r.json().catch(() => ({}))
    return String(j?.message ?? j?.error ?? `Resend said ${r.status}`)
  }

  const body = await req.json().catch(() => ({}))
  if (body.test) {
    const to = u?.user?.email ?? ''
    if (!to) return json({ error: 'Your sign-in has no email address' }, 400)
    const err = await send(to, 'there', `${base}/me/sample-link`)
    return json(err ? { error: err } : { sent: [{ to }] })
  }

  const ids: string[] = Array.isArray(body.staff_ids) ? body.staff_ids.slice(0, 100).map(String) : []
  if (!ids.length) return json({ error: 'No staff picked' }, 400)
  const { data: staff } = await db.from('staff').select('id, name, email, link_token, active').in('id', ids)
  const sent: { id: string; name: string; to: string }[] = []
  const failed: { id: string; name: string; error: string }[] = []
  for (const s of staff ?? []) {
    const to = String(s.email ?? '').trim()
    if (!okEmail(to)) { failed.push({ id: s.id, name: s.name, error: 'no email address' }); continue }
    if (!s.active) { failed.push({ id: s.id, name: s.name, error: 'inactive, so their link is off' }); continue }
    const err = await send(to, String(s.name).split(' ')[0] || 'there', `${base}/me/${s.link_token}`)
    if (err) { failed.push({ id: s.id, name: s.name, error: err }); continue }
    await db.from('staff').update({ link_emailed_at: new Date().toISOString() }).eq('id', s.id)
    sent.push({ id: s.id, name: s.name, to })
  }
  return json({ sent, failed })
})
