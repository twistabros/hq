import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import * as seed from '../data/seed'
import type {
  AvailabilityWeek,
  Avail,
  Car,
  Equipment,
  Event,
  MaintenanceLog,
  Message,
  Report,
  RunSheet,
  Staff,
  Trailer,
} from '../data/types'
import { NOW, fromMin, roundDown5, toMin, weekStart } from '../lib/date'

export interface State {
  staff: Staff[]
  trailers: Trailer[]
  cars: Car[]
  equipment: Equipment[]
  events: Event[]
  availability: AvailabilityWeek[]
  messages: Message[]
  maintenanceLog: MaintenanceLog[]
  /** simulated clock, advances a little on each action so logs read naturally */
  clock: string
}

interface Actions {
  tick: () => string
  reset: () => void

  assignStaff: (eventId: string, staffId: string) => void
  unassignStaff: (eventId: string, staffId: string) => void
  setRunSheet: (eventId: string, patch: Partial<RunSheet>) => void
  setEventField: (eventId: string, patch: Partial<Pick<Event, 'priorityNotes' | 'managementNotes' | 'mapAttached' | 'neededCrew'>>) => void
  sendRoster: (eventId: string, staffIds?: string[]) => void
  nudgeCrew: (eventId: string, staffId: string) => void
  respondToRoster: (eventId: string, staffId: string, answer: 'confirmed' | 'declined') => void
  tickChecklist: (eventId: string, staffId: string, item: string, on: boolean) => void
  addPhoto: (eventId: string, staffId: string) => void
  submitReport: (eventId: string, staffId: string, report: Omit<Report, 'submittedAt'>) => void
  chaseReport: (eventId: string, staffId: string) => void

  requestAvailability: (weekStartDate: string, staffIds: string[]) => void
  setAvailability: (weekStartDate: string, staffId: string, days: Record<string, Avail>) => void
  nudgeAvailability: (weekStartDate: string, staffId: string) => void

  logMaintenance: (entry: Omit<MaintenanceLog, 'id' | 'at'> & { at?: string }) => void
  markEquipmentReturned: (id: string) => void
  updateStaff: (id: string, patch: Partial<Staff>) => void
  addStaff: (s: Omit<Staff, 'id'>) => string
}

export type Store = State & Actions

function initial(): State {
  return {
    staff: structuredClone(seed.staff),
    trailers: structuredClone(seed.trailers),
    cars: structuredClone(seed.cars),
    equipment: structuredClone(seed.equipment),
    events: structuredClone(seed.events),
    availability: structuredClone(seed.availability),
    messages: structuredClone(seed.messages),
    maintenanceLog: structuredClone(seed.maintenanceLog),
    clock: NOW,
  }
}

let seq = 1000
const nid = (p: string) => `${p}${++seq}`

function advance(clock: string, minutes: number): string {
  const [d, t] = clock.split('T')
  const m = toMin(t.slice(0, 5)) + minutes
  if (m >= 1440) return `${d}T23:59`
  return `${d}T${fromMin(m)}`
}

export function leaveTime(arrival: string, mins: number): string {
  return fromMin(roundDown5(toMin(arrival) - mins - 15))
}

