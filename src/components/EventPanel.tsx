import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Staff } from '../data/types'
import { Link } from 'react-router-dom'
import { EventForm } from './EventForm'
import { DraftInput, DraftTextarea } from './DraftInput'
import type { CrewStatus, Event } from '../data/types'
import { byDayOrder, carClashes, isPermanentSite, carLabel, eventStatus, findGenerator, fixedTrailer, generatorNeeded, NO_GENERATOR, isCustom, setTrailerSlot, trailerClashes, trailerLabel, trailerSlots, useStore } from '../store/useStore'
import { TODAY, dayFull, dayShort, fmtRange, t12 } from '../lib/date'
import { Avatar, Button, Chip, Kbd, cx, inputCls, type Tone } from './ui'
import { ExternalIcon, PinIcon, XIcon } from './icons'

export const statusMeta: Record<ReturnType<typeof eventStatus>, { label: string; tone: Tone }> = {
  unrostered: { label: 'Unrostered', tone: 'bad' },
  needs: { label: 'Needs staff', tone: 'bad' },
  declined: { label: 'Someone declined', tone: 'bad' },
  unconfirmed: { label: 'Pending', tone: 'warn' },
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
  boldTime,
  tick,
}: {
  event: Event
  onClose?: () => void
  onAssign: (tab?: 'staff' | 'trailer' | 'car', trailerSlot?: number) => void
  wide?: boolean
  /** shown in full inside the day view, one event after another: no close button, no own scrolling */
  inline?: boolean
  /** trial look: the event time in bold */
  boldTime?: boolean
  /** Day view only: a tick on the title line to mark the team confirmed by hand. */
  tick?: boolean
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
  const setExtraCars = useStore((s) => s.setExtraCars)
  // The event's number for its day (1, 2, 3… in roster order), the same number its card shows on the roster.
  const [editNotes, setEditNotes] = useState(false)
  const dayNumber = useStore((s) => s.events.filter((e) => e.date === event.date).sort(byDayOrder).findIndex((e) => e.id === event.id) + 1)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [notesOpen, setNotesOpen] = useState(false)
  const permanent = isPermanentSite(event)
  // There are no "spots to fill" any more: an event needs exactly the people you've put on it.
  // Keeping the stored number in step means a fully confirmed team shows as confirmed, not "needs 1".
  const teamSize = event.runSheet.team.length
  useEffect(() => {
    const want = Math.max(1, teamSize)
    if (event.neededCrew !== want) setEventField(event.id, { neededCrew: want })
  }, [event.id, event.neededCrew, teamSize]) // eslint-disable-line react-hooks/exhaustive-deps
  // Side panel on the phone: each section is its own rounded card. Day view (inline): one box per event, sections split by thin lines only.
  const card = inline ? '' :'max-md:mx-3 max-md:mt-3 max-md:rounded-2xl max-md:border max-md:border-line max-md:bg-surface max-md:shadow-[0_1px_2px_rgba(0,0,0,.05)]'
  const unassignStaff = useStore((s) => s.unassignStaff)
  const reorderTeam = useStore((s) => s.reorderTeam)
  const setEventConfirmed = useStore((s) => s.setEventConfirmed)

  const [editing, setEditing] = useState(false)
  // Send roster waits 6 s so an accidental click can be cancelled before anything goes to staff.
  const [countdown, setCountdown] = useState<number | null>(null)
  const [justSent, setJustSent] = useState(false) // green 'sent' state for 6 s after a send
  const [copied, setCopied] = useState(false) // 'Copied' flash after tapping the address
  // Day-view tick: a 5 s countdown before it locks in, so a stray tap can be undone.
  const [tickIn, setTickIn] = useState<number | null>(null)
  useEffect(() => {
    if (tickIn === null) return
    if (tickIn <= 0) { setEventConfirmed(event.id, true); setTickIn(null); return }
    const t = setTimeout(() => setTickIn((n) => (n === null ? null : n - 1)), 1000)
    return () => clearTimeout(t)
  }, [tickIn, event.id, setEventConfirmed])
  const onTick = () => {
    if (tickIn !== null) setTickIn(null) // cancelled in time
    else if (event.confirmedAt) setEventConfirmed(event.id, false)
    else setTickIn(5)
  }
  const copyAddress = () => {
    const text = event.address || event.venue // just the street address, ready to paste into Google Maps
    void navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800) })
  }
  const timerRef = useRef<number | null>(null)
  const cancelSend = () => {
    if (timerRef.current != null) window.clearInterval(timerRef.current)
    timerRef.current = null
    setCountdown(null)
  }
  /** Six-second countdown, then the roster goes out: to the unsent people, or to everyone with 'all'. */
  const startSend = (to?: 'all') => {
    if (countdown != null) return
    let left = 6
    setCountdown(left)
    timerRef.current = window.setInterval(() => {
      left -= 1
      if (left <= 0) {
        cancelSend()
        // One person; otherwise unsent people first, and if everyone has already had it, resend to the whole team.
        sendRoster(event.id, to === 'all' || unsent.length === 0 ? event.runSheet.team : undefined)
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
  const genNeeded = generatorNeeded(event, trailers)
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
    event.runSheet.generatorId !== null || !genNeeded,
  ].filter(Boolean).length

  const eodReport = (() => {
    const first = event.runSheet.team.find((id) => event.crewStatus[id] !== 'declined')
    const r = first ? event.reports[first] : undefined
    return r?.eodAt && r.cash != null && r.eft != null ? r : null
  })()
  const anyPhotos = event.runSheet.team.some((id) => [...(event.photoUrls?.[id] ?? []), ...(event.packupUrls?.[id] ?? [])].some((u) => u.startsWith('http')))
  /** "Sat 5th 2:49 pm" */
  const stamp12 = (dt: string) => `${dayShort(dt.slice(0, 10))} ${t12(dt.slice(11, 16))}`

  const row = 'grid grid-cols-[88px_minmax(0,1fr)] items-center gap-2 border-t border-line-2 py-2 first:border-t-0'
  // trailer / car name box: fixed height so a name that had to shrink still sits level with the others
  const chip = 'flex h-[26px] max-w-full min-w-0 items-center rounded-md border px-2 text-xs font-medium'
  const plus = 'inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-[#dcdcd9] text-[14px] leading-none text-muted hover:border-ink hover:text-ink'
  const lbl = 'text-[11.5px] font-semibold tracking-[.03em] text-ink-2 uppercase'

  return (
    <aside className={cx('flex w-full flex-col bg-surface', !inline && 'h-full', !wide && !inline && 'md:w-[420px] md:border-l md:border-line')}>
      {editing && <EventForm event={event} onClose={() => setEditing(false)} />}
      {inline && (
        /* day view header: number, name, status and Edit on one line, the date and time underneath */
        <div className="border-b border-line-2 px-4 pt-3 pb-2.5">
          {/* the status chip sits above the card next to the day number, so the name has the whole line */}
          <div className="flex items-start gap-2">
            <h2 className="min-w-0 flex-1 text-[16px] leading-snug font-semibold tracking-tight">{event.title}</h2>
            {tick && (
              <span className="flex shrink-0 items-center gap-1.5">
                {tickIn !== null && <span className="text-[11px] font-medium text-[#8e8e93]">Undo · {tickIn}</span>}
                <button
                  type="button"
                  onClick={onTick}
                  title={tickIn !== null ? 'Tap to cancel' : event.confirmedAt ? 'Confirmed · tap to undo' : 'Tap when the team has confirmed'}
                  aria-pressed={!!event.confirmedAt}
                  className={cx(
                    'mt-px inline-flex size-7 items-center justify-center rounded-full border transition-colors',
                    event.confirmedAt ? 'border-[#34c759] bg-[#34c759] text-white' : tickIn !== null ? 'border-[#34c759] bg-[#e8f8ec] text-[#34c759]' : 'border-[#c7c7cc] bg-white text-[#c7c7cc]',
                  )}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                </button>
              </span>
            )}
          </div>
          <p className="mt-1 text-[12.5px] text-ink-2">
            {dayFull(event.date)} · {boldTime ? <span className="font-semibold text-ink">{fmtRange(event.start, event.end)}</span> : fmtRange(event.start, event.end)}
          </p>
        </div>
      )}
      {!wide && !inline && (
        <div className={cx('border-b border-line-2 px-4', inline ? 'pt-3 pb-2.5' : 'pt-4 pb-3')}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                {dayNumber > 0 && <span className="inline-flex size-[20px] items-center justify-center rounded-full bg-yellow text-[11px] font-bold text-ink tabular-nums" aria-label={`Event ${dayNumber} of the day`}>{dayNumber}</span>}
                <Chip tone={meta.tone}>{meta.label}</Chip>
                {/* day view: Edit sits up here in the top right corner, level with the status. Staff are added from the Team row. */}
                {inline && <Button size="sm" className="ml-auto shrink-0" onClick={() => setEditing(true)}>Edit</Button>}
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
          <div className={cx('mt-3 flex-wrap gap-2', inline ? 'hidden' : 'flex')}>
            <Button onClick={() => onAssign('staff')}>Assign staff</Button>
            <Button onClick={() => setEditing(true)}>Edit</Button>
            <Link to={`/events/${event.id}`} className="hidden h-[30px] items-center md:inline-flex gap-1.5 rounded-md border border-[#dcdcd9] px-2.5 text-[12.5px] font-medium text-ink-2 hover:border-[#b8b8b4]">
              Full page <ExternalIcon width={13} height={13} />
            </Link>
          </div>
        </div>
      )}

      {/* On the phone each section is its own rounded card on a soft grey page, like the roster cards. */}
      <div className={cx(!inline && 'flex-1 overflow-auto max-md:bg-surface-2 max-md:pb-4')}>
        {/* where */}
        <div className={cx('border-y border-[#111111] bg-[#111111] px-4 py-3 text-white', !inline && 'max-md:mx-3 max-md:mt-3 max-md:rounded-2xl max-md:border')}>
          <button type="button" onClick={copyAddress} title="Tap to copy the address" className="flex w-full items-start gap-2.5 text-left active:opacity-80">
            <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-white/15 text-white"><PinIcon width={15} height={15} /></span>
            <span className="min-w-0 flex-1 text-[12.5px]">
              <span className="block font-medium">{event.venue}</span>
              <span className="block text-white/75">{event.address}</span>
            </span>
            <span className={cx('mt-0.5 inline-flex h-6 w-[60px] shrink-0 items-center justify-center rounded-md text-[12px] leading-none font-semibold transition-colors', copied ? 'bg-[#34c759] text-white' : 'bg-white/15 text-white/80')}>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        {/* run sheet */}
        <div className={cx('px-4 pt-2', inline ? 'pb-1' : 'max-md:pb-2', card)}>
          <div>
            <div className={row}>
              <span className={lbl}>Team</span>
              <TeamSlots
                event={event}
                staff={staff}
                onRemove={(id) => unassignStaff(event.id, id)}
                onReorder={(order) => reorderTeam(event.id, order)}
                onSend={(id) => sendRoster(event.id, [id])}
                onFill={() => onAssign('staff')}
              />
            </div>
            {/* Leave: the time box is the same 88px as the Potato / Price boxes; the reminder stays on one line and shrinks to fit */}
            <div className={row}>
              <span className={permanent ? lbl : lbl.replace('text-ink-2', 'text-[#b42318]')}>{permanent ? 'Arrive' : 'Leave'}</span>
              <span className="flex min-w-0 items-center gap-2">
                <DraftInput
                  type="time"
                  value={event.runSheet.leave ?? ''}
                  onCommit={(v) => setRunSheet(event.id, { leave: v || null })}
                  className={cx(inputCls, 'w-[88px] min-w-0 shrink-0 appearance-none px-1.5 text-center text-[12.5px] font-semibold [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-date-and-time-value]:text-center', !permanent && 'text-[#b42318] [&::-webkit-datetime-edit]:text-[#b42318]')}
                />
                {!permanent && <FitText text="5 min late = 1 hr unpaid" min={9} className="flex-1 text-[10.5px] text-muted" />}
              </span>
            </div>
            {/* Trailer and Car on one line. Each side takes only the room it needs; when the two don't fit, the names shrink (FitText) rather than wrap. */}
            <div className={cx('flex items-center gap-4 border-t border-line-2 py-2', !permanent && 'justify-between')}>
              <div className="flex min-w-0 max-w-max flex-[1_1_0] items-center gap-2">
              <span className={cx(lbl, 'shrink-0')}>Trailer</span>
              {fixedTrailer(event, trailers) ? (
                <span className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md border border-[#dcdcd9] bg-surface-2 px-2 py-1 text-xs font-semibold">{trailerLabel(trailers, fixedTrailer(event, trailers))}</span>
                  <span className="text-[11px] text-muted">Permanent site</span>
                </span>
              ) : (
              <span className={cx('flex min-w-0 items-center gap-1.5', trailerSlots(event).length > 1 && 'flex-wrap')}>
                {trailerSlots(event).map((val, i) => {
                  const t = val && !isCustom(val) ? trailers.find((x) => x.id === val) : undefined
                  const name = trailerLabel(trailers, val)
                  const clash = !!t && tClash.has(t.id)
                  return (
                    <span key={i} className="flex max-w-full min-w-0 items-center gap-1">
                      <HoldRemove
                        enabled={!!name}
                        label={`Remove ${name ?? 'trailer'}`}
                        onRemove={() => {
                          const rest = trailerSlots(event).filter((_, k) => k !== i)
                          setRunSheet(event.id, { trailerId: rest[0] ?? null, trailerExtra: rest.slice(1).filter((x): x is string => !!x) })
                        }}
                      >
                      <button
                        type="button"
                        onClick={() => onAssign('trailer', i)}
                        title={t && t.status !== 'ready' ? (t.status === 'gas-due' ? 'gas check due' : 'in service') : isCustom(val) ? 'custom · this event only' : undefined}
                        className={cx(chip, name ? (clash ? 'border-brand bg-brand-tint text-bad-ink' : 'border-[#dcdcd9]') : 'border-dashed border-[#b8b8b4] text-muted')}
                      >
                        {name ? <FitText text={name + (clash ? ' · clash' : '')} /> : '+ pick a trailer'}
                        {t && t.status !== 'ready' && <span className="ml-1 shrink-0 text-warn-ink">⚠</span>}
                      </button>
                      </HoldRemove>
                      {i > 0 && (
                        <button type="button" aria-label={`Remove trailer slot ${i + 1}`} onClick={() => setRunSheet(event.id, setTrailerSlot(event, i, null))} className="inline-flex size-5 items-center justify-center rounded text-[13px] leading-none text-muted hover:bg-bad-tint hover:text-bad-ink">
                          ×
                        </button>
                      )}
                    </span>
                  )
                })}
                <button type="button" onClick={() => onAssign('trailer', trailerSlots(event).length)} aria-label="Add another trailer" title="Add another trailer" className={plus}>+</button>
              </span>
              )}
              </div>
            {/* A permanent site (Dandenong Market) has no car, lights or generator to organise. */}
            {!permanent && (
            <div className="flex min-w-0 max-w-max flex-[1_1_0] items-center gap-2">
              <span className={cx(lbl, 'shrink-0')}>Car</span>
              <span className={cx('flex min-w-0 items-center gap-1.5', (event.extraCars ?? []).length > 0 && 'flex-wrap')}>
                <HoldRemove
                  enabled={!!event.runSheet.carId}
                  label={`Remove ${carName ?? 'car'}`}
                  onRemove={() => {
                    // the next car, if there is one, moves up into first place
                    const rest = event.extraCars ?? []
                    setRunSheet(event.id, { carId: rest[0] ?? null })
                    if (rest.length) setExtraCars(event.id, rest.slice(1))
                  }}
                >
                <button type="button" onClick={() => onAssign('car', 0)} className={cx(chip, carName ? (event.runSheet.carId && cClash.has(event.runSheet.carId) ? 'border-brand bg-brand-tint text-bad-ink' : 'border-[#dcdcd9]') : 'border-dashed border-[#b8b8b4] text-muted')}>
                  {carName ? <FitText text={carName + (event.runSheet.carId && cClash.has(event.runSheet.carId) ? ' · clash' : '')} /> : '+ pick a car'}
                </button>
                </HoldRemove>
                {/* second, third… car */}
                {(event.extraCars ?? []).map((v, i) => (
                  <span key={v + i} className="flex max-w-full min-w-0 items-center gap-0.5">
                    <button type="button" onClick={() => onAssign('car', i + 1)} className={cx(chip, 'border-[#dcdcd9]')}>
                      <FitText text={carLabel(cars, v) ?? 'Car'} />
                    </button>
                    <button type="button" aria-label="Remove this car" onClick={() => setExtraCars(event.id, (event.extraCars ?? []).filter((_, k) => k !== i))} className="inline-flex size-5 items-center justify-center rounded text-[13px] leading-none text-muted hover:bg-bad-tint hover:text-bad-ink">
                      ×
                    </button>
                  </span>
                ))}
                {event.runSheet.carId && (
                  <button type="button" onClick={() => onAssign('car', (event.extraCars ?? []).length + 1)} aria-label="Add another car" title="Add another car" className={plus}>+</button>
                )}
              </span>
            </div>
            )}
            </div>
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
                  className={cx(inputCls, 'h-7 w-[88px] text-[12.5px]')}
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
                    className={cx(inputCls, 'h-7 w-[88px] pl-5 text-[12.5px]')}
                  />
                </span>
              </span>
            </div>
            {/* Lights and Generator side by side, each with its label on top and the box underneath */}
            {!permanent && (
            <div className="flex flex-wrap items-end gap-x-3 gap-y-1 border-t border-line-2 pt-2 pb-1">
              <label className="flex flex-col gap-1">
                <span className={lbl}>Lights</span>
                <DraftInput
                  type="text"
                  value={event.runSheet.lights ?? ''}
                  onCommit={(v) => setRunSheet(event.id, { lights: v === '' ? null : v })}
                  className={cx(inputCls, 'w-[88px] min-w-0')}
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className={lbl}>Generator</span>
                {!genNeeded && event.runSheet.generatorId === null ? (
                  <button
                    type="button"
                    className="inline-flex h-8 w-[88px] items-center rounded-md bg-surface-3 px-2 text-[11.5px] font-medium whitespace-nowrap text-muted hover:text-ink"
                    title="These trailers run without power. Tap to type a generator anyway."
                    onClick={() => setRunSheet(event.id, { generatorId: '' })}
                  >
                    Not needed
                  </button>
                ) : (
                  <DraftInput
                    type="text"
                    value={event.runSheet.generatorId ?? ''}
                    placeholder={genNeeded ? '' : 'Not needed'}
                    onCommit={(v) => setRunSheet(event.id, { generatorId: v === '' ? null : v })}
                    className={cx(inputCls, 'w-[88px] min-w-0', event.runSheet.generatorId && NO_GENERATOR.test(event.runSheet.generatorId) && 'text-muted')}
                  />
                )}
              </label>
              {/* the filled count shares the line, bottom-right */}
              <span className="ml-auto self-end pb-1.5 text-[11px] leading-none font-medium text-muted">{filled} of 7 filled</span>
              {gen && !gen.returned && <span className="basis-full text-[11px] text-bad-ink">Generator not back in warehouse · {gen.where}</span>}
            </div>
            )}
            {permanent && <p className="text-right text-[11px] leading-none"><span className="inline-block py-1 font-medium text-muted">{filled} of 7 filled</span></p>}
          </div>
        </div>

        {/* notes */}
        <div className={cx('border-t border-line-2 px-4', inline ? 'py-2' : 'mt-3 py-3', card)}>
          <p className="pb-1.5 text-[11.5px] font-semibold tracking-[.05em] text-muted uppercase">Priority notes</p>
          <DraftTextarea
            value={event.priorityNotes}
            onCommit={(v) => setEventField(event.id, { priorityNotes: v })}
            placeholder="Anything the team must know for this event…"
            rows={2}
            autoGrow
            className="w-full resize-none overflow-hidden rounded-md border border-[#9cc3ff] bg-[#e3efff] px-2.5 py-2 text-[13px] leading-relaxed outline-none focus:border-ink"
          />
        </div>
        {/* after the event: the end-of-day report and the photos. Nothing shows until there is something. */}
        {(eodReport || anyPhotos) && (
          <div className={cx('border-t border-line-2 px-4 py-3', card)}>
            {/* The end-of-day report (trailer, cash, EFT, notes) from the first name on the roster, once it's in. */}
            {(() => {
              const r = eodReport
              if (!r || r.cash == null || r.eft == null) return null
              const money = (n: number) => '$' + n.toLocaleString(undefined, { maximumFractionDigits: 2 })
              return (
                <div className="mb-2.5 rounded-lg border border-[#b9e6c6] bg-ok-tint px-3 py-2 text-[12.5px] text-ok-ink">
                  <p className="font-semibold">
                    End of day · {r.trailer ? r.trailer + ' · ' : ''}cash {money(r.cash)} · EFT {money(r.eft)} · total {money(r.cash + r.eft)}
                  </p>
                  {r.notes && <p className="mt-1 whitespace-pre-line text-ink-2">“{r.notes}”</p>}
                </div>
              )
            })()}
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
          </div>
        )}

        {inline ? (
          /* day view: rosters go out from the name bubbles in the Team row, so there is no send bar here */
          <div className="flex flex-col items-center gap-1 border-t border-line-2 px-4 pt-2 pb-1">
            <button type="button" onClick={() => setNotesOpen(true)} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#dcdcd9] bg-surface px-4 py-1.5 text-[12.5px] leading-tight font-semibold hover:border-ink">
              Management notes - please read
              <span aria-hidden className="text-muted">›</span>
            </button>
            {event.rosterSentAt && <p className="text-[11px] text-muted">Roster first sent {stamp12(event.rosterSentAt)}</p>}
          </div>
        ) : (
          <div className={cx('border-t border-line-2 px-4 py-3', card)}>
            {(() => {
              const team = event.runSheet.team.length
              const going = unsent.length > 0 ? unsent.length : team
              const allSent = team > 0 && unsent.length === 0
              const base = 'flex w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-3 text-left text-[13.5px] font-semibold transition-colors'
              if (countdown != null)
                return (
                  <div className={cx(base, 'border-[#f5d58a] bg-[#fff4d6] text-[#5a3d00]')}>
                    <span>Sending in {countdown}…<span className="font-normal"> to {going} staff</span></span>
                    <button type="button" onClick={cancelSend} className="shrink-0 rounded-md border border-[#5a3d00]/30 bg-white px-3 py-1.5 text-[12.5px] font-semibold hover:bg-[#fff8e6]">Cancel</button>
                  </div>
                )
              if (justSent || allSent)
                return (
                  <div className={cx(base, 'border-[#9fdcb5] bg-ok-tint text-ok-ink')}>
                    <span>✓ Roster sent{justSent ? '' : ' to everyone'}</span>
                    {!justSent && <button type="button" onClick={() => startSend('all')} className="shrink-0 rounded-md border border-ok-ink/30 bg-white px-3 py-1.5 text-[12.5px] font-semibold hover:bg-[#f1fbf4]">Resend to all</button>}
                  </div>
                )
              return (
                <button type="button" disabled={team === 0} onClick={() => startSend()} className={cx(base, 'border-[#9cc3ff] bg-[#e3efff] text-[#143d7a] hover:bg-[#d4e6ff] disabled:cursor-not-allowed disabled:opacity-50')}>
                  <span>Send roster{team > 0 && <span className="font-normal"> · {going} staff</span>}</span>
                  <span className="text-[11.5px] font-normal">{team === 0 ? 'Assign staff first' : '6 s to cancel after you press'}</span>
                </button>
              )
            })()}
            {event.rosterSentAt && <p className="mt-1.5 text-[11px] text-muted">Roster first sent {stamp12(event.rosterSentAt)}</p>}
          </div>
        )}
        {/* management notes: in the day view they open in a sheet over the page; in the side panel they are written out */}
        {inline ? null : (
          <div className={cx('border-t border-line-2 px-4 py-3', card)}>
          <p className="flex items-center justify-between pb-1.5 text-[11.5px] font-semibold tracking-[.05em] text-muted uppercase">
            <span>Management notes <span className="font-normal tracking-normal normal-case">· from the organiser</span></span>
            <button type="button" onClick={() => setEventField(event.id, { mapAttached: !event.mapAttached })} className="font-normal tracking-normal normal-case hover:text-ink">
              {event.mapAttached ? '🗺 map attached' : '+ attach map'}
            </button>
          </p>
          {editNotes || !event.managementNotes.trim() ? (
            <DraftTextarea
              value={event.managementNotes}
              onCommit={(v) => setEventField(event.id, { managementNotes: v })}
              placeholder="Paste the organiser's email here…"
              rows={5}
              autoGrow
              autoFocus={editNotes}
              className="w-full resize-none overflow-hidden rounded-md border border-[#dcdcd9] px-2.5 py-2 text-[13px] leading-relaxed outline-none focus:border-ink"
            />
          ) : (
            <NotesView text={event.managementNotes} onEdit={() => setEditNotes(true)} fromCalendar={event.source === 'gcal'} />
          )}
          {editNotes && <p className="mt-1 text-right"><button type="button" onClick={() => setEditNotes(false)} className="text-[11.5px] font-medium text-muted hover:text-ink">Done</button></p>}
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
          {editNotes || !event.managementNotes.trim() ? (
            <DraftTextarea
              value={event.managementNotes}
              onCommit={(v) => setEventField(event.id, { managementNotes: v })}
              placeholder="Paste the organiser's email here…"
              rows={5}
              autoGrow
              autoFocus={editNotes}
              className="w-full resize-none overflow-hidden rounded-md border border-[#dcdcd9] px-2.5 py-2 text-[13px] leading-relaxed outline-none focus:border-ink"
            />
          ) : (
            <NotesView text={event.managementNotes} onEdit={() => setEditNotes(true)} fromCalendar={event.source === 'gcal'} />
          )}
          {editNotes && <p className="mt-1 text-right"><button type="button" onClick={() => setEditNotes(false)} className="text-[11.5px] font-medium text-muted hover:text-ink">Done</button></p>}
              </div>
            </div>
          </div>
        )}

        {/* delete: takes the event off the roster only. Google Calendar is never touched, and the sync leaves a deleted event hidden. */}
        <div className={cx('px-4', inline ? (event.rosterSentAt ? '-mt-3 pb-1' : 'pb-1') : 'border-t border-line-2', confirmDelete ? (inline ? 'pt-3' : 'py-3') : inline ? '' : 'py-1.5', card)}>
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
            /* one quiet line: Edit event on the left, Delete event on the right (the side panel keeps Edit in its header) */
            <div className={cx('flex items-center', inline ? 'justify-between' : 'justify-end')}>
              {inline && (
                <button type="button" onClick={() => setEditing(true)} className="rounded px-1.5 py-0.5 text-[10px] font-medium text-ink-2 hover:bg-surface-3 hover:text-ink">
                  Edit event
                </button>
              )}
              <button type="button" onClick={() => setConfirmDelete(true)} className="rounded px-1.5 py-0.5 text-[10px] font-medium text-bad-ink/80 hover:bg-bad-tint hover:text-bad-ink">
                Delete event
              </button>
            </div>
          )}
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
/**
 * Press and hold a trailer or car for half a second and a red × appears beside it; tap the × to take it off.
 * A normal tap still opens the picker. The × hides itself again after a few seconds.
 */
function HoldRemove({ enabled = true, label, onRemove, children }: { enabled?: boolean; label: string; onRemove: () => void; children: ReactNode }) {
  const [armed, setArmed] = useState(false)
  const hold = useRef<{ t: number; fired: boolean } | null>(null)
  const start = () => {
    if (!enabled) return
    hold.current = { fired: false, t: window.setTimeout(() => { if (hold.current) hold.current.fired = true; setArmed(true) }, 500) }
  }
  const end = () => { if (hold.current) window.clearTimeout(hold.current.t) }
  useEffect(() => {
    if (!armed) return
    const t = window.setTimeout(() => setArmed(false), 5000)
    return () => window.clearTimeout(t)
  }, [armed])
  return (
    <span
      className="flex max-w-full min-w-0 items-center gap-1 select-none [-webkit-touch-callout:none]"
      onPointerDown={start}
      onPointerUp={end}
      onPointerCancel={end}
      onPointerLeave={end}
      onContextMenu={(e) => e.preventDefault()}
      onClickCapture={(e) => {
        // the tap that ends a hold must not also open the picker; a tap on the × itself always goes through
        if (hold.current?.fired && !(e.target as HTMLElement).closest('[data-hold-x]')) { e.preventDefault(); e.stopPropagation() }
        hold.current = null
      }}
    >
      {children}
      {armed && (
        <button
          type="button"
          data-hold-x
          aria-label={label}
          onClick={(e) => { e.stopPropagation(); setArmed(false); onRemove() }}
          className="inline-flex size-6 items-center justify-center rounded-full bg-[#d40000] text-[14px] leading-none font-bold text-white"
        >
          ×
        </button>
      )}
    </span>
  )
}

const COARSE = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches

// chips: no text selection or long-press sheet on a phone, and a finger on a chip drags the chip rather than scrolling the
// page (names wrap onto a second line on a phone, so a drag is often vertical)
const CHIP_CSS: React.CSSProperties = { touchAction: COARSE ? 'none' : undefined, WebkitUserSelect: 'none', userSelect: 'none', WebkitTouchCallout: 'none' } as React.CSSProperties

/**
 * Team slots: numbered, drag a name to any slot, × to remove.
 * Each chip is coloured by that person's reply: plain = not sent yet, yellow = sent and awaiting their reply (the same
 * yellow as the event's "Awaiting reply" badge), green = confirmed, red = declined.
 * Tap a name and a small bubble opens under it with Send. Send starts a six-second countdown in the bubble, with
 * Cancel; when it reaches zero that one person is texted their roster.
 * On a touch screen (iPhone, Android, iPad) moving the finger drags the chip to another slot (the browser's own drag
 * and drop is off there: iOS turns it into a long press). The mouse keeps native drag and drop.
 */
function TeamSlots({ event, staff, onRemove, onReorder, onSend, onFill }: { event: Event; staff: Staff[]; onRemove: (id: string) => void; onReorder: (order: string[]) => void; onSend: (id: string) => void; onFill: () => void }) {
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<number | null>(null)
  // touch drag: where the finger started and how far it has moved, so the chip can follow it
  const [drag, setDrag] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null)
  const team = event.runSheet.team
  // No empty circles: the row is just the people on the event, then one + button. Add as many as you like.

  // the bubble: which chip it's under, and the countdown once Send has been pressed (null = not counting)
  const [bubble, setBubble] = useState<{ id: string; left: number | null; sent?: boolean } | null>(null)
  const tick = useRef<number | null>(null)
  const stopTick = () => { if (tick.current != null) window.clearInterval(tick.current); tick.current = null }
  const closeBubble = () => { stopTick(); setBubble(null) }
  const startCountdown = (id: string) => {
    stopTick()
    let left = 6
    setBubble({ id, left })
    tick.current = window.setInterval(() => {
      left -= 1
      if (left > 0) { setBubble({ id, left }); return }
      stopTick()
      onSend(id)
      setBubble({ id, left: null, sent: true })
      window.setTimeout(() => setBubble((bb) => (bb?.id === id && bb.sent ? null : bb)), 1800)
    }, 1000)
  }
  useEffect(() => { closeBubble(); setDragging(null); setOver(null); setDrag(null) }, [event.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => stopTick, [])
  // a tap anywhere else closes an open bubble (not while it's counting down: that needs an explicit Cancel)
  useEffect(() => {
    if (!bubble || bubble.left != null) return
    const away = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest?.('[data-bubble], [data-chip]')) setBubble(null) }
    document.addEventListener('pointerdown', away, true)
    return () => document.removeEventListener('pointerdown', away, true)
  }, [bubble])

  const moveTo = (id: string, index: number) => {
    const from = team.indexOf(id)
    if (from < 0) return
    const next = team.filter((x) => x !== id)
    next.splice(Math.min(index, next.length), 0, id)
    if (next.join() !== team.join()) onReorder(next)
  }
  const slotAt = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y)?.closest('[data-slot]') as HTMLElement | null
    return el ? Number(el.dataset.slot) : null
  }

  // same small round + as the trailer and car rows
  const addBtn = (
    <button type="button" data-slot={team.length} onClick={onFill} aria-label="Add someone to the team" title="Add someone" className="inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-[#dcdcd9] bg-surface text-[14px] leading-none text-muted hover:border-ink hover:text-ink">
      +
    </button>
  )
  const slots = team.map((id, i) => {
        const s = staff.find((x) => x.id === id)
        const cs = event.crewStatus[id]
        if (!s) return null
        const isOver = over === i && dragging !== null && dragging !== id
        const bb = bubble?.id === id ? bubble : null
        const slot = (
          <span
            key={id}
            data-slot={i}
            onDragOver={(e) => { e.preventDefault(); setOver(i) }}
            onDragLeave={() => setOver((o) => (o === i ? null : o))}
            onDrop={(e) => { e.preventDefault(); const d = e.dataTransfer.getData('text/staff') || dragging; if (d) moveTo(d, i); setDragging(null); setOver(null) }}
            className={cx('relative flex min-w-0 max-w-max flex-[1_1_0] items-center rounded-md transition-shadow', isOver && 'ring-2 ring-ink ring-offset-1', dragging === id && drag && 'z-20 pointer-events-none')}
          >
            <TeamChip
              id={id}
              index={i}
              name={s.name}
              photo={s.photoUrl}
              status={cs}
              open={!!bb}
              counting={bb?.left != null}
              dimmed={dragging === id && !drag}
              lifted={dragging === id && drag ? { dx: drag.dx, dy: drag.dy } : null}
              onTap={() => { if (bubble?.left != null) return; setBubble(bb ? null : { id, left: null }) }}
              onRemove={() => onRemove(id)}
              onDragStart={(x, y) => { setBubble(null); setDragging(id); setDrag({ x, y, dx: 0, dy: 0 }) }}
              onDragMove={(x, y) => { setDrag((d) => (d ? { ...d, dx: x - d.x, dy: y - d.y } : d)); setOver(slotAt(x, y)) }}
              onDragEnd={(x, y) => { const at = slotAt(x, y); if (at != null) moveTo(id, at); setDragging(null); setOver(null); setDrag(null) }}
              onNativeDragStart={(e) => { setBubble(null); e.dataTransfer.setData('text/staff', id); e.dataTransfer.effectAllowed = 'move'; setDragging(id) }}
              onNativeDragEnd={() => { setDragging(null); setOver(null) }}
              onKey={(e) => {
                if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); moveTo(id, i - 1) }
                if (e.key === 'ArrowRight' && i < team.length - 1) { e.preventDefault(); moveTo(id, i + 1) }
                if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); onRemove(id) }
                if (e.key === 'Escape' && bb) { e.preventDefault(); closeBubble() }
              }}
            />
            {bb && (
              <span
                data-bubble
                role="dialog"
                aria-label={`Send ${s.name} their roster`}
                className={cx(
                  'absolute bottom-full left-1/2 z-30 mb-2 flex -translate-x-1/2 items-center gap-2 rounded-xl px-2.5 py-2 text-[12.5px] font-semibold whitespace-nowrap shadow-[0_6px_20px_rgba(0,0,0,.18)]',
                  'before:absolute before:-bottom-[6px] before:left-1/2 before:size-3 before:-translate-x-1/2 before:rotate-45 before:rounded-[2px] before:content-[""]',
                  bb.sent || bb.left != null ? 'bg-ok text-white before:bg-ok' : 'bg-ink text-white before:bg-ink',
                )}
              >
                {bb.sent ? (
                  <span className="px-1">✓ Sent to {s.name.split(' ')[0]}</span>
                ) : bb.left != null ? (
                  <>
                    <button type="button" onClick={closeBubble} className="rounded-lg bg-white/95 px-2.5 py-1 text-[12px] font-bold text-ok-ink hover:bg-white">Cancel</button>
                    <span className="pr-1 tabular-nums">Sending in {bb.left}…</span>
                  </>
                ) : (
                  <>
                    <button type="button" onClick={() => startCountdown(id)} className="rounded-lg bg-brand px-3 py-1 text-[12.5px] font-bold text-white hover:bg-brand-dark">Send</button>
                    <span className="pr-1 font-medium text-white/80">Roster to {s.name.split(' ')[0]}</span>
                  </>
                )}
              </span>
            )}
          </span>
        )
        return slot
      }).filter(Boolean)
  // two names per line, always (they shrink to fit); the + sits after the last name, on whichever line that is
  const lines: ReactNode[][] = []
  slots.forEach((el, i) => { if (i % 2 === 0) lines.push([el]); else lines[lines.length - 1].push(el) })
  return (
    <span className="flex w-full min-w-0 flex-col items-start gap-2.5 pt-1">
      {lines.map((line, k) => (
        <span key={k} className="flex w-full min-w-0 items-center gap-1.5">
          {line}
          {k === lines.length - 1 && addBtn}
        </span>
      ))}
      {lines.length === 0 && addBtn}
    </span>
  )
}

