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
  useStore,
} from '../store/useStore'
import { dayLong, fmtDuration, weekStart, weekDays } from '../lib/date'
import { Avatar, Button, Kbd, Tag, cx } from './ui'
import { XIcon } from './icons'

type Tab = 'staff' | 'trailer' | 'car'

export function AssignPanel({ event, onClose, initialTab = 'staff' }: { event: Event; onClose: () => void; initialTab?: Tab }) {
  const [tab, setTab] = useState<Tab>(initialTab)
  const [q, setQ] = useState('')
  const [notify, setNotify] = useState(true)
  const [customText, setCustomText] = useState('')
  const staff = useStore((s) => s.staff)
  const events = useStore((s) => s.events)
  const availability = useStore((s) => s.availability)
  const trailers = useStore((s) => s.trailers)
  const cars = useStore((s) => s.cars)
  const assignStaff = useStore((s) => s.assignStaff)
  const unassignStaff = useStore((s) => s.unassignStaff)
  const setRunSheet = useStore((s) => s.setRunSheet)
  const sendRoster = useStore((s) => s.sendRoster)

  const slot = event.runSheet.team.length + 1
  const needsTow = !event.runSheet.team.some((id) => staff.find((s) => s.id === id)?.roles.includes('tows'))

  const ranked = useMemo(() => {
    const thisWeek = weekDays(weekStart(event.date))
    return staff
      .filter((s) => s.active && !event.runSheet.team.includes(s.id))
      .map((s) => {
        const avail = staffAvailability(availability, s.id, event.date)
        const clash = eventsFor(events, s.id, event.date).find((e) => e.id !== event.id && overlaps(e, event))
        const drive = driveToVenue(s, event)
        const shiftsThisWeek = events.filter((e) => thisWeek.includes(e.date) && e.runSheet.team.includes(s.id)).length
        let bucket: 'best' | 'far' | 'no' = 'best'
        let reason = ''
        if (clash) {
          bucket = 'no'
          reason = `Already on ${clash.title} · ${clash.start}`
        } else if (avail === 'no') {
          bucket = 'no'
          reason = 'Said unavailable'
        } else if (drive.mins > 60) {
          bucket = 'far'
        }
        return { s, avail, drive, shiftsThisWeek, bucket, reason }
      })
      .filter((r) => !q || r.s.name.toLowerCase().includes(q.toLowerCase()))
      .sort((a, b) => {
        const order = { best: 0, far: 1, no: 2 }
        if (order[a.bucket] !== order[b.bucket]) return order[a.bucket] - order[b.bucket]
        if (a.avail !== b.avail) return a.avail === 'yes' ? -1 : 1
        if (a.drive.mins !== b.drive.mins) return a.drive.mins - b.drive.mins
        return a.shiftsThisWeek - b.shiftsThisWeek
      })
  }, [staff, events, availability, event, q])

  const tClash = trailerClashes(events, event.date)
  const cClash = carClashes(events, event.date)
  const trailerUse = (id: string) => events.find((e) => e.id !== event.id && e.date === event.date && e.runSheet.trailerId === id)
  const carUse = (id: string) => events.find((e) => e.id !== event.id && e.date === event.date && e.runSheet.carId === id)

  const pick = (staffId: string) => {
    assignStaff(event.id, staffId)
    if (notify) sendRoster(event.id, [staffId])
  }

  let lastBucket = ''

  return (
    <aside className="flex h-full w-full flex-col bg-surface md:w-[400px] md:border-l md:border-line">
      <div className="border-b border-line-2 px-4 pt-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11.5px] text-muted">
              {dayLong(event.date)} · {event.start} – {event.end} · {trailerLabel(trailers, event.runSheet.trailerId) ?? 'no trailer'}
            </p>
            <h2 className="truncate text-[15px] font-semibold tracking-tight">{event.title}</h2>
            <p className="mt-1 text-[12.5px] text-ink-2">
              Crew slot <b className="font-semibold">{Math.min(slot, event.neededCrew)} of {event.neededCrew}</b>
              {needsTow && ' · needs a tow driver'}
            </p>
          </div>
          <Button variant="ghost" onClick={onClose} aria-label="Close">
            <XIcon />
          </Button>
        </div>
        <div className="mt-3 flex gap-4">
          {(['staff', 'trailer', 'car'] as Tab[]).map((t) => (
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
          {event.runSheet.team.length > 0 && (
            <div className="border-b border-line-2 px-4 py-2.5">
              <p className="pb-1.5 text-[11px] font-semibold tracking-[.05em] text-muted uppercase">On this event · tap × to remove</p>
              <div className="flex flex-wrap gap-1.5">
                {event.runSheet.team.map((id) => {
                  const s = staff.find((x) => x.id === id)
                  if (!s) return null
                  return (
                    <span key={id} className="inline-flex items-center gap-1.5 rounded-md border border-[#dcdcd9] py-[2px] pr-1 pl-[2px] text-xs font-medium">
                      <Avatar name={s.name} size={22} />
                      {s.name}
                      <button
                        type="button"
                        aria-label={`Remove ${s.name}`}
                        onClick={() => unassignStaff(event.id, id)}
                        className="grid h-5 w-5 place-items-center rounded text-[14px] leading-none text-muted hover:bg-brand-tint hover:text-brand"
                      >
                        ×
                      </button>
                    </span>
                  )
                })}
              </div>
            </div>
          )}
          <div className="px-3 pt-2.5">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search staff…"
              className="h-8 w-full rounded-md border border-[#dcdcd9] px-2.5 text-[13px] outline-none focus:border-ink"
            />
          </div>
          <div className="flex-1 overflow-auto px-2 pb-3">
            {ranked.map((r) => {
              const showHeader = r.bucket !== lastBucket
              lastBucket = r.bucket
              return (
                <div key={r.s.id}>
                  {showHeader && (
                    <p className="flex justify-between px-3 pt-3.5 pb-1 text-[11px] font-semibold tracking-[.05em] text-muted uppercase">
                      <span>{r.bucket === 'best' ? 'Best picks' : r.bucket === 'far' ? 'Available, further away' : 'Not an option'}</span>
                      {r.bucket === 'best' && <span className="font-normal tracking-normal normal-case">available · free · nearest</span>}
                    </p>
                  )}
                  <button
                    type="button"
                    disabled={r.bucket === 'no'}
                    onClick={() => pick(r.s.id)}
                    className={cx(
                      'grid w-full grid-cols-[32px_minmax(0,1fr)_76px_70px] items-center gap-2.5 rounded-lg border border-transparent px-3 py-2.5 text-left',
                      r.bucket === 'no' ? 'opacity-50' : 'hover:border-line hover:bg-surface-2',
                    )}
                  >
                    <Avatar name={r.s.name} size={32} />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-medium">{r.s.name}</span>
                      <span className="block truncate text-[11.5px] text-muted">
                        {r.reason ||
                          [
                            r.avail === 'yes' ? 'Available' : r.avail === 'unknown' ? 'No reply yet' : '',
                            r.s.roles.includes('tows') ? 'can tow' : '',
                            r.s.roles.includes('lead') ? 'lead' : '',
                            r.s.suburb,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                      </span>
                    </span>
                    <span className="text-right text-xs font-medium">
                      {r.bucket === 'no' ? '—' : `${r.drive.km} km`}
                      <small className="block font-normal text-muted">{r.bucket === 'no' ? '' : `~${fmtDuration(r.drive.mins)}`}</small>
                    </span>
                    <span className={cx('text-right text-xs font-medium', r.shiftsThisWeek <= 3 ? 'text-[#1f7a3e]' : r.shiftsThisWeek >= 5 ? 'text-[#8a5a00]' : '')}>
                      {r.shiftsThisWeek} shift{r.shiftsThisWeek === 1 ? '' : 's'}
                      <small className="block font-normal text-muted">this week</small>
                    </span>
                  </button>
                </div>
              )
            })}
            {ranked.length === 0 && <p className="px-3 py-8 text-center text-muted">Everyone's already on this event.</p>}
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
            <p className="mb-1.5 text-[11px] font-semibold tracking-[.05em] text-muted uppercase">Custom trailer · this event only</p>
            {isCustom(event.runSheet.trailerId) ? (
              <div className="flex items-center justify-between gap-2 text-[13px]">
                <span className="font-medium">{trailerLabel(trailers, event.runSheet.trailerId)}</span>
                <Button size="sm" onClick={() => setRunSheet(event.id, { trailerId: null })}>Remove</Button>
              </div>
            ) : (
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  const t = customText.trim()
                  if (!t) return
                  setRunSheet(event.id, { trailerId: CUSTOM + t })
                  setCustomText('')
                }}
              >
                <input value={customText} onChange={(e) => setCustomText(e.target.value)} placeholder="Type a trailer name…" className="h-8 min-w-0 flex-1 rounded-md border border-[#dcdcd9] px-2.5 text-[13px] outline-none focus:border-ink" />
                <Button type="submit" size="md">Use</Button>
              </form>
            )}
          </div>
          {trailers.map((t) => {
            const use = trailerUse(t.id)
            const current = event.runSheet.trailerId === t.id
            const blocked = t.status === 'service'
            return (
              <button
                key={t.id}
                type="button"
                disabled={blocked}
                onClick={() => setRunSheet(event.id, { trailerId: current ? null : t.id })}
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
                    {current && <Tag tone="dark">Chosen</Tag>}
                  </span>
                  <span className={cx('block truncate text-[11.5px]', use || blocked ? 'text-bad-ink' : 'text-muted')}>
                    {blocked ? t.note ?? 'In service' : use ? `Also on ${use.title} · ${use.start}` : t.status === 'gas-due' ? 'Gas check due' : 'Free this day'}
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
            {isCustom(event.runSheet.carId) ? (
              <div className="flex items-center justify-between gap-2 text-[13px]">
                <span className="font-medium">{carLabel(cars, event.runSheet.carId)}</span>
                <Button size="sm" onClick={() => setRunSheet(event.id, { carId: null })}>Remove</Button>
              </div>
            ) : (
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  const t = customText.trim()
                  if (!t) return
                  setRunSheet(event.id, { carId: CUSTOM + t })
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
            const current = event.runSheet.carId === c.id
            const trailer = trailers.find((t) => t.id === event.runSheet.trailerId)
            const cannotTow = c.tows === 'none' || (c.tows === 'small' && trailer && !/small|juice/i.test(trailer.name))
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setRunSheet(event.id, { carId: current ? null : c.id })}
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
