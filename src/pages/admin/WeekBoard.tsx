import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { eventStatus, trailerClashes, useStore } from '../../store/useStore'
import { TODAY, addDays, dayShort, parse, weekDays, weekLabel, weekNumber, weekStart, DAY_NAMES } from '../../lib/date'
import { Avatar, Button, Dot, EmptySlot, Kbd, cx } from '../../components/ui'
import { ChevronLeft, ChevronRight } from '../../components/icons'
import { EventPanel, statusMeta } from '../../components/EventPanel'
import { AssignPanel } from '../../components/AssignPanel'
import type { Event } from '../../data/types'

const borderByStatus: Record<ReturnType<typeof eventStatus>, string> = {
  unrostered: 'border-l-brand bg-brand-tint border-dashed border-l-solid',
  needs: 'border-l-brand',
  declined: 'border-l-brand',
  unconfirmed: 'border-l-gold',
  confirmed: 'border-l-ok',
  done: 'border-l-[#c9c9c5] opacity-80',
}

export function WeekBoard() {
  const [params, setParams] = useSearchParams()
  const events = useStore((s) => s.events)
  const staff = useStore((s) => s.staff)
  const trailers = useStore((s) => s.trailers)
  const sendRoster = useStore((s) => s.sendRoster)
  const [panel, setPanel] = useState<{ mode: 'event' } | { mode: 'assign'; tab: 'staff' | 'trailer' | 'car' }>({ mode: 'event' })

  const ws = weekStart(params.get('week') ?? TODAY)
  const selectedId = params.get('event')
  const days = weekDays(ws)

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

  const weekEvents = useMemo(() => events.filter((e) => days.includes(e.date)).sort((a, b) => a.start.localeCompare(b.start)), [events, days])
  const byDay = useMemo(() => Object.fromEntries(days.map((d) => [d, weekEvents.filter((e) => e.date === d)])), [days, weekEvents])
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

  const sendAll = () => {
    for (const e of weekEvents) if (e.runSheet.team.some((id) => e.crewStatus[id] === 'unsent')) sendRoster(e.id)
  }

  return (
    <div className="flex h-full min-h-screen md:h-screen">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 md:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[16px] font-semibold tracking-tight">
              Week {weekNumber(ws)} · {weekLabel(ws)}
            </h1>
            <div className="inline-flex overflow-hidden rounded-md border border-[#dcdcd9]">
              <button type="button" aria-label="Previous week" onClick={() => setWeek(addDays(ws, -7))} className="px-2 py-1.5 hover:bg-surface-3"><ChevronLeft /></button>
              <button type="button" onClick={() => setWeek(weekStart(TODAY))} className="border-x border-[#dcdcd9] px-2.5 text-[12.5px] font-medium hover:bg-surface-3">Today</button>
              <button type="button" aria-label="Next week" onClick={() => setWeek(addDays(ws, 7))} className="px-2 py-1.5 hover:bg-surface-3"><ChevronRight /></button>
            </div>
            <span className="hidden items-center gap-1.5 text-xs text-muted lg:inline-flex">
              <Dot tone="ok" /> Synced from Google Calendar · 2 min ago
            </span>
          </div>
          <div className="flex items-center gap-2">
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
                        clash={!!e.runSheet.trailerId && clashByDay[d].has(e.runSheet.trailerId)}
                        trailerName={trailers.find((t) => t.id === e.runSheet.trailerId)?.name}
                        staffNames={Object.fromEntries(staff.map((s) => [s.id, s.name]))}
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
          <p className="mt-3 text-xs text-muted">
            Click an event to open it. <Kbd>⌘K</Kbd> to jump anywhere · <Kbd>esc</Kbd> closes the panel.
          </p>
        </section>
      </div>

      {selected && (
        <div className="fixed inset-0 z-40 bg-surface md:static md:z-auto md:w-[420px] md:shrink-0">
          <div className="h-full overflow-hidden md:sticky md:top-0 md:h-screen">
            {panel.mode === 'assign' ? (
              <AssignPanel key={selected.id + panel.tab} event={selected} initialTab={panel.tab} onClose={() => setPanel({ mode: 'event' })} />
            ) : (
              <EventPanel key={selected.id} event={selected} onClose={() => select(null)} onAssign={(tab = 'staff') => setPanel({ mode: 'assign', tab })} />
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
  onClick,
  onSlot,
}: {
  event: Event
  selected: boolean
  clash: boolean
  trailerName?: string
  staffNames: Record<string, string>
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
            <Avatar key={id} name={staffNames[id] ?? id} size={22} stacked tone={e.crewStatus[id] === 'confirmed' ? undefined : e.crewStatus[id] === 'declined' ? 'declined' : 'unconfirmed'} />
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
