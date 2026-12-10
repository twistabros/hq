import { useMemo, useState } from 'react'
import type { Event } from '../data/types'
import {
  carClashes,
  driveToVenue,
  eventsFor,
  firstName,
  overlaps,
  staffAvailability,
  trailerClashes,
  CUSTOM,
  carLabel,
  isCustom,
  trailerLabel,
  trailerSlots,
  setTrailerSlot,
  useStore,
} from '../store/useStore'
import { dayLong, fmtTime, weekStart, weekDays, fmtRange, t12 } from '../lib/date'
import { dowOf, slotLong } from '../lib/avail'
import { Avatar, Button, Kbd, Tag, cx } from './ui'
import { XIcon } from './icons'

type Tab = 'staff' | 'trailer' | 'car'

export function AssignPanel({ event, onClose, initialTab = 'staff', trailerSlot = 0 }: { event: Event; onClose: () => void; initialTab?: Tab; trailerSlot?: number }) {
  const [tab, setTab] = useState<Tab>(initialTab)
  const slotValue = trailerSlots(event)[trailerSlot] ?? null
  const setSlot = (v: string | null) => setRunSheet(event.id, setTrailerSlot(event, trailerSlot, v))
  const [q, setQ] = useState('')
  const rosterOnAssign = useStore((s) => (s.settings.automations as { rosterOnAssign?: boolean } | undefined)?.rosterOnAssign ?? true)
  const [notify, setNotify] = useState(rosterOnAssign)
  const [customText, setCustomText] = useState('')
  const staff = useStore((s) => s.staff)
  const events = useStore((s) => s.events)
  const availability = useStore((s) => s.availability)
  const trailers = useStore((s) => s.trailers)
  const cars = useStore((s) => s.cars)
  const assignStaff = useStore((s) => s.assignStaff)
  const setRunSheet = useStore((s) => s.setRunSheet)
  const setExtraCars = useStore((s) => s.setExtraCars)
  // Cars: slot 0 is the event's main car; slots 1, 2… are the extra cars. (trailerSlot doubles as the car slot when picking a car.)
  const carSlot = trailerSlot
  const extraCars = event.extraCars ?? []
  const carAt = carSlot === 0 ? event.runSheet.carId : extraCars[carSlot - 1] ?? null
  const setCarAt = (val: string | null) => {
    if (carSlot === 0) { setRunSheet(event.id, { carId: val }); return }
    const next = [...extraCars]
    if (val) next[carSlot - 1] = val
    else next.splice(carSlot - 1, 1)
    setExtraCars(event.id, next.filter(Boolean))
  }
  const carsOnEvent = [event.runSheet.carId, ...extraCars].filter(Boolean) as string[]
  const sendRoster = useStore((s) => s.sendRoster)

  const needsTow = !event.runSheet.team.some((id) => staff.find((s) => s.id === id)?.roles.includes('drive'))

  const ranked = useMemo(() => {
    const thisWeek = weekDays(weekStart(event.date))
    return staff
      .filter((s) => s.active && !event.runSheet.team.includes(s.id))
      .map((s) => {
        const avail = staffAvailability(availability, s.id, event.date, event.runSheet.leave ?? event.start, event.end)
        const clash = eventsFor(events, s.id, event.date).find((e) => e.id !== event.id && overlaps(e, event))
        const drive = driveToVenue(s, event)
        const shiftsThisWeek = events.filter((e) => thisWeek.includes(e.date) && e.runSheet.team.includes(s.id)).length
        let bucket: 'best' | 'far' | 'part' | 'no' = 'best'
        let reason = ''
        if (clash) {
          bucket = 'no'
          reason = `Already on ${clash.title} · ${t12(clash.start)}`
        } else if (avail === 'no') {
          bucket = 'no'
          reason = 'Said unavailable'
        } else if (avail === 'part') {
          bucket = 'part'
          reason = `Only free ${slotLong(availability.find((w) => w.weekStart === weekStart(event.date))?.replies[s.id]?.days[event.date]).toLowerCase()}`
        } else if (drive.mins > 60) {
          bucket = 'far'
        }
        const u = s.usualWeek?.[dowOf(event.date)]
        const usual = avail === 'unknown' && u ? (u === 'no' ? "can't" : slotLong(u).toLowerCase()) : null
        return { s, avail, drive, shiftsThisWeek, bucket, reason, usual }
      })
      .filter((r) => !q || r.s.name.toLowerCase().includes(q.toLowerCase()))
      .sort((a, b) => {
        const order = { best: 0, far: 1, part: 2, no: 3 }
        if (order[a.bucket] !== order[b.bucket]) return order[a.bucket] - order[b.bucket]
        if (a.avail !== b.avail) {
          const rank = { yes: 0, part: 1, unknown: 2, no: 3 }
          return rank[a.avail] - rank[b.avail]
        }
        if (a.drive.mins !== b.drive.mins) return a.drive.mins - b.drive.mins
        return a.shiftsThisWeek - b.shiftsThisWeek
      })
  }, [staff, events, availability, event, q])

  const tClash = trailerClashes(events, event.date)
  const cClash = carClashes(events, event.date)
  const trailerUse = (id: string) => events.find((e) => e.id !== event.id && e.date === event.date && trailerSlots(e).includes(id))
  const carUse = (id: string) => events.find((e) => e.id !== event.id && e.date === event.date && e.runSheet.carId === id)

  const pick = (staffId: string) => {
    assignStaff(event.id, staffId)
    if (notify) sendRoster(event.id, [staffId])
  }


  return (
    <aside className="flex h-full w-full flex-col bg-surface md:w-[400px] md:border-l md:border-line">
      <div className="border-b border-line-2 px-4 pt-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11.5px] text-muted">
              {dayLong(event.date)} · {fmtRange(event.start, event.end)} · {trailerSlots(event).map((x) => trailerLabel(trailers, x)).filter(Boolean).join(' + ') || 'no trailer'}
            </p>
            <h2 className="truncate text-[15px] font-semibold tracking-tight">{event.title}</h2>
            {needsTow && <p className="mt-1 text-[12.5px] text-ink-2">Needs a driver</p>}
          </div>
          <Button variant="ghost" onClick={onClose} aria-label="Close">
            <XIcon />
          </Button>
        </div>
        <div className="mt-3 flex gap-4">
          {/* Only the list you opened: adding to the team shows staff only, picking a trailer shows trailers only. */}
          {[initialTab].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={cx('border-b-2 px-0.5 py-[7px] text-[13px] font-medium capitalize', tab === t ? 'border-ink text-ink' : 'border-transparent text-muted')}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {tab === 'staff' && (
        <>
          <div className="bg-surface-2 pt-3">
           <div className="mx-auto w-full max-w-[480px] px-5">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search"
              className="h-9 w-full rounded-[10px] border-0 bg-[#e9e9eb] px-3.5 text-[15px] text-ink outline-none placeholder:text-[#8e8e93] focus:bg-[#e2e2e6]"
            />
           </div>
          </div>
          <div className="flex-1 overflow-auto bg-[#f2f2f7] pb-4">
           <div className="mx-auto flex w-full max-w-[480px] flex-col gap-2 px-5">
            {/* Same look as the staff page: half-width cards, men on the left and women on the right. Best picks first within each column. */}
            {(['best', 'far', 'part', 'no'] as const).map((bucket) => {
              const rows = ranked.filter((r) => r.bucket === bucket)
              if (!rows.length) return null
              return (
                <div key={bucket}>
                  {/* the first group has no heading; the others say why they're lower down */}
                  {bucket === 'best' ? <span className="block pt-3" /> : (
                    <p className="mx-auto flex w-[92%] justify-between px-1 pt-4 pb-1.5 text-[11.5px] font-medium tracking-[.02em] text-[#6e6e73] uppercase">
                      <span>{bucket === 'far' ? 'Available, further away' : bucket === 'part' ? 'Free for part of it' : 'Said unavailable or already on · still assignable'}</span>
                      {bucket === 'part' && <span className="font-normal tracking-normal normal-case">{fmtTime(event.runSheet.leave ?? event.start)} – {fmtTime(event.end)}</span>}
                    </p>
                  )}
                  <div className="mx-auto grid w-[92%] grid-cols-2 gap-2">
                    {[rows.filter((r) => r.s.gender !== 'f'), rows.filter((r) => r.s.gender === 'f')].map((col, k) => (
                      <div key={k} className="flex flex-col gap-2">
                        {col.map((r) => (
                          <button
                            key={r.s.id}
                            type="button"
                            onClick={() => pick(r.s.id)}
                            title={r.reason ? `${r.reason}. You can still add them.` : undefined}
                            className={cx(
                              'flex w-full flex-col items-center gap-0.5 rounded-2xl bg-white px-1.5 pt-2.5 pb-2 text-center shadow-[0_1px_2px_rgba(0,0,0,.05),0_6px_16px_rgba(0,0,0,.05)] transition-transform duration-150 active:scale-[.97]',
                              r.bucket === 'no' && 'opacity-60',
                            )}
                          >
                            <span className="rounded-full ring-1 ring-black/5"><Avatar name={r.s.name} src={r.s.photoUrl} size={36} /></span>
                            <span className="mt-0.5 w-full truncate text-[12.5px] font-semibold tracking-[-.01em]">{r.s.name}</span>
                            <span className="w-full truncate text-[10px] text-[#8e8e93]">
                              {r.reason || [r.avail === 'yes' ? 'Available' : r.avail === 'unknown' ? (r.usual ? `usually ${r.usual}` : 'No reply') : '', r.s.roles.includes('drive') ? 'drives' : '', r.s.suburb].filter(Boolean).join(' · ')}
                            </span>
                            <span className={cx('mt-0.5 rounded-full px-2 py-[2px] text-[10px] font-medium', r.shiftsThisWeek <= 3 ? 'bg-[#e8f6ec] text-[#1f7a3e]' : r.shiftsThisWeek >= 5 ? 'bg-[#fff3df] text-[#8a5a00]' : 'bg-[#f2f2f7] text-ink-2')}>
                              {r.shiftsThisWeek} shift{r.shiftsThisWeek === 1 ? '' : 's'} this week
                            </span>
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              )
            })}
            {ranked.length === 0 && <p className="px-3 py-8 text-center text-muted">Everyone's already on this event.</p>}
           </div>
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-line-2 bg-surface-2 px-4 py-3">
            <label className="flex items-center gap-2 text-[12.5px] text-ink-2">
              <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
              Text them when assigned
            </label>
            <span className="hidden text-[11.5px] text-muted md:inline">
              <Kbd>Enter</Kbd> assign
            </span>
          </div>
        </>
      )}

      {tab === 'trailer' && (
        <div className="flex-1 overflow-auto px-2 py-2">
          <div className="mb-2 rounded-lg border border-dashed border-[#b8b8b4] px-3 py-2.5">
            <p className="mb-1.5 text-[11px] font-semibold tracking-[.05em] text-muted uppercase">Custom setup - this event only</p>
            {isCustom(slotValue) ? (
              <div className="flex items-center justify-between gap-2 text-[13px]">
                <span className="font-medium">{trailerLabel(trailers, slotValue)}</span>
                <Button size="sm" onClick={() => setSlot(null)}>Remove</Button>
              </div>
            ) : (
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  const t = customText.trim()
                  if (!t) return
                  setSlot(CUSTOM + t)
                  setCustomText('')
                }}
              >
                <input value={customText} onChange={(e) => setCustomText(e.target.value)} placeholder="Type setup name…" className="h-8 min-w-0 flex-1 rounded-md border border-[#dcdcd9] px-2.5 text-[13px] outline-none focus:border-ink" />
                <Button type="submit" size="md">Use</Button>
              </form>
            )}
          </div>
          {trailers.map((t) => {
            const use = trailerUse(t.id)
            const current = slotValue === t.id
            const elsewhere = !current && trailerSlots(event).includes(t.id)
            const blocked = t.status === 'service'
            return (
              <button
                key={t.id}
                type="button"
                disabled={blocked}
                onClick={() => setSlot(current ? null : t.id)}
                className={cx(
                  'grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg border px-3 py-2.5 text-left',
                  current ? 'border-ink bg-surface-2' : 'border-transparent hover:border-line hover:bg-surface-2',
                  blocked && 'opacity-50',
                )}
              >
                <span className="min-w-0">
                  <span className="flex items-center gap-2 text-[13px] font-medium">
                    {t.name}
                    {t.otherBrand && <Tag>Other brand</Tag>}
                    {current && <Tag tone="dark">Selected</Tag>}
                    {elsewhere && <Tag>Already added</Tag>}
                  </span>
                  <span className={cx('block truncate text-[11.5px]', use || blocked ? 'text-bad-ink' : 'text-muted')}>
                    {blocked ? t.note ?? 'In service' : use ? `Also on ${use.title} · ${t12(use.start)}` : t.status === 'gas-due' ? 'Gas check due' : 'Free this day'}
                  </span>
                </span>
                {tClash.has(t.id) && !current && <Tag tone="bad">clash</Tag>}
              </button>
            )
          })}
        </div>
      )}

      {tab === 'car' && (
        <div className="flex-1 overflow-auto px-2 py-2">
          <div className="mb-2 rounded-lg border border-dashed border-[#b8b8b4] px-3 py-2.5">
            <p className="mb-1.5 text-[11px] font-semibold tracking-[.05em] text-muted uppercase">Custom car · this event only</p>
            {isCustom(carAt) ? (
              <div className="flex items-center justify-between gap-2 text-[13px]">
                <span className="font-medium">{carLabel(cars, carAt)}</span>
                <Button size="sm" onClick={() => setCarAt(null)}>Remove</Button>
              </div>
            ) : (
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  const t = customText.trim()
                  if (!t) return
                  setCarAt(CUSTOM + t)
                  setCustomText('')
                }}
              >
                <input value={customText} onChange={(e) => setCustomText(e.target.value)} placeholder="Type a car name…" className="h-8 min-w-0 flex-1 rounded-md border border-[#dcdcd9] px-2.5 text-[13px] outline-none focus:border-ink" />
                <Button type="submit" size="md">Use</Button>
              </form>
            )}
          </div>
          {cars.map((c) => {
            const use = carUse(c.id)
            const current = carAt === c.id
            const elsewhere = !current && carsOnEvent.includes(c.id) // already another car on this same event
            const trailer = trailers.find((t) => t.id === event.runSheet.trailerId)
            const cannotTow = c.tows === 'none' || (c.tows === 'small' && trailer && !/small|juice/i.test(trailer.name))
            return (
              <button
                key={c.id}
                type="button"
                disabled={elsewhere}
                onClick={() => setCarAt(current ? null : c.id)}
                className={cx(
                  'grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg border px-3 py-2.5 text-left',
                  current ? 'border-ink bg-surface-2' : 'border-transparent hover:border-line hover:bg-surface-2',
                  cannotTow && 'opacity-60',
                )}
              >
                <span className="min-w-0">
                  <span className="flex items-center gap-2 text-[13px] font-medium">
                    {c.name}
                    {current && <Tag tone="dark">Chosen</Tag>}
                    {elsewhere && <Tag>Already added</Tag>}
                  </span>
                  <span className={cx('block truncate text-[11.5px]', use || cannotTow ? 'text-bad-ink' : 'text-muted')}>
                    {use ? `Also on ${use.title}` : cannotTow ? (c.tows === 'none' ? "Can't tow" : `Small trailers only · ${trailer?.name} is too big`) : c.tows === 'large' ? 'Tows anything · free' : 'Small trailers · free'}
                  </span>
                </span>
                {cClash.has(c.id) && !current && <Tag tone="bad">clash</Tag>}
              </button>
            )
          })}
        </div>
      )}
    </aside>
  )
}

export function teamNames(ids: string[], staff: { id: string; name: string }[]): string {
  return ids.map((id) => firstName(staff.find((s) => s.id === id)?.name ?? id)).join(', ')
}
