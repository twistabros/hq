import { useEffect, useRef, useState, type MouseEvent } from 'react'
import type { Staff } from '../data/types'
import { Link } from 'react-router-dom'
import { EventForm } from './EventForm'
import { DraftInput, DraftTextarea } from './DraftInput'
import type { CrewStatus, Event } from '../data/types'
import { byDayOrder, carClashes, isPermanentSite, carLabel, eventStatus, findGenerator, fixedTrailer, isCustom, setTrailerSlot, trailerClashes, trailerLabel, trailerSlots, useStore } from '../store/useStore'
import { NOW, TODAY, dayFull, stamp, toMin, fmtRange } from '../lib/date'
import { Avatar, Button, Chip, EmptySlot, Kbd, cx, inputCls, type Tone } from './ui'
import { ExternalIcon, PinIcon, XIcon } from './icons'

export const statusMeta: Record<ReturnType<typeof eventStatus>, { label: string; tone: Tone }> = {
  unrostered: { label: 'Unrostered', tone: 'bad' },
  needs: { label: 'Needs staff', tone: 'bad' },
  declined: { label: 'Someone declined', tone: 'bad' },
  unconfirmed: { label: 'Awaiting reply', tone: 'warn' },
  confirmed: { label: 'Confirmed', tone: 'ok' },
  done: { label: 'Done', tone: 'neutral' },
}

export const crewMeta: Record<CrewStatus, { label: string; tone: Tone }> = {
  unsent: { label: 'Not sent', tone: 'neutral' },
  sent: { label: 'Sent · no reply', tone: 'warn' },
  confirmed: { label: 'Confirmed', tone: 'ok' },
  declined: { label: "Can't make it", tone: 'bad' },
}

