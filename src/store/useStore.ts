import { create } from 'zustand'
import { supabase, SITE } from '../lib/supabase'
import { covers } from '../lib/avail'
import type {
  AvailabilityWeek,
  DayTask,
  Avail,
  Car,
  CrewStatus,
  Equipment,
  Event,
  MaintenanceLog,
  Message,
  Report,
  RunSheet,
  Staff,
  Trailer,
} from '../data/types'
import { fromMin, roundDown5, toLocal, toMin, weekStart } from '../lib/date'

/* ------------------------------------------------------------------ */
/* State: the same shape the pages were built against.                 */
/* The database is the source of truth; every action writes through    */
/* and applies the same change locally so the UI never waits.          */
/* ------------------------------------------------------------------ */

export interface State {
  staff: Staff[]
  trailers: Trailer[]
  cars: Car[]
  equipment: Equipment[]
  events: Event[]
  availability: AvailabilityWeek[]
  messages: Message[]
  maintenanceLog: MaintenanceLog[]
  dayTasks: DayTask[]
  settings: Record<string, any>
  syncing: boolean
  status: 'idle' | 'loading' | 'ready' | 'error'
  error: string | null
  lastSync: string | null
}

interface Actions {
  load: () => Promise<void>
  subscribe: () => () => void
  reset: () => void
  setSetting: (key: string, value: unknown) => void
  createEvent: (e: EventInput) => Promise<string>
  updateEvent: (id: string, patch: Partial<EventInput>) => Promise<void>
  deleteEvent: (id: string) => Promise<void>
  /** Several at once. Calendar events are hidden (cancelled) so the sync doesn't bring them back; the rest are deleted. */
  deleteEvents: (ids: string[]) => Promise<void>
  addTrailer: (name: string, otherBrand?: boolean) => void
  updateTrailer: (id: string, patch: Partial<Trailer>) => void
  addCar: (name: string, tows: Car['tows']) => void
  updateCar: (id: string, patch: Partial<Car>) => void
  addEquipment: (name: string, kind: Equipment['kind'], detail: string) => void
  updateEquipment: (id: string, patch: Partial<Equipment>) => void
  deleteStaff: (id: string) => void
  deleteStaffMany: (ids: string[]) => void
  deleteTrailer: (id: string) => void
  deleteCar: (id: string) => void
  deleteEquipment: (id: string) => void
  syncNow: () => Promise<void>
  recalcDriveTimes: (staffId?: string) => Promise<string>
  /** email staff their staff-app link; returns who got it and who didn't */
  emailStaffLinks: (ids: string[]) => Promise<EmailResult>
  /** send a sample link email to the signed-in admin */
  emailTest: () => Promise<EmailResult>
  saveEmailSettings: (apiKey: string, from: string, replyTo: string) => Promise<string | null>

  assignStaff: (eventId: string, staffId: string) => void
  unassignStaff: (eventId: string, staffId: string) => void
  reorderTeam: (eventId: string, order: string[]) => void
  setRunSheet: (eventId: string, patch: Partial<RunSheet>) => void
  setEventField: (eventId: string, patch: Partial<Pick<Event, 'priorityNotes' | 'managementNotes' | 'mapAttached' | 'neededCrew'>>) => void
  /** the second, third… car on an event (the first is runSheet.carId) */
  setExtraCars: (eventId: string, cars: string[]) => void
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
  addDayTask: (date: string, text: string) => void
  toggleDayTask: (id: string) => void
  renameDayTask: (id: string, text: string) => void
  removeDayTask: (id: string) => void
  /** Day-view tick: the team confirmed by phone/in person. */
  setEventConfirmed: (eventId: string, on: boolean) => void
  updateStaff: (id: string, patch: Partial<Staff>) => void
  addStaff: (s: Omit<Staff, 'id'>) => string
}

export type Store = State & Actions

export interface EventInput {
  title: string; date: string; start: string; end: string; venue: string; address: string; suburb: string; type: Event['type']
  crowd: number | null; arrival: string; closing: string; neededCrew: number; km: number; mins: number
}

/* ---------- row ↔ type mapping ---------- */

type Row = Record<string, any>

/** Extra cars are kept as a JSON list inside auto_plan (the one free-form field on an event that the calendar sync carries forward). */
function parseExtraCars(v: unknown): string[] {
  if (typeof v !== 'string' || !v) return []
  try {
    const x = JSON.parse(v) as unknown
    return Array.isArray(x) ? x.filter((y): y is string => typeof y === 'string' && y !== '') : []
  } catch {
    return []
  }
}

const t5 = (t: string | null | undefined) => (t ? String(t).slice(0, 5) : null)
const d10 = (d: string | null | undefined) => (d ? String(d).slice(0, 10) : '')
const nowIso = () => new Date().toISOString()
const localNow = () => toLocal(new Date()) as string

export type EmailResult = { sent?: { id?: string; name?: string; to: string }[]; failed?: { id: string; name: string; error: string }[]; error?: string }
async function callEmail(body: object): Promise<EmailResult> {
  try {
    const { data, error } = await db.functions.invoke('email-staff-link', { body })
    if (data) return data as EmailResult
    // a non-2xx still carries our { error } body
    const ctx = (error as { context?: Response } | null)?.context
    const j = ctx ? await ctx.json().catch(() => null) : null
    return { error: j?.error ?? error?.message ?? 'no response' }
  } catch (e) {
    return { error: (e as Error).message }
  }
}

