import type {
  AvailabilityWeek,
  Car,
  CrewStatus,
  Equipment,
  Event,
  EventType,
  MaintenanceLog,
  Message,
  Report,
  Staff,
  Trailer,
} from './types'
import { fromMin, roundDown5, toMin } from '../lib/date'

export const staff: Staff[] = [
  { id: 'sp', name: 'Sam Petrou', phone: '0400 000 112', suburb: 'Werribee', kmToWarehouse: 6, minToWarehouse: 11, roles: ['drive', 'english'], since: '2022-03', licence: 'Full · tow-rated vehicles OK', usualDays: 'Thu – Sun, not Mon', notes: 'Best lead for school fetes. Prefers Werribee Big.', active: true, reliability: 98 },
  { id: 'tm', name: 'Tom Marsh', phone: '0400 000 208', suburb: 'Altona', kmToWarehouse: 14, minToWarehouse: 19, roles: ['drive', 'english'], since: '2021-09', licence: 'Full · tow-rated vehicles OK', usualDays: 'Any day', notes: 'Knows every market site.', active: true, reliability: 96 },
  { id: 'pr', name: 'Priya Raman', phone: '0400 000 377', suburb: 'Footscray', kmToWarehouse: 22, minToWarehouse: 28, roles: ['english'], since: '2024-02', licence: 'Full', usualDays: 'Mon – Fri evenings, weekends', notes: '', active: true, reliability: 100 },
  { id: 'jl', name: 'Jordan Lee', phone: '0400 000 491', suburb: 'Brunswick', kmToWarehouse: 31, minToWarehouse: 36, roles: ['english'], since: '2023-06', licence: 'Full', usualDays: 'Weekends', notes: 'Uni on Tue/Wed.', active: true, reliability: 88 },
  { id: 'le', name: 'Lee Nguyen', phone: '0400 000 526', suburb: 'Noble Park', kmToWarehouse: 44, minToWarehouse: 48, roles: ['drive', 'english'], since: '2024-10', licence: 'Full · tow-rated vehicles OK', usualDays: 'Wed – Sun', notes: 'Lives south-east, good for Dandenong side.', active: true, reliability: 95 },
  { id: 'ma', name: 'Maya Abdi', phone: '0400 000 640', suburb: 'Clayton', kmToWarehouse: 39, minToWarehouse: 44, roles: ['drive', 'english'], since: '2025-01', licence: 'Full · tow-rated vehicles OK', usualDays: 'Any day except Fri', notes: '', active: true, reliability: 97 },
  { id: 'ak', name: 'Aisha Khan', phone: '0400 000 783', suburb: 'Werribee', kmToWarehouse: 8, minToWarehouse: 13, roles: ['english'], since: '2025-03', licence: 'Full', usualDays: 'Wed – Sat', notes: 'Slow to reply to texts, call if urgent.', active: true, reliability: 79 },
  { id: 'nr', name: 'Noah Rossi', phone: '0400 000 915', suburb: 'Keysborough', kmToWarehouse: 47, minToWarehouse: 52, roles: ['english'], since: '2026-11', licence: 'Probationary', usualDays: 'Weekends', notes: 'Trial period, pair with a lead.', active: true, reliability: null, trial: true },
  { id: 'dk', name: 'Dan Kowalski', phone: '0400 000 201', suburb: 'Sunshine', kmToWarehouse: 18, minToWarehouse: 24, roles: ['drive', 'english'], since: '2020-02', licence: 'Full · tow-rated vehicles OK', usualDays: '—', notes: 'Overseas until Feb.', active: false, reliability: 94 },
  { id: 'eh', name: 'Ella Hart', phone: '0400 000 334', suburb: 'Point Cook', kmToWarehouse: 12, minToWarehouse: 16, roles: ['english'], since: '2025-06', licence: 'Full', usualDays: '—', notes: 'Left Oct 2026.', active: false, reliability: 90 },
]

