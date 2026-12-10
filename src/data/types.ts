export type Role = 'drive' | 'english'

export interface Staff {
  id: string
  name: string
  phone: string
  /** for emailing them their staff-app link (no longer shown in HQ) */
  email?: string
  /** date of birth, YYYY-MM-DD · HQ shows the age next to it */
  dob?: string | null
  /** m / f · the phone list puts women in the right-hand column */
  gender?: 'm' | 'f' | null
  /** when we last emailed them their link */
  linkEmailedAt?: string | null
  suburb: string
  /** full home address · drive times are measured from here */
  address?: string
  kmToWarehouse: number
  minToWarehouse: number
  roles: Role[]
  since: string
  licence: string
  usualDays: string
  notes: string
  active: boolean
  reliability: number | null
  trial?: boolean
  /** opens /me and /a links · from the database */
  linkToken?: string
  photoUrl?: string | null
  /** what they told us their usual week is, from the staff app */
  usualWeek?: UsualWeek
}

export type TrailerStatus = 'ready' | 'gas-due' | 'service'

export interface Trailer {
  id: string
  name: string
  otherBrand?: boolean
  /** false for setups that never need power (Small Trailer, fryers, B1/B2, Toys Marquee) */
  needsGenerator: boolean
  gasChecked: string
  oilChecked: string
  oilEventsSince: number
  tyresChecked: string
  regoDue: string
  gasCompliance: string
  status: TrailerStatus
  note?: string
}

export interface Car {
  id: string
  name: string
  tows: 'large' | 'small' | 'none'
  regoDue: string
  serviceKm: number
  odometer: number
  tyres: 'ok' | 'worn'
  fuelCard: string
}

export interface Equipment {
  id: string
  name: string
  kind: 'generator' | 'lights'
  detail: string
  where: string
  returned: boolean
  fuel?: string
  service: 'ok' | 'due'
  note?: string
}

export type EventType =
  | 'School'
  | 'Market'
  | 'Festival'
  | 'Council'
  | 'Corporate'
  | 'Private'
  | 'Cultural'

export type CrewStatus = 'unsent' | 'sent' | 'confirmed' | 'declined'

export interface Report {
  start: string
  end: string
  /** cash + EFT */
  sales: number
  notes: string
  submittedAt: string
  /** End-of-day report from the first name on the roster: trailer taken, cash and EFT takings. */
  trailer?: string | null
  cash?: number | null
  eft?: number | null
  eodAt?: string | null
}

export interface RunSheet {
  team: string[]
  leave: string | null
  trailerId: string | null
  /** trailer slots 2+: fleet ids or `custom:<name>`, in slot order */
  trailerExtra: string[]
  carId: string | null
  potato: number | null
  /** selling price at this event, free text */
  price: string | null
  lights: string | null
  generatorId: string | null
}

export interface Event {
  id: string
  title: string
  date: string
  start: string
  end: string
  venue: string
  address: string
  suburb: string
  km: number
  mins: number
  type: EventType
  crowd: number | null
  arrival: string
  closing: string
  neededCrew: number
  runSheet: RunSheet
  priorityNotes: string
  managementNotes: string
  mapAttached: boolean
  crewStatus: Record<string, CrewStatus>
  rosterSentAt: string | null
  /** Set by hand on the day view when the team has confirmed by phone. */
  confirmedAt: string | null
  checklist: Record<string, string[]>
  photos: Record<string, number>
  photoUrls?: Record<string, string[]>
  reports: Record<string, Report | undefined>
  multiDayOf?: string
  /** per staff: the token that opens their /s and /r links · from the database */
  crewTokens?: Record<string, string>
  leftAt?: Record<string, string>
  /** per staff: clock on/off as local 'YYYY-MM-DDTHH:MM', and metres from the warehouse when it was tapped */
  clock?: Record<string, { on: string | null; off: string | null; onM: number | null; offM: number | null }>
  packupUrls?: Record<string, string[]>
  source?: 'manual' | 'gcal' | 'demo'
  /** fields the calendar sync filled in by itself, with why, e.g. { trailer: 'free that day' } */
  autoPlan?: Record<string, string>
  /** second, third… car for the event. Each is a car id or 'custom:Name'. The first car stays in runSheet.carId. */
  extraCars?: string[]
}