function mapStaff(r: Row): Staff {
  return {
    id: r.id, name: r.name, phone: r.phone ?? '', email: r.email ?? '', dob: r.dob ?? null, gender: r.gender ?? null, linkEmailedAt: r.link_emailed_at ?? null, suburb: r.suburb ?? '', kmToWarehouse: r.km_to_warehouse ?? 0, minToWarehouse: r.min_to_warehouse ?? 0,
    roles: r.roles ?? [], since: r.since ?? '', licence: r.licence ?? '', usualDays: r.usual_days ?? '', notes: r.notes ?? '', active: !!r.active,
    reliability: r.reliability ?? null, trial: !!r.trial, linkToken: r.link_token, photoUrl: r.photo_url ?? null, usualWeek: r.usual_avail ?? {},
  }
}
function mapTrailer(r: Row): Trailer {
  return {
    id: r.id, name: r.name, otherBrand: !!r.other_brand, needsGenerator: r.needs_generator !== false, gasChecked: d10(r.gas_checked), oilChecked: d10(r.oil_checked), oilEventsSince: r.oil_events_since ?? 0,
    tyresChecked: d10(r.tyres_checked), regoDue: d10(r.rego_due), gasCompliance: d10(r.gas_compliance), status: r.status, note: r.note ?? undefined,
  }
}
function mapCar(r: Row): Car {
  return { id: r.id, name: r.name, tows: r.tows, regoDue: d10(r.rego_due), serviceKm: r.service_km ?? 0, odometer: r.odometer ?? 0, tyres: r.tyres, fuelCard: r.fuel_card ?? '' }
}
function mapEquipment(r: Row): Equipment {
  return { id: r.id, name: r.name, kind: r.kind, detail: r.detail ?? '', where: r.where_now ?? '', returned: !!r.returned, fuel: r.fuel ?? undefined, service: r.service, note: r.note ?? undefined }
}
function mapEvent(r: Row, crew: Row[]): Event {
  const mine = crew.filter((c) => c.event_id === r.id).sort((a, b) => a.position - b.position || String(a.created_at).localeCompare(String(b.created_at)))
  const crewStatus: Record<string, CrewStatus> = {}
  const checklist: Record<string, string[]> = {}
  const photos: Record<string, number> = {}
  const photoUrls: Record<string, string[]> = {}
  const reports: Record<string, Report | undefined> = {}
  const crewTokens: Record<string, string> = {}
  const leftAt: Record<string, string> = {}
  const clock: NonNullable<Event['clock']> = {}
  const packupUrls: Record<string, string[]> = {}
  for (const c of mine) {
    crewStatus[c.staff_id] = c.status
    checklist[c.staff_id] = c.checklist ?? []
    photos[c.staff_id] = (c.photo_urls ?? []).filter(Boolean).length
    photoUrls[c.staff_id] = (c.photo_urls ?? []).filter(Boolean)
    packupUrls[c.staff_id] = (c.packup_urls ?? []).filter(Boolean)
    if (c.clock_on_at) clock[c.staff_id] = { on: toLocal(c.clock_on_at), off: toLocal(c.clock_off_at), onM: c.clock_on_distance_m ?? null, offM: c.clock_off_distance_m ?? null }
    crewTokens[c.staff_id] = c.token
    if (c.left_at) leftAt[c.staff_id] = toLocal(c.left_at) as string
    reports[c.staff_id] = c.report_submitted_at
      ? { start: t5(c.report_start) ?? '', end: t5(c.report_end) ?? '', sales: Number(c.report_sales ?? 0), notes: c.report_notes ?? '', submittedAt: toLocal(c.report_submitted_at) as string,
          trailer: c.report_trailer ?? null, cash: c.report_cash != null ? Number(c.report_cash) : null, eft: c.report_eft != null ? Number(c.report_eft) : null, eodAt: toLocal(c.report_eod_at) }
      : undefined
  }
  return {
    // A title typed on the website is kept beside the calendar's own and shown in its place. Google Calendar is never changed.
    id: r.id, title: (r.auto_plan?.customTitle as string | undefined)?.trim() || r.title, date: d10(r.date), start: t5(r.start_time) ?? '', end: t5(r.end_time) ?? '', venue: r.venue ?? '', address: r.address ?? '', suburb: r.suburb ?? '',
    km: r.km ?? 0, mins: r.mins ?? 0, type: r.type, crowd: r.crowd ?? null, arrival: t5(r.arrival) ?? (t5(r.start_time) ?? ''), closing: t5(r.closing) ?? (t5(r.end_time) ?? ''),
    neededCrew: r.needed_crew ?? 2,
    runSheet: {
      team: mine.map((c) => c.staff_id),
      leave: t5(r.leave_time),
      trailerId: r.trailer_custom ? CUSTOM + r.trailer_custom : r.trailer_id ?? null,
      trailerExtra: (r.trailer_extra ?? []) as string[],
      carId: r.car_custom ? CUSTOM + r.car_custom : r.car_id ?? null,
      potato: r.potato ?? null,
      price: r.price ?? null,
      lights: r.lights ?? null,
      generatorId: r.generator ?? null,
    },
    priorityNotes: r.priority_notes ?? '', managementNotes: r.management_notes ?? '', mapAttached: !!r.map_url,
    crewStatus, rosterSentAt: toLocal(r.roster_sent_at), confirmedAt: toLocal(r.confirmed_at), checklist, photos, photoUrls, reports, multiDayOf: r.multi_day_of ?? undefined, extraCars: parseExtraCars(r.auto_plan?.extraCars), crewTokens, leftAt, clock, packupUrls, source: r.source, autoPlan: r.auto_plan ?? undefined,
  }
}
function mapAvailability(reqs: Row[], rows: Row[]): AvailabilityWeek[] {
  const weeks = new Map<string, AvailabilityWeek>()
  for (const q of reqs) weeks.set(d10(q.week_start), { weekStart: d10(q.week_start), requestedAt: toLocal(q.requested_at), replies: {} })
  for (const a of rows) {
    const ws = d10(a.week_start)
    if (!weeks.has(ws)) weeks.set(ws, { weekStart: ws, requestedAt: null, replies: {} })
    weeks.get(ws)!.replies[a.staff_id] = { at: toLocal(a.replied_at) as string, days: a.days ?? {} }
  }
  return [...weeks.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart))
}
function mapMessage(r: Row): Message {
  return { id: r.id, at: toLocal(r.at) as string, to: r.to_all ? 'all' : r.to_staff ?? '', kind: r.kind, text: r.body, eventId: r.event_id ?? undefined }
}
function mapDayTask(r: Row): DayTask {
  return { id: r.id, date: r.date, text: r.text, done: !!r.done, position: r.position ?? 0 }
}
function mapLog(r: Row): MaintenanceLog {
  return { id: r.id, at: d10(r.at), what: r.what, target: r.target, by: r.by ?? '', cost: r.cost != null ? Number(r.cost) : undefined, note: r.note ?? undefined }
}

/* ---------- write helpers ---------- */

function fail(where: string) {
  return (res: { error: { message: string } | null }) => {
    if (res.error) {
      console.error(`[hq] ${where}:`, res.error.message)
      useStore.setState({ error: `${where}: ${res.error.message}` })
    }
  }
}
const db = supabase

export function leaveTime(arrival: string, mins: number): string {
  return fromMin(roundDown5(toMin(arrival) - mins - 15))
}