export const trailers: Trailer[] = [
  { id: '2fryer', name: '2 Fryer', gasChecked: '2026-11-28', oilChecked: '2026-12-03', oilEventsSince: 1, tyresChecked: '2026-06-10', regoDue: '2027-05-01', gasCompliance: '2027-09-01', needsGenerator: true, status: 'ready' },
  { id: 'small', name: 'Small Trailer', gasChecked: '2026-12-01', oilChecked: '2026-11-20', oilEventsSince: 3, tyresChecked: '2026-09-02', regoDue: '2027-03-01', gasCompliance: '2027-07-01', needsGenerator: true, status: 'ready' },
  { id: 'crown', name: 'Crown', gasChecked: '2026-12-01', oilChecked: '2026-11-26', oilEventsSince: 3, tyresChecked: '2026-10-05', regoDue: '2027-04-01', gasCompliance: '2027-08-01', needsGenerator: true, status: 'ready' },
  { id: 'crown2', name: 'Crown 2', gasChecked: '2026-12-01', oilChecked: '2026-11-15', oilEventsSince: 5, tyresChecked: '2026-10-05', regoDue: '2027-04-01', gasCompliance: '2027-08-01', needsGenerator: true, status: 'ready' },
  { id: 'crown3', name: 'Crown 3', gasChecked: '2026-11-14', oilChecked: '2026-11-29', oilEventsSince: 2, tyresChecked: '2026-09-14', regoDue: '2027-03-01', gasCompliance: '2027-07-01', needsGenerator: true, status: 'gas-due' },
  { id: 'crown4', name: 'Crown 4', gasChecked: '2026-12-01', oilChecked: '2026-11-22', oilEventsSince: 2, tyresChecked: '2026-10-05', regoDue: '2027-04-01', gasCompliance: '2027-08-01', needsGenerator: true, status: 'ready' },
  { id: 'wsmall', name: 'Werribee Small', gasChecked: '2026-11-30', oilChecked: '2026-11-10', oilEventsSince: 0, tyresChecked: '2026-07-20', regoDue: '2027-01-15', gasCompliance: '2027-03-01', needsGenerator: true, status: 'ready' },
  { id: 'wbig', name: 'Werribee Big', gasChecked: '2026-11-30', oilChecked: '2026-11-30', oilEventsSince: 1, tyresChecked: '2026-07-20', regoDue: '2027-01-15', gasCompliance: '2027-03-01', needsGenerator: true, status: 'ready' },
  { id: 'b1', name: 'B1', gasChecked: '2026-12-01', oilChecked: '2026-11-16', oilEventsSince: 4, tyresChecked: '2026-08-11', regoDue: '2027-06-01', gasCompliance: '2027-02-01', needsGenerator: true, status: 'ready' },
  { id: 'b2', name: 'B2', gasChecked: '2026-11-16', oilChecked: '2026-11-02', oilEventsSince: 6, tyresChecked: '2026-08-11', regoDue: '2027-06-01', gasCompliance: '2027-02-01', needsGenerator: true, status: 'gas-due' },
  { id: 'alien', name: 'Alien Fries', otherBrand: true, gasChecked: '2026-12-01', oilChecked: '2026-11-25', oilEventsSince: 1, tyresChecked: '2026-09-30', regoDue: '2027-02-01', gasCompliance: '2027-05-01', needsGenerator: true, status: 'ready' },
  { id: 'chubby', name: 'Chubby Spuds', otherBrand: true, gasChecked: '2026-12-03', oilChecked: '2026-11-25', oilEventsSince: 2, tyresChecked: '2026-09-30', regoDue: '2027-02-01', gasCompliance: '2027-05-01', needsGenerator: true, status: 'ready' },
  { id: 'juice', name: 'Juice Box', otherBrand: true, gasChecked: '2026-11-20', oilChecked: '2026-11-20', oilEventsSince: 0, tyresChecked: '2026-11-28', regoDue: '2027-01-01', gasCompliance: '2027-05-01', needsGenerator: true, status: 'service', note: 'Tyre blowout 28 Nov · Werribee Tyres · back Thu' },
]

export const cars: Car[] = [
  { id: 'car1', name: 'Car 1 · white ute', tows: 'large', regoDue: '2027-02-01', serviceKm: 90000, odometer: 89210, tyres: 'ok', fuelCard: 'Card 1' },
  { id: 'car2', name: 'Car 2 · black ute', tows: 'large', regoDue: '2027-08-01', serviceKm: 70000, odometer: 61780, tyres: 'ok', fuelCard: 'Card 2' },
  { id: 'car3', name: 'Car 3 · van', tows: 'small', regoDue: '2026-12-17', serviceKm: 152000, odometer: 148420, tyres: 'ok', fuelCard: 'Card 3' },
  { id: 'car4', name: 'Car 4 · runabout', tows: 'none', regoDue: '2027-05-01', serviceKm: 40000, odometer: 34050, tyres: 'worn', fuelCard: '—' },
]

export const equipment: Equipment[] = [
  { id: 'gen1', name: 'Generator 1', kind: 'generator', detail: 'Honda 2.2 kVA', where: 'In B1 · Gumbuya World', returned: false, fuel: 'Full', service: 'ok' },
  { id: 'gen2', name: 'Generator 2', kind: 'generator', detail: 'Honda 2.2 kVA', where: 'Warehouse · bay A', returned: true, fuel: 'Half', service: 'ok' },
  { id: 'gen3', name: 'Generator 3', kind: 'generator', detail: 'Yamaha 3 kVA · the big one', where: 'Warehouse · bay A', returned: true, fuel: 'Full', service: 'due', note: '120 h since service' },
  { id: 'lightsA', name: 'Lights A', kind: 'lights', detail: '2 × LED tower + stand', where: 'Warehouse · shelf 2', returned: true, service: 'ok' },
  { id: 'lightsB', name: 'Lights B', kind: 'lights', detail: '2 × LED tower + stand', where: 'Warehouse · shelf 2', returned: true, service: 'ok', note: '1 bulb out' },
]

