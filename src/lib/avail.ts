import type { Avail, Slot } from '../data/types'
import { toMin } from './date'

export const SLOTS: { key: Slot; label: string; short: string; hint: string; from: number; to: number }[] = [
  { key: 'morning', label: 'Morning', short: 'AM', hint: 'till 12pm', from: 0, to: 12 * 60 },
  { key: 'afternoon', label: 'Afternoon', short: 'PM', hint: '12 – 5pm', from: 12 * 60, to: 17 * 60 },
  { key: 'evening', label: 'Evening', short: 'Eve', hint: 'after 5pm', from: 17 * 60, to: 24 * 60 },
]

/** The time slots a day's answer covers. 'yes' is all of them, 'no' or nothing is none. */
export function slotsOf(a: Avail | undefined | null): Slot[] {
  if (a === 'yes') return SLOTS.map((s) => s.key)
  if (Array.isArray(a)) return SLOTS.map((s) => s.key).filter((k) => a.includes(k))
  return []
}

/** Store a day as 'yes' (all), 'no' (none) or the list of slots, so older answers still read the same. */
export function toAvail(slots: Slot[]): Avail {
  const s = SLOTS.map((x) => x.key).filter((k) => slots.includes(k))
  if (s.length === SLOTS.length) return 'yes'
  if (s.length === 0) return 'no'
  return s
}

/** 'AM · Eve' style label for a part day. */
export const slotShort = (a: Avail | undefined | null) => slotsOf(a).map((k) => SLOTS.find((s) => s.key === k)!.short).join(' · ')
export const slotLong = (a: Avail | undefined | null) => {
  const s = slotsOf(a)
  if (s.length === SLOTS.length) return 'All day'
  if (s.length === 0) return "Can't"
  return s.map((k) => SLOTS.find((x) => x.key === k)!.label).join(', ')
}

/** The slots a shift from `from` to `to` ('HH:MM') runs into. */
export function slotsFor(from: string, to: string): Slot[] {
  const a = toMin(from)
  let b = toMin(to)
  if (b <= a) b = 24 * 60
  return SLOTS.filter((s) => a < s.to && b > s.from).map((s) => s.key)
}

/** Does this answer cover a shift? 'yes' = all of it, 'part' = some of it, 'no' = none. */
export function covers(a: Avail | undefined | null, from: string, to: string): 'yes' | 'part' | 'no' {
  const have = slotsOf(a)
  const need = slotsFor(from, to)
  const hit = need.filter((k) => have.includes(k)).length
  if (need.length && hit === need.length) return 'yes'
  return hit ? 'part' : 'no'
}