const runSheetRow = (patch: Partial<RunSheet>): Row => {
  const r: Row = {}
  if ('leave' in patch) r.leave_time = patch.leave ?? null
  if ('trailerId' in patch) {
    r.trailer_id = patch.trailerId && !isCustom(patch.trailerId) ? patch.trailerId : null
    r.trailer_custom = patch.trailerId && isCustom(patch.trailerId) ? patch.trailerId.slice(CUSTOM.length) : null
  }
  if ('trailerExtra' in patch) r.trailer_extra = patch.trailerExtra ?? []
  if ('carId' in patch) {
    r.car_id = patch.carId && !isCustom(patch.carId) ? patch.carId : null
    r.car_custom = patch.carId && isCustom(patch.carId) ? patch.carId.slice(CUSTOM.length) : null
  }
  if ('potato' in patch) r.potato = patch.potato ?? null
  if ('price' in patch) r.price = patch.price ?? null
  if ('lights' in patch) r.lights = patch.lights ?? null
  if ('generatorId' in patch) r.generator = patch.generatorId ?? null
  return r
}

let seq = 1
const localId = (p: string) => `${p}_${Date.now().toString(36)}${(seq++).toString(36)}`

/* ---------- the store ---------- */

export const useStore = create<Store>()((set, get) => ({
  staff: [], trailers: [], cars: [], equipment: [], events: [], availability: [], messages: [], maintenanceLog: [], dayTasks: [], settings: {}, syncing: false,
  status: 'idle', error: null, lastSync: null,

  load: async () => {
    if (get().status === 'idle') set({ status: 'loading' })
    const [st, tr, ca, eq, ev, cr, ar, av, ms, ml, se, dt] = await Promise.all([
      db.from('staff').select('*').order('name'),
      db.from('trailers').select('*').order('sort'),
      db.from('cars').select('*').order('sort'),
      db.from('equipment').select('*').order('name'),
      db.from('events').select('*').eq('cancelled', false).order('date').order('start_time'),
      db.from('event_crew').select('*'),
      db.from('availability_requests').select('*'),
      db.from('availability').select('*'),
      db.from('messages').select('*').order('at'),
      db.from('maintenance_log').select('*').order('at', { ascending: false }),
      db.from('settings').select('*'),
      db.from('day_checklist').select('*').order('position').order('created_at'),
    ])
    const err = [st, tr, ca, eq, ev, cr, ar, av, ms, ml, se, dt].find((x) => x.error)?.error
    if (err) {
      set({ status: 'error', error: err.message })
      return
    }
    const crew = cr.data ?? []
    set({
      staff: (st.data ?? []).map(mapStaff),
      trailers: (tr.data ?? []).map(mapTrailer),
      cars: (ca.data ?? []).map(mapCar),
      equipment: (eq.data ?? []).map(mapEquipment),
      events: (ev.data ?? []).map((r) => mapEvent(r, crew)),
      availability: mapAvailability(ar.data ?? [], av.data ?? []),
      messages: (ms.data ?? []).map(mapMessage),
      maintenanceLog: (ml.data ?? []).map(mapLog),
      dayTasks: (dt.data ?? []).map(mapDayTask),
      settings: Object.fromEntries((se.data ?? []).map((r: Row) => [r.key, r.value])),
      status: 'ready', error: null, lastSync: localNow(),
    })
  },

  subscribe: () => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const channel = db
      .channel('hq-changes')
      .on('postgres_changes', { event: '*', schema: 'public' }, () => {
        if (timer) clearTimeout(timer)
        timer = setTimeout(() => void get().load(), 400)
      })
      .subscribe()
    return () => {
      if (timer) clearTimeout(timer)
      void db.removeChannel(channel)
    }
  },

  reset: () => void get().load(),

  setSetting: (key, value) => {
    set((s) => ({ settings: { ...s.settings, [key]: value } }))
    void db.from('settings').upsert({ key, value }).then(fail('settings'))
  },

  createEvent: async (e) => {
    const id = crypto.randomUUID()
    const res = await db.from('events').insert({
      id, source: 'manual', title: e.title, date: e.date, start_time: e.start, end_time: e.end, venue: e.venue, address: e.address, suburb: e.suburb, type: e.type,
      crowd: e.crowd, arrival: e.arrival, closing: e.closing, needed_crew: e.neededCrew, km: e.km, mins: e.mins,
    })
    fail('add event')(res)
    await get().load()
    if (!e.km && e.address) void get().syncNow()
    return id
  },

  updateEvent: async (id, p) => {
    const r: Row = {}
    const cur = get().events.find((e) => e.id === id)
    if ('title' in p) {
      // Calendar events: the sync copies the calendar's title back into the title column every few minutes,
      // so a website title lives in auto_plan.customTitle, which the sync carries forward untouched.
      if (cur?.source === 'gcal') r.auto_plan = { ...(cur.autoPlan ?? {}), customTitle: p.title ?? '' }
      else r.title = p.title
    }
    if ('date' in p) r.date = p.date
    if ('start' in p) r.start_time = p.start
    if ('end' in p) r.end_time = p.end
    if ('venue' in p) r.venue = p.venue
    if ('address' in p) r.address = p.address
    if ('suburb' in p) r.suburb = p.suburb
    if ('type' in p) r.type = p.type
    if ('crowd' in p) r.crowd = p.crowd
    if ('arrival' in p) r.arrival = p.arrival
    if ('closing' in p) r.closing = p.closing
    if ('neededCrew' in p) r.needed_crew = p.neededCrew
    if ('km' in p) r.km = p.km
    if ('mins' in p) r.mins = p.mins
    fail('edit event')(await db.from('events').update(r).eq('id', id))
    await get().load()
  },

  deleteEvents: async (ids) => {
    if (!ids.length) return
    const gone = new Set(ids)
    const evs = get().events.filter((e) => gone.has(e.id))
    const gcal = evs.filter((e) => e.source === 'gcal').map((e) => e.id)
    const rest = evs.filter((e) => e.source !== 'gcal').map((e) => e.id)
    set((s) => ({ events: s.events.filter((e) => !gone.has(e.id)) }))
    if (gcal.length) fail('delete events')(await db.from('events').update({ cancelled: true, removed_at: nowIso() }).in('id', gcal))
    if (rest.length) fail('delete events')(await db.from('events').delete().in('id', rest))
    await get().load()
  },
  deleteEvent: async (id) => {
    const ev = get().events.find((e) => e.id === id)
    set((s) => ({ events: s.events.filter((e) => e.id !== id) }))
    // calendar events are hidden (cancelled) rather than deleted, so the sync doesn't bring them back
    fail('delete event')(ev?.source === 'gcal' ? await db.from('events').update({ cancelled: true, removed_at: nowIso() }).eq('id', id) : await db.from('events').delete().eq('id', id))
    await get().load()
  },

  addTrailer: (name, otherBrand = false) => {
    const id = crypto.randomUUID()
    set((s) => ({ trailers: [...s.trailers, { id, name, otherBrand, needsGenerator: true, gasChecked: '', oilChecked: '', oilEventsSince: 0, tyresChecked: '', regoDue: '', gasCompliance: '', status: 'ready' }] }))
    void db.from('trailers').insert({ id, name, other_brand: otherBrand, sort: get().trailers.length }).then(fail('add trailer'))
  },

  updateTrailer: (id, patch) => {
    set((s) => ({ trailers: s.trailers.map((t) => (t.id === id ? { ...t, ...patch } : t)) }))
    const r: Row = {}
    if ('name' in patch) r.name = patch.name
    if ('otherBrand' in patch) r.other_brand = !!patch.otherBrand
    if ('needsGenerator' in patch) r.needs_generator = patch.needsGenerator !== false
    if ('status' in patch) r.status = patch.status
    if ('note' in patch) r.note = patch.note ?? null
    if ('gasChecked' in patch) r.gas_checked = patch.gasChecked || null
    if ('oilChecked' in patch) r.oil_checked = patch.oilChecked || null
    if ('tyresChecked' in patch) r.tyres_checked = patch.tyresChecked || null
    if ('regoDue' in patch) r.rego_due = patch.regoDue || null
    if ('gasCompliance' in patch) r.gas_compliance = patch.gasCompliance || null
    void db.from('trailers').update(r).eq('id', id).then(fail('trailer'))
  },

  addCar: (name, tows) => {
    const id = crypto.randomUUID()
    set((s) => ({ cars: [...s.cars, { id, name, tows, regoDue: '', serviceKm: 0, odometer: 0, tyres: 'ok', fuelCard: '' }] }))
    void db.from('cars').insert({ id, name, tows, sort: get().cars.length }).then(fail('add car'))
  },

  updateCar: (id, patch) => {
    set((s) => ({ cars: s.cars.map((c) => (c.id === id ? { ...c, ...patch } : c)) }))
    const r: Row = {}
    if ('name' in patch) r.name = patch.name
    if ('tows' in patch) r.tows = patch.tows
    if ('regoDue' in patch) r.rego_due = patch.regoDue || null
    if ('serviceKm' in patch) r.service_km = patch.serviceKm
    if ('odometer' in patch) r.odometer = patch.odometer
    if ('tyres' in patch) r.tyres = patch.tyres
    if ('fuelCard' in patch) r.fuel_card = patch.fuelCard
    void db.from('cars').update(r).eq('id', id).then(fail('car'))
  },

  addEquipment: (name, kind, detail) => {
    const id = crypto.randomUUID()
    const where = kind === 'generator' ? 'Warehouse · bay A' : 'Warehouse · shelf 2'
    set((s) => ({ equipment: [...s.equipment, { id, name, kind, detail, where, returned: true, service: 'ok' }] }))
    void db.from('equipment').insert({ id, name, kind, detail, where_now: where }).then(fail('add equipment'))
  },

  updateEquipment: (id, patch) => {
    set((s) => ({ equipment: s.equipment.map((e) => (e.id === id ? { ...e, ...patch } : e)) }))
    const r: Row = {}
    if ('name' in patch) r.name = patch.name
    if ('kind' in patch) r.kind = patch.kind
    if ('detail' in patch) r.detail = patch.detail
    if ('where' in patch) r.where_now = patch.where
    if ('returned' in patch) r.returned = patch.returned
    if ('fuel' in patch) r.fuel = patch.fuel ?? null
    if ('service' in patch) r.service = patch.service
    if ('note' in patch) r.note = patch.note ?? null
    void db.from('equipment').update(r).eq('id', id).then(fail('equipment'))
  },

  deleteStaff: (id) => {
    set((s) => ({ staff: s.staff.filter((x) => x.id !== id), events: s.events.map((e) => (e.runSheet.team.includes(id) ? { ...e, runSheet: { ...e.runSheet, team: e.runSheet.team.filter((x) => x !== id) } } : e)) }))
    void db.from('staff').delete().eq('id', id).then(fail('delete staff'))
  },
  deleteStaffMany: (ids) => {
    if (!ids.length) return
    const gone = new Set(ids)
    set((s) => ({ staff: s.staff.filter((x) => !gone.has(x.id)), events: s.events.map((e) => (e.runSheet.team.some((x) => gone.has(x)) ? { ...e, runSheet: { ...e.runSheet, team: e.runSheet.team.filter((x) => !gone.has(x)) } } : e)) }))
    void db.from('staff').delete().in('id', ids).then(fail('delete staff'))
  },
  deleteTrailer: (id) => {
    set((s) => ({ trailers: s.trailers.filter((x) => x.id !== id) }))
    void db.from('trailers').delete().eq('id', id).then(fail('delete trailer'))
  },
  deleteCar: (id) => {
    set((s) => ({ cars: s.cars.filter((x) => x.id !== id) }))
    void db.from('cars').delete().eq('id', id).then(fail('delete car'))
  },
  deleteEquipment: (id) => {
    set((s) => ({ equipment: s.equipment.filter((x) => x.id !== id) }))
    void db.from('equipment').delete().eq('id', id).then(fail('delete equipment'))
  },

  syncNow: async () => {
    set({ syncing: true })
    try {
      const { data, error } = await db.functions.invoke('sync-calendar', { body: {} })
      const state = data ?? { status: 'error', error: error?.message ?? 'no response', last_at: nowIso() }
      set((s) => ({ settings: { ...s.settings, gcal_sync: state } }))
    } catch (e) {
      set((s) => ({ settings: { ...s.settings, gcal_sync: { status: 'error', error: (e as Error).message, last_at: nowIso() } } }))
    }
    set({ syncing: false })
    await get().load()
  },

  emailStaffLinks: async (ids) => {
    const r = await callEmail({ staff_ids: ids })
    const at = nowIso()
    const ok = new Set((r.sent ?? []).map((x) => x.id))
    if (ok.size) set((s) => ({ staff: s.staff.map((x) => (ok.has(x.id) ? { ...x, linkEmailedAt: at } : x)) }))
    return r
  },
  emailTest: () => callEmail({ test: true }),
  saveEmailSettings: async (apiKey, from, replyTo) => {
    const { data, error } = await db.rpc('email_settings_set', { p_api_key: apiKey, p_from: from, p_reply_to: replyTo })
    if (error) return error.message
    set((s) => ({ settings: { ...s.settings, email: data } }))
    return null
  },

  recalcDriveTimes: async (staffId) => {
    const { data, error } = await db.functions.invoke('drive-times', { body: staffId ? { staff_id: staffId } : {} })
    await get().load()
    if (error) return error.message
    return data?.error ? String(data.error) : `Updated ${data?.updated ?? 0}`
  },

  assignStaff: (eventId, staffId) => {
    const ev = get().events.find((e) => e.id === eventId)
    if (!ev || ev.runSheet.team.includes(staffId)) return
    const leave = ev.runSheet.leave ?? leaveTime(ev.arrival, ev.mins)
    set((s) => ({
      events: s.events.map((e) =>
        e.id !== eventId ? e : {
          ...e,
          runSheet: { ...e.runSheet, team: [...e.runSheet.team, staffId], leave },
          crewStatus: { ...e.crewStatus, [staffId]: 'unsent' },
          checklist: { ...e.checklist, [staffId]: [] },
          photos: { ...e.photos, [staffId]: 0 },
        }),
    }))
    void (async () => {
      const res = await db.from('event_crew').insert({ event_id: eventId, staff_id: staffId, position: ev.runSheet.team.length }).select('token').single()
      fail('assign')(res)
      if (res.data?.token) set((s) => ({ events: s.events.map((e) => (e.id === eventId ? { ...e, crewTokens: { ...e.crewTokens, [staffId]: res.data!.token } } : e)) }))
      if (!ev.runSheet.leave) fail('leave')(await db.from('events').update({ leave_time: leave }).eq('id', eventId))
    })()
  },

  unassignStaff: (eventId, staffId) => {
    set((s) => ({
      events: s.events.map((e) => {
        if (e.id !== eventId) return e
        const { [staffId]: _a, ...crewStatus } = e.crewStatus
        const { [staffId]: _b, ...checklist } = e.checklist
        const { [staffId]: _c, ...photos } = e.photos
        void _a; void _b; void _c
        return { ...e, runSheet: { ...e.runSheet, team: e.runSheet.team.filter((x) => x !== staffId) }, crewStatus, checklist, photos }
      }),
    }))
    void db.from('event_crew').delete().match({ event_id: eventId, staff_id: staffId }).then(fail('unassign'))
  },

  reorderTeam: (eventId, order) => {
    set((s) => ({ events: s.events.map((e) => (e.id === eventId ? { ...e, runSheet: { ...e.runSheet, team: order } } : e)) }))
    void (async () => {
      for (let i = 0; i < order.length; i++) fail('reorder')(await db.from('event_crew').update({ position: i }).match({ event_id: eventId, staff_id: order[i] }))
    })()
  },

  setRunSheet: (eventId, patch) => {
    set((s) => ({ events: s.events.map((e) => (e.id === eventId ? { ...e, runSheet: { ...e.runSheet, ...patch } } : e)) }))
    void db.from('events').update(runSheetRow(patch)).eq('id', eventId).then(fail('run sheet'))
  },

  setExtraCars: (eventId, list) => {
    const cur = get().events.find((e) => e.id === eventId)
    if (!cur) return
    const clean = list.filter(Boolean)
    const names = clean.map((v) => carLabel(get().cars, v) ?? '').filter(Boolean).join(', ')
    // extraCarNames is the same list in words, so the staff shift page can show it without looking cars up
    const autoPlan = { ...(cur.autoPlan ?? {}), extraCars: JSON.stringify(clean), extraCarNames: names }
    set((s) => ({ events: s.events.map((e) => (e.id === eventId ? { ...e, extraCars: clean, autoPlan } : e)) }))
    void db.from('events').update({ auto_plan: autoPlan }).eq('id', eventId).then(fail('save cars'))
  },
  setEventField: (eventId, patch) => {
    set((s) => ({ events: s.events.map((e) => (e.id === eventId ? { ...e, ...patch } : e)) }))
    const r: Row = {}
    if ('priorityNotes' in patch) r.priority_notes = patch.priorityNotes
    if ('managementNotes' in patch) r.management_notes = patch.managementNotes
    if ('neededCrew' in patch) r.needed_crew = patch.neededCrew
    if ('mapAttached' in patch) r.map_url = patch.mapAttached ? 'attached://map' : null
    void db.from('events').update(r).eq('id', eventId).then(fail('event'))
  },

  sendRoster: (eventId, staffIds) => {
    const ev = get().events.find((e) => e.id === eventId)
    if (!ev) return
    const ids = staffIds ?? ev.runSheet.team.filter((id) => ev.crewStatus[id] === 'unsent')
    if (!ids.length) return
    const at = localNow()
    const msgs: Message[] = ids.map((id) => ({
      id: localId('m'), at, to: id, kind: 'roster', eventId,
      text: `You're on a shift 🍟 ${ev.title} · LEAVE warehouse ${ev.runSheet.leave ?? '—'} · details + confirm: ${SITE}/s/${ev.crewTokens?.[id] ?? '…'}`,
    }))
    set((s) => ({
      events: s.events.map((e) => (e.id === eventId ? { ...e, crewStatus: { ...e.crewStatus, ...Object.fromEntries(ids.map((id) => [id, 'sent' as const])) }, rosterSentAt: e.rosterSentAt ?? at } : e)),
      messages: [...s.messages, ...msgs],
    }))
    void (async () => {
      fail('send roster')(await db.from('event_crew').update({ status: 'sent' }).eq('event_id', eventId).in('staff_id', ids).eq('status', 'unsent'))
      if (!ev.rosterSentAt) fail('send roster')(await db.from('events').update({ roster_sent_at: nowIso() }).eq('id', eventId))
      fail('send roster')(await db.from('messages').insert(msgs.map((m) => ({ to_staff: m.to, kind: m.kind, body: m.text, event_id: eventId, status: 'queued' }))))
    })()
  },

  nudgeCrew: (eventId, staffId) => {
    const ev = get().events.find((e) => e.id === eventId)
    if (!ev) return
    const m: Message = { id: localId('m'), at: localNow(), to: staffId, kind: 'nudge', eventId, text: `Reminder: can you confirm ${ev.title}? Tap: ${SITE}/s/${ev.crewTokens?.[staffId] ?? '…'}` }
    set((s) => ({ messages: [...s.messages, m] }))
    void db.from('messages').insert({ to_staff: staffId, kind: 'nudge', body: m.text, event_id: eventId, status: 'queued' }).then(fail('nudge'))
  },

  respondToRoster: (eventId, staffId, answer) => {
    set((s) => ({ events: s.events.map((e) => (e.id === eventId ? { ...e, crewStatus: { ...e.crewStatus, [staffId]: answer } } : e)) }))
    void db.from('event_crew').update({ status: answer }).match({ event_id: eventId, staff_id: staffId }).then(fail('respond'))
  },

  tickChecklist: (eventId, staffId, item, on) => {
    const cur = get().events.find((e) => e.id === eventId)?.checklist[staffId] ?? []
    const next = on ? Array.from(new Set([...cur, item])) : cur.filter((x) => x !== item)
    set((s) => ({ events: s.events.map((e) => (e.id === eventId ? { ...e, checklist: { ...e.checklist, [staffId]: next } } : e)) }))
    void db.from('event_crew').update({ checklist: next }).match({ event_id: eventId, staff_id: staffId }).then(fail('checklist'))
  },

  addPhoto: (eventId, staffId) => {
    const n = Math.min(2, (get().events.find((e) => e.id === eventId)?.photos[staffId] ?? 0) + 1)
    set((s) => ({ events: s.events.map((e) => (e.id === eventId ? { ...e, photos: { ...e.photos, [staffId]: n } } : e)) }))
    void db.from('event_crew').update({ photo_urls: Array.from({ length: n }, (_, i) => `attached://photo-${i + 1}`) }).match({ event_id: eventId, staff_id: staffId }).then(fail('photo'))
  },

  submitReport: (eventId, staffId, report) => {
    const at = localNow()
    set((s) => ({ events: s.events.map((e) => (e.id === eventId ? { ...e, reports: { ...e.reports, [staffId]: { ...report, submittedAt: at } } } : e)) }))
    void db.from('event_crew').update({ report_start: report.start, report_end: report.end, report_sales: report.sales, report_notes: report.notes, report_submitted_at: nowIso() })
      .match({ event_id: eventId, staff_id: staffId }).then(fail('report'))
  },

  chaseReport: (eventId, staffId) => {
    const ev = get().events.find((e) => e.id === eventId)
    if (!ev) return
    const m: Message = { id: localId('m'), at: localNow(), to: staffId, kind: 'nudge', eventId, text: `Still need your report for ${ev.title}. 30 seconds: ${SITE}/r/${ev.crewTokens?.[staffId] ?? '…'}` }
    set((s) => ({ messages: [...s.messages, m] }))
    void db.from('messages').insert({ to_staff: staffId, kind: 'nudge', body: m.text, event_id: eventId, status: 'queued' }).then(fail('chase'))
  },

  requestAvailability: (weekStartDate, staffIds) => {
    const ws = weekStart(weekStartDate)
    const at = localNow()
    const tokens = Object.fromEntries(get().staff.map((s) => [s.id, s.linkToken ?? '…']))
    const msgs: Message[] = staffIds.map((id) => ({ id: localId('m'), at, to: id, kind: 'availability', text: `When can you work the week of ${ws}? Tap to answer: ${SITE}/a/${ws}/${tokens[id]}` }))
    set((s) => {
      const existing = s.availability.find((a) => a.weekStart === ws)
      const week: AvailabilityWeek = existing ? { ...existing, requestedAt: at } : { weekStart: ws, requestedAt: at, replies: {} }
      return { availability: existing ? s.availability.map((a) => (a.weekStart === ws ? week : a)) : [...s.availability, week], messages: [...s.messages, ...msgs] }
    })
    void (async () => {
      fail('availability')(await db.from('availability_requests').upsert({ week_start: ws, requested_at: nowIso() }))
      fail('availability')(await db.from('messages').insert(msgs.map((m) => ({ to_staff: m.to, kind: 'availability', body: m.text, status: 'queued' }))))
    })()
  },

  setAvailability: (weekStartDate, staffId, days) => {
    const ws = weekStart(weekStartDate)
    const at = localNow()
    set((s) => {
      const existing = s.availability.find((a) => a.weekStart === ws)
      const week: AvailabilityWeek = existing ? { ...existing, replies: { ...existing.replies, [staffId]: { at, days } } } : { weekStart: ws, requestedAt: null, replies: { [staffId]: { at, days } } }
      return { availability: existing ? s.availability.map((a) => (a.weekStart === ws ? week : a)) : [...s.availability, week] }
    })
    void db.from('availability').upsert({ week_start: ws, staff_id: staffId, days, replied_at: nowIso() }).then(fail('availability'))
  },

  nudgeAvailability: (weekStartDate, staffId) => {
    const tok = get().staff.find((s) => s.id === staffId)?.linkToken ?? '…'
    const m: Message = { id: localId('m'), at: localNow(), to: staffId, kind: 'nudge', text: `Quick one — when can you work the week of ${weekStartDate}? ${SITE}/a/${weekStartDate}/${tok}` }
    set((s) => ({ messages: [...s.messages, m] }))
    void db.from('messages').insert({ to_staff: staffId, kind: 'nudge', body: m.text, status: 'queued' }).then(fail('nudge'))
  },

  logMaintenance: (entry) => {
    const at = entry.at ?? localNow().slice(0, 10)
    const log: MaintenanceLog = { id: localId('l'), at, what: entry.what, target: entry.target, by: entry.by, cost: entry.cost, note: entry.note }
    const t = get().trailers.find((x) => x.name === entry.target || x.id === entry.target)
    const patch: Partial<Trailer> = {}
    const row: Row = {}
    if (t) {
      if (/gas/i.test(entry.what)) { patch.gasChecked = at; row.gas_checked = at; if (t.status === 'gas-due') { patch.status = 'ready'; row.status = 'ready' } }
      if (/oil/i.test(entry.what)) { patch.oilChecked = at; patch.oilEventsSince = 0; row.oil_checked = at; row.oil_events_since = 0 }
      if (/tyre|bearing/i.test(entry.what)) { patch.tyresChecked = at; row.tyres_checked = at; if (t.status === 'service') { patch.status = 'ready'; patch.note = undefined; row.status = 'ready'; row.note = null } }
      if (/rego/i.test(entry.what)) { const d = new Date(at); d.setFullYear(d.getFullYear() + 1); patch.regoDue = d.toISOString().slice(0, 10); row.rego_due = patch.regoDue }
    }
    set((s) => ({ maintenanceLog: [log, ...s.maintenanceLog], trailers: t ? s.trailers.map((x) => (x.id === t.id ? { ...x, ...patch } : x)) : s.trailers }))
    void (async () => {
      fail('maintenance')(await db.from('maintenance_log').insert({ at, what: entry.what, target: entry.target, by: entry.by, cost: entry.cost ?? null, note: entry.note ?? null }))
      if (t && Object.keys(row).length) fail('maintenance')(await db.from('trailers').update(row).eq('id', t.id))
    })()
  },

  setEventConfirmed: (eventId, on) => {
    const at = on ? localNow() : null
    set((s) => ({ events: s.events.map((e) => (e.id === eventId ? { ...e, confirmedAt: at } : e)) }))
    void db.from('events').update({ confirmed_at: on ? nowIso() : null }).eq('id', eventId).then(fail('confirm event'))
  },

  addDayTask: (date, text) => {
    const t = text.trim()
    if (!t) return
    const id = localId('dt')
    const position = get().dayTasks.filter((x) => x.date === date).length
    set((s) => ({ dayTasks: [...s.dayTasks, { id, date, text: t, done: false, position }] }))
    void db.from('day_checklist').insert({ date, text: t, position }).select('id').single().then((r) => {
      fail('checklist')(r)
      if (r.data) set((s) => ({ dayTasks: s.dayTasks.map((x) => (x.id === id ? { ...x, id: r.data.id } : x)) }))
    })
  },
  toggleDayTask: (id) => {
    const t = get().dayTasks.find((x) => x.id === id)
    if (!t) return
    set((s) => ({ dayTasks: s.dayTasks.map((x) => (x.id === id ? { ...x, done: !x.done } : x)) }))
    void db.from('day_checklist').update({ done: !t.done }).eq('id', id).then(fail('checklist'))
  },
  renameDayTask: (id, text) => {
    const t = text.trim()
    if (!t) return get().removeDayTask(id)
    set((s) => ({ dayTasks: s.dayTasks.map((x) => (x.id === id ? { ...x, text: t } : x)) }))
    void db.from('day_checklist').update({ text: t }).eq('id', id).then(fail('checklist'))
  },
  removeDayTask: (id) => {
    set((s) => ({ dayTasks: s.dayTasks.filter((x) => x.id !== id) }))
    void db.from('day_checklist').delete().eq('id', id).then(fail('checklist'))
  },

  markEquipmentReturned: (id) => {
    const e = get().equipment.find((x) => x.id === id)
    const where = e?.kind === 'generator' ? 'Warehouse · bay A' : 'Warehouse · shelf 2'
    set((s) => ({ equipment: s.equipment.map((x) => (x.id === id ? { ...x, returned: true, where } : x)) }))
    void db.from('equipment').update({ returned: true, where_now: where }).eq('id', id).then(fail('equipment'))
  },

  updateStaff: (id, patch) => {
    set((s) => ({ staff: s.staff.map((x) => (x.id === id ? { ...x, ...patch } : x)) }))
    const r: Row = {}
    if ('name' in patch) r.name = patch.name
    if ('phone' in patch) r.phone = patch.phone
    if ('email' in patch) r.email = (patch.email ?? '').trim()
    if ('dob' in patch) r.dob = patch.dob || null
    if ('gender' in patch) r.gender = patch.gender ?? null
    if ('suburb' in patch) r.suburb = patch.suburb
    if ('address' in patch) r.address = patch.address ?? ''
    if ('kmToWarehouse' in patch) r.km_to_warehouse = patch.kmToWarehouse
    if ('minToWarehouse' in patch) r.min_to_warehouse = patch.minToWarehouse
    if ('roles' in patch) r.roles = patch.roles
    if ('since' in patch) r.since = patch.since
    if ('licence' in patch) r.licence = patch.licence
    if ('usualDays' in patch) r.usual_days = patch.usualDays
    if ('notes' in patch) r.notes = patch.notes
    if ('active' in patch) r.active = patch.active
    if ('trial' in patch) r.trial = !!patch.trial
    if ('reliability' in patch) r.reliability = patch.reliability
    if ('photoUrl' in patch) r.photo_url = patch.photoUrl ?? null
    void db.from('staff').update(r).eq('id', id).then(fail('staff'))
  },

  addStaff: (st) => {
    const id = crypto.randomUUID()
    set((s) => ({ staff: [...s.staff, { ...st, id }] }))
    void db.from('staff').insert({
      id, name: st.name, phone: st.phone, email: (st.email ?? '').trim(), suburb: st.suburb, km_to_warehouse: st.kmToWarehouse, min_to_warehouse: st.minToWarehouse, roles: st.roles, since: st.since,
      licence: st.licence, usual_days: st.usualDays, notes: st.notes, active: st.active, trial: !!st.trial, reliability: st.reliability,
    }).then(fail('add staff'))
    return id
  },
}))