/* ---------- events ---------- */

interface EventSeed {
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
  crowd?: number
  arrival: string
  closing: string
  needed?: number
  team?: string[]
  trailer?: string
  car?: string
  potato?: number
  lights?: string
  generator?: string
  priority?: string
  management?: string
  map?: boolean
  status?: CrewStatus | Record<string, CrewStatus>
  sentAt?: string
  reports?: Record<string, Partial<Report> & { sales?: number }>
  checklist?: Record<string, number>
  photos?: Record<string, number>
  multiDayOf?: string
}

function leaveFor(arrival: string, mins: number): string {
  return fromMin(roundDown5(toMin(arrival) - mins - 15))
}

function mk(s: EventSeed): Event {
  const team = s.team ?? []
  const crewStatus: Record<string, CrewStatus> = {}
  for (const id of team) {
    if (typeof s.status === 'object') crewStatus[id] = s.status[id] ?? 'confirmed'
    else crewStatus[id] = s.status ?? 'unsent'
  }
  const checklist: Record<string, string[]> = {}
  const items = ['Gas', 'Oil', 'Batter box', 'Flour', 'Flag', 'Speaker', 'Price sign', 'Money box', 'Eftpos']
  for (const id of team) {
    const n = s.checklist?.[id] ?? (s.date < '2026-12-08' ? 9 : 0)
    checklist[id] = items.slice(0, n)
  }
  const photos: Record<string, number> = {}
  for (const id of team) photos[id] = s.photos?.[id] ?? (s.date < '2026-12-08' ? 2 : 0)
  const reports: Record<string, Report | undefined> = {}
  for (const id of team) {
    const r = s.reports?.[id]
    reports[id] = r
      ? { start: r.start ?? s.start, end: r.end ?? s.end, sales: r.sales ?? 0, notes: r.notes ?? '', submittedAt: r.submittedAt ?? `${s.date}T23:40` }
      : undefined
  }
  return {
    id: s.id,
    title: s.title,
    date: s.date,
    start: s.start,
    end: s.end,
    venue: s.venue,
    address: s.address,
    suburb: s.suburb,
    km: s.km,
    mins: s.mins,
    type: s.type,
    crowd: s.crowd ?? null,
    arrival: s.arrival,
    closing: s.closing,
    neededCrew: s.needed ?? 3,
    runSheet: {
      team,
      leave: team.length ? leaveFor(s.arrival, s.mins) : null,
      trailerId: s.trailer ?? null,
      trailerExtra: [],
      carId: s.car ?? null,
      potato: s.potato ?? null,
      price: null,
      lights: s.lights ?? null,
      generatorId: s.generator ?? null,
    },
    priorityNotes: s.priority ?? '',
    managementNotes: s.management ?? '',
    mapAttached: s.map ?? false,
    crewStatus,
    rosterSentAt: s.sentAt ?? (team.length && s.status && s.status !== 'unsent' ? `${s.date}T09:00` : null),
    confirmedAt: null,
    checklist,
    photos,
    reports,
    multiDayOf: s.multiDayOf,
  }
}

const mgmtSchool = `Arrival time: 1:00pm – 1:30pm
Location: Staff carpark (concrete surface)
Closing time: 5:30pm
Food trucks may continue trading after 5:30pm because they are outside the school grounds.

Setup
Bring everything required for your individual setup. A staff member will meet you at the carpark and direct you to your allocated spot. Refer to the attached school map for site arrangements.`

const mgmtMarket = `Bump-in from 3:00pm, vehicles off site by 4:30pm.
Your site: Row C, bay 12. 15 A power at the pole.
Trading 5:00pm – 10:00pm, no pack-down before 9:45pm.
Site manager: Gary 0400 000 000.`

