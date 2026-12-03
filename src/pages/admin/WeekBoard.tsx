import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { eventStatus, trailerClashes, trailerLabel, trailerSlots, useStore } from '../../store/useStore'
import { TODAY, addDays, dayShort, iso, parse, stamp, toLocal, weekDays, weekLabel, weekNumber, weekStart, DAY_NAMES, MONTHS, MONTHS_FULL } from '../../lib/date'
import { Avatar, Button, Dot, EmptySlot, Kbd, cx } from '../../components/ui'
import { ChevronLeft, ChevronRight } from '../../components/icons'
import { EventPanel, statusMeta } from '../../components/EventPanel'
import { AssignPanel } from '../../components/AssignPanel'
import { EventForm } from '../../components/EventForm'
import type { Event } from '../../data/types'

const borderByStatus: Record<ReturnType<typeof eventStatus>, string> = {
  unrostered: 'border-l-brand bg-brand-tint border-dashed border-l-solid',
  needs: 'border-l-brand',
  declined: 'border-l-brand',
  unconfirmed: 'border-l-gold',
  confirmed: 'border-l-ok',
  done: 'border-l-[#c9c9c5] opacity-80',
}

type View = 'week' | 'month' | '2days'

export function WeekBoard() {
  const [params, setParams] = useSearchParams()
  const events = useStore((s) => s.events)
  const staff = useStore((s) => s.staff)
  const trailers = useStore((s) => s.trailers)
  const sendRoster = useStore((s) => s.sendRoster)
  const sync = useStore((s) => s.settings.gcal_sync as { status?: string; last_at?: string; error?: string } | undefined)
  const syncing = useStore((s) => s.syncing)
  const syncNow = useStore((s) => s.syncNow)
  const [adding, setAdding] = useState(false)
  const [panel, setPanel] = useState<{ mode: 'event' } | { mode: 'assign'; tab: 'staff' | 'trailer' | 'car'; trailerSlot?: number }>({ mode: 'event' })

  const ws = weekStart(params.get('week') ?? TODAY)
  const selectedId = params.get('event')
  const viewParam = params.get('view')
  const view: View = viewParam === 'month' ? 'month' : viewParam === '2days' ? '2days' : 'week'
  const days = weekDays(ws)

  // 2-day view (phone-friendly): the day in ?day= on the left, the next day on the right
  const dayParam = params.get('day')
  const day2 = dayParam && /^\d{4}-\d{2}-\d{2}$/.test(dayParam) ? dayParam : TODAY
  const pairDays = useMemo(() => [day2, addDays(day2, 1)], [day2])
  const pairLabel = (() => {
    const a = parse(pairDays[0])
    const b = parse(pairDays[1])
    if (a.getMonth() === b.getMonth()) return `${DAY_NAMES[a.getDay()]} ${a.getDate()} – ${DAY_NAMES[b.getDay()]} ${b.getDate()} ${MONTHS[b.getMonth()]}`
    return `${DAY_NAMES[a.getDay()]} ${a.getDate()} ${MONTHS[a.getMonth()]} – ${DAY_NAMES[b.getDay()]} ${b.getDate()} ${MONTHS[b.getMonth()]}`
  })()

  // month view: the month that contains the current week's Thursday, laid out Mon → Sun
  const anchor = parse(addDays(ws, 3))
  const monthFirst = iso(new Date(anchor.getFullYear(), anchor.getMonth(), 1))
  const monthStart = weekStart(monthFirst)
  const monthDays = Array.from({ length: 42 }, (_, i) => addDays(monthStart, i)).filter((d, i) => i < 35 || d.slice(0, 7) === monthFirst.slice(0, 7) || addDays(monthStart, 35).slice(0, 7) === monthFirst.slice(0, 7))
  const monthLabel = `${MONTHS_FULL[anchor.getMonth()]} ${anchor.getFullYear()}`
  const setView = (v: View) => {
    const next = new URLSearchParams(params)
    if (v === 'week') next.delete('view')
    else next.set('view', v)
    if (v === '2days') {
      // land on today if it's in the week being looked at, else the week's Monday
      if (view !== '2days') next.set('day', days.includes(TODAY) ? TODAY : ws)
    } else {
      // keep the week in step with where the 2-day view was
      if (view === '2days') next.set('week', weekStart(day2))
      next.delete('day')
    }
    setParams(next, { replace: true })
  }
  const shiftMonth = (n: number) => {
    const d = new Date(anchor.getFullYear(), anchor.getMonth() + n, 1)
    setWeek(weekStart(iso(d)))
  }

  const setWeek = (d: string) => {
    const next = new URLSearchParams(params)
    next.set('week', d)
    setParams(next, { replace: true })
  }
  const setDay = (d: string) => {
    const next = new URLSearchParams(params)
    next.set('day', d)
    next.set('week', weekStart(d))
    setParams(next, { replace: true })
  }
  // ‹ › and swipes move 2 days at a time in the 2-day view
  const shiftPair = (n: 1 | -1) => setDay(addDays(day2, n * 2))
  const boardTouch = useRef<{ x: number; y: number } | null>(null)
  const select = (id: string | null) => {
    const next = new URLSearchParams(params)
    if (id) next.set('event', id)
    else next.delete('event')
    setParams(next, { replace: true })
    setPanel({ mode: 'event' })
  }

  const selected = events.find((e) => e.id === selectedId) ?? null

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (panel.mode === 'assign') setPanel({ mode: 'event' })
        else select(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panel.mode, params])

  const gridDays = view === '2days' ? pairDays : days
  const scopeDays = view === 'month' ? monthDays.filter((d) => d.slice(0, 7) === monthFirst.slice(0, 7)) : gridDays
  const weekEvents = useMemo(() => events.filter((e) => scopeDays.includes(e.date)).sort((a, b) => a.start.localeCompare(b.start)), [events, scopeDays])
  // chronological order for swiping between events on the phone
  const touch = useRef<{ x: number; y: number } | null>(null)
  const step = (dir: 1 | -1) => {
    if (!selectedId) return
    const i = ordered.findIndex((e) => e.id === selectedId)
    const next = ordered[i + dir]
    if (next) select(next.id)
  }
  const byDate = useMemo(() => {
    const m: Record<string, Event[]> = {}
    for (const e of events) (m[e.date] ??= []).push(e)
    for (const k in m) m[k].sort((a, b) => a.start.localeCompare(b.start))
    return m
  }, [events])
  const byDay = useMemo(() => Object.fromEntries(gridDays.map((d) => [d, weekEvents.filter((e) => e.date === d)])), [gridDays, weekEvents])
  const ordered = useMemo(() => (view === 'month' ? monthDays.flatMap((d) => byDate[d] ?? []) : gridDays.flatMap((d) => byDay[d] ?? [])), [view, monthDays, byDate, gridDays, byDay])
  const clashByDay = useMemo(() => Object.fromEntries(gridDays.map((d) => [d, trailerClashes(events, d)])), [gridDays, events])

  const counts = useMemo(() => {
    const c = { total: weekEvents.length, confirmed: 0, needs: 0, unconfirmed: 0, shifts: 0, people: new Set<string>(), unsent: 0 }
    for (const e of weekEvents) {
      const st = eventStatus(e, TODAY)
      if (st === 'confirmed' || st === 'done') c.confirmed++
      else if (st === 'unconfirmed') c.unconfirmed++
      else c.needs++
      c.shifts += e.runSheet.team.length
      e.runSheet.team.forEach((id) => c.people.add(id))
      c.unsent += e.runSheet.team.filter((id) => e.crewStatus[id] === 'unsent').length
    }
    return c
  }, [weekEvents])

  const sendAll = () => {
    for (const e of weekEvents) if (e.runSheet.team.some((id) => e.crewStatus[id] === 'unsent')) sendRoster(e.id)
  }

  return (
    <div className="flex min-h-screen md:h-full md:min-h-0">
      {adding && <EventForm onClose={() => setAdding(false)} onSaved={(id) => select(id)} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 md:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[16px] font-semibold tracking-tight">
              {view === 'month' ? monthLabel : view === '2days' ? pairLabel : `Week ${weekNumber(ws)} · ${weekLabel(ws)}`}
            </h1>
            <div className="inline-flex overflow-hidden rounded-md border border-[#dcdcd9]">
              <button
                type="button"
                aria-label={view === 'month' ? 'Previous month' : view === '2days' ? 'Back 2 days' : 'Previous week'}
                onClick={() => (view === 'month' ? shiftMonth(-1) : view === '2days' ? shiftPair(-1) : setWeek(addDays(ws, -7)))}
                className="px-2 py-1.5 hover:bg-surface-3"
              ><ChevronLeft /></button>
              <button type="button" onClick={() => (view === '2days' ? setDay(TODAY) : setWeek(weekStart(TODAY)))} className="border-x border-[#dcdcd9] px-2.5 text-[12.5px] font-medium hover:bg-surface-3">Today</button>
              <button
                type="button"
                aria-label={view === 'month' ? 'Next month' : view === '2days' ? 'Forward 2 days' : 'Next week'}
                onClick={() => (view === 'month' ? shiftMonth(1) : view === '2days' ? shiftPair(1) : setWeek(addDays(ws, 7)))}
                className="px-2 py-1.5 hover:bg-surface-3"
              ><ChevronRight /></button>
            </div>
            <div className="inline-flex overflow-hidden rounded-md border border-[#dcdcd9] text-[12.5px] font-medium">
              <button type="button" onClick={() => setView('2days')} className={cx('px-2.5 py-1.5', view === '2days' ? 'bg-ink text-white' : 'hover:bg-surface-3')}>2 days</button>
              <button type="button" onClick={() => setView('week')} className={cx('border-l border-[#dcdcd9] px-2.5 py-1.5', view === 'week' ? 'bg-ink text-white' : 'hover:bg-surface-3')}>Week</button>
              <button type="button" onClick={() => setView('month')} className={cx('border-l border-[#dcdcd9] px-2.5 py-1.5', view === 'month' ? 'bg-ink text-white' : 'hover:bg-surface-3')}>Month</button>
            </div>
            <button
              type="button"
              onClick={() => void syncNow()}
              disabled={syncing}
              title={sync?.error ?? 'Pull the latest from Google Calendar'}
              className="hidden items-center gap-1.5 rounded-md px-1.5 py-1 text-xs text-muted hover:bg-surface-3 hover:text-ink lg:inline-flex"
            >
              <Dot tone={syncing ? 'warn' : sync?.status === 'ok' ? 'ok' : sync?.status === 'error' ? 'bad' : 'neutral'} />
              {syncing ? 'Syncing…' : sync?.status === 'ok' ? `Google Calendar · synced ${stamp(toLocal(sync.last_at) ?? '')}` : sync?.status === 'error' ? 'Google Calendar · not connected' : 'Google Calendar · never synced'}
              <span className="text-faint">· sync now</span>
            </button>
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={() => setAdding(true)}>+ Event</Button>
            <Button variant="primary" disabled={counts.unsent === 0} onClick={sendAll}>
              Send rosters {counts.unsent > 0 && <span className="opacity-70">· {counts.unsent}</span>}
            </Button>
          </div>
        </header>

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3.5 md:px-6">
          <p className="text-[13px] text-ink-2">
            <b className="font-semibold">{counts.total} events</b> · <span className="font-semibold text-[#1f7a3e]">{counts.confirmed}</span> rostered ·{' '}
            <span className="font-semibold text-brand">{counts.needs}</span> need staff · <span className="font-semibold text-[#8a5a00]">{counts.unconfirmed}</span> unconfirmed ·{' '}
            <span className="text-muted">{counts.shifts} shifts, {counts.people.size} people</span>
          </p>
          <div className="flex flex-wrap gap-3.5 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5"><Dot tone="ok" />Confirmed</span>
            <span className="inline-flex items-center gap-1.5"><Dot tone="warn" />Awaiting reply</span>
            <span className="inline-flex items-center gap-1.5"><Dot tone="bad" />Needs staff</span>
          </div>
        </div>

        <section className="min-h-0 flex-1 overflow-auto px-4 pt-3 pb-6 md:px-6">
          {view === 'month' && (
            <div className="min-w-[840px] overflow-hidden rounded-[10px] border border-line bg-surface">
              <div className="grid grid-cols-7 border-b border-line-2 bg-surface-2">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                  <div key={d} className="border-l border-line-2 px-3 py-2 text-[11.5px] font-semibold tracking-[.04em] text-muted uppercase first:border-l-0">{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {monthDays.map((d, i) => {
                  const inMonth = d.slice(0, 7) === monthFirst.slice(0, 7)
                  const dt = parse(d)
                  const evs = byDate[d] ?? []
                  const weekend = dt.getDay() === 0 || dt.getDay() === 6
                  const shown = evs.slice(0, 4)
                  return (
                    <div key={d} className={cx('@container flex min-h-[112px] min-w-0 flex-col gap-1 border-l border-line-2 p-1.5 first:border-l-0', i >= 7 && 'border-t', weekend && 'bg-[#fcfcfa]', !inMonth && 'opacity-45')}>
                      <button
                        type="button"
                        title={`Open week of ${dayShort(d)}`}
                        onClick={() => { setWeek(weekStart(d)); setView('week') }}
                        className={cx('self-start rounded px-1 text-[12.5px] font-semibold leading-5 hover:bg-surface-3', d === TODAY && 'bg-ink text-white hover:bg-ink')}
                      >
                        {dt.getDate()}
                      </button>
                      {shown.map((e) => {
                        const st = eventStatus(e, TODAY)
                        return (
                          <button
                            key={e.id}
                            type="button"
                            onClick={() => select(e.id === selectedId ? null : e.id)}
                            title={`${e.start} ${e.title} · ${statusMeta[st].label}`}
                            className={cx('flex min-w-0 items-center gap-1.5 rounded px-1.5 py-[3px] text-left text-[11.5px] leading-tight hover:bg-surface-3', e.id === selectedId && 'bg-surface-3 ring-1 ring-ink')}
                          >
                            <Dot tone={statusMeta[st].tone} />
                            <span className="hidden shrink-0 tabular-nums text-muted @[150px]:inline">{e.start}</span>
                            <span className="truncate font-medium">{e.title}</span>
                          </button>
                        )
                      })}
                      {evs.length > shown.length && (
                        <button type="button" onClick={() => { setWeek(weekStart(d)); setView('week') }} className="px-1.5 text-left text-[11px] text-muted hover:text-ink">
                          +{evs.length - shown.length} more
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
          {view === '2days' && (
            <div
              className="overflow-hidden rounded-[10px] border border-line bg-surface"
              onTouchStart={(e) => { const t = e.touches[0]; boardTouch.current = { x: t.clientX, y: t.clientY } }}
              onTouchEnd={(e) => {
                const s0 = boardTouch.current
                boardTouch.current = null
                if (!s0) return
                const t = e.changedTouches[0]
                const dx = t.clientX - s0.x
                const dy = t.clientY - s0.y
                if (Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.6) return
                // swipe left → forward 2 days, swipe right → back 2 days
                shiftPair(dx < 0 ? 1 : -1)
              }}
            >
              <div className="grid grid-cols-2 border-b border-line-2 bg-surface-2">
                {pairDays.map((d) => {
                  const dt = parse(d)
                  const tag = d === TODAY ? 'Today' : d === addDays(TODAY, 1) ? 'Tomorrow' : d === addDays(TODAY, -1) ? 'Yesterday' : null
                  return (
                    <div key={d} className={cx('flex flex-col gap-0.5 border-l border-line-2 px-3 py-2.5 first:border-l-0', d === TODAY ? 'text-ink' : 'text-muted')}>
                      <span className="flex items-baseline gap-1.5 text-xs font-semibold tracking-[.04em] uppercase">
                        <b className={cx('text-[17px] font-semibold tracking-normal', d === TODAY && 'rounded bg-ink px-1.5 text-white')}>{dt.getDate()}</b>
                        {DAY_NAMES[dt.getDay()]} {MONTHS[dt.getMonth()]}
                        <span className="ml-auto font-normal tracking-normal normal-case text-muted">{byDay[d].length || ''}</span>
                      </span>
                      {tag && <span className={cx('self-start rounded-full px-2 py-px text-[10.5px] font-semibold', d === TODAY ? 'bg-brand text-white' : 'bg-surface-3 text-ink-2')}>{tag}</span>}
                    </div>
                  )
                })}
              </div>
              <div className="grid min-h-[480px] grid-cols-2">
                {pairDays.map((d) => {
                  const weekend = parse(d).getDay() === 0 || parse(d).getDay() === 6
                  return (
                    <div key={d} className={cx('@container flex min-w-0 flex-col gap-2 border-l border-line-2 p-2 first:border-l-0', weekend && 'bg-[#fcfcfa]')}>
                      {byDay[d].length === 0 && <p className="mt-6 text-center text-[11.5px] text-faint">No events</p>}
                      {byDay[d].map((e) => (
                        <EventCard
                          key={e.id}
                          event={e}
                          selected={e.id === selectedId}
                          clash={trailerSlots(e).some((id) => !!id && clashByDay[d].has(id))}
                          trailerName={trailerSlots(e).map((x) => trailerLabel(trailers, x)).filter(Boolean).join(' + ') || undefined}
                          staffNames={Object.fromEntries(staff.map((s) => [s.id, s.name]))}
                          staffPhotos={Object.fromEntries(staff.map((s) => [s.id, s.photoUrl ?? null]))}
                          onClick={() => select(e.id === selectedId ? null : e.id)}
                          onSlot={() => {
                            select(e.id)
                            setPanel({ mode: 'assign', tab: 'staff' })
                          }}
                        />
                      ))}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
          {view === 'week' && (
          <div className="min-w-[980px] overflow-hidden rounded-[10px] border border-line bg-surface">
            <div className="grid grid-cols-7 border-b border-line-2 bg-surface-2">
              {days.map((d) => {
                const dt = parse(d)
                const today = d === TODAY
                return (
                  <div key={d} className={cx('flex items-baseline gap-1.5 border-l border-line-2 px-3 py-2.5 text-xs font-semibold tracking-[.04em] uppercase first:border-l-0', today ? 'text-ink' : 'text-muted')}>
                    <b className={cx('text-[15px] font-semibold', today && 'rounded bg-ink px-1.5 text-white')}>{dt.getDate()}</b>
                    {DAY_NAMES[dt.getDay()]}
                    <span className="ml-auto font-normal tracking-normal normal-case text-muted">{byDay[d].length || ''}</span>
                  </div>
                )
              })}
            </div>
            <div className="grid min-h-[560px] grid-cols-7">
              {days.map((d) => {
                const weekend = parse(d).getDay() === 0 || parse(d).getDay() === 6
                return (
                  <div key={d} className={cx('@container flex min-w-0 flex-col gap-2 border-l border-line-2 p-2 first:border-l-0', weekend && 'bg-[#fcfcfa]')}>
                    {byDay[d].length === 0 && <p className="mt-6 text-center text-[11.5px] text-faint">No events</p>}
                    {byDay[d].map((e) => (
                      <EventCard
                        key={e.id}
                        event={e}
                        selected={e.id === selectedId}
                        clash={trailerSlots(e).some((id) => !!id && clashByDay[d].has(id))}
                        trailerName={trailerSlots(e).map((x) => trailerLabel(trailers, x)).filter(Boolean).join(' + ') || undefined}
                        staffNames={Object.fromEntries(staff.map((s) => [s.id, s.name]))}
                        staffPhotos={Object.fromEntries(staff.map((s) => [s.id, s.photoUrl ?? null]))}
                        onClick={() => select(e.id === selectedId ? null : e.id)}
                        onSlot={() => {
                          select(e.id)
                          setPanel({ mode: 'assign', tab: 'staff' })
                        }}
                      />
                    ))}
                  </div>
                )
              })}
            </div>
          </div>
          )}
          <p className="mt-3 text-xs text-muted">
            {view === 'month' ? 'Click a date to open that week. ' : view === '2days' ? 'Swipe or use ‹ › to move 2 days. ' : ''}Click an event to open it. <Kbd>⌘K</Kbd> to jump anywhere · <Kbd>esc</Kbd> closes the panel.
          </p>
        </section>
      </div>

      {selected && (
        <div
          className="fixed inset-0 z-40 flex flex-col bg-surface md:static md:z-auto md:h-full md:w-[420px] md:shrink-0"
          onTouchStart={(e) => { const t = e.touches[0]; touch.current = { x: t.clientX, y: t.clientY } }}
          onTouchEnd={(e) => {
            const s0 = touch.current
            touch.current = null
            if (!s0 || panel.mode !== 'event') return
            const t = e.changedTouches[0]
            const dx = t.clientX - s0.x
            const dy = t.clientY - s0.y
            if (Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.6) return
            // swipe right → next event, swipe left → previous
            step(dx > 0 ? 1 : -1)
          }}
        >
          {panel.mode === 'event' && (() => {
            const i = ordered.findIndex((e) => e.id === selectedId)
            return (
              <div className="flex items-center justify-between border-b border-line-2 bg-surface-2 px-2 py-1 text-[12px] text-muted md:hidden">
                <button type="button" disabled={i <= 0} onClick={() => step(-1)} className="rounded px-2 py-1 disabled:opacity-30">‹ Previous</button>
                <span>{i + 1} of {ordered.length} · swipe to move</span>
                <button type="button" disabled={i >= ordered.length - 1} onClick={() => step(1)} className="rounded px-2 py-1 disabled:opacity-30">Next ›</button>
              </div>
            )
          })()}
          <div className="min-h-0 flex-1 overflow-hidden">
            {panel.mode === 'assign' ? (
              <AssignPanel key={selected.id + panel.tab + (panel.trailerSlot ?? 0)} event={selected} initialTab={panel.tab} trailerSlot={panel.trailerSlot ?? 0} onClose={() => setPanel({ mode: 'event' })} />
            ) : (
              <EventPanel key={selected.id} event={selected} onClose={() => select(null)} onAssign={(tab = 'staff', trailerSlot) => setPanel({ mode: 'assign', tab, trailerSlot })} />
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function EventCard({
  event: e,
  selected,
  clash,
  trailerName,
  staffNames,
  staffPhotos,
  onClick,
  onSlot,
}: {
  event: Event
  selected: boolean
  clash: boolean
  trailerName?: string
  staffNames: Record<string, string>
  staffPhotos?: Record<string, string | null>
  onClick: () => void
  onSlot: () => void
}) {
  const st = eventStatus(e, TODAY)
  const empty = Math.max(0, e.neededCrew - e.runSheet.team.length)
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(k) => (k.key === 'Enter' || k.key === ' ') && onClick()}
      title={`${e.title} · ${statusMeta[st].label}`}
      className={cx(
        'flex min-w-0 cursor-pointer flex-col gap-1.5 rounded-lg border border-line border-l-[3px] bg-surface px-2.5 pt-2 pb-2 text-left transition-colors hover:border-[#b8b8b4]',
        borderByStatus[st],
        selected && 'ring-2 ring-ink ring-offset-1',
      )}
    >
      <span className="flex items-center justify-between gap-1 text-[11px] text-muted">
        <span className="truncate tabular-nums">
          {e.start} – {e.end}
        </span>
        <span className="hidden shrink-0 @[150px]:inline">{e.type}</span>
      </span>
      <span className="line-clamp-2 text-[12.5px] leading-snug font-medium break-words">{e.title}</span>
      <span className="flex flex-col items-start gap-1.5 @[160px]:flex-row @[160px]:items-center @[160px]:justify-between">
        <span className={cx('max-w-full truncate rounded border px-1.5 py-[2px] text-[10.5px] font-semibold', clash ? 'border-brand bg-brand-tint text-bad-ink' : trailerName ? 'border-[#e2e2df] bg-surface-2 text-ink-2' : 'border-dashed border-[#b8b8b4] text-muted')}>
          {clash ? '⚠ ' : ''}{trailerName ?? 'no trailer'}
        </span>
        <span className="flex shrink-0 items-center" onClick={(ev) => ev.stopPropagation()}>
          {e.runSheet.team.map((id) => (
            <Avatar key={id} name={staffNames[id] ?? id} src={staffPhotos?.[id]} size={22} stacked tone={e.crewStatus[id] === 'confirmed' ? undefined : e.crewStatus[id] === 'declined' ? 'declined' : 'unconfirmed'} />
          ))}
          {st !== 'done' && Array.from({ length: empty }).map((_, i) => <EmptySlot key={i} size={22} stacked onClick={onSlot} />)}
        </span>
      </span>
    </div>
  )
}

export function dayHeading(d: string) {
  return dayShort(d)
}