/* ---------- selectors / helpers (unchanged API) ---------- */

/** Reliability over the last 90 days: on-time leave check-ins + setup photos + reports, each out of the shifts worked. */
export function reliabilityOf(staffId: string, events: Event[], today: string): number | null {
  const since = new Date(today); since.setDate(since.getDate() - 90)
  const cutoff = since.toISOString().slice(0, 10)
  const worked = events.filter((e) => e.date < today && e.date >= cutoff && e.runSheet.team.includes(staffId) && e.crewStatus[staffId] === 'confirmed')
  if (worked.length === 0) return null
  let points = 0, possible = 0
  for (const e of worked) {
    possible += 3
    if (e.reports[staffId]) points++
    if ((e.photos[staffId] ?? 0) >= 2) points++
    const left = e.leftAt?.[staffId]
    if (left && e.runSheet.leave) { if (toMin(left.slice(11, 16)) - toMin(e.runSheet.leave) <= 5) points++ }
    else if (!left) points += 0.5 // no check-in recorded (pre-app shifts): neither credit nor blame
  }
  return Math.round((points / possible) * 100)
}

export type EventStatus = 'unrostered' | 'needs' | 'unconfirmed' | 'confirmed' | 'declined' | 'done'

export function eventStatus(e: Event, today: string): EventStatus {
  const team = e.runSheet.team
  if (e.date < today) return 'done'
  if (team.length === 0) return 'unrostered'
  if (team.some((id) => e.crewStatus[id] === 'declined')) return 'declined'
  if (team.length < e.neededCrew) return 'needs'
  // the hand tick on the day view counts as confirmed, so a ticked event isn't "pending" any more
  if (e.confirmedAt) return 'confirmed'
  if (team.some((id) => e.crewStatus[id] !== 'confirmed')) return 'unconfirmed'
  return 'confirmed'
}