/** One name on the team row. Tap opens its bubble; a finger that moves drags it; the mouse drags natively. */
function TeamChip({ id, index, name, photo, status, open, counting, dimmed, lifted, onTap, onRemove, onDragStart, onDragMove, onDragEnd, onNativeDragStart, onNativeDragEnd, onKey }: {
  id: string; index: number; name: string; photo?: string | null; status: CrewStatus; open: boolean; counting: boolean; dimmed: boolean
  /** while a finger drags the chip: how far it has moved from where the hold started */
  lifted: { dx: number; dy: number } | null
  onTap: () => void; onRemove: () => void
  onDragStart: (x: number, y: number) => void; onDragMove: (x: number, y: number) => void; onDragEnd: (x: number, y: number) => void
  onNativeDragStart: (e: React.DragEvent) => void; onNativeDragEnd: () => void
  onKey: (e: React.KeyboardEvent) => void
}) {
  // touch drag: hold the chip for a moment (or slide it 14 px) and it lifts and follows the finger; let go over
  // another name or the + to drop it there. A short tap that doesn't move is a tap (click).
  const touch = useRef<{ x: number; y: number; drag: boolean; timer: number | null; moved: boolean } | null>(null)
  const start = (x: number, y: number) => { const t = touch.current; if (!t || t.drag) return; t.drag = true; t.moved = true; onDragStart(x, y); onDragMove(x, y) }
  const clearHold = () => { const t = touch.current; if (t?.timer != null) { window.clearTimeout(t.timer); t.timer = null } }
  const touchHandlers = COARSE
    ? {
        onTouchStart: (e: React.TouchEvent) => {
          if (e.touches.length !== 1 || (e.target as HTMLElement).closest('button')) return
          const p = e.touches[0]
          touch.current = { x: p.clientX, y: p.clientY, drag: false, moved: false, timer: window.setTimeout(() => start(p.clientX, p.clientY), 260) }
        },
        onTouchMove: (e: React.TouchEvent) => {
          const t = touch.current; const p = e.touches[0]
          if (!t || !p) return
          if (!t.drag) { if (Math.hypot(p.clientX - t.x, p.clientY - t.y) <= 14) return; clearHold(); start(p.clientX, p.clientY) }
          onDragMove(p.clientX, p.clientY)
        },
        onTouchEnd: (e: React.TouchEvent) => { clearHold(); const t = touch.current; touch.current = null; if (t?.drag) { const p = e.changedTouches[0]; onDragEnd(p?.clientX ?? 0, p?.clientY ?? 0) } },
        onTouchCancel: () => { clearHold(); if (touch.current?.drag) onDragEnd(-1, -1); touch.current = null },
        onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
      }
    : {}
  // after a hold-and-drag, iOS can still fire a click: swallow it so the bubble doesn't pop open
  const justDragged = useRef(false)
  useEffect(() => { if (lifted) justDragged.current = true }, [lifted])
  return (
    <span
      data-chip={id}
      draggable={!COARSE}
      onDragStart={(e) => onNativeDragStart(e)}
      onDragEnd={onNativeDragEnd}
      {...touchHandlers}
      onClick={(e) => { if (justDragged.current) { justDragged.current = false; return } if (!(e.target as HTMLElement).closest('button')) onTap() }}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTap() } else onKey(e) }}
      tabIndex={0}
      role="button"
      aria-expanded={open}
      title={`${name} · ${crewMeta[status].label.toLowerCase()} · tap to send their roster · drag to move`}
      style={lifted ? { ...CHIP_CSS, transform: `translate(${lifted.dx}px, ${lifted.dy}px) scale(1.06)`, transition: 'none' } : CHIP_CSS}
      className={cx(
        'relative flex min-w-0 flex-1 cursor-pointer items-center gap-1 rounded-md border py-[3px] pr-1 pl-[3px] text-[13px] font-medium transition-[transform,background-color,box-shadow] select-none [-webkit-touch-callout:none] [-webkit-user-drag:none] [-webkit-user-select:none]',
        lifted && 'z-20 shadow-[0_8px_20px_rgba(0,0,0,.18)] bg-surface',
        status === 'confirmed' ? 'border-[#9fd9b3] bg-ok-tint text-ok-ink' : status === 'sent' ? 'border-[#f0d27a] bg-warn-tint text-warn-ink' : status === 'declined' ? 'border-[#f0b3b3] bg-bad-tint text-bad-ink' : 'border-[#dcdcd9] bg-surface',
        dimmed && 'opacity-40',
        open && !counting && 'ring-2 ring-ink/40',
        counting && 'border-[#9fd9b3] bg-ok-tint text-ok-ink ring-2 ring-ok/40 animate-pulse',
      )}
    >
      {/* the order number sits on the box's top edge, centred, so it costs no width: two names always fit on one line */}
      <span className="absolute -top-[7px] left-1/2 inline-flex h-[13px] min-w-[15px] -translate-x-1/2 items-center justify-center rounded-full border border-[#dcdcd9] bg-surface px-1 text-[8.5px] leading-none font-semibold text-ink-2 tabular-nums">{index + 1}</span>
      <span className="shrink-0"><Avatar name={name} src={photo} size={26} tone={photo || status === 'confirmed' ? undefined : status === 'declined' ? 'declined' : 'unconfirmed'} /></span>
      <FitText text={name.split(' ')[0]} />
      <button
        type="button"
        aria-label={`Remove ${name} from this event`}
        onClick={(e) => { e.stopPropagation(); onRemove() }}
        className="inline-flex size-4 shrink-0 items-center justify-center rounded text-[13px] leading-none text-muted hover:bg-bad-tint hover:text-bad-ink"
      >
        ×
      </button>
    </span>
  )
}

