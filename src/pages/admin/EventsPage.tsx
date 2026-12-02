import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { eventStatus, trailerClashes, trailerLabel, useStore } from '../../store/useStore'
import { TODAY, dayLong, fmtDuration, weekStart } from '../../lib/date'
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

  const list = useMemo(() => {
    let xs = [...events].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
    if (filter === 'upcoming') xs = xs.filter((e) => e.date >= TODAY)
    if (filter === 'past') xs = xs.filter((e) => e.date < TODAY).reverse()
    if (filter === 'needs') xs = xs.filter((e) => e.date >= TODAY && ['unrostered', 'needs', 'declined', 'unconfirmed'].includes(eventStatus(e, TODAY)))
    if (q) xs = xs.filter((e) => (e.title + e.suburb + e.venue).toLowerCase().includes(q.toLowerCase()))
    return xs
  }, [events, filter, q])

  const names = Object.fromEntries(staff.map((s) => [s.id, s.name]))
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
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search events…" className="h-[30px] w-[200px] rounded-md border border-[#dcdcd9] px-2.5 text-[12.5px] outline-none focus:border-ink" />
          <Button variant="primary" onClick={() => setAdding(true)}>
            + Event
          </Button>
        </div>
      </header>

      <section className="px-4 py-4 md:px-6">
        <div className="overflow-x-auto rounded-[10px] border border-line bg-surface">
          <div className="min-w-[900px]">
            <div className="grid h-9 grid-cols-[96px_minmax(0,1fr)_150px_170px_130px] items-center gap-4 bg-surface-2 px-5 text-[11.5px] font-semibold tracking-[.04em] text-muted uppercase">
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
                    <div className="flex items-center gap-2.5 bg-surface-2 px-5 pt-4 pb-2 text-xs font-semibold tracking-[.04em] text-muted uppercase">
                      {dayLong(e.date)}
                      {e.date === TODAY && <span className="rounded bg-ink px-1.5 py-px text-[10px] text-white">Today</span>}
                    </div>
                  )}
                  <div className="grid h-14 grid-cols-[96px_minmax(0,1fr)_150px_170px_130px] items-center gap-4 border-t border-line-2 px-5 hover:bg-surface-2">
                    <span className="text-[13px] font-medium">
                      {e.start}
                      <span className="block text-[11.5px] font-normal text-muted">till {e.end}</span>
                    </span>
                    <span className="min-w-0">
                      <Link to={`/?week=${weekStart(e.date)}&event=${e.id}`} className="block truncate text-[13.5px] font-medium hover:text-brand">
                        {e.title}
                      </Link>
                      <span className="block truncate text-xs text-muted">
                        {e.suburb} · {e.km} km · ~{fmtDuration(e.mins)} · {e.type}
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
