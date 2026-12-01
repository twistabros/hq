/* Turns src/data/seed.ts into supabase/migrations/0003_seed.sql.
   Run: node scripts/gen-seed.cjs (built by scripts/build-gen-seed.sh) */
import * as seed from '../src/data/seed'

const q = (v: unknown): string => {
  if (v === null || v === undefined) return 'null'
  if (typeof v === 'number') return String(v)
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  if (Array.isArray(v)) return `array[${v.map(q).join(',')}]::text[]`
  if (typeof v === 'object') return `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`
  return `'${String(v).replace(/'/g, "''")}'`
}
const rows = (table: string, cols: string[], data: unknown[][]) =>
  data.length ? `insert into ${table} (${cols.join(', ')}) values\n${data.map((r) => `  (${r.map(q).join(', ')})`).join(',\n')}\n  on conflict do nothing;\n` : ''

let sql = '-- generated from src/data/seed.ts · demo data; real events arrive from Google Calendar\n'

sql += rows('staff', ['id', 'name', 'phone', 'suburb', 'km_to_warehouse', 'min_to_warehouse', 'roles', 'since', 'licence', 'usual_days', 'notes', 'active', 'trial', 'reliability'],
  seed.staff.map((s) => [s.id, s.name, s.phone, s.suburb, s.kmToWarehouse, s.minToWarehouse, s.roles, s.since, s.licence, s.usualDays, s.notes, s.active, !!s.trial, s.reliability]))

sql += rows('trailers', ['id', 'name', 'other_brand', 'gas_checked', 'oil_checked', 'oil_events_since', 'tyres_checked', 'rego_due', 'gas_compliance', 'status', 'note', 'sort'],
  seed.trailers.map((t, i) => [t.id, t.name, !!t.otherBrand, t.gasChecked, t.oilChecked, t.oilEventsSince, t.tyresChecked, t.regoDue, t.gasCompliance, t.status, t.note ?? null, i]))

sql += rows('cars', ['id', 'name', 'tows', 'rego_due', 'service_km', 'odometer', 'tyres', 'fuel_card', 'sort'],
  seed.cars.map((c, i) => [c.id, c.name, c.tows, c.regoDue, c.serviceKm, c.odometer, c.tyres, c.fuelCard, i]))

sql += rows('equipment', ['id', 'name', 'kind', 'detail', 'where_now', 'returned', 'fuel', 'service', 'note'],
  seed.equipment.map((e) => [e.id, e.name, e.kind, e.detail, e.where, e.returned, e.fuel ?? null, e.service, e.note ?? null]))

const custom = (id: string | null) => (id && id.startsWith('custom:') ? id.slice(7) : null)
const ref = (id: string | null) => (id && !id.startsWith('custom:') ? id : null)

sql += rows('events', ['id', 'source', 'title', 'date', 'start_time', 'end_time', 'venue', 'address', 'suburb', 'km', 'mins', 'type', 'crowd', 'arrival', 'closing', 'needed_crew',
  'leave_time', 'trailer_id', 'trailer_custom', 'car_id', 'car_custom', 'potato', 'lights', 'generator', 'priority_notes', 'management_notes', 'map_url', 'roster_sent_at', 'multi_day_of'],
  seed.events.map((e) => [e.id, 'demo', e.title, e.date, e.start, e.end, e.venue, e.address, e.suburb, e.km, e.mins, e.type, e.crowd, e.arrival, e.closing, e.neededCrew,
    e.runSheet.leave, ref(e.runSheet.trailerId), custom(e.runSheet.trailerId), ref(e.runSheet.carId), custom(e.runSheet.carId), e.runSheet.potato, e.runSheet.lights, e.runSheet.generatorId,
    e.priorityNotes, e.managementNotes, e.mapAttached ? 'demo://map' : null, e.rosterSentAt, e.multiDayOf ?? null]))

const crew: unknown[][] = []
for (const e of seed.events)
  e.runSheet.team.forEach((sid, i) => {
    const r = e.reports[sid]
    crew.push([e.id, sid, e.crewStatus[sid] ?? 'unsent', i, e.checklist[sid] ?? [], Array.from({ length: e.photos[sid] ?? 0 }, (_, k) => `demo://photo-${k + 1}`),
      r?.start ?? null, r?.end ?? null, r?.sales ?? null, r?.notes ?? null, r?.submittedAt ?? null])
  })
sql += rows('event_crew', ['event_id', 'staff_id', 'status', 'position', 'checklist', 'photo_urls', 'report_start', 'report_end', 'report_sales', 'report_notes', 'report_submitted_at'], crew)

sql += rows('availability_requests', ['week_start', 'requested_at'], seed.availability.filter((a) => a.requestedAt).map((a) => [a.weekStart, a.requestedAt]))
const av: unknown[][] = []
for (const a of seed.availability) for (const [sid, r] of Object.entries(a.replies)) if (r) av.push([a.weekStart, sid, r.days, r.at])
sql += rows('availability', ['week_start', 'staff_id', 'days', 'replied_at'], av)

sql += rows('messages', ['id', 'at', 'to_staff', 'to_all', 'kind', 'body', 'event_id', 'status'],
  seed.messages.map((m) => [m.id, m.at, m.to === 'all' ? null : m.to, m.to === 'all', m.kind, m.text, m.eventId ?? null, 'simulated']))

sql += rows('maintenance_log', ['id', 'at', 'what', 'target', 'by', 'cost', 'note'],
  seed.maintenanceLog.map((l) => [l.id, l.at, l.what, l.target, l.by, l.cost ?? null, l.note ?? null]))

sql += `insert into settings (key, value) values ('warehouse', '{"name":"Warehouse","suburb":"Laverton North","address":""}') on conflict do nothing;\n`

process.stdout.write(sql)