/* ---------- management notes, formatted ---------- */
const FIELD_LINE = /^\s*([A-Za-z][A-Za-z0-9 /&'().-]{1,40}?)\s*[:：]\s*(.*)$/
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g
const PHONE = /(?:\+?61|0)[ .-]?(?:4\d{2}|[2378]\d?)[ .-]?\d{3,4}[ .-]?\d{3,4}\b/g
/** Email, phone numbers and web links become tappable. */
function linkify(text: string): ReactNode[] {
  const out: ReactNode[] = []
  const re = new RegExp(`${EMAIL.source}|${PHONE.source}|https?://\\S+`, 'g')
  let last = 0, m: RegExpExecArray | null, k = 0
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const v = m[0]
    const href = /@/.test(v) ? `mailto:${v}` : /^https?:/.test(v) ? v : `tel:${v.replace(/[^\d+]/g, '')}`
    out.push(<a key={k++} href={href} className="underline decoration-[#c9c9c4] underline-offset-2 hover:text-brand" target={/^https?:/.test(v) ? '_blank' : undefined} rel="noreferrer">{v}</a>)
    last = m.index + v.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}
function NotesView({ text, onEdit, fromCalendar }: { text: string; onEdit: () => void; fromCalendar: boolean }) {
  const lines = text.replace(/\r/g, '').split('\n')
  return (
    <div className="rounded-md border border-[#dcdcd9] px-2.5 py-2 text-[13px] leading-relaxed">
      {lines.map((ln, i) => {
        const m = ln.match(FIELD_LINE)
        if (m) return <p key={i} className="min-h-[1.2em] break-words"><b className="font-semibold text-ink">{m[1]}:</b> {linkify(m[2])}</p>
        return <p key={i} className="min-h-[1.2em] break-words whitespace-pre-wrap">{linkify(ln)}</p>
      })}
      <p className="mt-2 flex items-center justify-between text-[11px] text-muted">
        <span>{fromCalendar ? 'From the Google Calendar description · edits there show up within 5 min' : 'Typed in HQ'}</span>
        {!fromCalendar && <button type="button" onClick={onEdit} className="font-medium hover:text-ink">Edit</button>}
      </p>
    </div>
  )
}

/** The full name, always: when the box is too narrow the text shrinks (down to 8.5px) instead of being cut off. */
function FitText({ text, className, min = 8.5 }: { text: string; className?: string; min?: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    let raf = 0
    const fit = () => {
      el.style.fontSize = ''
      let size = parseFloat(getComputedStyle(el).fontSize) || 12
      // a hair of slack so sub-pixel rounding never leaves the last letter clipped
      while (el.scrollWidth > el.clientWidth + 0.5 && size > min) {
        size -= 0.5
        el.style.fontSize = `${size}px`
      }
    }
    fit()
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit) })
    ro.observe(el)
    if (el.parentElement) ro.observe(el.parentElement)
    return () => { ro.disconnect(); cancelAnimationFrame(raf) }
  }, [text, min])
  return <span ref={ref} className={cx('block min-w-0 truncate leading-[1.35]', className)}>{text}</span>
}
