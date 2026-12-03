import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { eventStatus, useStore } from '../../store/useStore'
import { STANDING_RULES } from '../../data/types'
import { TODAY, dayFull, dayLong, fmtDuration, stamp, weekStart } from '../../lib/date'
import { Button, Card, CardHeader, Chip, Kbd, Tag, cx } from '../../components/ui'
import { EventPanel, statusMeta } from '../../components/EventPanel'
import { AssignPanel } from '../../components/AssignPanel'
import { EventForm } from '../../components/EventForm'

export function EventDetailPage() {
  const { id } = useParams()
  const events = useStore((s) => s.events)
  const staff = useStore((s) => s.staff)
  const messages = useStore((s) => s.messages)
  const sendRoster = useStore((s) => s.sendRoster)
  const [assign, setAssign] = useState<null | { tab: 'staff' | 'trailer' | 'car'; slot?: number }>(null)
  const [editing, setEditing] = useState(false)

  const event = events.find((e) => e.id === id)
  if (!event) {
    return (
      <div className="p-8 text-muted">
        Event not found. <Link to="/events" className="underline">Back to events</Link>
      </div>
    )
  }

  const st = eventStatus(event, TODAY)
  const unsent = event.runSheet.team.filter((x) => event.crewStatus[x] === 'unsent')
  const sameDay = events.filter((e) => e.date === event.date && e.id !== event.id)
  const log = messages.filter((m) => m.eventId === event.id).sort((a, b) => b.at.localeCompare(a.at))
  const name = (sid: string) => staff.find((s) => s.id === sid)?.name.split(' ')[0] ?? sid
  const dayIndex = events.filter((e) => e.date === event.date).sort((a, b) => a.start.localeCompare(b.start)).findIndex((e) => e.id === event.id) + 1

  return (
    <div className="flex min-h-screen flex-col">
      {editing && <EventForm event={event} onClose={() => setEditing(false)} />}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 md:px-6">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[13px] text-muted">
          <Link to={`/?week=${weekStart(event.date)}`} className="hover:text-ink">
            {dayFull(event.date)}
          </Link>
          <span>/</span>
          <span className="font-medium text-ink">
            Event {dayIndex} · {event.title}
          </span>
        </nav>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => window.print()}>Print day sheet</Button>
          <Button onClick={() => setEditing(true)}>Edit event</Button>
          <Button variant="primary" disabled={unsent.length === 0} onClick={() => sendRoster(event.id)}>
            Send roster to team {unsent.length > 0 && <span className="opacity-70">· {unsent.length}</span>} <Kbd>⌘↵</Kbd>
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap items-end justify-between gap-3 px-4 pt-5 md:px-6">
        <div>
          <div className="mb-2 flex flex-wrap gap-1.5">
            <Tag>{event.type}</Tag>
            <Tag>
              {dayLong(event.date)} · Event {dayIndex}
            </Tag>
            <Chip tone={statusMeta[st].tone}>{statusMeta[st].label}</Chip>
          </div>
          <h1 className="text-[22px] font-semibold tracking-tight">{event.title}</h1>
          <p className="mt-1.5 text-[13.5px] text-ink-2">
            Trade {event.start} – {event.end} · {event.venue}, {event.address} · {event.km} km from warehouse · ~{fmtDuration(event.mins)}
          </p>
        </div>
        <p className="text-xs text-muted">From Google Calendar · synced 2 min ago</p>
      </div>

      <div className="flex flex-wrap items-start gap-4 px-4 py-4 md:px-6">
        <div className="min-w-0 flex-[999_1_520px] overflow-hidden rounded-[10px] border border-line">
          {assign ? (
            <AssignPanel key={assign.tab + (assign.slot ?? 0)} event={event} initialTab={assign.tab} trailerSlot={assign.slot ?? 0} onClose={() => setAssign(null)} />
          ) : (
            <EventPanel wide event={event} onAssign={(t = 'staff', slot) => setAssign({ tab: t, slot })} />
          )}
        </div>

        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-4 lg:max-w-[380px]">
          <Card>
            <CardHeader right={<span className="text-muted">Sent with every roster</span>}>Standing rules</CardHeader>
            {[
              ['bg-yellow border border-[#d9cc00]', STANDING_RULES.trailerCheck],
              ['bg-brand', STANDING_RULES.setup],
              ['bg-brand', STANDING_RULES.generator],
              ['bg-faint', STANDING_RULES.cardboard],
              ['bg-faint', STANDING_RULES.rubbish],
              ['bg-brand', STANDING_RULES.late],
            ].map(([c, t]) => (
              <div key={t} className="flex gap-2.5 border-t border-line-2 px-4 py-2.5 text-[13px] leading-relaxed first:border-t-0">
                <i className={cx('mt-[7px] size-2 shrink-0 rounded-sm', c)} />
                <span>{t}</span>
              </div>
            ))}
          </Card>

          <Card>
            <CardHeader>Activity</CardHeader>
            {log.length === 0 && <p className="px-4 py-3 text-xs text-muted">Nothing sent yet.</p>}
            {log.map((m) => (
              <div key={m.id} className="flex gap-2.5 border-t border-line-2 px-4 py-2.5 text-[12.5px] first:border-t-0">
                <time className="w-[76px] shrink-0 text-[11.5px] text-muted">{stamp(m.at)}</time>
                <span>
                  <span className="capitalize">{m.kind}</span> → {name(m.to)}
                  <span className="block text-[11.5px] text-muted">{m.text}</span>
                </span>
              </div>
            ))}
            {event.date >= TODAY && (
              <div className="flex gap-2.5 border-t border-line-2 px-4 py-2.5 text-[12.5px] text-muted">
                <time className="w-[76px] shrink-0 text-[11.5px]">scheduled</time>
                <span>Day-before reminder 16:00 · leave check-in {event.runSheet.leave ?? '—'} · trailer check + photos · report request after {event.end}</span>
              </div>
            )}
          </Card>

          {sameDay.length > 0 && (
            <Card>
              <CardHeader>Also on {dayLong(event.date)}</CardHeader>
              {sameDay.map((e) => (
                <div key={e.id} className="flex gap-2.5 border-t border-line-2 px-4 py-2.5 text-[12.5px] first:border-t-0">
                  <time className="w-[76px] shrink-0 text-[11.5px] text-muted">{e.start}</time>
                  <span>
                    <Link to={`/events/${e.id}`} className="font-medium hover:text-brand">
                      {e.title}
                    </Link>
                    <span className="block text-[11.5px] text-muted">
                      {e.runSheet.team.map(name).join(', ') || 'unrostered'} · leave {e.runSheet.leave ?? '—'}
                    </span>
                  </span>
                </div>
              ))}
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