export const useStore = create<Store>()(
  persist(
    (set, get) => ({
      ...initial(),

      tick: () => {
        const next = advance(get().clock, 1 + Math.floor(Math.random() * 3))
        set({ clock: next })
        return next
      },

      reset: () => set(initial()),

      assignStaff: (eventId, staffId) =>
        set((s) => ({
          events: s.events.map((e) => {
            if (e.id !== eventId || e.runSheet.team.includes(staffId)) return e
            const team = [...e.runSheet.team, staffId]
            return {
              ...e,
              runSheet: { ...e.runSheet, team, leave: e.runSheet.leave ?? leaveTime(e.arrival, e.mins) },
              crewStatus: { ...e.crewStatus, [staffId]: 'unsent' },
              checklist: { ...e.checklist, [staffId]: [] },
              photos: { ...e.photos, [staffId]: 0 },
            }
          }),
        })),

      unassignStaff: (eventId, staffId) =>
        set((s) => ({
          events: s.events.map((e) => {
            if (e.id !== eventId) return e
            const { [staffId]: _a, ...crewStatus } = e.crewStatus
            const { [staffId]: _b, ...checklist } = e.checklist
            const { [staffId]: _c, ...photos } = e.photos
            void _a; void _b; void _c
            return { ...e, runSheet: { ...e.runSheet, team: e.runSheet.team.filter((x) => x !== staffId) }, crewStatus, checklist, photos }
          }),
        })),

      setRunSheet: (eventId, patch) =>
        set((s) => ({ events: s.events.map((e) => (e.id === eventId ? { ...e, runSheet: { ...e.runSheet, ...patch } } : e)) })),

      setEventField: (eventId, patch) =>
        set((s) => ({ events: s.events.map((e) => (e.id === eventId ? { ...e, ...patch } : e)) })),

      sendRoster: (eventId, staffIds) => {
        const at = get().tick()
        set((s) => {
          const ev = s.events.find((e) => e.id === eventId)
          if (!ev) return {}
          const ids = staffIds ?? ev.runSheet.team.filter((id) => ev.crewStatus[id] === 'unsent')
          if (!ids.length) return {}
          const crewStatus = { ...ev.crewStatus }
          for (const id of ids) crewStatus[id] = 'sent'
          const msgs: Message[] = ids.map((id) => ({
            id: nid('m'),
            at,
            to: id,
            kind: 'roster',
            eventId,
            text: `You're on a shift 🍟 ${ev.title} · LEAVE warehouse ${ev.runSheet.leave ?? '—'} · details + confirm: hq.twistabros.com.au/s/${eventId}-${id}`,
          }))
          return {
            events: s.events.map((e) => (e.id === eventId ? { ...e, crewStatus, rosterSentAt: e.rosterSentAt ?? at } : e)),
            messages: [...s.messages, ...msgs],
          }
        })
      },

      nudgeCrew: (eventId, staffId) => {
        const at = get().tick()
        set((s) => {
          const ev = s.events.find((e) => e.id === eventId)
          if (!ev) return {}
          return {
            messages: [
              ...s.messages,
              { id: nid('m'), at, to: staffId, kind: 'nudge', eventId, text: `Reminder: can you confirm ${ev.title}? Tap: hq.twistabros.com.au/s/${eventId}-${staffId}` },
            ],
          }
        })
      },

      respondToRoster: (eventId, staffId, answer) =>
        set((s) => ({
          events: s.events.map((e) => (e.id === eventId ? { ...e, crewStatus: { ...e.crewStatus, [staffId]: answer } } : e)),
        })),

      tickChecklist: (eventId, staffId, item, on) =>
        set((s) => ({
          events: s.events.map((e) => {
            if (e.id !== eventId) return e
            const cur = e.checklist[staffId] ?? []
            const next = on ? Array.from(new Set([...cur, item])) : cur.filter((x) => x !== item)
            return { ...e, checklist: { ...e.checklist, [staffId]: next } }
          }),
        })),

      addPhoto: (eventId, staffId) =>
        set((s) => ({
          events: s.events.map((e) =>
            e.id === eventId ? { ...e, photos: { ...e.photos, [staffId]: Math.min(2, (e.photos[staffId] ?? 0) + 1) } } : e,
          ),
        })),

      submitReport: (eventId, staffId, report) => {
        const at = get().tick()
        set((s) => ({
          events: s.events.map((e) => (e.id === eventId ? { ...e, reports: { ...e.reports, [staffId]: { ...report, submittedAt: at } } } : e)),
        }))
      },

      chaseReport: (eventId, staffId) => {
        const at = get().tick()
        set((s) => {
          const ev = s.events.find((e) => e.id === eventId)
          if (!ev) return {}
          return {
            messages: [
              ...s.messages,
              { id: nid('m'), at, to: staffId, kind: 'nudge', eventId, text: `Still need your report for ${ev.title}. 30 seconds: hq.twistabros.com.au/r/${eventId}-${staffId}` },
            ],
          }
        })
      },

      requestAvailability: (weekStartDate, staffIds) => {
        const at = get().tick()
        set((s) => {
          const ws = weekStart(weekStartDate)
          const existing = s.availability.find((a) => a.weekStart === ws)
          const week: AvailabilityWeek = existing ? { ...existing, requestedAt: at } : { weekStart: ws, requestedAt: at, replies: {} }
          const msgs: Message[] = staffIds.map((id) => ({
            id: nid('m'),
            at,
            to: id,
            kind: 'availability',
            text: `Which days can you work the week of ${ws}? Tap to answer: hq.twistabros.com.au/a/${ws}-${id}`,
          }))
          return {
            availability: existing ? s.availability.map((a) => (a.weekStart === ws ? week : a)) : [...s.availability, week],
            messages: [...s.messages, ...msgs],
          }
        })
      },

      setAvailability: (weekStartDate, staffId, days) => {
        const at = get().tick()
        set((s) => {
          const ws = weekStart(weekStartDate)
          const existing = s.availability.find((a) => a.weekStart === ws)
          const week: AvailabilityWeek = existing
            ? { ...existing, replies: { ...existing.replies, [staffId]: { at, days } } }
            : { weekStart: ws, requestedAt: null, replies: { [staffId]: { at, days } } }
          return { availability: existing ? s.availability.map((a) => (a.weekStart === ws ? week : a)) : [...s.availability, week] }
        })
      },

      nudgeAvailability: (weekStartDate, staffId) => {
        const at = get().tick()
        set((s) => ({
          messages: [
            ...s.messages,
            { id: nid('m'), at, to: staffId, kind: 'nudge', text: `Quick one — which days can you work the week of ${weekStartDate}? hq.twistabros.com.au/a/${weekStartDate}-${staffId}` },
          ],
        }))
      },

      logMaintenance: (entry) => {
        const at = entry.at ?? get().clock.slice(0, 10)
        set((s) => {
          const log: MaintenanceLog = { id: nid('l'), at, what: entry.what, target: entry.target, by: entry.by, cost: entry.cost, note: entry.note }
          let trailers = s.trailers
          const t = s.trailers.find((x) => x.name === entry.target || x.id === entry.target)
          if (t) {
            const patch: Partial<Trailer> = {}
            if (/gas/i.test(entry.what)) { patch.gasChecked = at; patch.status = t.status === 'gas-due' ? 'ready' : t.status }
            if (/oil/i.test(entry.what)) { patch.oilChecked = at; patch.oilEventsSince = 0 }
            if (/tyre|bearing/i.test(entry.what)) { patch.tyresChecked = at; patch.status = t.status === 'service' ? 'ready' : t.status; patch.note = undefined }
            if (/rego/i.test(entry.what)) { const d = new Date(at); d.setFullYear(d.getFullYear() + 1); patch.regoDue = d.toISOString().slice(0, 10) }
            trailers = s.trailers.map((x) => (x.id === t.id ? { ...x, ...patch } : x))
          }
          return { maintenanceLog: [log, ...s.maintenanceLog], trailers }
        })
      },

      markEquipmentReturned: (id) =>
        set((s) => ({ equipment: s.equipment.map((e) => (e.id === id ? { ...e, returned: true, where: e.kind === 'generator' ? 'Warehouse · bay A' : 'Warehouse · shelf 2' } : e)) })),

      updateStaff: (id, patch) => set((s) => ({ staff: s.staff.map((x) => (x.id === id ? { ...x, ...patch } : x)) })),

      addStaff: (st) => {
        const id = nid('s')
        set((s) => ({ staff: [...s.staff, { ...st, id }] }))
        return id
      },
    }),
    { name: 'twista-hq-v1', version: 1 },
  ),
)

