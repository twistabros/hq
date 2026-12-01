/* Staff-side data access. No login: each call carries the token from the link in the text message,
   and the database functions behind these only ever return that person's own data. */
import { supabase } from './supabase'

export interface ShiftView {
  event: {
    id: string; title: string; date: string; start_time: string; end_time: string; venue: string; address: string; suburb: string; km: number; mins: number
    type: string; arrival: string | null; closing: string | null; leave_time: string | null; trailer_name: string | null; car_name: string | null
    potato: number | null; lights: string | null; generator: string | null; priority_notes: string; management_notes: string; map_url: string | null; day_index: number
  }
  me: { id: string; name: string; roles: string[]; min_to_warehouse: number; link_token: string }
  crew: { status: 'unsent' | 'sent' | 'confirmed' | 'declined'; checklist: string[]; photo_urls: string[]; report_start: string | null; report_end: string | null; report_sales: number | null; report_notes: string | null; report_submitted_at: string | null; left_at: string | null }
  team: { id: string; name: string; phone: string; roles: string[]; status: string }[]
}

export interface MyShifts {
  me: { id: string; name: string; link_token: string }
  shifts: { event_id: string; title: string; date: string; start_time: string; end_time: string; leave_time: string | null; trailer_name: string | null; status: string; token: string; report_submitted: boolean; others: string[] }[]
}

export interface AvailabilityView {
  me: { id: string; name: string }
  days: Record<string, 'yes' | 'no'> | null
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
  photo: (token: string, url: string) => rpc<void>('shift_photo', { p_token: token, p_url: url }),
  left: (token: string) => rpc<void>('shift_left', { p_token: token }),
  report: (token: string, r: { start: string; end: string; sales: number; notes: string; generatorBack: boolean | null }) =>
    rpc<void>('shift_report', { p_token: token, p_start: r.start, p_end: r.end, p_sales: r.sales, p_notes: r.notes, p_generator_back: r.generatorBack }),
  myShifts: (staffToken: string) => rpc<MyShifts>('my_shifts', { p_staff_token: staffToken }),
  availability: (staffToken: string, week: string) => rpc<AvailabilityView>('availability_view', { p_staff_token: staffToken, p_week: week }),
  setAvailability: (staffToken: string, week: string, days: Record<string, 'yes' | 'no'>) => rpc<void>('availability_set', { p_staff_token: staffToken, p_week: week, p_days: days }),
}

/** Upload a setup photo and record it against the shift. Returns the public URL. */
export async function uploadSetupPhoto(token: string, eventId: string, staffId: string, file: File, slot: number): Promise<string> {
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace('jpeg', 'jpg')
  const path = `${eventId}/${staffId}/${slot}-${Date.now()}.${ext}`
  const { error } = await supabase.storage.from('setup-photos').upload(path, file, { upsert: true, contentType: file.type || 'image/jpeg' })
  if (error) throw new Error(error.message)
  const url = supabase.storage.from('setup-photos').getPublicUrl(path).data.publicUrl
  await staffApi.photo(token, url)
  return url
}

export const t5 = (t: string | null | undefined) => (t ? t.slice(0, 5) : null)