export const events: Event[] = [
  /* ---- Week 49 · 30 Nov – 6 Dec (past) ---- */
  mk({ id: 'e49a', title: 'Werribee Christmas Carols', date: '2026-11-30', start: '16:00', end: '21:00', venue: 'Werribee Park', address: 'K Rd, Werribee South VIC 3030', suburb: 'Werribee South', km: 18, mins: 24, type: 'Council', crowd: 3000, arrival: '14:30', closing: '21:00', team: ['sp', 'jl', 'ak'], trailer: 'wbig', car: 'car1', potato: 8, generator: 'Generator 3', lights: 'Lights A', status: 'confirmed', reports: { sp: { sales: 2975, notes: 'Big night, ran out of chicken salt' }, jl: { sales: 0 }, ak: { sales: 0 } } }),
  mk({ id: 'e49b', title: 'St Kilda Night Market', date: '2026-12-03', start: '17:00', end: '22:00', venue: "O'Donnell Gardens", address: 'Jacka Blvd, St Kilda VIC 3182', suburb: 'St Kilda', km: 28, mins: 36, type: 'Market', crowd: 2000, arrival: '15:30', closing: '22:00', team: ['pr', 'ma', 'le'], trailer: '2fryer', car: 'car2', potato: 6, lights: 'Lights A', status: 'confirmed', management: mgmtMarket, reports: { ma: { end: '22:30', sales: 0 }, le: { end: '22:30', sales: 0, notes: 'Ran out of Moroccan salt' } } }),
  mk({ id: 'e49c', title: 'Queen Vic Summer Night Market', date: '2026-12-05', start: '17:00', end: '22:00', venue: 'Queen Victoria Market', address: 'Queen St, Melbourne VIC 3000', suburb: 'Melbourne', km: 20, mins: 30, type: 'Market', crowd: 5000, arrival: '15:00', closing: '22:00', team: ['sp', 'nr', 'ma'], trailer: 'crown4', car: 'car1', potato: 9, status: 'confirmed', management: mgmtMarket, reports: { sp: { sales: 3860 }, nr: { sales: 0 }, ma: { sales: 0, notes: 'Noah did great on register' } } }),
  mk({ id: 'e49d', title: 'Gumbuya World · Summer weekend', date: '2026-12-05', start: '10:00', end: '18:00', venue: 'Gumbuya World', address: '2705 S Gippsland Hwy, Tynong VIC 3813', suburb: 'Tynong', km: 92, mins: 68, type: 'Festival', crowd: 4000, arrival: '08:30', closing: '18:00', team: ['tm', 'le', 'jl'], trailer: 'b1', car: 'car2', potato: 10, generator: 'Generator 1', status: 'confirmed', reports: { tm: { sales: 6210, notes: 'Generator 1 left in B1, sorry — will grab Wed' }, le: { sales: 0 }, jl: { sales: 0 } } }),
  mk({ id: 'e49e', title: 'Gumbuya World · Summer weekend', date: '2026-12-06', start: '10:00', end: '18:00', venue: 'Gumbuya World', address: '2705 S Gippsland Hwy, Tynong VIC 3813', suburb: 'Tynong', km: 92, mins: 68, type: 'Festival', crowd: 4000, arrival: '08:30', closing: '18:00', team: ['tm', 'le', 'jl'], trailer: 'b1', car: 'car2', potato: 10, generator: 'Generator 1', status: 'confirmed', multiDayOf: 'e49d', reports: { tm: { sales: 5880 }, le: { sales: 0 }, jl: { sales: 0 } } }),
  mk({ id: 'e49f', title: 'Coburg Carnevale', date: '2026-12-06', start: '11:00', end: '17:00', venue: 'Bridges Reserve', address: 'Bell St, Coburg VIC 3058', suburb: 'Coburg', km: 34, mins: 40, type: 'Cultural', crowd: 2500, arrival: '09:30', closing: '17:00', team: ['sp', 'ak', 'pr'], trailer: 'crown2', car: 'car1', potato: 7, status: 'confirmed', reports: { sp: { sales: 2140 }, pr: { sales: 0 } } }),
  mk({ id: 'e49g', title: 'Mornington Racecourse Market', date: '2026-12-06', start: '09:00', end: '14:00', venue: 'Mornington Racecourse', address: '320 Racecourse Rd, Mornington VIC 3931', suburb: 'Mornington', km: 88, mins: 70, type: 'Market', crowd: 1500, arrival: '07:30', closing: '14:00', needed: 2, team: ['ma', 'nr'], trailer: 'b2', car: 'car3', potato: 4, status: 'confirmed' }),

  /* ---- Week 50 · 7 – 13 Dec (this week) ---- */
  mk({ id: 'e50a', title: 'Werribee Christmas Carols', date: '2026-12-07', start: '16:00', end: '21:00', venue: 'Werribee Park', address: 'K Rd, Werribee South VIC 3030', suburb: 'Werribee South', km: 18, mins: 24, type: 'Council', crowd: 3000, arrival: '14:30', closing: '21:00', team: ['sp', 'jl', 'ak'], trailer: 'wbig', car: 'car1', potato: 8, generator: 'Generator 3', lights: 'Lights A', status: 'confirmed', reports: { sp: { sales: 3120 }, jl: { sales: 0 }, ak: { sales: 0 } } }),
  mk({ id: 'e50b', title: 'Wilandra Rise PS 2026 Fun Fair', date: '2026-12-09', start: '15:30', end: '17:30', venue: 'Wilandra Rise PS', address: '25 Aayana Street, Clyde North VIC 3978', suburb: 'Clyde North', km: 64, mins: 58, type: 'School', crowd: 600, arrival: '13:00', closing: '17:30', needed: 2, team: ['sp', 'ak'], trailer: 'crown2', car: 'car1', potato: 6, status: { sp: 'confirmed', ak: 'confirmed' }, sentAt: '2026-12-07T14:02', priority: 'Enter via Aayana St, staff carpark is concrete so no pegs. School bell at 3:30 — expect a rush straight away.', management: mgmtSchool, map: true }),
  mk({ id: 'e50c', title: "St Peter's Primary School · Christmas fair", date: '2026-12-09', start: '16:00', end: '19:00', venue: "St Peter's Primary School", address: '93 Cambridge Rd, Clayton VIC 3168', suburb: 'Clayton', km: 46, mins: 48, type: 'School', crowd: 800, arrival: '14:00', closing: '19:00', needed: 2, team: ['tm', 'le'], trailer: 'crown3', car: 'car2', potato: 5, generator: 'Generator 2', status: { tm: 'confirmed', le: 'sent' }, sentAt: '2026-12-07T14:05', management: 'Arrival from 2:00pm via the Cambridge Rd gate. Oval is closed, set up on the basketball courts. Closing 7:00pm.' }),
  mk({ id: 'e50d', title: 'Toyota Altona · Staff family day', date: '2026-12-10', start: '11:00', end: '14:00', venue: 'Toyota Altona', address: '155 Bergin Rd, Altona North VIC 3025', suburb: 'Altona North', km: 9, mins: 14, type: 'Corporate', crowd: 400, arrival: '09:30', closing: '14:00', needed: 2, team: ['tm', 'nr'], trailer: 'crown2', car: 'car2', potato: 4, status: { tm: 'confirmed', nr: 'sent' }, sentAt: '2026-12-07T14:10', priority: 'Corporate — black shirts, no music. Invoice client, no cash sales.' }),
  mk({ id: 'e50e', title: 'St Kilda Night Market', date: '2026-12-10', start: '17:00', end: '22:00', venue: "O'Donnell Gardens", address: 'Jacka Blvd, St Kilda VIC 3182', suburb: 'St Kilda', km: 28, mins: 36, type: 'Market', crowd: 2000, arrival: '15:30', closing: '22:00', team: ['pr', 'ma', 'le'], trailer: '2fryer', car: 'car1', potato: 6, lights: 'Lights A', status: 'confirmed', sentAt: '2026-12-07T14:12', management: mgmtMarket }),
  mk({ id: 'e50f', title: 'Point Cook College · End-of-year fete', date: '2026-12-11', start: '12:00', end: '15:30', venue: 'Point Cook College', address: '18-50 Ponsford Dr, Point Cook VIC 3030', suburb: 'Point Cook', km: 11, mins: 16, type: 'School', crowd: 900, arrival: '10:30', closing: '15:30', needed: 2, team: ['ak'], trailer: 'small', car: 'car3', potato: 5, status: { ak: 'sent' }, sentAt: '2026-12-07T14:15', management: mgmtSchool, map: true }),
  mk({ id: 'e50g', title: 'Moonee Valley Twilight Market', date: '2026-12-11', start: '17:30', end: '22:30', venue: 'Moonee Valley Racecourse', address: 'Gate 1, McPherson St, Moonee Ponds VIC 3039', suburb: 'Moonee Ponds', km: 26, mins: 32, type: 'Market', crowd: 2500, arrival: '15:30', closing: '22:30', team: ['jl', 'sp', 'tm'], trailer: 'crown', car: 'car1', potato: 7, lights: 'Lights B', status: 'confirmed', sentAt: '2026-12-07T14:18', management: mgmtMarket }),
  mk({ id: 'e50h', title: 'Dandenong Christmas Night Market', date: '2026-12-11', start: '18:00', end: '23:00', venue: 'Dandenong Market', address: '40 Cleeland St, Dandenong VIC 3175', suburb: 'Dandenong', km: 52, mins: 54, type: 'Market', crowd: 3000, arrival: '16:00', closing: '23:00', team: [], trailer: 'crown', potato: 8, management: 'Bump-in 4pm sharp through the Cleeland St loading dock. 15 A power supplied. Trading 6–11pm.' }),
  mk({ id: 'e50i', title: 'Gumbuya World · Summer weekend', date: '2026-12-12', start: '10:00', end: '18:00', venue: 'Gumbuya World', address: '2705 S Gippsland Hwy, Tynong VIC 3813', suburb: 'Tynong', km: 92, mins: 68, type: 'Festival', crowd: 4000, arrival: '08:30', closing: '18:00', team: ['ma', 'le', 'nr'], trailer: 'b1', car: 'car2', potato: 10, generator: 'Generator 3', status: 'confirmed', sentAt: '2026-12-07T14:20', priority: 'Trailer stays on site overnight. Generator comes home both nights.' }),
  mk({ id: 'e50j', title: 'Sunshine Lunar Festival', date: '2026-12-12', start: '11:00', end: '16:00', venue: 'Sunshine Plaza forecourt', address: 'Hampshire Rd, Sunshine VIC 3020', suburb: 'Sunshine', km: 16, mins: 22, type: 'Council', crowd: 2000, arrival: '09:30', closing: '16:00', team: ['pr', 'jl'], trailer: 'crown3', car: 'car3', potato: 6, status: 'confirmed', sentAt: '2026-12-07T14:22' }),
  mk({ id: 'e50k', title: 'Williamstown wedding · Hassan & Lina', date: '2026-12-12', start: '16:00', end: '23:00', venue: 'Seaworks', address: '82 Nelson Pl, Williamstown VIC 3016', suburb: 'Williamstown', km: 15, mins: 21, type: 'Private', crowd: 180, arrival: '15:15', closing: '23:00', needed: 2, team: ['tm', 'ak'], trailer: 'chubby', car: 'car1', potato: 3, status: { tm: 'confirmed', ak: 'sent' }, sentAt: '2026-12-07T14:25', priority: 'Twistas + soft drinks only, no hot dogs. Wedding colours gold & white, keep the signage tidy. Bring the gift-box flyers.', management: 'Enter via Ann St gate, trailer bay 3. 1 × 15 A on site. Pack-down by 11pm, no reversing beeper after 10pm. Site contact Dana 0400 000 000.' }),
  mk({ id: 'e50l', title: 'Queen Vic Summer Night Market', date: '2026-12-12', start: '17:00', end: '22:00', venue: 'Queen Victoria Market', address: 'Queen St, Melbourne VIC 3000', suburb: 'Melbourne', km: 20, mins: 30, type: 'Market', crowd: 5000, arrival: '15:00', closing: '22:00', team: ['sp', 'nr', 'ma'], trailer: 'crown4', potato: 9, status: 'confirmed', sentAt: '2026-12-07T14:28', management: mgmtMarket }),
  mk({ id: 'e50m', title: 'Gumbuya World · Summer weekend', date: '2026-12-13', start: '10:00', end: '18:00', venue: 'Gumbuya World', address: '2705 S Gippsland Hwy, Tynong VIC 3813', suburb: 'Tynong', km: 92, mins: 68, type: 'Festival', crowd: 4000, arrival: '08:30', closing: '18:00', team: ['ma', 'le', 'nr'], trailer: 'b1', car: 'car2', potato: 10, generator: 'Generator 3', status: 'confirmed', sentAt: '2026-12-07T14:20', multiDayOf: 'e50i' }),
  mk({ id: 'e50n', title: 'Mornington Racecourse Market', date: '2026-12-13', start: '09:00', end: '14:00', venue: 'Mornington Racecourse', address: '320 Racecourse Rd, Mornington VIC 3931', suburb: 'Mornington', km: 88, mins: 70, type: 'Market', crowd: 1500, arrival: '07:30', closing: '14:00', needed: 2, team: ['jl', 'pr'], trailer: 'b2', car: 'car3', potato: 4, status: 'confirmed', sentAt: '2026-12-07T14:30' }),
  mk({ id: 'e50o', title: 'Coburg Carnevale', date: '2026-12-13', start: '11:00', end: '17:00', venue: 'Bridges Reserve', address: 'Bell St, Coburg VIC 3058', suburb: 'Coburg', km: 34, mins: 40, type: 'Cultural', crowd: 2500, arrival: '09:30', closing: '17:00', team: ['tm', 'ak', 'sp'], trailer: 'crown2', car: 'car1', potato: 7, status: 'confirmed', sentAt: '2026-12-07T14:32' }),
  mk({ id: 'e50p', title: 'Docklands Summer Sounds', date: '2026-12-13', start: '15:00', end: '21:00', venue: 'Victoria Harbour Promenade', address: 'Docklands VIC 3008', suburb: 'Docklands', km: 19, mins: 28, type: 'Festival', crowd: 3000, arrival: '13:00', closing: '21:00', needed: 2, team: [], trailer: 'juice', potato: 5 }),

  /* ---- Week 51 · 14 – 20 Dec (next week, mostly unrostered) ---- */
  mk({ id: 'e51a', title: 'Hoppers Crossing Secondary · Carols', date: '2026-12-15', start: '17:00', end: '20:00', venue: 'Hoppers Crossing SC', address: 'Fraser St, Hoppers Crossing VIC 3029', suburb: 'Hoppers Crossing', km: 7, mins: 12, type: 'School', crowd: 700, arrival: '15:30', closing: '20:00', needed: 2, team: ['sp'], trailer: 'wsmall', status: 'unsent' }),
  mk({ id: 'e51b', title: 'Toyota Altona · Night shift BBQ', date: '2026-12-16', start: '19:00', end: '22:00', venue: 'Toyota Altona', address: '155 Bergin Rd, Altona North VIC 3025', suburb: 'Altona North', km: 9, mins: 14, type: 'Corporate', crowd: 300, arrival: '17:30', closing: '22:00', needed: 2, trailer: 'crown2' }),
  mk({ id: 'e51c', title: 'St Kilda Night Market', date: '2026-12-17', start: '17:00', end: '22:00', venue: "O'Donnell Gardens", address: 'Jacka Blvd, St Kilda VIC 3182', suburb: 'St Kilda', km: 28, mins: 36, type: 'Market', crowd: 2000, arrival: '15:30', closing: '22:00', trailer: '2fryer', management: mgmtMarket }),
  mk({ id: 'e51d', title: 'Tarneit Rise PS · Twilight fair', date: '2026-12-18', start: '16:00', end: '19:00', venue: 'Tarneit Rise PS', address: '7 Bonnievale Ave, Tarneit VIC 3029', suburb: 'Tarneit', km: 12, mins: 17, type: 'School', crowd: 900, arrival: '14:00', closing: '19:00', needed: 2, trailer: 'small', management: mgmtSchool }),
  mk({ id: 'e51e', title: 'Moonee Valley Twilight Market', date: '2026-12-18', start: '17:30', end: '22:30', venue: 'Moonee Valley Racecourse', address: 'Gate 1, McPherson St, Moonee Ponds VIC 3039', suburb: 'Moonee Ponds', km: 26, mins: 32, type: 'Market', crowd: 2500, arrival: '15:30', closing: '22:30', trailer: 'crown' }),
  mk({ id: 'e51f', title: 'Dandenong Christmas Night Market', date: '2026-12-18', start: '18:00', end: '23:00', venue: 'Dandenong Market', address: '40 Cleeland St, Dandenong VIC 3175', suburb: 'Dandenong', km: 52, mins: 54, type: 'Market', crowd: 3000, arrival: '16:00', closing: '23:00', trailer: 'b2' }),
  mk({ id: 'e51g', title: 'Werribee Christmas Festival', date: '2026-12-19', start: '12:00', end: '21:00', venue: 'Chirnside Park', address: 'Watton St, Werribee VIC 3030', suburb: 'Werribee', km: 8, mins: 13, type: 'Council', crowd: 6000, arrival: '10:00', closing: '21:00', needed: 4, trailer: 'wbig' }),
  mk({ id: 'e51h', title: 'Queen Vic Summer Night Market', date: '2026-12-19', start: '17:00', end: '22:00', venue: 'Queen Victoria Market', address: 'Queen St, Melbourne VIC 3000', suburb: 'Melbourne', km: 20, mins: 30, type: 'Market', crowd: 5000, arrival: '15:00', closing: '22:00', trailer: 'crown4', management: mgmtMarket }),
  mk({ id: 'e51i', title: 'Chadstone Christmas Night Market', date: '2026-12-19', start: '16:00', end: '22:00', venue: 'Chadstone car park F', address: '1341 Dandenong Rd, Chadstone VIC 3148', suburb: 'Chadstone', km: 44, mins: 46, type: 'Market', crowd: 4000, arrival: '14:00', closing: '22:00', trailer: 'b1' }),
  mk({ id: 'e51j', title: 'Altona Beach Sunday Market', date: '2026-12-20', start: '09:00', end: '14:00', venue: 'Logan Reserve', address: 'Pier St, Altona VIC 3018', suburb: 'Altona', km: 11, mins: 15, type: 'Market', crowd: 1200, arrival: '07:30', closing: '14:00', needed: 2, trailer: 'wsmall' }),
  mk({ id: 'e51k', title: 'Mornington Racecourse Market', date: '2026-12-20', start: '09:00', end: '14:00', venue: 'Mornington Racecourse', address: '320 Racecourse Rd, Mornington VIC 3931', suburb: 'Mornington', km: 88, mins: 70, type: 'Market', crowd: 1500, arrival: '07:30', closing: '14:00', needed: 2, trailer: 'b2' }),
]