/* ---------- selectors / helpers ---------- */

export type EventStatus = 'unrostered' | 'needs' | 'unconfirmed' | 'confirmed' | 'declined' | 'done'

export function eventStatus(e: Event, today: string): EventStatus {
  const team = e.runSheet.team
  if (e.date < today) return 'done'
  if (team.length === 0) return 'unrostered'
  if (team.some((id) => e.crewStatus[id] === 'declined')) return 'declined'
  if (team.length < e.neededCrew) return 'needs'
  if (team.some((id) => e.crewStatus[id] !== 'confirmed')) return 'unconfirmed'
  return 'confirmed'
}

export function trailerClashes(events: Event[], date: string): Set<string> {
  const seen = new Map<string, number>()
  for (const e of events) if (e.date === date && e.runSheet.trailerId) seen.set(e.runSheet.trailerId, (seen.get(e.runSheet.trailerId) ?? 0) + 1)
  return new Set([...seen.entries()].filter(([, n]) => n > 1).map(([id]) => id))
}

export function carClashes(events: Event[], date: string): Set<string> {
  const seen = new Map<string, number>()
  for (const e of events) if (e.date === date && e.runSheet.carId) seen.set(e.runSheet.carId, (seen.get(e.runSheet.carId) ?? 0) + 1)
  return new Set([...seen.entries()].filter(([, n]) => n > 1).map(([id]) => id))
}