/** Every trailer slot on an event, slot 1 first. Entries are fleet ids, `custom:<name>`, or null for an empty slot. */
export function trailerSlots(e: Event): (string | null)[] {
  return [e.runSheet.trailerId, ...(e.runSheet.trailerExtra ?? [])]
}
/** Write one trailer slot. Slot 0 is trailer_id/custom; higher slots live in trailer_extra. Nulls at the end are trimmed. */
export function setTrailerSlot(e: Event, slot: number, value: string | null): Partial<RunSheet> {
  const slots = trailerSlots(e)
  while (slots.length <= slot) slots.push(null)
  slots[slot] = value
  return { trailerId: slots[0], trailerExtra: slots.slice(1).map((x) => x ?? '') .filter((x, i, arr) => x !== '' || arr.slice(i).some((y) => y !== '')) }
}
export function trailerClashes(events: Event[], date: string): Set<string> {
  const seen = new Map<string, number>()
  for (const e of events)
    if (e.date === date)
      for (const id of trailerSlots(e)) if (id && !isCustom(id)) seen.set(id, (seen.get(id) ?? 0) + 1)
  return new Set([...seen.entries()].filter(([, n]) => n > 1).map(([id]) => id))
}

export function carClashes(events: Event[], date: string): Set<string> {
  const seen = new Map<string, number>()
  for (const e of events) if (e.date === date && e.runSheet.carId && !isCustom(e.runSheet.carId)) seen.set(e.runSheet.carId, (seen.get(e.runSheet.carId) ?? 0) + 1)
  return new Set([...seen.entries()].filter(([, n]) => n > 1).map(([id]) => id))
}