export const availability: AvailabilityWeek[] = [
  {
    weekStart: '2026-12-07',
    requestedAt: '2026-11-30T09:00',
    replies: {
      sp: { at: '2026-11-30T09:12', days: { '2026-12-07': 'yes', '2026-12-08': 'no', '2026-12-09': 'yes', '2026-12-10': 'no', '2026-12-11': 'yes', '2026-12-12': 'yes', '2026-12-13': 'yes' } },
      tm: { at: '2026-11-30T10:40', days: { '2026-12-07': 'no', '2026-12-08': 'yes', '2026-12-09': 'yes', '2026-12-10': 'yes', '2026-12-11': 'yes', '2026-12-12': 'yes', '2026-12-13': 'yes' } },
      pr: { at: '2026-11-30T09:40', days: { '2026-12-07': 'yes', '2026-12-08': 'yes', '2026-12-09': 'no', '2026-12-10': 'yes', '2026-12-11': 'yes', '2026-12-12': 'yes', '2026-12-13': 'yes' } },
      jl: { at: '2026-11-30T11:05', days: { '2026-12-07': 'yes', '2026-12-08': 'no', '2026-12-09': 'no', '2026-12-10': 'no', '2026-12-11': 'yes', '2026-12-12': 'yes', '2026-12-13': 'yes' } },
      le: { at: '2026-11-30T18:30', days: { '2026-12-07': 'no', '2026-12-08': 'no', '2026-12-09': 'yes', '2026-12-10': 'yes', '2026-12-11': 'yes', '2026-12-12': 'yes', '2026-12-13': 'yes' } },
      ma: { at: '2026-12-01T07:55', days: { '2026-12-07': 'yes', '2026-12-08': 'yes', '2026-12-09': 'yes', '2026-12-10': 'yes', '2026-12-11': 'no', '2026-12-12': 'yes', '2026-12-13': 'yes' } },
      ak: { at: '2026-12-02T20:10', days: { '2026-12-07': 'yes', '2026-12-08': 'no', '2026-12-09': 'yes', '2026-12-10': 'yes', '2026-12-11': 'yes', '2026-12-12': 'yes', '2026-12-13': 'yes' } },
      nr: { at: '2026-12-01T12:00', days: { '2026-12-07': 'no', '2026-12-08': 'no', '2026-12-09': 'no', '2026-12-10': 'yes', '2026-12-11': 'no', '2026-12-12': 'yes', '2026-12-13': 'yes' } },
    },
  },
  {
    weekStart: '2026-12-14',
    requestedAt: '2026-12-07T09:00',
    replies: {
      sp: { at: '2026-12-07T09:12', days: { '2026-12-14': 'no', '2026-12-15': 'yes', '2026-12-16': 'yes', '2026-12-17': 'yes', '2026-12-18': 'yes', '2026-12-19': 'yes', '2026-12-20': 'no' } },
      pr: { at: '2026-12-07T09:40', days: { '2026-12-14': 'yes', '2026-12-15': 'yes', '2026-12-16': 'no', '2026-12-17': 'yes', '2026-12-18': 'yes', '2026-12-19': 'yes', '2026-12-20': 'yes' } },
      jl: { at: '2026-12-07T11:05', days: { '2026-12-14': 'yes', '2026-12-15': 'no', '2026-12-16': 'no', '2026-12-17': 'yes', '2026-12-18': 'yes', '2026-12-19': 'yes', '2026-12-20': 'yes' } },
      le: { at: '2026-12-07T18:30', days: { '2026-12-14': 'no', '2026-12-15': 'no', '2026-12-16': 'yes', '2026-12-17': 'yes', '2026-12-18': 'yes', '2026-12-19': 'yes', '2026-12-20': 'yes' } },
      ma: { at: '2026-12-08T07:55', days: { '2026-12-14': 'yes', '2026-12-15': 'yes', '2026-12-16': 'yes', '2026-12-17': 'yes', '2026-12-18': 'no', '2026-12-19': 'yes', '2026-12-20': 'yes' } },
    },
  },
]

