/* Staff-side data access. No login: each call carries the token from the link in the text message,
   and the database functions behind these only ever return that person's own data. */
import type { Avail, UsualWeek } from '../data/types'
import { supabase } from './supabase'

export interface ShiftView {
  event: {
    id: string; title: string; date: string; start_time: string; end_time: string; venue: string; address: string; suburb: string; km: number; mins: number
    type: string; arrival: string | null; closing: string | null; leave_time: string | null; trailer_name: string | null; car_name: string | null
    potato: number | null; price: string | null; lights: string | null; generator: string | null; priority_notes: string; map_url: string | null; day_index: number
  }
  me: { id: string; name: string; roles: string[]; min_to_warehouse: number; link_token: string; photo_url?: string | null }
  crew: { status: 'unsent' | 'sent' | 'confirmed' | 'declined'; checklist: string[]; photo_urls: string[]; report_start: string | null; report_end: string | null; report_sales: number | null; report_notes: string | null; report_submitted_at: string | null; left_at: string | null; clock_off_at?: string | null; report_trailer?: string | null; report_cash?: number | null; report_eft?: number | null; report_eod_at?: string | null; eod_required?: boolean }
  team: { id: string; name: string; phone: string; roles: string[]; status: string; photo_url?: string | null }[]
}

export interface MyShifts {
  me: { id: string; name: string; link_token: string }
  shifts: { event_id: string; title: string; date: string; start_time: string; end_time: string; leave_time: string | null; trailer_name: string | null; status: string; token: string; report_submitted: boolean; others: string[] }[]
}

export type Team = { id: string; name: string; phone: string; roles: string[]; status: string; clock_on_at: string | null; photo_url?: string | null }[]

export interface HomeShift {
  event_id: string; title: string; date: string; start_time: string; end_time: string; arrival: string | null; closing: string | null; leave_time: string | null
  venue: string; address: string; suburb: string; km: number; mins: number; trailer_name: string | null; car_name: string | null
  potato: number | null; generator: string | null; priority_notes: string; map_url: string | null
  status: 'unsent' | 'sent' | 'confirmed' | 'declined'; token: string; checklist: string[]; setup_urls: string[]; packup_urls: string[]; left_at: string | null
  clock_on_at: string | null; clock_on_distance_m: number | null; clock_off_at: string | null; clock_off_distance_m: number | null
  report_start: string | null; report_end: string | null; report_sales: number | null; report_submitted_at: string | null; report_notes?: string | null
  /** End-of-day report (trailer, cash, EFT): required from the first name on the roster, sent at report_eod_at. */
  eod_required?: boolean; report_trailer?: string | null; report_cash?: number | null; report_eft?: number | null; report_eod_at?: string | null
  team: Team
}

/** One message in the staff app chat. sender 'agent' and 'admin' both show as Twista Bro’s. */
export interface ChatMsg { id: string; at: string; sender: 'staff' | 'agent' | 'admin'; sender_name: string | null; body: string; handled: boolean }

export interface StaffHome {
  today: string
  me: { id: string; name: string; roles: string[]; trial: boolean; min_to_warehouse: number; link_token: string; photo_url: string | null; chat_unread?: number }
  next_week: { week_start: string; asked: boolean; replied: boolean }
  shifts: HomeShift[]
}

export interface Fix { lat: number; lng: number; accuracy: number }

export interface AvailabilityView {
  me: { id: string; name: string }
  days: Record<string, Avail> | null
  /** their usual answer per day of the week */
  usual?: UsualWeek | null
  rostered: Record<string, string>
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T | null> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) {
    console.error(`[staff] ${fn}:`, error.message)
    throw new Error(error.message)
  }
  return (data as T) ?? null
}

