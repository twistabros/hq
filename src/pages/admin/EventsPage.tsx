import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { byDayOrder, eventStatus, trailerClashes, trailerLabel, useStore } from '../../store/useStore'
import { TODAY, dayLong, fmtRange, weekStart, t12 } from '../../lib/date'
import { Avatar, Button, Chip, EmptySlot, TrailerPill, cx } from '../../components/ui'
import { statusMeta } from '../../components/EventPanel'
import { EventForm } from '../../components/EventForm'

type Filter = 'upcoming' | 'needs' | 'past' | 'all'

export function EventsPage() {
  const events = useStore((s) => s.events)
  const staff = useStore((s) => s.staff)
  const trailers = useStore((s) => s.trailers)
  const [filter, setFilter] = useState<Filter>('upcoming')
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const deleteEvents = useStore((s) => s.deleteEvents)
  // multi-select for bulk delete. Shift-click selects a range; the day box selects that day.
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [lastPick, setLastPick] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const list = useMemo(() => {
    let xs = [...events].sort((a, b) => a.date.localeCompare(b.date) || byDayOrder(a, b))
    if (filter === 'upcoming') xs = xs.filter((e) => e.date >= TODAY)
    if (filter === 'past') xs = xs.filter((e) => e.date < TODAY).reverse()
    if (filter === 'needs') xs = xs.filter((e) => e.date >= TODAY && ['unrostered', 'needs', 'declined', 'unconfirmed'].includes(eventStatus(e, TODAY)))
    if (q) xs = xs.filter((e) => (e.title + e.suburb + e.venue).toLowerCase().includes(q.toLowerCase()))
    return xs
  }, [events, filter, q])

  const names = Object.fromEntries(staff.map((s) => [s.id, s.name]))
  const shownIds = list.map((e) => e.id)
  const pickedEvents = list.filter((e) => picked.has(e.id))
  const allPicked = list.length > 0 && pickedEvents.length === list.length
  const setMany = (ids: string[], on: boolean) => {
    const next = new Set(picked)
    ids.forEach((x) => (on ? next.add(x) : next.delete(x)))
    setPicked(next)
  }
  const pick = (id: string, range: boolean) => {
    const on = !picked.has(id)
    const [a, b] = [shownIds.indexOf(lastPick ?? id), shownIds.indexOf(id)].sort((x, y) => x - y)
    setMany(range && lastPick && a >= 0 ? shownIds.slice(a, b + 1) : [id], on)
    setLastPick(id)
  }
  const bulkDelete = async () => {
    const n = pickedEvents.length
    const cal = pickedEvents.filter((e) => e.source === 'gcal').length
    const sample = pickedEvents.slice(0, 5).map((e) => `${e.title} (${dayLong(e.date)})`).join('\n')
    const more = n > 5 ? `\n…and ${n - 5} more` : ''
    const crewed = pickedEvents.filter((e) => e.runSheet.team.length).length
    if (!confirm(`Delete ${n} event${n === 1 ? '' : 's'}?\n\n${sample}${more}\n\n${crewed ? `${crewed} of them have crew rostered; their shifts go too. ` : ''}${cal ? `${cal} came from Google Calendar: they're hidden here and won't sync back, but stay in the calendar.` : ''}`)) return
    setBusy(true)
    await deleteEvents(pickedEvents.map((e) => e.id))
    setPicked(new Set())
    setBusy(false)
  }
  let lastDate = ''

  return (
    <div className="flex min-h-screen flex-col">
      {adding && <EventForm onClose={() => setAdding(false)} />}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 md:px-6">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="text-[16px] font-semibold tracking-tight">Events</h1>
          <div className="flex gap-4">
            {(
              [
                ['upcoming', 'Upcoming'],
                ['needs', 'Needs attention'],
                ['past', 'Past'],
                ['all', 'All'],
              ] as [Filter, string][]
            ).map(([f, l]) => (
              <button key={f} type="button" onClick={() => setFilter(f)} className={cx('border-b-2 px-0.5 py-[7px] text-[13px] font-medium', filter === f ? 'border-ink text-ink' : 'border-transparent text-muted')}>
                {l}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search events…" className="h-[30px] w-[200px] rounded-md border border-[#dcdcd9] px-2.5 text-[12.5px] outline-none max-md:h-10 max-md:min-w-0 max-md:flex-1 max-md:rounded-xl focus:border-ink" />
          <Button variant="primary" onClick={() => setAdding(true)}>
            + Event
          </Button>
        </div>
      </header>

      <section className="px-4 py-4 md:px-6">
        {pickedEvents.length > 0 && (
          <div className="sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-[10px] border border-ink bg-ink px-3 py-2 text-[13px] text-white">
            <b className="font-semibold">{pickedEvents.length} selected</b>
            {!allPicked && <button type="button" className="text-white/70 hover:text-white" onClick={() => setPicked(new Set(shownIds))}>Select all {list.length}</button>}
            <button type="button" className="text-white/70 hover:text-white" onClick={() => setPicked(new Set())}>Clear</button>
            <span className="flex-1" />
            <button type="button" disabled={busy} onClick={bulkDelete} className="h-8 rounded-md bg-brand px-3 font-semibold hover:brightness-110 disabled:opacity-60">
              {busy ? 'Deleting…' : `Delete ${pickedEvents.length}`}
            </button>
          </div>
        )}
        {/* Phone: one card per event, grouped by day with a gap between days. No sideways scrolling. */}
        <div className="flex flex-col md:hidden">
          {list.length === 0 && <p className="py-10 text-center text-muted">Nothing here.</p>}
          {list.map((e, i) => {
            const newDay = i === 0 || list[i - 1].date !== e.date
            const st = eventStatus(e, TODAY)
            const trailer = trailerLabel(trailers, e.runSheet.trailerId)
            const firsts = e.runSheet.team.map((id) => (names[id] ?? '').split(' ')[0]).filter(Boolean)
            return (
              <div key={e.id}>
                {newDay && (
                  <p className={cx('flex items-center gap-2 px-1 pb-2 text-[12.5px] font-semibold tracking-[.04em] text-muted uppercase', i === 0 ? 'pt-0' : 'pt-7')}>
                    {dayLong(e.date)}
                    {e.date === TODAY && <span className="rounded bg-ink px-1.5 py-px text-[10px] text-white">Today</span>}
                  </p>
                )}
                <Link
                  to={`/?day=${e.date}&event=${e.id}`}
                  className="mb-2.5 flex flex-col gap-1.5 rounded-2xl border border-line bg-surface px-4 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,.05)] active:bg-surface-2"
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0 text-[15.5px] leading-snug font-semibold">{e.title}</span>
                    <Chip tone={statusMeta[st].tone}>{statusMeta[st].label}</Chip>
                  </span>
                  <span className="text-[13px] text-muted">{fmtRange(e.start, e.end)}{e.suburb ? ` · ${e.suburb}` : ''}</span>
                  <span className="text-[13px]">
                    <span className="font-medium">{trailer ?? 'No trailer'}</span>
                    <span className="text-muted"> · {firsts.length ? firsts.join(', ') : 'No staff yet'}</span>
                  </span>
                </Link>
              </div>
            )
          })}
        </div>
        <div className="hidden overflow-x-auto rounded-[10px] border border-line bg-surface md:block">
          <div className="min-w-[900px]">
            <div className="grid h-9 grid-cols-[28px_96px_minmax(0,1fr)_150px_170px_130px] items-center gap-4 bg-surface-2 pr-5 pl-3 text-[11.5px] font-semibold tracking-[.04em] text-muted uppercase">
              <label className="flex h-9 cursor-pointer items-center justify-center" title={allPicked ? 'Clear selection' : 'Select all shown'}>
                <input type="checkbox" className="size-4 accent-brand" aria-label="Select all events shown" checked={allPicked} ref={(el) => { if (el) el.indeterminate = pickedEvents.length > 0 && !allPicked }} onChange={() => setPicked(allPicked ? new Set() : new Set(shownIds))} />
              </label>
              <span>Time</span>
              <span>Event</span>
              <span>Trailer</span>
              <span>Crew</span>
              <span>Status</span>
            </div>
            {list.length === 0 && <p className="px-5 py-10 text-center text-muted">Nothing here.</p>}
            {list.map((e) => {
              const showDay = e.date !== lastDate
              lastDate = e.date
              const st = eventStatus(e, TODAY)
              const trailer = trailerLabel(trailers, e.runSheet.trailerId)
              const clash = !!e.runSheet.trailerId && trailerClashes(events, e.date).has(e.runSheet.trailerId)
              return (
                <div key={e.id}>
                  {showDay && (
                    <div className="flex items-center gap-2.5 bg-surface-2 pt-4 pr-5 pb-2 pl-3 text-xs font-semibold tracking-[.04em] text-muted uppercase">
                      {(() => {
                        const day = list.filter((x) => x.date === e.date).map((x) => x.id)
                        const all = day.every((x) => picked.has(x))
                        return (
                          <label className="flex w-7 cursor-pointer justify-center" title={`Select all on ${dayLong(e.date)}`}>
                            <input type="checkbox" className="size-4 accent-brand" aria-label={`Select all events on ${dayLong(e.date)}`} checked={all} ref={(el) => { if (el) el.indeterminate = !all && day.some((x) => picked.has(x)) }} onChange={() => setMany(day, !all)} />
                          </label>
                        )
                      })()}
                      {dayLong(e.date)}
                      {e.date === TODAY && <span className="rounded bg-ink px-1.5 py-px text-[10px] text-white">Today</span>}
                    </div>
                  )}
                  <div className={cx('grid h-14 grid-cols-[28px_96px_minmax(0,1fr)_150px_170px_130px] items-center gap-4 border-t border-line-2 pr-5 pl-3 hover:bg-surface-2', picked.has(e.id) && 'bg-[#fff6d6] hover:bg-[#fff1c2]')}>
                    <label className="flex h-14 cursor-pointer items-center justify-center">
                      <input type="checkbox" className="size-4 accent-brand" aria-label={`Select ${e.title} on ${dayLong(e.date)}`} checked={picked.has(e.id)} onChange={(ev) => pick(e.id, (ev.nativeEvent as MouseEvent).shiftKey)} />
                    </label>
                    <span className="text-[13px] font-medium">
                      {t12(e.start)}
                      <span className="block text-[11.5px] font-normal text-muted">till {t12(e.end)}</span>
                    </span>
                    <span className="min-w-0">
                      <Link to={`/?week=${weekStart(e.date)}&event=${e.id}`} className="block truncate text-[13.5px] font-medium hover:text-brand">
                        {e.title}
                      </Link>
                      <span className="block truncate text-xs text-muted">
                        {e.suburb}
                      </span>
                    </span>
                    <span>{trailer ? <TrailerPill name={trailer} clash={clash} /> : <span className="text-xs text-muted">—</span>}</span>
                    <span className="flex items-center">
                      {e.runSheet.team.map((id) => (
                        <Avatar key={id} name={names[id] ?? id} src={staff.find((x) => x.id === id)?.photoUrl} size={26} stacked tone={e.crewStatus[id] === 'confirmed' ? undefined : e.crewStatus[id] === 'declined' ? 'declined' : 'unconfirmed'} />
                      ))}
                      {st !== 'done' &&
                        Array.from({ length: Math.max(0, e.neededCrew - e.runSheet.team.length) }).map((_, i) => <EmptySlot key={i} size={26} stacked />)}
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <Chip tone={statusMeta[st].tone}>{statusMeta[st].label}</Chip>
                      <Link to={`/events/${e.id}`} className="text-xs text-muted hover:text-ink">
                        Open
                      </Link>
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </section>
    </div>
  )
}
