import type { Avail, Slot, SlotTime, UsualWeek } from '../data/types'
import { fmtTime, fromMin, parse, toMin } from './date'

export const SLOTS: { key: Slot; label: string; short: string; hint: string; from: string; to: string; min: string; max: string }[] = [
  // from/to = what the whole part means; min/max = how far exact times can go
  { key: 'morning', label: 'Morning', short: 'AM', hint: 'till 12pm', from: '05:00', to: '12:00', min: '05:00', max: '12:00' },
  { key: 'afternoon', label: 'Afternoon', short: 'PM', hint: '12 – 5pm', from: '12:00', to: '17:00', min: '12:00', max: '17:00' },
  { key: 'evening', label: 'Evening', short: 'Eve', hint: 'after 5pm', from: '17:00', to: '24:00', min: '17:00', max: '24:00' },
]
const KEYS = SLOTS.map((s) => s.key)
const slotOf = (k: Slot) => SLOTS.find((s) => s.key === k)!

/** One switched-on part of a day. `custom` = they narrowed it to exact times. */
export interface Part { slot: Slot; from: string; to: string; custom: boolean }

/** The parts of the day an answer covers, in day order. 'yes' is all of them, 'no' or nothing is none. */
export function partsOf(a: Avail | undefined | null): Part[] {
  if (a === 'yes') return SLOTS.map((s) => ({ slot: s.key, from: s.from, to: s.to, custom: false }))
  if (!Array.isArray(a)) return []
  const out: Part[] = []
  for (const k of KEYS) {
    const e = a.find((x) => (typeof x === 'string' ? x : x.slot) === k)
    if (!e) continue
    const s = slotOf(k)
    out.push(typeof e === 'string' ? { slot: k, from: s.from, to: s.to, custom: false } : { slot: k, from: e.from, to: e.to, custom: true })
  }
  return out
}

export const slotsOf = (a: Avail | undefined | null): Slot[] => partsOf(a).map((p) => p.slot)

/** Store a day as 'yes' (all, no exact times), 'no' (none) or the list of parts, so older answers still read the same. */
export function toAvail(parts: Part[]): Avail {
  const ps = KEYS.map((k) => parts.find((p) => p.slot === k)).filter((p): p is Part => !!p)
  if (!ps.length) return 'no'
  if (ps.length === SLOTS.length && ps.every((p) => !p.custom)) return 'yes'
  return ps.map((p) => (p.custom ? ({ slot: p.slot, from: p.from, to: p.to } satisfies SlotTime) : p.slot))
}

/** Turn one part of the day on or off. */
export function toggle(a: Avail | undefined | null, k: Slot): Avail {
  const ps = partsOf(a)
  if (ps.some((p) => p.slot === k)) return toAvail(ps.filter((p) => p.slot !== k))
  const s = slotOf(k)
  return toAvail([...ps, { slot: k, from: s.from, to: s.to, custom: false }])
}

/** Set exact times on one part. Times that match the whole part go back to plain. */
export function setTimes(a: Avail | undefined | null, k: Slot, from: string, to: string): Avail {
  const s = slotOf(k)
  const ps = partsOf(a).filter((p) => p.slot !== k)
  return toAvail([...ps, { slot: k, from, to, custom: !(from === s.from && to === s.to) && !(from <= s.min && to >= s.max) }])
}

/** Half-hour choices for a part's exact times. */
export function timeChoices(k: Slot): string[] {
  const s = slotOf(k)
  const out: string[] = []
  for (let m = toMin(s.min); m <= toMin(s.max); m += 30) out.push(m === 1440 ? '24:00' : fromMin(m))
  return out
}

export const fmtT = (t: string) => (t === '24:00' ? 'midnight' : t === '12:00' ? '12pm' : fmtTime(t))
/** '12 – 3pm' style. */
export const range = (from: string, to: string) => {
  const a = fmtT(from)
  const b = fmtT(to)
  const ap = (x: string) => x.slice(-2)
  return a.endsWith('m') && b.endsWith('m') && ap(a) === ap(b) && b !== 'midnight' ? `${a.slice(0, -2)} – ${b}` : `${a} – ${b}`
}

/** What a part says on a button: the usual hint, or its exact times. */
export const partHint = (p: Part | undefined, k: Slot) => (p?.custom ? range(p.from, p.to) : slotOf(k).hint)

/** 'AM · PM 12–3' style label for a part day. */
export const slotShort = (a: Avail | undefined | null) =>
  partsOf(a)
    .map((p) => (p.custom ? `${slotOf(p.slot).short} ${range(p.from, p.to).replace(/ – /, '–')}` : slotOf(p.slot).short))
    .join(' · ')

export const slotLong = (a: Avail | undefined | null) => {
  const ps = partsOf(a)
  if (a === 'yes') return 'All day'
  if (!ps.length) return "Can't"
  return ps.map((p) => (p.custom ? `${slotOf(p.slot).label} ${range(p.from, p.to)}` : slotOf(p.slot).label)).join(', ')
}

/** Does this answer cover a shift from `from` to `to` ('HH:MM')? 'yes' = all of it, 'part' = some of it, 'no' = none. */
export function covers(a: Avail | undefined | null, from: string, to: string): 'yes' | 'part' | 'no' {
  if (a === 'yes') return 'yes'
  const start = toMin(from)
  let end = toMin(to)
  if (end <= start) end = 1440
  // whole parts stretch to the edges of the day; exact times are taken as given
  const free = partsOf(a).map((p) => {
    const s = slotOf(p.slot)
    const lo = p.custom ? toMin(p.from) : s.key === 'morning' ? 0 : toMin(s.from)
    const hi = p.custom ? toMin(p.to) : toMin(s.to)
    return [lo, hi] as const
  })
  let covered = 0
  for (let m = start; m < end; m += 5) if (free.some(([lo, hi]) => m >= lo && m < hi)) covered++
  const total = Math.ceil((end - start) / 5)
  if (total && covered === total) return 'yes'
  return covered ? 'part' : 'no'
}

const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const
export const dowOf = (date: string) => DOW[parse(date).getDay()]

/** A week filled in from someone's usual week. Days with no usual answer start as all day. */
export function fromUsual(days: string[], usual: UsualWeek | null | undefined): Record<string, Avail> {
  return Object.fromEntries(days.map((d) => [d, usual?.[dowOf(d)] ?? 'yes']))
}