export type Slot = 'morning' | 'afternoon' | 'evening'
/** A part of the day narrowed to exact times, e.g. afternoon 12:00–15:00. */
export interface SlotTime { slot: Slot; from: string; to: string }
/** A day's answer: 'yes' = any time, 'no' = can't, or just the parts of the day they're free (whole parts, or with exact times). */
export type Avail = 'yes' | 'no' | (Slot | SlotTime)[]
/** Someone's usual week, by day of the week: 'mon' … 'sun'. Fills in weeks they haven't answered yet. */
export type UsualWeek = Partial<Record<'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun', Avail>>

export interface AvailabilityWeek {
  weekStart: string
  requestedAt: string | null
  replies: Record<string, { at: string; days: Record<string, Avail> } | undefined>
}

export interface Message {
  id: string
  at: string
  to: string
  kind: 'roster' | 'availability' | 'reminder' | 'nudge' | 'report' | 'other'
  text: string
  eventId?: string
}

/** One line of the management to-do list for a day (day view only). */
export interface DayTask {
  id: string
  date: string
  text: string
  done: boolean
  position: number
}

export interface MaintenanceLog {
  id: string
  at: string
  what: string
  target: string
  by: string
  cost?: number
  note?: string
}

export const CHECKLIST = [
  'Gas',
  'Oil',
  'Batter box',
  'Flour',
  'Flag',
  'Speaker',
  'Price sign',
  'Money box',
  'Eftpos',
] as const

export const STANDING_RULES = {
  trailerCheck: 'Trailer check: Gas · Oil · Batter box · Flour · Flag · Speaker · Price sign · Money box · Eftpos',
  setup: 'Setup: Hot water → send 2 photos / fill checklist. No photos → shift won\'t start.',
  generator: 'Do not leave generator inside trailers or cars. Must be kept in the warehouse after events.',
  cardboard: 'Cardboard → warehouse bin, cut in 4 pieces.',
  rubbish: 'Do not put rubbish inside potato boxes.',
  late: 'Exit warehouse on time. 5 min late = 1 hour unpaid.',
}

export const WAREHOUSE = {
  name: 'Warehouse',
  suburb: 'Laverton North',
}

/* ---------- sales ---------- */

export type LeadStage = 'new' | 'contacted' | 'replied' | 'won' | 'lost'
export const LEAD_STAGES: LeadStage[] = ['new', 'contacted', 'replied', 'won', 'lost']
export type LeadSource = 'manual' | 'agent' | 'csv' | 'email'

export interface Company {
  id: string
  name: string
  domain: string | null
  website: string | null
  type: string | null
  suburb: string | null
  phone: string | null
  notes: string | null
  stage: LeadStage
  source: LeadSource
  sourceDetail: string | null
  createdAt: string
}

export interface Person {
  id: string
  companyId: string | null
  firstName: string
  lastName: string
  email: string | null
  phone: string | null
  role: string | null
  notes: string | null
  stage: LeadStage
  doNotEmail: boolean
  source: LeadSource
  sourceDetail: string | null
  createdAt: string
}

/* ---------- Inbox (Gmail copy of the business mailbox) ---------- */
export type MailStage = 'new' | 'replied' | 'quoted' | 'booked' | 'done' | 'ignore'
export const MAIL_STAGES: MailStage[] = ['new', 'replied', 'quoted', 'booked', 'done', 'ignore']
export interface Enquiry {
  name?: string; phone?: string; email?: string; date?: string; date_text?: string; suburb?: string; crowd?: number; org?: string; details?: string; call?: string
  /** edited by hand in HQ: the sync leaves it alone */
  manual?: boolean
}
export interface MailThread {
  id: string
  subject: string
  snippet: string
  firstAt: string | null
  lastAt: string
  lastFrom: string | null
  lastFromName: string | null
  lastDirection: 'in' | 'out' | null
  lastInboundAt: string | null
  lastOutboundAt: string | null
  contactEmail: string | null
  contactName: string | null
  personId: string | null
  companyId: string | null
  stage: MailStage
  stageSetBy: string | null
  eventId: string | null
  enquiry: Enquiry
  notes: string
  messageCount: number
  unread: boolean
  labels: string[]
}
export interface MailMessage {
  id: string
  threadId: string
  at: string
  direction: 'in' | 'out'
  fromEmail: string | null
  fromName: string | null
  to: string[]
  cc: string[]
  subject: string
  body: string
  hasAttachments: boolean
}