export function initials(name: string): string {
  // letters only: "Monika (Werribee)" → MW, "Abdullah 🚗" → A
  return name.split(/\s+/).map((p) => (p.match(/\p{L}/u) ?? [''])[0]).join('').slice(0, 2).toUpperCase()
}

export function firstName(name: string): string {
  return name.split(' ')[0]
}

/** What a person said about a day. With a shift's times, 'part' means they're free for only some of it. */
export function staffAvailability(av: AvailabilityWeek[], staffId: string, date: string, from?: string, to?: string): 'yes' | 'part' | 'no' | 'unknown' {
  const ws = weekStart(date)
  const week = av.find((a) => a.weekStart === ws)
  const r = week?.replies[staffId]
  if (!r) return 'unknown'
  const a: Avail = r.days[date] ?? 'no'
  if (from && to) return covers(a, from, to)
  return a === 'yes' ? 'yes' : a === 'no' ? 'no' : 'part'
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
  return { km: st.kmToWarehouse + e.km, mins: st.minToWarehouse + e.mins }
}

/** A run-sheet trailer/car field holds a fleet id, or `custom:<text>` typed for this event only. */
export const CUSTOM = 'custom:'
/**
 * Permanent sites always run the same trailer, so there is nothing to pick.
 * Dandenong Market (every Fri/Sat/Sun) is always Crown 5. Returns the trailer value to lock the event to, or null.
 */
