export const TZ = 'Australia/Melbourne'

/** A timestamp (ISO, any zone) as 'YYYY-MM-DDTHH:MM' in Melbourne time. */
export function toLocal(ts: string | Date | null | undefined): string | null {
  if (!ts) return null
  const d = typeof ts === 'string' ? new Date(ts) : ts
  if (Number.isNaN(d.getTime())) return null
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  )
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour === '24' ? '00' : parts.hour}:${parts.minute}`
}

/** Today's date and the current time in Melbourne, fixed at page load. */
export const NOW = toLocal(new Date()) as string
export const TODAY = NOW.slice(0, 10)

export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const DAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const MONTHS_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

export function parse(d: string): Date {
  const [y, m, day] = d.split('-').map(Number)
  return new Date(y, m - 1, day)
}

export function iso(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function addDays(d: string, n: number): string {
  const x = parse(d)
  x.setDate(x.getDate() + n)
  return iso(x)
}

/** Monday of the week containing d. */
export function weekStart(d: string): string {
  const x = parse(d)
  const dow = (x.getDay() + 6) % 7
  x.setDate(x.getDate() - dow)
  return iso(x)
}

export function weekDays(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

export function weekNumber(d: string): number {
  const x = parse(d)
  const target = new Date(x.valueOf())
  const dayNr = (x.getDay() + 6) % 7
  target.setDate(target.getDate() - dayNr + 3)
  const firstThursday = target.valueOf()
  target.setMonth(0, 1)
  if (target.getDay() !== 4) target.setMonth(0, 1 + ((4 - target.getDay() + 7) % 7))
  return 1 + Math.ceil((firstThursday - target.valueOf()) / 604800000)
}

/** 1 → "1st", 2 → "2nd", 5 → "5th", 21 → "21st" */
export function ordinal(n: number): string {
  const t = n % 100
  if (t >= 11 && t <= 13) return `${n}th`
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
}

export function dayShort(d: string): string {
  const x = parse(d)
  return `${DAY_NAMES[x.getDay()]} ${ordinal(x.getDate())}`
}

export function dayMonth(d: string): string {
  const x = parse(d)
  return `${x.getDate()} ${MONTHS[x.getMonth()]}`
}

export function dayLong(d: string): string {
  const x = parse(d)
  return `${DAY_NAMES[x.getDay()]} ${ordinal(x.getDate())} ${MONTHS[x.getMonth()]}`
}

export function dayFull(d: string): string {
  const x = parse(d)
  return `${DAY_FULL[x.getDay()]} ${x.getDate()} ${MONTHS_FULL[x.getMonth()]}`
}

export function weekLabel(start: string): string {
  const end = addDays(start, 6)
  const a = parse(start)
  const b = parse(end)
  if (a.getMonth() === b.getMonth()) return `${a.getDate()} – ${b.getDate()} ${MONTHS[b.getMonth()]}`
  return `${a.getDate()} ${MONTHS[a.getMonth()]} – ${b.getDate()} ${MONTHS[b.getMonth()]}`
}

export function toMin(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

export function fromMin(n: number): string {
  const x = ((n % 1440) + 1440) % 1440
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`
}

export function fmtTime(t: string): string {
  const [h, m] = t.split(':').map(Number)
  const ap = h >= 12 ? 'pm' : 'am'
  const hh = h % 12 === 0 ? 12 : h % 12
  return m === 0 ? `${hh}${ap}` : `${hh}:${String(m).padStart(2, '0')}${ap}`
}

export function fmtDuration(min: number): string {
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`
}

export function stamp(datetime: string): string {
  const [d, t] = datetime.split('T')
  return `${dayShort(d)} ${t.slice(0, 5)}`
}

export function isPast(d: string): boolean {
  return d < TODAY
}

export function isToday(d: string): boolean {
  return d === TODAY
}

export function roundDown5(min: number): number {
  return Math.floor(min / 5) * 5
}

/** "14:30" → "2:30 pm", "09:00" → "9 am". Empty or odd input comes back unchanged. */
export function t12(t: string | null | undefined): string {
  if (!t) return ''
  const [h, m] = t.slice(0, 5).split(':').map(Number)
  if (Number.isNaN(h) || Number.isNaN(m)) return t
  const hh = h % 12 === 0 ? 12 : h % 12
  return `${m === 0 ? hh : `${hh}:${String(m).padStart(2, '0')}`} ${h >= 12 ? 'pm' : 'am'}`
}

/** Event hours in 12-hour form: "13:00","15:00" → "1 – 3 pm"; "09:00","16:00" → "9 am – 4 pm". */
export function fmtRange(start: string | null | undefined, end: string | null | undefined): string {
  const a = t12(start)
  const b = t12(end)
  if (!a || !b) return a || b
  const same = a.slice(-2) === b.slice(-2)
  return `${same ? a.slice(0, -3) : a} – ${b}`
}

/** Australian mobile as "0412 345 678". +61 4xx numbers are shown the same way; anything else is left as typed. */
export function fmtPhone(p: string | null | undefined): string {
  if (!p) return ''
  let d = p.replace(/\D/g, '')
  if (d.length === 11 && d.startsWith('614')) d = `0${d.slice(2)}`
  return d.length === 10 && d.startsWith('04') ? `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}` : p
}