export function initials(name: string): string {
  return name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
}

export function firstName(name: string): string {
  return name.split(' ')[0]
}

export function staffAvailability(av: AvailabilityWeek[], staffId: string, date: string): Avail | 'unknown' {
  const ws = weekStart(date)
  const week = av.find((a) => a.weekStart === ws)
  const r = week?.replies[staffId]
  if (!r) return 'unknown'
  return r.days[date] ?? 'no'
}

export function eventsFor(events: Event[], staffId: string, date: string): Event[] {
  return events.filter((e) => e.date === date && e.runSheet.team.includes(staffId))
}

export function overlaps(a: Event, b: Event): boolean {
  if (a.date !== b.date) return false
  const aStart = toMin(a.runSheet.leave ?? a.arrival)
  const aEnd = toMin(a.end) + 60
  const bStart = toMin(b.runSheet.leave ?? b.arrival)
  const bEnd = toMin(b.end) + 60
  return aStart < bEnd && bStart < aEnd
}

export function driveToVenue(st: Staff, e: Event): { km: number; mins: number } {
  // staff → warehouse → venue (everyone leaves from the warehouse)
  return { km: st.kmToWarehouse + e.km, mins: st.minToWarehouse + e.mins }
}

/** A run-sheet trailer/car field holds a fleet id, or `custom:<text>` typed for this event only. */
export const CUSTOM = 'custom:'
export function isCustom(id: string | null | undefined): boolean {
  return !!id && id.startsWith(CUSTOM)
}
export function trailerLabel(trailers: Trailer[], id: string | null | undefined): string | undefined {
  if (!id) return undefined
  if (id.startsWith(CUSTOM)) return id.slice(CUSTOM.length)
  return trailers.find((t) => t.id === id)?.name ?? id
}
export function carLabel(cars: Car[], id: string | null | undefined): string | undefined {
  if (!id) return undefined
  if (id.startsWith(CUSTOM)) return id.slice(CUSTOM.length)
  return cars.find((c) => c.id === id)?.name ?? id
}
/** Generator is free text on the run sheet; match it to a known unit by name when it fits. */
export function findGenerator(equipment: Equipment[], text: string | null | undefined): Equipment | undefined {
  if (!text) return undefined
  const t = text.trim().toLowerCase()
  return equipment.find((e) => e.kind === 'generator' && (e.name.toLowerCase() === t || t.includes(e.name.toLowerCase())))
}