export const staffApi = {
  shift: (token: string) => rpc<ShiftView>('shift_view', { p_token: token }),
  respond: (token: string, answer: 'confirmed' | 'declined') => rpc<void>('shift_respond', { p_token: token, p_answer: answer }),
  tick: (token: string, item: string, on: boolean) => rpc<void>('shift_tick', { p_token: token, p_item: item, p_on: on }),
  left: (token: string) => rpc<void>('shift_left', { p_token: token }),
  report: (token: string, r: { start: string; end: string; sales: number; notes: string; generatorBack: boolean | null }) =>
    rpc<void>('shift_report', { p_token: token, p_start: r.start, p_end: r.end, p_sales: r.sales, p_notes: r.notes, p_generator_back: r.generatorBack }),
  /** End-of-day report from the first name on the roster. Hours only matter when the shift wasn't clocked. */
  eod: (token: string, r: { trailer: string; cash: number; eft: number; notes: string; start?: string | null; end?: string | null }) =>
    rpc<{ at: string; sales: number }>('shift_eod', { p_token: token, p_trailer: r.trailer, p_cash: r.cash, p_eft: r.eft, p_notes: r.notes, p_start: r.start ?? null, p_end: r.end ?? null }),
  myShifts: (staffToken: string) => rpc<MyShifts>('my_shifts', { p_staff_token: staffToken }),
  home: (staffToken: string) => rpc<StaffHome>('staff_home', { p_staff_token: staffToken }),
  clock: (token: string, action: 'on' | 'off', fix: Fix | null, extra?: { sales?: number | null; notes?: string; generatorBack?: boolean | null }) =>
    rpc<{ at: string; distance_m: number | null }>('shift_clock', {
      p_token: token, p_action: action, p_lat: fix?.lat ?? null, p_lng: fix?.lng ?? null, p_accuracy: fix?.accuracy ?? null,
      p_sales: extra?.sales ?? null, p_notes: extra?.notes ?? null, p_generator_back: extra?.generatorBack ?? null,
    }),
  photoSlot: (token: string, stage: 'setup' | 'packup', slot: 1 | 2, url: string) => rpc<void>('shift_photo_slot', { p_token: token, p_stage: stage, p_slot: slot, p_url: url }),
  availability: (staffToken: string, week: string) => rpc<AvailabilityView>('availability_view', { p_staff_token: staffToken, p_week: week }),
  chat: (staffToken: string) => rpc<ChatMsg[]>('chat_view', { p_staff_token: staffToken }),
  chatSend: (staffToken: string, body: string) => rpc<ChatMsg>('chat_send', { p_staff_token: staffToken, p_body: body }),
  setPhoto: (staffToken: string, url: string | null) => rpc<string | null>('staff_set_photo', { p_staff_token: staffToken, p_url: url }),
  setAvailability: (staffToken: string, week: string, days: Record<string, Avail>, usual?: UsualWeek) =>
    rpc<void>('availability_set', { p_staff_token: staffToken, p_week: week, p_days: days, p_usual: usual ?? null }),
}

/** Shrink a phone photo to ~1600 px JPEG so it uploads on a weak signal. Falls back to the original. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.82))
    return blob && blob.size < file.size ? blob : file
  } catch {
    return file
  }
}

/** File extension the storage policy accepts (jpg, png, webp, heic); anything else is sent as jpg. */
function extOf(file: File): string {
  const e = (file.name.split('.').pop() ?? '').toLowerCase().replace('jpeg', 'jpg')
  return ['jpg', 'png', 'webp', 'heic'].includes(e) ? e : 'jpg'
}

/** Upload a setup (1 = front, 2 = inside) or pack-up photo into its slot. Returns the public URL. */
export async function uploadSlotPhoto(token: string, eventId: string, staffId: string, file: File, stage: 'setup' | 'packup', slot: 1 | 2): Promise<string> {
  const body = await shrink(file)
  const jpeg = body !== file
  const ext = jpeg ? 'jpg' : extOf(file)
  const path = `${eventId}/${staffId}/${stage}-${slot}-${Date.now()}.${ext}`
  // New file every time: the storage policy only lets staff links add files, never replace them.
  const { error } = await supabase.storage.from('setup-photos').upload(path, body, { upsert: false, contentType: jpeg ? 'image/jpeg' : file.type || 'image/jpeg' })
  if (error) throw new Error(error.message)
  const url = supabase.storage.from('setup-photos').getPublicUrl(path).data.publicUrl
  await staffApi.photoSlot(token, stage, slot, url)
  return url
}

/** One location fix for clocking on/off. Rejects with a plain-English reason. */
export function getFix(): Promise<Fix> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error("This phone can't share its location."))
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }),
      (e) => reject(new Error(e.code === e.PERMISSION_DENIED ? 'Location is turned off for this site. Allow it in your browser settings, then try again.' : "Couldn't get your location. Step outside or check your signal, then try again.")),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    )
  })
}

export const OFFICE_PHONE = '0477304055'
export const OFFICE_SMS = `sms:${OFFICE_PHONE}`

export const t5 = (t: string | null | undefined) => (t ? t.slice(0, 5) : null)
/** Clock time for staff screens: "14:30" → "2:30 pm". */
export const t12 = (t: string | null | undefined) => {
  if (!t) return null
  const [h, m] = t.slice(0, 5).split(':').map(Number)
  if (Number.isNaN(h) || Number.isNaN(m)) return t.slice(0, 5)
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'pm' : 'am'}`
}

/** Crop a photo of a person to a 600px square (centre, nudged up a little so faces stay in). */
async function square(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file)
    const side = Math.min(bmp.width, bmp.height)
    const sx = (bmp.width - side) / 2
    const sy = Math.max(0, (bmp.height - side) * 0.3)
    const out = Math.min(600, side)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = out
    canvas.getContext('2d')!.drawImage(bmp, sx, sy, side, side, 0, 0, out, out)
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.85))
    return blob ?? file
  } catch {
    return file
  }
}

/** Upload a staff profile photo. Returns its public URL; the caller saves it on the staff row. */
export async function uploadStaffPhoto(staffId: string, file: File): Promise<string> {
  const body = await square(file)
  const ext = body !== file ? 'jpg' : extOf(file)
  const path = `staff/${staffId}/${Date.now()}.${ext}`
  const { error } = await supabase.storage.from('setup-photos').upload(path, body, { contentType: body.type || 'image/jpeg', upsert: false })
  if (error) throw new Error(error.message)
  return supabase.storage.from('setup-photos').getPublicUrl(path).data.publicUrl
}
