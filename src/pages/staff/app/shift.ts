import { toLocal, toMin } from '../../../lib/date'
import { t12, t5, type HomeShift, type StaffHome } from '../../../lib/staffApi'

export const count = (urls: string[] | null | undefined) => (urls ?? []).filter(Boolean).length

/** 'HH:MM' Melbourne time of a timestamp. */
export const hm = (ts: string | null | undefined) => t12(toLocal(ts)?.slice(11, 16))

export const STEPS = ['Clock on', 'Load up', 'Setup', 'Pack-up', 'Clock off'] as const

/** 1–5 = the step to do next, 6 = finished. */
export function stepOf(s: HomeShift): number {
  if (!s.clock_on_at) return 1
  if (!s.left_at) return 2
  if (count(s.setup_urls) < 2) return 3
  if (count(s.packup_urls) < 2) return 4
  if (!s.clock_off_at) return 5
  return 6
}

/** The shift that belongs on the Today page: one that's clocked on and not off, else today's first unfinished one, else today's finished one. */
export function todayShift(h: StaffHome): HomeShift | null {
  const live = h.shifts.find((s) => s.clock_on_at && !s.clock_off_at && s.date >= addDay(h.today, -1))
  if (live) return live
  const todays = h.shifts.filter((s) => s.date === h.today && s.status !== 'declined')
  return todays.find((s) => !s.clock_off_at) ?? todays[todays.length - 1] ?? null
}

/** Leads (or anyone when nobody on the team is a lead) send the sales. */
export function isLead(meId: string, roles: string[], s: HomeShift) {
  return roles.includes('lead') || !s.team.some((t) => t.id !== meId && t.roles.includes('lead'))
}

/** Minutes worked: from the clock, else from the report. Null when neither exists. */
export function minutesOf(s: HomeShift): number | null {
  if (s.clock_on_at && s.clock_off_at) return Math.max(0, Math.round((new Date(s.clock_off_at).getTime() - new Date(s.clock_on_at).getTime()) / 60000))
  const a = t5(s.report_start)
  const b = t5(s.report_end)
  if (a && b && s.report_submitted_at) return (toMin(b) - toMin(a) + 1440) % 1440
  return null
}

export const hours = (min: number) => `${(min / 60).toFixed(1)} h`

export function addDay(d: string, n: number) {
  const [y, m, day] = d.split('-').map(Number)
  const x = new Date(Date.UTC(y, m - 1, day + n))
  return x.toISOString().slice(0, 10)
}

/** Shifts waiting on a yes/no. */
export const toConfirm = (h: StaffHome) => h.shifts.filter((s) => s.date >= h.today && (s.status === 'sent' || s.status === 'unsent'))

/** Past shifts with no clock-off and no report. */
export const hoursOwed = (h: StaffHome) =>
  h.shifts.filter((s) => s.date < h.today && s.status === 'confirmed' && !s.clock_off_at && !s.report_submitted_at && !eodOwed(s, h.today) && !(s.clock_on_at && !s.clock_off_at && s.date >= addDay(h.today, -1)))

/** The end-of-day report (trailer, cash, EFT) is still to come from this person: they're first on the roster and the shift is over. */
export const eodOwed = (s: HomeShift, today: string) =>
  !!s.eod_required && !s.report_eod_at && s.status !== 'declined' && s.date >= addDay(today, -14) &&
  (!!s.clock_off_at || s.date < today || (s.date === today && toMin(s.end_time.slice(0, 5)) + 30 <= toMin(toLocal(new Date())!.slice(11, 16))))

export const eodList = (h: StaffHome) => h.shifts.filter((s) => eodOwed(s, h.today))

export const far = (m: number | null | undefined) => m != null && m > 300

export const distLabel = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`)
