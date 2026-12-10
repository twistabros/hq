import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { byDayOrder, eventStatus, fixedArrive, fixedTrailer, trailerClashes, trailerLabel, trailerSlots, useStore } from '../../store/useStore'
import { NOW, TODAY, addDays, dayLong, dayShort, iso, parse, stamp, toLocal, weekDays, weekLabel, weekNumber, weekStart, DAY_NAMES, MONTHS, MONTHS_FULL, fmtRange, ordinal, t12 } from '../../lib/date'
import { Avatar, Button, Chip, Dot, cx } from '../../components/ui'
import { ChevronLeft, ChevronRight } from '../../components/icons'
import { EventPanel, statusMeta } from '../../components/EventPanel'
import { AssignPanel } from '../../components/AssignPanel'
import { EventForm } from '../../components/EventForm'
import { DayChecklist } from '../../components/DayChecklist'
import type { Event } from '../../data/types'

/** Dandenong Market sells at one fixed price every trading day. */
const DANDENONG_PRICE = '$10.50'

const borderByStatus: Record<ReturnType<typeof eventStatus>, string> = {
  // Cards have a plain outline. Where an event is up to is shown by the status line inside the card (see StatusLine).
  unrostered: '',
  needs: '',
  declined: '',
  unconfirmed: '',
  confirmed: 'bg-ok-tint', // whole card goes light green once everyone has confirmed
  done: 'opacity-80',
}

/** The one status marker on a card: grey dotted = no one confirmed yet, orange = some confirmed, green = all staff confirmed. */
type Line = 'none' | 'some' | 'all'
function lineOf(e: Event): Line {
  const st = eventStatus(e, TODAY)
  if (st === 'confirmed' || st === 'done') return 'all'
  return e.runSheet.team.some((id) => e.crewStatus[id] === 'confirmed') ? 'some' : 'none'
}
function StatusLine({ kind, className }: { kind: Line; className?: string }) {
  return kind === 'none' ? (
    <span aria-hidden className={cx('block h-0 border-t-[3px] border-dotted border-[#b5b5b0]', className)} />
  ) : (
    <span aria-hidden className={cx('block h-[4px] rounded-full', kind === 'all' ? 'bg-[#22c55e]' : 'bg-[#f59e0b]', className)} />
  )
}