export function fixedTrailer(e: Pick<Event, 'title'>, trailers: Trailer[]): string | null {
  if (!isPermanentSite(e)) return null
  const t = trailers.find((x) => /^crown\s*5$/i.test(x.name.trim()))
  return t ? t.id : `${CUSTOM}Crown 5`
}
/**
 * Dandenong Market's arrive time is the same every week: 9:30 am on Tuesday and Friday, 9:00 am on Saturday and Sunday.
 * Returns that time for a Dandenong Market event, or null for any other event or day.
 */
export function fixedArrive(e: Pick<Event, 'title' | 'date'>): string | null {
  if (!/dandenong\s+market/i.test(e.title)) return null
  const day = new Date(`${e.date}T12:00:00`).getDay()
  if (day === 2 || day === 5) return '09:30'
  if (day === 6 || day === 0) return '09:00'
  return null
}

/** A permanent site (Dandenong Market) goes first when it shares a start time with another event. */
export const isPermanentSite = (e: Pick<Event, 'title'>) => /dandenong\s+market/i.test(e.title)
/** Order of events within a day: permanent site first, then by start time. Used everywhere events are listed or numbered. */
export function byDayOrder(a: Pick<Event, 'id' | 'title' | 'start' | 'end'>, b: Pick<Event, 'id' | 'title' | 'start' | 'end'>): number {
  // Earliest start first: that event is number 1, the latest start is last. A permanent site (Dandenong Market)
  // only wins a tie. Ties are broken all the way down to the id, so two events starting at the same time keep the
  // same order on every refresh instead of swapping places.
  const pa = isPermanentSite(a) ? 0 : 1
  const pb = isPermanentSite(b) ? 0 : 1
  return a.start.localeCompare(b.start) || pa - pb || a.end.localeCompare(b.end) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id)
}

/** Does this event need a generator at all? Only when at least one trailer on it needs power. A custom (typed) trailer
 *  counts as needing power unless its name matches a fleet trailer that doesn't. No trailer yet → unknown → true. */
export function generatorNeeded(e: Event, trailers: Trailer[]): boolean {
  const slots = trailerSlots(e).filter((x): x is string => !!x)
  if (!slots.length) return true
  return slots.some((id) => {
    const t = isCustom(id) ? trailers.find((x) => x.name.trim().toLowerCase() === id.slice(CUSTOM.length).trim().toLowerCase()) : trailers.find((x) => x.id === id)
    return t ? t.needsGenerator : true
  })
}
/** "Venue power" / "No" typed on an event means no unit goes out. */
export const NO_GENERATOR = /^(no\b|none\b|not needed|venue power|site power|mains)/i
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