export const messages: Message[] = [
  { id: 'm1', at: '2026-11-30T09:00', to: 'all', kind: 'availability', text: 'When can you work next week (7–13 Dec)? Tap to answer: hq.twistabros.com.au/a/…' },
  { id: 'm2', at: '2026-12-07T09:00', to: 'all', kind: 'availability', text: 'When can you work next week (14–20 Dec)? Tap to answer: hq.twistabros.com.au/a/…' },
  { id: 'm3', at: '2026-12-07T14:02', to: 'sp', kind: 'roster', eventId: 'e50b', text: "You're on a shift 🍟 Wed 10 Dec · Wilandra Rise PS Fun Fair · LEAVE warehouse 12:00…" },
  { id: 'm4', at: '2026-12-07T14:02', to: 'ak', kind: 'roster', eventId: 'e50b', text: "You're on a shift 🍟 Wed 10 Dec · Wilandra Rise PS Fun Fair · LEAVE warehouse 12:00…" },
  { id: 'm5', at: '2026-12-08T00:30', to: 'pr', kind: 'report', eventId: 'e49b', text: 'How did St Kilda go? Send your hours, sales and notes: hq.twistabros.com.au/r/…' },
  { id: 'm6', at: '2026-12-08T09:00', to: 'pr', kind: 'nudge', eventId: 'e49b', text: 'Still need your report for St Kilda Night Market (Thu). 30 seconds: hq.twistabros.com.au/r/…' },
]

export const maintenanceLog: MaintenanceLog[] = [
  { id: 'l1', at: '2026-12-01', what: 'Gas swapped', target: 'Crown, Crown 2, Crown 4, B1', by: 'Admin' },
  { id: 'l2', at: '2026-11-30', what: 'Gas swapped', target: 'Werribee Big', by: 'Sam · from trailer check' },
  { id: 'l3', at: '2026-11-28', what: 'Repair', target: 'Juice Box', by: 'Admin', cost: 380, note: 'Tyre blowout on Monash, towed to Werribee Tyres' },
  { id: 'l4', at: '2026-11-28', what: 'Gas swapped', target: '2 Fryer', by: 'Admin' },
  { id: 'l5', at: '2026-11-22', what: 'Oil changed', target: 'Crown 4', by: 'Maya · from trailer check' },
  { id: 'l6', at: '2026-11-14', what: 'Gas swapped', target: 'Crown 3', by: 'Admin' },
]