export function EventPanel({
  event,
  onClose,
  onAssign,
  wide,
  inline,
}: {
  event: Event
  onClose?: () => void
  onAssign: (tab?: 'staff' | 'trailer' | 'car', trailerSlot?: number) => void
  wide?: boolean
  /** shown in full inside the day view, one event after another: no close button, no own scrolling */
  inline?: boolean
}) {
  const staff = useStore((s) => s.staff)
  const trailers = useStore((s) => s.trailers)
  const cars = useStore((s) => s.cars)
  const equipment = useStore((s) => s.equipment)
  const events = useStore((s) => s.events)
  const setRunSheet = useStore((s) => s.setRunSheet)
  const setEventField = useStore((s) => s.setEventField)
  const sendRoster = useStore((s) => s.sendRoster)
  const deleteEvent = useStore((s) => s.deleteEvent)
  // The event's number for its day (1, 2, 3… in roster order), the same number its card shows on the roster.
  const dayNumber = useStore((s) => s.events.filter((e) => e.date === event.date).sort(byDayOrder).findIndex((e) => e.id === event.id) + 1)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [notesOpen, setNotesOpen] = useState(false)
  const permanent = isPermanentSite(event)
  const nudgeCrew = useStore((s) => s.nudgeCrew)
  const unassignStaff = useStore((s) => s.unassignStaff)
  const reorderTeam = useStore((s) => s.reorderTeam)

  const [editing, setEditing] = useState(false)
  // Send roster waits 6 s so an accidental click can be cancelled before anything goes to staff.
  const [countdown, setCountdown] = useState<number | null>(null)
  const [justSent, setJustSent] = useState(false) // green 'sent' state for 6 s after a send
  const [copied, setCopied] = useState<string | null>(null)
  const copyLink = (staffId: string) => {
    // Use the address this site is actually open on, so the link opens even if the custom domain isn't live yet.
    const url = `${window.location.origin}/s/${event.crewTokens?.[staffId] ?? ''}`
    const done = () => { setCopied(staffId); window.setTimeout(() => setCopied((c) => (c === staffId ? null : c)), 2000) }
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(done, () => window.prompt('Copy this link', url))
    else window.prompt('Copy this link', url)
  }
  const timerRef = useRef<number | null>(null)
  const cancelSend = () => {
    if (timerRef.current != null) window.clearInterval(timerRef.current)
    timerRef.current = null
    setCountdown(null)
  }
  const startSend = () => {
    if (countdown != null) return
    let left = 6
    setCountdown(left)
    timerRef.current = window.setInterval(() => {
      left -= 1
      if (left <= 0) {
        cancelSend()
        // Unsent people first; if everyone has already had it, resend to the whole team.
        sendRoster(event.id, unsent.length > 0 ? undefined : event.runSheet.team)
        setJustSent(true)
        window.setTimeout(() => setJustSent(false), 6000)
      } else setCountdown(left)
    }, 1000)
  }
  useEffect(() => cancelSend, [event.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const st = eventStatus(event, TODAY)
  const meta = statusMeta[st]
  const carName = carLabel(cars, event.runSheet.carId)
  const gen = findGenerator(equipment, event.runSheet.generatorId)
  const tClash = trailerClashes(events, event.date)
  const cClash = carClashes(events, event.date)
  const unsent = event.runSheet.team.filter((id) => event.crewStatus[id] === 'unsent')
  const filled = [
    event.runSheet.team.length >= event.neededCrew,
    !!event.runSheet.leave,
    !!event.runSheet.trailerId,
    !!event.runSheet.carId,
    event.runSheet.potato != null,
    event.runSheet.lights !== null,
    event.runSheet.generatorId !== null,
  ].filter(Boolean).length

  const row = 'grid grid-cols-[88px_minmax(0,1fr)] items-center gap-2 border-t border-line-2 py-2 first:border-t-0'
  const lbl = 'text-[11.5px] font-semibold tracking-[.03em] text-ink-2 uppercase'

  return (
    <aside className={cx('flex w-full flex-col bg-surface', !inline && 'h-full', !wide && !inline && 'md:w-[420px] md:border-l md:border-line')}>
      {editing && <EventForm event={event} onClose={() => setEditing(false)} />}
      {!wide && (
        <div className="border-b border-line-2 px-4 pt-4 pb-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="mb-1.5 flex flex-wrap gap-1.5">
                {dayNumber > 0 && <span className="inline-flex size-[20px] items-center justify-center rounded-full bg-ink text-[11px] font-semibold text-white tabular-nums" aria-label={`Event ${dayNumber} of the day`}>{dayNumber}</span>}
                <Chip tone={meta.tone}>{meta.label}</Chip>
              </div>
              <h2 className="text-[16px] leading-snug font-semibold tracking-tight">{event.title}</h2>
              <p className="mt-1 text-[12.5px] text-ink-2">
                {dayFull(event.date)} · {fmtRange(event.start, event.end)}
              </p>
            </div>
            {!inline && (
              <Button variant="ghost" onClick={onClose} aria-label="Close">
                <XIcon />
              </Button>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => onAssign('staff')}>Assign staff</Button>
            <Button onClick={() => setEditing(true)}>Edit</Button>
            <Link to={`/events/${event.id}`} className="hidden h-[30px] items-center md:inline-flex gap-1.5 rounded-md border border-[#dcdcd9] px-2.5 text-[12.5px] font-medium text-ink-2 hover:border-[#b8b8b4]">
              Full page <ExternalIcon width={13} height={13} />
            </Link>
          </div>
        </div>
      )}

      {/* On the phone each section is its own rounded card on a soft grey page, like the roster cards. */}
      <div className={cx('max-md:bg-surface-2 max-md:pb-4', !inline && 'flex-1 overflow-auto')}>
        {/* where */}
        <div className="border-y border-[#111111] bg-[#111111] px-4 py-3 text-white max-md:mx-3 max-md:mt-3 max-md:rounded-2xl max-md:border">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-white/15 text-white"><PinIcon width={15} height={15} /></span>
            <div className="min-w-0 text-[12.5px]">
              <p className="font-medium">{event.venue}</p>
              <p className="text-white/75">{event.address}</p>
            </div>
          </div>
        </div>

        {/* run sheet */}
        <div className="px-4 pt-3 max-md:pb-3 max-md:mx-3 max-md:mt-3 max-md:rounded-2xl max-md:border max-md:border-line max-md:bg-surface max-md:shadow-[0_1px_2px_rgba(0,0,0,.05)]">
          <p className="flex items-center justify-between pb-1 text-[11.5px] font-semibold tracking-[.05em] text-muted uppercase">
            <span>Run sheet</span>
            <span className={cx('font-normal tracking-normal normal-case', filled === 7 ? 'text-ok-ink' : 'text-warn-ink')}>{filled} of 7 filled</span>
          </p>
          <div>
            <div className={row}>
              <span className={lbl}>Team</span>
              <TeamSlots
                event={event}
                staff={staff}
                onRemove={(id) => unassignStaff(event.id, id)}
                onReorder={(order) => reorderTeam(event.id, order)}
                onFill={() => onAssign('staff')}
                onAddSlot={() => setEventField(event.id, { neededCrew: event.neededCrew + 1 })}
                onRemoveSlot={() => setEventField(event.id, { neededCrew: Math.max(1, event.runSheet.team.length, event.neededCrew - 1) })}
              />
            </div>
            <div className={row}>
              <span className={lbl}>{permanent ? 'Arrive' : 'Leave'}</span>
              <span className="flex flex-wrap items-center gap-2">
                <DraftInput
                  type="time"
                  value={event.runSheet.leave ?? ''}
                  onCommit={(v) => setRunSheet(event.id, { leave: v || null })}
                  className={cx(inputCls, 'h-7 w-[118px] font-semibold')}
                />
                {!permanent && (
                  <span className="text-[11px] text-muted">
                    Exit warehouse · 5 min late = 1 h unpaid
                  </span>
                )}
              </span>
            </div>
            <div className={row}>
              <span className={lbl}>Trailer</span>
              {fixedTrailer(event, trailers) ? (
                <span className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md border border-[#dcdcd9] bg-surface-2 px-2 py-1 text-xs font-semibold">{trailerLabel(trailers, fixedTrailer(event, trailers))}</span>
                  <span className="text-[11px] text-muted">Permanent site</span>
                </span>
              ) : (
              <span className="flex flex-wrap items-center gap-2">
                {trailerSlots(event).map((val, i) => {
                  const t = val && !isCustom(val) ? trailers.find((x) => x.id === val) : undefined
                  const name = trailerLabel(trailers, val)
                  const clash = !!t && tClash.has(t.id)
                  return (
                    <span key={i} className="inline-flex items-center gap-1">
                      <span className="w-3 text-center text-[10px] text-faint tabular-nums">{i + 1}</span>
                      <button
                        type="button"
                        onClick={() => onAssign('trailer', i)}
                        title={t && t.status !== 'ready' ? (t.status === 'gas-due' ? 'gas check due' : 'in service') : isCustom(val) ? 'custom · this event only' : undefined}
                        className={cx('rounded-md border px-2 py-1 text-xs font-medium', name ? (clash ? 'border-brand bg-brand-tint text-bad-ink' : 'border-[#dcdcd9]') : 'border-dashed border-[#b8b8b4] text-muted')}
                      >
                        {name ?? '+ pick a trailer'}
                        {clash && ' · clash'}
                        {t && t.status !== 'ready' && <span className="ml-1 text-warn-ink">⚠</span>}
                      </button>
                      {i > 0 && (
                        <button type="button" aria-label={`Remove trailer slot ${i + 1}`} onClick={() => setRunSheet(event.id, setTrailerSlot(event, i, null))} className="inline-flex size-5 items-center justify-center rounded text-[13px] leading-none text-muted hover:bg-bad-tint hover:text-bad-ink">
                          ×
                        </button>
                      )}
                    </span>
                  )
                })}
                <button type="button" onClick={() => onAssign('trailer', trailerSlots(event).length)} className="text-[11px] text-muted hover:text-ink">
                  + add
                </button>
              </span>
              )}
            </div>
            {/* A permanent site (Dandenong Market) has no car, lights or generator to organise. */}
            {!permanent && (
            <div className={row}>
              <span className={lbl}>Car</span>
              <span className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => onAssign('car')} className={cx('rounded-md border px-2 py-1 text-xs font-medium', carName ? (event.runSheet.carId && cClash.has(event.runSheet.carId) ? 'border-brand bg-brand-tint text-bad-ink' : 'border-[#dcdcd9]') : 'border-dashed border-[#b8b8b4] text-muted')}>
                  {carName ?? '+ pick a car'}
                  {event.runSheet.carId && cClash.has(event.runSheet.carId) && ' · clash'}
                </button>
                {isCustom(event.runSheet.carId) && <span className="text-[11px] text-muted">custom · this event only</span>}
              </span>
            </div>
            )}
            <div className={row}>
              <span className={cx(lbl, 'text-[#8a5a00]')}>Potato / Price</span>
              <span className="flex flex-wrap items-center gap-2">
                <DraftInput
                  type="number"
                  min={0}
                  value={event.runSheet.potato == null ? '' : String(event.runSheet.potato)}
                  placeholder="Potato box"
                  aria-label="Potato boxes"
                  onCommit={(v) => setRunSheet(event.id, { potato: v === '' ? null : Number(v) })}
                  className={cx(inputCls, 'h-7 w-[104px]')}
                />
                <span className="relative inline-flex items-center">
                  <span className="pointer-events-none absolute left-2 text-[13px] text-muted">$</span>
                  <DraftInput
                    type="text"
                    inputMode="decimal"
                    value={(event.runSheet.price ?? '').replace(/^\$\s*/, '')}
                    placeholder="Price"
                    aria-label="Price in dollars"
                    onCommit={(raw) => {
                      const v = raw.replace(/^\$\s*/, '').trim()
                      setRunSheet(event.id, { price: v === '' ? null : '$' + v })
                    }}
                    className={cx(inputCls, 'h-7 w-[104px] pl-5')}
                  />
                </span>
              </span>
            </div>
            {/* Lights and Generator share one line to save space */}
            {!permanent && (
            <div className="grid grid-cols-2 gap-3 border-t border-line-2 py-2">
              <label className="flex min-w-0 items-center gap-2">
                <span className={lbl}>Lights</span>
                <DraftInput
                  type="text"
                  value={event.runSheet.lights ?? ''}
                  onCommit={(v) => setRunSheet(event.id, { lights: v === '' ? null : v })}
                  className={cx(inputCls, 'h-7 min-w-0 flex-1')}
                />
              </label>
              <label className="flex min-w-0 items-center gap-2">
                <span className={lbl}>Generator</span>
                <DraftInput
                  type="text"
                  value={event.runSheet.generatorId ?? ''}
                  onCommit={(v) => setRunSheet(event.id, { generatorId: v === '' ? null : v })}
                  className={cx(inputCls, 'h-7 min-w-0 flex-1')}
                />
              </label>
              {gen && !gen.returned && <span className="col-span-2 text-[11px] text-bad-ink">Generator not back in warehouse · {gen.where}</span>}
            </div>
            )}
          </div>
        </div>

        {/* notes */}
        <div className="mt-3 border-t border-line-2 px-4 py-3 max-md:mx-3 max-md:mt-3 max-md:rounded-2xl max-md:border max-md:border-line max-md:bg-surface max-md:shadow-[0_1px_2px_rgba(0,0,0,.05)]">
          <p className="pb-1.5 text-[11.5px] font-semibold tracking-[.05em] text-muted uppercase">Priority notes <span className="font-normal tracking-normal normal-case">· this event only</span></p>
          <DraftTextarea
            value={event.priorityNotes}
            onCommit={(v) => setEventField(event.id, { priorityNotes: v })}
            placeholder="Anything the team must know for this event…"
            rows={2}
            autoGrow
            className="w-full resize-none overflow-hidden rounded-md border border-[#9cc3ff] bg-[#e3efff] px-2.5 py-2 text-[13px] leading-relaxed outline-none focus:border-ink"
          />
        </div>
        {/* crew status */}
        {event.runSheet.team.length > 0 && (
          <div className="border-t border-line-2 px-4 py-3 max-md:mx-3 max-md:mt-3 max-md:rounded-2xl max-md:border max-md:border-line max-md:bg-surface max-md:shadow-[0_1px_2px_rgba(0,0,0,.05)]">
            <p className="pb-1.5 text-[11.5px] font-semibold tracking-[.05em] text-muted uppercase">Team status</p>
            <div className="flex flex-col gap-1.5">
              {event.runSheet.team.map((id) => {
                const s = staff.find((x) => x.id === id)
                if (!s) return null
                const cs = event.crewStatus[id]
                const checked = event.checklist[id]?.length ?? 0
                const photos = event.photos[id] ?? 0
                return (
                  <div key={id} className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-2.5 text-xs">
                    <Avatar name={s.name} src={s.photoUrl} size={28} />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{s.name}</span>
                      <span className="block truncate text-[11px] text-muted">
                        {s.suburb}
                        {(event.date <= TODAY || checked > 0 || photos > 0) && cs === 'confirmed' && ` · check ${checked}/9 · photos ${photos}/2`}
                        {(() => {
                          const left = event.leftAt?.[id]
                          if (!left) return event.date === TODAY && cs === 'confirmed' && event.runSheet.leave && NOW.slice(11) > event.runSheet.leave ? <span className="text-bad-ink"> · no leave check-in yet</span> : null
                          const t = left.slice(11, 16)
                          const late = event.runSheet.leave ? toMin(t) - toMin(event.runSheet.leave) : 0
                          return late > 5 ? <span className="font-semibold text-bad-ink"> · left {t} ({late} min late)</span> : <span className="text-ok-ink"> · left {t}</span>
                        })()}
                        {(() => {
                          const c = event.clock?.[id]
                          if (!c) return null
                          const far = (m: number | null) => (m != null && m > 300 ? <span className="font-semibold text-warn-ink"> ({m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`} from warehouse)</span> : null)
                          return (
                            <span className="text-ink-2">
                              {' · on '}{c.on?.slice(11)}{far(c.onM)}
                              {c.off ? <>{' · off '}{c.off.slice(11)}{far(c.offM)}</> : <span className="text-ok-ink"> · on the clock</span>}
                            </span>
                          )
                        })()}
                      </span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Chip tone={crewMeta[cs].tone}>{crewMeta[cs].label}</Chip>
                      {event.crewTokens?.[id] && (
                        <Button size="sm" title="Copy this person's roster link" onClick={() => copyLink(id)}>{copied === id ? 'Copied ✓' : 'Link'}</Button>
                      )}
                      {cs === 'sent' && (
                        <Button size="sm" onClick={() => nudgeCrew(event.id, id)}>Nudge</Button>
                      )}
                      {cs === 'declined' && (
                        <Button size="sm" onClick={() => unassignStaff(event.id, id)}>Replace</Button>
                      )}
                    </span>
                  </div>
                )
              })}
            </div>
            {([['Setup photos', event.photoUrls], ['Pack-up photos', event.packupUrls]] as const).map(([title, urls]) => {
              const pics = event.runSheet.team.flatMap((id) => (urls?.[id] ?? []).filter((u) => u.startsWith('http')).map((u) => ({ id, u })))
              return pics.length > 0 ? (
                <div key={title} className="mt-2.5">
                  <p className="pb-1.5 text-[11px] font-semibold tracking-[.05em] text-muted uppercase">{title} · {pics.length}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {pics.map((p, i) => (
                      <a key={i} href={p.u} target="_blank" rel="noreferrer" title={staff.find((s) => s.id === p.id)?.name} className="block size-16 overflow-hidden rounded-md border border-line">
                        <img src={p.u} alt="" className="size-full object-cover" />
                      </a>
                    ))}
                  </div>
                </div>
              ) : null
            })}
            {event.rosterSentAt && <p className="mt-2 text-[11px] text-muted">Roster first sent {stamp(event.rosterSentAt)}</p>}
          </div>
        )}

        {/* send roster */}
        <div className="border-t border-line-2 px-4 py-3 max-md:mx-3 max-md:mt-3 max-md:rounded-2xl max-md:border max-md:border-line max-md:bg-surface max-md:shadow-[0_1px_2px_rgba(0,0,0,.05)]">
          {(() => {
            const team = event.runSheet.team.length
            const going = unsent.length > 0 ? unsent.length : team
            const allSent = team > 0 && unsent.length === 0
            const base = 'flex w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-3 text-left text-[13.5px] font-semibold transition-colors'
            if (countdown != null)
              return (
                <div className={cx(base, 'border-[#f5d58a] bg-[#fff4d6] text-[#5a3d00]')}>
                  <span>Sending in {countdown}… <span className="font-normal">to {going} staff</span></span>
                  <button type="button" onClick={cancelSend} className="rounded-md border border-[#5a3d00]/30 bg-white px-3 py-1.5 text-[12.5px] font-semibold hover:bg-[#fff8e6]">Cancel</button>
                </div>
              )
            if (justSent || allSent)
              return (
                <div className={cx(base, 'border-[#9fdcb5] bg-ok-tint text-ok-ink')}>
                  <span>✓ Roster sent{justSent ? '' : ' to everyone'}{event.rosterSentAt && !justSent ? <span className="font-normal"> · first sent {stamp(event.rosterSentAt)}</span> : null}</span>
                  {!justSent && (
                    <button type="button" onClick={startSend} className="rounded-md border border-ok-ink/30 bg-white px-3 py-1.5 text-[12.5px] font-semibold hover:bg-[#f1fbf4]">Resend</button>
                  )}
                </div>
              )
            return (
              <button type="button" disabled={team === 0} onClick={startSend} className={cx(base, 'border-[#9cc3ff] bg-[#e3efff] text-[#143d7a] hover:bg-[#d4e6ff] disabled:cursor-not-allowed disabled:opacity-50')}>
                <span>Send roster{team > 0 && <span className="font-normal"> · {going} staff</span>}</span>
                <span className="text-[11.5px] font-normal">{team === 0 ? 'Assign staff first' : '6 s to cancel after you press'}</span>
              </button>
            )
          })()}
        </div>
        {/* management notes: in the day view they stay folded behind one button and open in a sheet over the page */}
        {inline ? (
          <div className="border-t border-line-2 px-4 py-3 max-md:mx-3 max-md:mt-3 max-md:rounded-2xl max-md:border max-md:border-line max-md:bg-surface max-md:shadow-[0_1px_2px_rgba(0,0,0,.05)]">
            <button type="button" onClick={() => setNotesOpen(true)} className="flex w-full items-center justify-between gap-3 text-left">
              <span className="text-[13.5px] font-semibold">Management notes - please read</span>
              <span className="shrink-0 text-[12px] text-muted">{event.managementNotes.trim() ? 'Open' : 'Empty · add'} ›</span>
            </button>
          </div>
        ) : (
          <div className="border-t border-line-2 px-4 py-3 max-md:mx-3 max-md:mt-3 max-md:rounded-2xl max-md:border max-md:border-line max-md:bg-surface max-md:shadow-[0_1px_2px_rgba(0,0,0,.05)]">
          <p className="flex items-center justify-between pb-1.5 text-[11.5px] font-semibold tracking-[.05em] text-muted uppercase">
            <span>Management notes <span className="font-normal tracking-normal normal-case">· from the organiser</span></span>
            <button type="button" onClick={() => setEventField(event.id, { mapAttached: !event.mapAttached })} className="font-normal tracking-normal normal-case hover:text-ink">
              {event.mapAttached ? '🗺 map attached' : '+ attach map'}
            </button>
          </p>
          <DraftTextarea
            value={event.managementNotes}
            onCommit={(v) => setEventField(event.id, { managementNotes: v })}
            placeholder="Paste the organiser's email here…"
            rows={5}
            autoGrow
            className="w-full resize-none overflow-hidden rounded-md border border-[#dcdcd9] px-2.5 py-2 text-[13px] leading-relaxed outline-none focus:border-ink"
          />
          </div>
        )}
        {inline && notesOpen && (
          <div className="fixed inset-0 z-[60] flex items-end justify-center bg-ink/50 p-3 md:items-center" role="dialog" aria-modal="true" aria-label="Management notes" onClick={() => setNotesOpen(false)}>
            <div className="flex max-h-[85vh] w-full max-w-[560px] flex-col rounded-2xl bg-surface shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-start justify-between gap-3 border-b border-line-2 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold">Management notes</p>
                  <p className="truncate text-[12.5px] text-muted">{event.title}</p>
                </div>
                <Button onClick={() => setNotesOpen(false)}>Close</Button>
              </div>
              <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
          <p className="flex items-center justify-between pb-1.5 text-[11.5px] font-semibold tracking-[.05em] text-muted uppercase">
            <span>Management notes <span className="font-normal tracking-normal normal-case">· from the organiser</span></span>
            <button type="button" onClick={() => setEventField(event.id, { mapAttached: !event.mapAttached })} className="font-normal tracking-normal normal-case hover:text-ink">
              {event.mapAttached ? '🗺 map attached' : '+ attach map'}
            </button>
          </p>
          <DraftTextarea
            value={event.managementNotes}
            onCommit={(v) => setEventField(event.id, { managementNotes: v })}
            placeholder="Paste the organiser's email here…"
            rows={5}
            autoGrow
            className="w-full resize-none overflow-hidden rounded-md border border-[#dcdcd9] px-2.5 py-2 text-[13px] leading-relaxed outline-none focus:border-ink"
          />
              </div>
            </div>
          </div>
        )}

        {/* delete: takes the event off the roster only. Google Calendar is never touched, and the sync leaves a deleted event hidden. */}
        <div className="border-t border-line-2 px-4 py-3 max-md:mx-3 max-md:mt-3 max-md:rounded-2xl max-md:border max-md:border-line max-md:bg-surface max-md:shadow-[0_1px_2px_rgba(0,0,0,.05)]">
          {confirmDelete ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#f1b5b5] bg-bad-tint px-3.5 py-3">
              <span className="text-[13px] font-medium text-bad-ink">Delete this event from the roster?</span>
              <span className="flex gap-2">
                <Button onClick={() => setConfirmDelete(false)}>Keep</Button>
                <button
                  type="button"
                  className="inline-flex h-[30px] items-center justify-center rounded-md border border-[#d40000] bg-[#d40000] px-3 text-[12.5px] font-semibold text-white hover:bg-[#b80000]"
                  onClick={() => {
                    void deleteEvent(event.id)
                    onClose?.()
                  }}
                >
                  Delete
                </button>
              </span>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="w-full rounded-lg border border-[#dcdcd9] px-3.5 py-2.5 text-[13px] font-medium text-bad-ink hover:border-bad hover:bg-bad-tint">
              Delete event
            </button>
          )}
          <p className="mt-1.5 text-[11px] text-muted">Removes it from the roster only. It stays in Google Calendar and won’t come back on the next sync.</p>
        </div>
      </div>

      <div className={cx('hidden items-center justify-between border-t border-line-2 bg-surface-2 px-4 py-2 text-[11px] text-muted', !inline && 'md:flex')}>
        <span>Changes save as you type</span>
        <span><Kbd>esc</Kbd> close</span>
      </div>
    </aside>
  )
}


/** Team slots: numbered, drag a name to any slot, × to remove. Works with mouse, touch (iPad) and keyboard arrows. */
function TeamSlots({ event, staff, onRemove, onReorder, onFill, onAddSlot, onRemoveSlot }: { event: Event; staff: Staff[]; onRemove: (id: string) => void; onReorder: (order: string[]) => void; onFill: () => void; onAddSlot: () => void; onRemoveSlot: () => void }) {
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const team = event.runSheet.team
  const slots = Math.max(event.neededCrew, team.length)
  const canRemoveSlot = slots > team.length && slots > 1 // only empty circles can be taken away
  // Press and hold an empty circle (about half a second) to delete it — works with a finger on iPad/iPhone and with the mouse.
  const holdRef = useRef<{ t: number; fired: boolean } | null>(null)
  const holdStart = () => {
    if (!canRemoveSlot) return
    holdRef.current = { t: window.setTimeout(() => { if (holdRef.current) holdRef.current.fired = true; onRemoveSlot() }, 550), fired: false }
  }
  const holdEnd = () => {
    if (holdRef.current) window.clearTimeout(holdRef.current.t)
  }
  const holdClick = (e: MouseEvent) => {
    if (holdRef.current?.fired) { e.preventDefault(); e.stopPropagation() } // the hold already deleted it; don't also open "fill"
    holdRef.current = null
  }

  const moveTo = (id: string, index: number) => {
    const from = team.indexOf(id)
    if (from < 0) return
    const next = team.filter((x) => x !== id)
    next.splice(Math.min(index, next.length), 0, id)
    if (next.join() !== team.join()) onReorder(next)
  }

  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {Array.from({ length: slots }).map((_, i) => {
        const id = team[i]
        const s = id ? staff.find((x) => x.id === id) : undefined
        const cs = id ? event.crewStatus[id] : undefined
        const isOver = over === i && dragging !== null && dragging !== id
        return (
          <span
            key={i}
            onDragOver={(e) => { e.preventDefault(); setOver(i) }}
            onDragLeave={() => setOver((o) => (o === i ? null : o))}
            onDrop={(e) => { e.preventDefault(); const d = e.dataTransfer.getData('text/staff') || dragging; if (d) moveTo(d, i); setDragging(null); setOver(null) }}
            className={cx('inline-flex items-center rounded-md transition-shadow', isOver && 'ring-2 ring-ink ring-offset-1')}
          >
            {s && id ? (
              <span
                draggable
                onDragStart={(e) => { e.dataTransfer.setData('text/staff', id); e.dataTransfer.effectAllowed = 'move'; setDragging(id) }}
                onDragEnd={() => { setDragging(null); setOver(null) }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); moveTo(id, i - 1) }
                  if (e.key === 'ArrowRight' && i < team.length - 1) { e.preventDefault(); moveTo(id, i + 1) }
                  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); onRemove(id) }
                }}
                tabIndex={0}
                title={`${s.name} · slot ${i + 1} · drag to move, ← → to reorder`}
                className={cx('inline-flex cursor-grab items-center gap-1.5 rounded-md border border-[#dcdcd9] bg-surface py-[3px] pr-1.5 pl-[3px] text-[13px] font-medium select-none active:cursor-grabbing', dragging === id && 'opacity-40')}
              >
                <span className="ml-1 w-3 text-center text-[10px] text-faint tabular-nums">{i + 1}</span>
                <Avatar name={s.name} src={s.photoUrl} size={26} tone={s.photoUrl || cs === 'confirmed' ? undefined : cs === 'declined' ? 'declined' : 'unconfirmed'} />
                {s.name.split(' ')[0]}
                {s.roles.includes('drive') && <span className="text-[10px] text-muted">drives</span>}
                <button
                  type="button"
                  aria-label={`Remove ${s.name} from this event`}
                  onClick={(e) => { e.stopPropagation(); onRemove(id) }}
                  className="ml-0.5 inline-flex size-5 items-center justify-center rounded text-[13px] leading-none text-muted hover:bg-bad-tint hover:text-bad-ink"
                >
                  ×
                </button>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <span className="w-3 text-center text-[10px] text-faint tabular-nums">{i + 1}</span>
                <span
                  onPointerDown={holdStart}
                  onPointerUp={holdEnd}
                  onPointerCancel={holdEnd}
                  onPointerLeave={holdEnd}
                  onClickCapture={holdClick}
                  onContextMenu={(e) => e.preventDefault()}
                  className="inline-flex select-none [-webkit-touch-callout:none]"
                  title={canRemoveSlot ? 'Tap to fill · hold to remove' : 'Tap to fill'}
                >
                  <EmptySlot size={26} onClick={onFill} label={`Fill spot ${i + 1}`} />
                </span>
                {canRemoveSlot && (
                  <button
                    type="button"
                    aria-label="Remove this empty spot"
                    title="Remove this empty spot"
                    onClick={onRemoveSlot}
                    className="inline-flex size-5 items-center justify-center rounded text-[13px] leading-none text-muted hover:bg-bad-tint hover:text-bad-ink"
                  >
                    ×
                  </button>
                )}
              </span>
            )}
          </span>
        )
      })}
      <button type="button" onClick={onAddSlot} className="text-[11px] text-muted hover:text-ink">
        + add
      </button>
      {canRemoveSlot && (
        <button type="button" onClick={onRemoveSlot} className="text-[11px] text-muted hover:text-ink">
          − fewer
        </button>
      )}
    </span>
  )
}