export function WeekBoard() {
  const [params, setParams] = useSearchParams()
  const events = useStore((s) => s.events)
  const staff = useStore((s) => s.staff)
  const trailers = useStore((s) => s.trailers)
  const sync = useStore((s) => s.settings.gcal_sync as { status?: string; last_at?: string; error?: string } | undefined)
  const syncing = useStore((s) => s.syncing)
  const syncNow = useStore((s) => s.syncNow)
  const [adding, setAdding] = useState(false)
  const [panel, setPanel] = useState<{ mode: 'event' } | { mode: 'assign'; tab: 'staff' | 'trailer' | 'car'; trailerSlot?: number }>({ mode: 'event' })

  const ws = weekStart(params.get('week') ?? TODAY)
  const selectedId = params.get('event')
  // 2-day view (today + tomorrow) is the default on load; week/month are opt-in via ?view=
  const view: 'week' | 'month' | 'days' = params.get('view') === 'month' ? 'month' : params.get('view') === 'week' ? 'week' : 'days'
  // Day view shows one day full width (the home screen on the phone) or two side by side; the choice is remembered on this device.
  const [span, setSpanState] = useState<1 | 2>(() => {
    try { return localStorage.getItem('hq.daySpan') === '2' ? 2 : 1 } catch { return 1 }
  })
  // One-day home: today, or tomorrow once every one of today's events has finished trading.
  const todays = events.filter((e) => e.date === TODAY)
  const todayDone = todays.length > 0 && todays.every((e) => e.end <= NOW.slice(11, 16))
  const homeDay = span === 1 && todayDone ? addDays(TODAY, 1) : TODAY
  // The day you last moved to (arrow, swipe or "Back to today") sticks for the rest of that day, even after a refresh
  // or reopening the site. Next morning it starts fresh on the normal home day.
  const [pinnedDay] = useState<string | null>(() => {
    try {
      const v = JSON.parse(localStorage.getItem('hq.day') ?? 'null') as { d?: string; on?: string } | null
      return v && v.on === TODAY && typeof v.d === 'string' ? v.d : null
    } catch { return null }
  })
  const dayStart = params.get('day') ?? pinnedDay ?? homeDay
  const twoDays = span === 1 ? [dayStart] : [dayStart, addDays(dayStart, 1)]
  const days = view === 'days' ? twoDays : weekDays(ws)

  // month view: the month that contains the current week's Thursday, laid out Mon → Sun
  const anchor = parse(addDays(ws, 3))
  const monthFirst = iso(new Date(anchor.getFullYear(), anchor.getMonth(), 1))
  const monthStart = weekStart(monthFirst)
  const monthDays = Array.from({ length: 42 }, (_, i) => addDays(monthStart, i)).filter((d, i) => i < 35 || d.slice(0, 7) === monthFirst.slice(0, 7) || addDays(monthStart, 35).slice(0, 7) === monthFirst.slice(0, 7))
  const monthLabel = `${MONTHS_FULL[anchor.getMonth()]} ${anchor.getFullYear()}`
  const setView = (v: 'week' | 'month' | 'days') => {
    const next = new URLSearchParams(params)
    if (v === 'days') { next.delete('view'); next.delete('day') }
    else next.set('view', v)
    setParams(next, { replace: true })
  }
  const setSpan = (n: 1 | 2) => {
    setSpanState(n)
    try { localStorage.setItem('hq.daySpan', String(n)) } catch { /* private browsing: just not remembered */ }
    setView('days')
  }
  const setDay = (d: string) => {
    try { localStorage.setItem('hq.day', JSON.stringify({ d, on: TODAY })) } catch { /* private browsing: just not remembered */ }
    const next = new URLSearchParams(params)
    next.set('day', d)
    next.set('week', weekStart(d))
    setParams(next, { replace: true })
  }
  const boardTouch = useRef<{ x: number; y: number } | null>(null)
  const shiftMonth = (n: number) => {
    const d = new Date(anchor.getFullYear(), anchor.getMonth() + n, 1)
    setWeek(weekStart(iso(d)))
  }

  const setWeek = (d: string) => {
    const next = new URLSearchParams(params)
    next.set('week', d)
    setParams(next, { replace: true })
  }
  const select = (id: string | null) => {
    const next = new URLSearchParams(params)
    if (id) next.set('event', id)
    else next.delete('event')
    setParams(next, { replace: true })
    setPanel({ mode: 'event' })
  }

  const selected = events.find((e) => e.id === selectedId) ?? null

  // Day view remembers how far down you had scrolled, so closing Safari and coming back lands on the same event.
  // Kept per day, and only for today's session of work: tomorrow it starts at the top again.
  const dayOne = view === 'days' && span === 1
  const scrollRestored = useRef(false)
  const eventsLoaded = events.length > 0
  useEffect(() => {
    if (!dayOne) return
    const main = document.querySelector('main')
    const read = () => {
      try {
        const v = JSON.parse(localStorage.getItem('hq.scroll') ?? 'null') as { day?: string; on?: string; y?: number; m?: number } | null
        return v && v.on === TODAY && v.day === dayStart ? v : null
      } catch { return null }
    }
    let t: number | null = null
    if (eventsLoaded && !scrollRestored.current) {
      const v = read()
      const go = () => {
        if (v) {
          window.scrollTo(0, v.y ?? 0)
          if (main) main.scrollTop = v.m ?? 0
        }
      }
      // twice: once straight away, once after photos and notes boxes have settled to their real height
      requestAnimationFrame(go)
      t = window.setTimeout(() => { go(); scrollRestored.current = true }, 350)
    }
    let pending: number | null = null
    const save = () => {
      if (!scrollRestored.current || pending != null) return
      pending = window.setTimeout(() => {
        pending = null
        try { localStorage.setItem('hq.scroll', JSON.stringify({ day: dayStart, on: TODAY, y: window.scrollY, m: main?.scrollTop ?? 0 })) } catch { /* private browsing */ }
      }, 200)
    }
    window.addEventListener('scroll', save, { passive: true })
    main?.addEventListener('scroll', save, { passive: true })
    return () => {
      window.removeEventListener('scroll', save)
      main?.removeEventListener('scroll', save)
      if (t != null) window.clearTimeout(t)
      if (pending != null) window.clearTimeout(pending)
    }
  }, [dayOne, dayStart, eventsLoaded])
  const popup = view === 'days' && span === 1 && panel.mode === 'assign'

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

  const scopeDays = view === 'month' ? monthDays.filter((d) => d.slice(0, 7) === monthFirst.slice(0, 7)) : days
  const weekEvents = useMemo(() => events.filter((e) => scopeDays.includes(e.date)).sort(byDayOrder), [events, scopeDays])
  // chronological order for swiping between events on the phone
  const step = (dir: 1 | -1) => {
    if (!selectedId) return
    const i = ordered.findIndex((e) => e.id === selectedId)
    const next = ordered[i + dir]
    if (next) select(next.id)
  }
  // Swiping between events on the phone. Done with our own touch listeners (not React's) so that:
  //  - a swipe can start anywhere on the event page, including on a field you aren't typing in
  //  - a swipe that starts at the very edge of the screen doesn't fire Safari's own back/forward gesture,
  //    which used to jump to whatever event was last in the browser history, out of roster order
  //  - one swipe moves exactly one event
  const panelRef = useRef<HTMLDivElement>(null)
  const stepRef = useRef(step)
  stepRef.current = step
  const swipeOn = panel.mode === 'event'
  const hasPanel = !!selected
  useEffect(() => {
    if (!hasPanel || !swipeOn) return
    // Listen on the whole document so nothing inside the page can swallow the gesture.
    const el = document
    const inPanel = (t: EventTarget | null) => !!panelRef.current && t instanceof Node && panelRef.current.contains(t)
    let start: { x: number; y: number } | null = null
    let horizontal = false
    let last = 0
    const onStart = (e: TouchEvent) => {
      start = null
      horizontal = false
      if (e.touches.length !== 1 || !inPanel(e.target)) return
      const t = e.touches[0]
      const target = e.target as HTMLElement
      // Mid-typing in this exact box: leave the finger to move the text cursor.
      if (target === document.activeElement && target.matches('input, textarea, select')) return
      start = { x: t.clientX, y: t.clientY }
      // Touch began on the screen edge: stop Safari treating it as browser back/forward.
      if ((t.clientX < 14 || t.clientX > window.innerWidth - 14) && e.cancelable) e.preventDefault()
    }
    const onMove = (e: TouchEvent) => {
      if (!start) return
      const t = e.touches[0]
      const dx = t.clientX - start.x
      const dy = t.clientY - start.y
      if (!horizontal && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.2) horizontal = true
      if (!horizontal && Math.abs(dy) > 12) { start = null; return } // it's a scroll
      if (horizontal && e.cancelable) e.preventDefault()
    }
    const onEnd = (e: TouchEvent) => {
      const s0 = start
      start = null
      if (!s0 || !horizontal) return
      const dx = e.changedTouches[0].clientX - s0.x
      if (Math.abs(dx) < 40) return
      if (Date.now() - last < 350) return
      last = Date.now()
      // Like turning a page: drag the page to the left → next event down the roster; drag it to the right → the one before.
      stepRef.current(dx < 0 ? 1 : -1)
    }
    const onCancel = () => { start = null }
    el.addEventListener('touchstart', onStart, { passive: false })
    el.addEventListener('touchmove', onMove, { passive: false })
    el.addEventListener('touchend', onEnd)
    el.addEventListener('touchcancel', onCancel)
    return () => {
      el.removeEventListener('touchstart', onStart)
      el.removeEventListener('touchmove', onMove)
      el.removeEventListener('touchend', onEnd)
      el.removeEventListener('touchcancel', onCancel)
    }
  }, [hasPanel, swipeOn])
  const byDate = useMemo(() => {
    const m: Record<string, Event[]> = {}
    for (const e of events) (m[e.date] ??= []).push(e)
    for (const k in m) m[k].sort(byDayOrder)
    return m
  }, [events])
  const byDay = useMemo(() => Object.fromEntries(days.map((d) => [d, weekEvents.filter((e) => e.date === d)])), [days, weekEvents])
  const ordered = useMemo(() => (view === 'month' ? monthDays.flatMap((d) => byDate[d] ?? []) : days.flatMap((d) => byDay[d] ?? [])), [view, monthDays, byDate, days, byDay])
  // Permanent sites (Dandenong Market → Crown 5): keep the trailer locked in for every such event on screen.
  const setRunSheet = useStore((s) => s.setRunSheet)
  const trailersLoaded = trailers.length > 0
  useEffect(() => {
    if (!trailersLoaded) return
    for (const e of ordered) {
      const want = fixedTrailer(e, trailers)
      if (want && (e.runSheet.trailerId !== want || (e.runSheet.trailerExtra ?? []).length > 0)) setRunSheet(e.id, { trailerId: want, trailerExtra: [] })
      // ...and its arrive time: 9:30 am Tue/Fri, 9:00 am Sat/Sun. Only filled in while the box is empty, so a time
      // typed by hand for one day stays as typed.
      const arrive = fixedArrive(e)
      if (arrive && !e.runSheet.leave) setRunSheet(e.id, { leave: arrive })
      // ...and its price: always $10.50.
      if (want && e.runSheet.price !== DANDENONG_PRICE) setRunSheet(e.id, { price: DANDENONG_PRICE })
    }
  }, [ordered, trailers, trailersLoaded, setRunSheet])
  const clashByDay = useMemo(() => Object.fromEntries(days.map((d) => [d, trailerClashes(events, d)])), [days, events])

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


  return (
    <div className="flex min-h-screen md:h-full md:min-h-0">
      {adding && <EventForm onClose={() => setAdding(false)} onSaved={(id) => select(id)} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 md:px-6">
          <div className="flex flex-wrap items-center gap-3 max-md:w-full">
            <h1 className="text-[16px] font-semibold tracking-tight">
              {view === 'month' ? monthLabel : view === 'days' ? (span === 1 ? dayLong(twoDays[0]) : `${dayLong(twoDays[0])} – ${dayLong(twoDays[1])}`) : `Week ${weekNumber(ws)} · ${weekLabel(ws)}`}
            </h1>
            {/* on the phone the date sits on the left and these arrows sit hard right on the same row */}
            <div className="inline-flex overflow-hidden rounded-md border border-[#dcdcd9] max-md:ml-auto">
              <button type="button" aria-label={view === 'month' ? 'Previous month' : 'Previous week'} onClick={() => (view === 'month' ? shiftMonth(-1) : view === 'days' ? setDay(addDays(dayStart, -span)) : setWeek(addDays(ws, -7)))} className="px-2 py-1.5 hover:bg-surface-3"><ChevronLeft /></button>
              <button type="button" onClick={() => (view === 'days' ? setDay(TODAY) : setWeek(weekStart(TODAY)))} className="border-x border-[#dcdcd9] px-2.5 text-[12.5px] font-medium hover:bg-surface-3">{view === 'days' && dayStart !== TODAY ? 'Back to today' : view !== 'days' && ws !== weekStart(TODAY) ? 'Back to today' : 'Today'}</button>
              <button type="button" aria-label={view === 'month' ? 'Next month' : 'Next week'} onClick={() => (view === 'month' ? shiftMonth(1) : view === 'days' ? setDay(addDays(dayStart, span)) : setWeek(addDays(ws, 7)))} className="px-2 py-1.5 hover:bg-surface-3"><ChevronRight /></button>
            </div>
            <div className="inline-flex overflow-hidden rounded-md border border-[#dcdcd9] text-[12.5px] font-medium">
              <button type="button" onClick={() => setSpan(1)} className={cx('px-2.5 py-1.5', view === 'days' && span === 1 ? 'bg-ink text-white' : 'hover:bg-surface-3')}>Day</button>
              <button type="button" onClick={() => setSpan(2)} className={cx('border-l border-[#dcdcd9] px-2.5 py-1.5', view === 'days' && span === 2 ? 'bg-ink text-white' : 'hover:bg-surface-3')}>2 days</button>
              <button type="button" onClick={() => setView('week')} className={cx('border-l border-[#dcdcd9] px-2.5 py-1.5', view === 'week' ? 'bg-ink text-white' : 'hover:bg-surface-3')}>Week</button>
              <button type="button" onClick={() => setView('month')} className={cx('border-l border-[#dcdcd9] px-2.5 py-1.5', view === 'month' ? 'bg-ink text-white' : 'hover:bg-surface-3')}>Month</button>
            </div>
            {/* phone: + Event sits on the right of the Day / 2 days / Week / Month row */}
            <Button className="ml-auto md:hidden" onClick={() => setAdding(true)}>+ Event</Button>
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
          <div className="flex items-center gap-2 max-md:hidden">
            <Button onClick={() => setAdding(true)}>+ Event</Button>
          </div>
        </header>

        {view !== 'days' && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3.5 md:px-6">
          <p className="text-[13px] text-ink-2">
            <b className="font-semibold">{counts.total} events</b> · <span className="font-semibold text-[#1f7a3e]">{counts.confirmed}</span> rostered ·{' '}
            <span className="font-semibold text-brand">{counts.needs}</span> need staff · <span className="font-semibold text-[#8a5a00]">{counts.unconfirmed}</span> unconfirmed ·{' '}
            <span className="text-muted">{counts.shifts} shifts, {counts.people.size} people</span>
          </p>
          <div className="flex flex-wrap gap-3.5 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5"><Dot tone="ok" />Confirmed</span>
            <span className="inline-flex items-center gap-1.5"><Dot tone="warn" />Awaiting reply</span>
            <span className="inline-flex items-center gap-1.5"><Dot tone="neutral" />Needs staff</span>
          </div>
        </div>
        )}

        <section
          className="min-h-0 flex-1 overflow-auto px-4 pt-3 pb-6 md:px-6"
          onTouchStart={(e) => { boardTouch.current = null; if (view === 'days' && !(e.target as HTMLElement).closest('input, textarea, select, button, a, [draggable="true"], [data-chip], [data-bubble]')) { const t = e.touches[0]; boardTouch.current = { x: t.clientX, y: t.clientY } } }}
          onTouchEnd={(e) => {
            const s0 = boardTouch.current
            boardTouch.current = null
            if (!s0 || view !== 'days' || selected) return
            const t = e.changedTouches[0]
            const dx = t.clientX - s0.x
            const dy = t.clientY - s0.y
            if (Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.6) return
            // swipe left → forward two days, swipe right → back two days
            setDay(addDays(dayStart, dx < 0 ? span : -span))
          }}
        >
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
                            title={`${t12(e.start)} ${e.title} · ${statusMeta[st].label}`}
                            className={cx('flex min-w-0 items-center gap-1.5 rounded px-1.5 py-[3px] text-left text-[11.5px] leading-tight hover:bg-surface-3', e.id === selectedId && 'bg-surface-3 ring-1 ring-ink')}
                          >
                            <Dot tone={statusMeta[st].tone === 'bad' ? 'neutral' : statusMeta[st].tone} />
                            <span className="hidden shrink-0 tabular-nums text-muted @[150px]:inline">{t12(e.start)}</span>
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
          {view !== 'month' && (
          <div className={cx(view === 'days' && span === 1 ? 'mx-auto w-full max-w-[560px]' : 'overflow-hidden rounded-[10px] border border-line bg-surface', view === 'week' && 'min-w-[980px]')}>
            {/* Day view: the date summary is its own box, then each event is its own rounded box with nothing drawn around them. */}
            {view === 'days' && span === 2 && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-line-2 bg-surface px-3 py-2.5 text-[11.5px] text-ink-2">
                <span className="inline-flex items-center gap-1.5"><StatusLine kind="none" className="w-7" />Not confirmed yet</span>
                <span className="inline-flex items-center gap-1.5"><StatusLine kind="some" className="w-7" />Some staff confirmed</span>
                <span className="inline-flex items-center gap-1.5"><StatusLine kind="all" className="w-7" />All staff confirmed</span>
              </div>
            )}
            <div className={cx('grid bg-surface-2', view === 'days' && span === 1 ? 'overflow-hidden rounded-2xl border border-line' : 'border-b border-line-2', view === 'days' ? (span === 1 ? 'grid-cols-1' : 'grid-cols-2') : 'grid-cols-7')}>
              {days.map((d) => {
                const dt = parse(d)
                const today = d === TODAY
                return (
                  <div key={d} className={cx('flex flex-col gap-1 border-l border-line-2 px-3 py-2.5 first:border-l-0', today ? 'text-ink' : 'text-muted')}>
                    <div className="flex items-baseline gap-1.5 text-xs font-semibold tracking-[.04em] uppercase">
                      {/* day first, then the date, then the month: SAT 5TH DEC */}
                      {DAY_NAMES[dt.getDay()]}
                      <b className={cx('text-[15px] font-semibold', today && 'rounded bg-ink px-1.5 text-white')}>{ordinal(dt.getDate())}</b>
                      {view === 'days' && MONTHS[dt.getMonth()]}
                      {view !== 'days' && <span className="ml-auto font-normal tracking-normal normal-case text-muted">{byDay[d].length || ''}</span>}
                    </div>
                    {view === 'days' && (() => {
                      // One quiet line per day: how many events, and how many of them are sorted.
                      const evs = byDay[d]
                      const sts = evs.map((e) => eventStatus(e, TODAY))
                      const ok = sts.filter((x) => x === 'confirmed' || x === 'done').length
                      const waiting = sts.filter((x) => x === 'unconfirmed').length
                      const need = evs.length - ok - waiting
                      // the hand tick on each card (day view only): how many of today's events management has confirmed
                      const ticked = evs.filter((e) => e.confirmedAt).length
                      return (
                        <p className="text-[12px] font-normal tracking-normal normal-case text-ink-2">
                          {evs.length === 0 ? (
                            <span className="text-faint">No events</span>
                          ) : (
                            <>
                              <b className="font-semibold">{evs.length} {evs.length === 1 ? 'event' : 'events'}</b>
                              {span === 1 && (
                                <> · <span className={cx('inline-flex items-center gap-1 font-semibold', ticked === evs.length ? 'text-[#1f7a3e]' : 'text-ink')}>
                                  <span className={cx('inline-flex size-[14px] items-center justify-center rounded-full border', ticked > 0 ? 'border-[#34c759] bg-[#34c759] text-white' : 'border-[#c7c7cc] text-[#c7c7cc]')}><svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>
                                  {ticked}
                                </span> confirmed</>
                              )}
                              {ok > 0 && <> · <span className="font-semibold text-ok-ink">{ok}</span> rostered</>}
                              {waiting > 0 && <> · <span className="font-semibold text-warn-ink">{waiting}</span> awaiting reply</>}
                              {need > 0 && <> · <span className="font-semibold">{need}</span> {need === 1 ? 'needs' : 'need'} staff</>}
                            </>
                          )}
                        </p>
                      )
                    })()}
                  </div>
                )
              })}
            </div>
            <div className={cx('grid', view === 'days' && span === 1 ? 'min-h-[200px]' : 'min-h-[560px]', view === 'days' ? (span === 1 ? 'grid-cols-1' : 'grid-cols-2') : 'grid-cols-7')}>
              {days.map((d) => {
                const weekend = parse(d).getDay() === 0 || parse(d).getDay() === 6
                return (
                  <div key={d} className={cx('@container flex min-w-0 flex-col border-l border-line-2 first:border-l-0', view === 'days' && span === 1 ? 'w-full gap-7 pt-7 pb-6' : 'gap-2 p-2', weekend && !(view === 'days' && span === 1) && 'bg-[#fcfcfa]')}>
                    {view === 'days' && span === 1 && <DayChecklist date={d} />}
                    {byDay[d].length === 0 && <p className="mt-6 text-center text-[11.5px] text-faint">No events</p>}
                    {view === 'days' && span === 1
                      ? /* Day view: every event written out in full, one after another. Nothing to tap into. */
                        byDay[d].map((e, i) => {
                          return (
                          /* the event's number for the day sits above its card, centred */
                          <div key={e.id} className="relative flex flex-col items-center gap-1">
                            {/* timeline: a thin line links each number to the card above and its own card */}
                            <span aria-hidden className={cx('absolute left-1/2 w-px -translate-x-1/2 bg-[#cfcfcb]', i > 0 ? '-top-7 h-[60px]' : 'top-0 h-8')} />
                            {/* number centred, the status chip on the right of the same line */}
                            <div className="relative flex w-full items-center justify-center">
                              <span className="relative z-10 inline-flex size-7 items-center justify-center rounded-full border border-ink bg-yellow text-[14px] font-bold text-ink tabular-nums" aria-label={`Event ${i + 1} of the day`}>{i + 1}</span>
                              <span className="absolute right-0"><Chip tone={statusMeta[eventStatus(e, TODAY)].tone}>{statusMeta[eventStatus(e, TODAY)].label}</Chip></span>
                            </div>
                          <div className="relative w-full overflow-hidden rounded-[32px] border border-line bg-surface shadow-[0_8px_24px_rgba(0,0,0,.09)]">
                            <EventPanel
                              event={e}
                              inline
                              boldTime
                              tick
                              onAssign={(tab = 'staff', trailerSlot) => {
                                const next = new URLSearchParams(params)
                                next.set('event', e.id)
                                setParams(next, { replace: true })
                                setPanel({ mode: 'assign', tab, trailerSlot })
                              }}
                            />
                          </div>
                          </div>
                          )
                        })
                      : null}
                    {!(view === 'days' && span === 1) && byDay[d].map((e, n) => (
                      <EventCard
                        key={e.id}
                        num={n + 1}
                        big={view === 'days' && span === 1}
                        event={e}
                        selected={e.id === selectedId}
                        clash={trailerSlots(e).some((id) => !!id && clashByDay[d].has(id))}
                        trailerName={trailerSlots(e).map((x) => trailerLabel(trailers, x)).filter(Boolean).join(' + ') || undefined}
                        staffNames={Object.fromEntries(staff.map((s) => [s.id, s.name]))}
                        staffPhotos={Object.fromEntries(staff.map((s) => [s.id, s.photoUrl ?? null]))}
                        onClick={() => select(e.id === selectedId ? null : e.id)}
                      />
                    ))}
                  </div>
                )
              })}
            </div>
          </div>
          )}
        </section>
      </div>

      {selected && (
        <div
          // Day view: the staff / trailer picker opens as a pop-up over the day, not as a separate page.
          className={popup ? 'fixed inset-0 z-40 flex items-end justify-center bg-ink/50 p-3 md:items-center' : 'fixed inset-0 z-40 flex flex-col bg-surface md:static md:z-auto md:h-full md:w-[420px] md:shrink-0'}
          ref={panelRef}
          style={{ touchAction: 'pan-y' }}
          onClick={popup ? () => select(null) : undefined}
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
          <div className={popup ? 'h-[80vh] w-full max-w-[480px] overflow-hidden rounded-3xl bg-surface shadow-2xl' : 'min-h-0 flex-1 overflow-hidden'} onClick={popup ? (e) => e.stopPropagation() : undefined}>
            {panel.mode === 'assign' ? (
              <AssignPanel key={selected.id + panel.tab + (panel.trailerSlot ?? 0)} event={selected} initialTab={panel.tab} trailerSlot={panel.trailerSlot ?? 0} onClose={() => (view === 'days' && span === 1 ? select(null) : setPanel({ mode: 'event' }))} />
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
  num,
  big,
  onClick,
}: {
  event: Event
  selected: boolean
  clash: boolean
  trailerName?: string
  staffNames: Record<string, string>
  staffPhotos: Record<string, string | null>
  num?: number
  /** one-day view: a little larger so it reads clearly on the phone */
  big?: boolean
  onClick: () => void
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
        'flex min-w-0 cursor-pointer flex-col gap-1.5 rounded-lg border border-line bg-surface px-2.5 pt-2 pb-2 text-left shadow-[0_1px_2px_rgba(0,0,0,.05)] transition-colors',
        borderByStatus[st],
        big && 'gap-2 rounded-2xl px-4 pt-3.5 pb-3.5 shadow-[0_1px_2px_rgba(0,0,0,.05)]',
        selected && 'ring-2 ring-ink ring-offset-1',
      )}
    >
      {/* name first, with the day number; the time sits underneath */}
      <span className="flex min-w-0 items-start gap-1.5">
        {num != null && <span className={cx('mt-[1px] inline-flex shrink-0 items-center justify-center rounded-full bg-ink font-semibold text-white tabular-nums', big ? 'size-[20px] text-[11.5px]' : 'size-[16px] text-[10px]')}>{num}</span>}
        <span className={cx('line-clamp-2 min-w-0 leading-snug font-semibold break-words', big ? 'text-[16px]' : 'text-[12.5px]')}>{e.title}</span>
      </span>
      <span className={cx('truncate text-muted tabular-nums', big ? 'text-[14px]' : 'text-[11.5px]')}>{fmtRange(e.start, e.end)}</span>
      <span className="flex flex-col items-start gap-1.5">
        <span className={cx('max-w-full truncate border font-semibold', big ? 'rounded-md px-2.5 py-1 text-[13.5px]' : 'rounded px-2 py-[3px] text-[11.5px]', clash ? 'border-brand bg-brand-tint text-bad-ink' : trailerName ? 'border-[#e2e2df] bg-surface-2 text-ink-2' : 'border-dashed border-[#b8b8b4] text-muted')}>
          {clash ? '⚠ ' : ''}{trailerName ?? 'no trailer'}
        </span>
        <StatusLine kind={lineOf(e)} className="w-1/2 self-center" />
        <span className={cx('flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-1 leading-snug', big ? 'text-[13.5px]' : 'text-[11.5px]')}>
          {e.runSheet.team.map((id, i) => {
            const cs = e.crewStatus[id]
            const first = (staffNames[id] ?? '').split(' ')[0] || '?'
            // First name for everyone; staff with a photo on their profile get it shown beside the name.
            return (
              <span key={id} title={`${staffNames[id] ?? ''}${cs ? ` · ${cs}` : ''}`} className={cx('inline-flex items-center gap-1 font-medium', cs === 'confirmed' ? 'text-ok-ink' : cs === 'declined' ? 'text-muted line-through' : 'text-ink')}>
                {staffPhotos[id] && <Avatar name={staffNames[id] ?? first} src={staffPhotos[id]} size={big ? 33 : 29} />}
                {first}{i < e.runSheet.team.length - 1 && <span className="font-normal text-faint"> ·</span>}
              </span>
            )
          })}
          {st !== 'done' && empty > 0 && <span className="text-[10.5px] font-semibold text-warn-ink">{e.runSheet.team.length > 0 ? '· ' : ''}needs {empty}</span>}
        </span>
      </span>
    </div>
  )
}

export function dayHeading(d: string) {
  return dayShort(d)
}
