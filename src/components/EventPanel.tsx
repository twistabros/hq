import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Staff } from '../data/types'
import { Link } from 'react-router-dom'
import { EventForm } from './EventForm'
import { DraftInput, DraftTextarea } from './DraftInput'
import type { CrewStatus, Event } from '../data/types'
import { byDayOrder, carClashes, isPermanentSite, carLabel, eventStatus, findGenerator, fixedTrailer, isCustom, setTrailerSlot, trailerClashes, trailerLabel, trailerSlots, useStore } from '../store/useStore'
import { TODAY, dayFull, dayShort, fmtRange, t12 } from '../lib/date'
import { Avatar, Button, Chip, Kbd, cx, inputCls, type Tone } from './ui'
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
  const setExtraCars = useStore((s) => s.setExtraCars)
  // The event's number for its day (1, 2, 3… in roster order), the same number its card shows on the roster.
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

  const [editing, setEditing] = useState(false)
  // Send roster waits 6 s so an accidental click can be cancelled before anything goes to staff.
  const [countdown, setCountdown] = useState<number | null>(null)
  const [target, setTarget] = useState<string | null>(null) // one person's id when a held chip started the countdown
  const [justSent, setJustSent] = useState(false) // green 'sent' state for 6 s after a send
  const timerRef = useRef<number | null>(null)
  const cancelSend = () => {
    if (timerRef.current != null) window.clearInterval(timerRef.current)
    timerRef.current = null
    setCountdown(null)
    setTarget(null)
  }
  /** Six-second countdown, then the roster goes out: to one person (a held team chip) or to the team (the button). */
  const startSend = (to?: string | 'all') => {
    if (countdown != null) return
    let left = 6
    setCountdown(left)
    setTarget(to ?? null)
    timerRef.current = window.setInterval(() => {
      left -= 1
      if (left <= 0) {
        cancelSend()
        // One person; otherwise unsent people first, and if everyone has already had it, resend to the whole team.
        sendRoster(event.id, to === 'all' ? event.runSheet.team : to ? [to] : unsent.length > 0 ? undefined : event.runSheet.team)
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

  const eodReport = (() => {
    const first = event.runSheet.team.find((id) => event.crewStatus[id] !== 'declined')
    const r = first ? event.reports[first] : undefined
    return r?.eodAt && r.cash != null && r.eft != null ? r : null
  })()
  const anyPhotos = event.runSheet.team.some((id) => [...(event.photoUrls?.[id] ?? []), ...(event.packupUrls?.[id] ?? [])].some((u) => u.startsWith('http')))
  /** "Sat 5th 2:49 pm" */
  const stamp12 = (dt: string) => `${dayShort(dt.slice(0, 10))} ${t12(dt.slice(11, 16))}`

  const row = 'grid grid-cols-[88px_minmax(0,1fr)] items-center gap-2 border-t border-line-2 py-2 first:border-t-0'
  const lbl = 'text-[11.5px] font-semibold tracking-[.03em] text-ink-2 uppercase'

  return (
    <aside className={cx('flex w-full flex-col bg-surface', !inline && 'h-full', !wide && !inline && 'md:w-[420px] md:border-l md:border-line')}>
      {editing && <EventForm event={event} onClose={() => setEditing(false)} />}
      {inline && (
        /* day view header: number, name, status and Edit on one line, the date and time underneath */
        <div className="border-b border-line-2 px-4 pt-3 pb-2.5">
          <div className="flex items-start gap-2">
            {dayNumber > 0 && <span className="mt-[1px] inline-flex size-[20px] shrink-0 items-center justify-center rounded-full bg-ink text-[11px] font-semibold text-white tabular-nums" aria-label={`Event ${dayNumber} of the day`}>{dayNumber}</span>}
            <h2 className="min-w-0 flex-1 text-[16px] leading-snug font-semibold tracking-tight">{event.title}</h2>
            <span className="shrink-0"><Chip tone={meta.tone}>{meta.label}</Chip></span>
            {/* Edit is a pill the same height and shape as the status next to it */}
            <button type="button" onClick={() => setEditing(true)} className="inline-flex h-[22px] shrink-0 items-center rounded-full border border-[#cfcfcb] bg-surface px-2.5 text-[11.5px] font-medium whitespace-nowrap hover:border-ink">Edit</button>
          </div>
          <p className="mt-1 text-[12.5px] text-ink-2">
            {dayFull(event.date)} · {fmtRange(event.start, event.end)}
          </p>
        </div>
      )}
      {!wide && !inline && (
        <div className={cx('border-b border-line-2 px-4', inline ? 'pt-3 pb-2.5' : 'pt-4 pb-3')}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                {dayNumber > 0 && <span className="inline-flex size-[20px] items-center justify-center rounded-full bg-ink text-[11px] font-semibold text-white tabular-nums" aria-label={`Event ${dayNumber} of the day`}>{dayNumber}</span>}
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
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-white/15 text-white"><PinIcon width={15} height={15} /></span>
            <div className="min-w-0 text-[12.5px]">
              <p className="font-medium">{event.venue}</p>
              <p className="text-white/75">{event.address}</p>
            </div>
          </div>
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
                onHold={(id) => startSend(id)}
                pending={countdown != null ? target : null}
                onFill={() => onAssign('staff')}
              />
            </div>
            <div className={row}>
              <span className={lbl}>{permanent ? 'Arrive' : 'Leave'}</span>
              <span className="flex items-center gap-2">
                <DraftInput
                  type="time"
                  value={event.runSheet.leave ?? ''}
                  onCommit={(v) => setRunSheet(event.id, { leave: v || null })}
                  className={cx(inputCls, 'h-7 w-[88px] min-w-0 shrink-0 appearance-none px-2 text-[12.5px] font-semibold')}
                />
                {!permanent && (
                  <span className="min-w-0 text-[10.5px] leading-tight text-muted">
                    Exit warehouse · 5 min late = 1 h unpaid
                  </span>
                )}
              </span>
            </div>
            {/* Trailer and Car share one line, with a clear gap between them */}
            {/* Each side keeps to its own column, so a second trailer or car wraps underneath its own side and never runs into the other. */}
            <div className={cx('grid items-start gap-x-3 border-t border-line-2 py-2', permanent ? 'grid-cols-1' : 'grid-cols-[minmax(0,3fr)_minmax(0,2fr)]')}>
              <div className="flex min-w-0 items-start gap-2">
              <span className={cx(lbl, 'mt-1.5 w-[88px] shrink-0')}>Trailer</span>
              {fixedTrailer(event, trailers) ? (
                <span className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md border border-[#dcdcd9] bg-surface-2 px-2 py-1 text-xs font-semibold">{trailerLabel(trailers, fixedTrailer(event, trailers))}</span>
                  <span className="text-[11px] text-muted">Permanent site</span>
                </span>
              ) : (
              <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
                {trailerSlots(event).map((val, i) => {
                  const t = val && !isCustom(val) ? trailers.find((x) => x.id === val) : undefined
                  const name = trailerLabel(trailers, val)
                  const clash = !!t && tClash.has(t.id)
                  return (
                    <span key={i} className="inline-flex max-w-full min-w-0 items-center gap-1">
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
                        className={cx('max-w-full truncate rounded-md border px-2 py-1 text-xs font-medium', name ? (clash ? 'border-brand bg-brand-tint text-bad-ink' : 'border-[#dcdcd9]') : 'border-dashed border-[#b8b8b4] text-muted')}
                      >
                        {name ?? '+ pick a trailer'}
                        {clash && ' · clash'}
                        {t && t.status !== 'ready' && <span className="ml-1 text-warn-ink">⚠</span>}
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
                <button type="button" onClick={() => onAssign('trailer', trailerSlots(event).length)} className="text-[11px] text-muted hover:text-ink">
                  + add
                </button>
              </span>
              )}
              </div>
            {/* A permanent site (Dandenong Market) has no car, lights or generator to organise. */}
            {!permanent && (
            <div className="flex min-w-0 items-start gap-2">
              <span className={cx(lbl, 'mt-1.5 shrink-0')}>Car</span>
              <span className="flex min-w-0 flex-wrap items-center gap-1.5">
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
                <button type="button" onClick={() => onAssign('car', 0)} className={cx('max-w-full truncate rounded-md border px-2 py-1 text-xs font-medium', carName ? (event.runSheet.carId && cClash.has(event.runSheet.carId) ? 'border-brand bg-brand-tint text-bad-ink' : 'border-[#dcdcd9]') : 'border-dashed border-[#b8b8b4] text-muted')}>
                  {carName ?? '+ pick a car'}
                  {event.runSheet.carId && cClash.has(event.runSheet.carId) && ' · clash'}
                </button>
                </HoldRemove>
                {/* second, third… car */}
                {(event.extraCars ?? []).map((v, i) => (
                  <span key={v + i} className="inline-flex max-w-full min-w-0 items-center gap-0.5">
                    <button type="button" onClick={() => onAssign('car', i + 1)} className="max-w-full truncate rounded-md border border-[#dcdcd9] px-2 py-1 text-xs font-medium">
                      {carLabel(cars, v) ?? 'Car'}
                    </button>
                    <button type="button" aria-label="Remove this car" onClick={() => setExtraCars(event.id, (event.extraCars ?? []).filter((_, k) => k !== i))} className="inline-flex size-5 items-center justify-center rounded text-[13px] leading-none text-muted hover:bg-bad-tint hover:text-bad-ink">
                      ×
                    </button>
                  </span>
                ))}
                {event.runSheet.carId && (
                  <button type="button" onClick={() => onAssign('car', (event.extraCars ?? []).length + 1)} className="text-[11px] text-muted hover:text-ink">
                    + add
                  </button>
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
            {/* Lights and Generator share one line to save space */}
            {!permanent && (
            <div className="grid grid-cols-2 gap-3 border-t border-line-2 pt-2 pb-1">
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
            <p className="text-right text-[11px] leading-none"><span className="inline-block rounded-md bg-[#e3efff] px-1.5 py-1 font-medium text-[#143d7a]">{filled} of 7 filled</span></p>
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

        {/* send roster. In the day view it is half width and shares its row with the management notes button. */}
        <div className={cx('border-t border-line-2 px-4', inline ? 'grid grid-cols-2 items-stretch gap-2 py-2' : 'py-3', card)}>
          {(() => {
            const team = event.runSheet.team.length
            const going = unsent.length > 0 ? unsent.length : team
            const allSent = team > 0 && unsent.length === 0
            const base = inline
              ? 'flex w-full min-w-0 items-center justify-between gap-1.5 rounded-lg border px-2.5 py-2 text-left text-[12.5px] leading-tight font-semibold transition-colors'
              : 'flex w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-3 text-left text-[13.5px] font-semibold transition-colors'
            if (countdown != null) {
              const who = target === 'all' ? 'everyone' : target ? staff.find((x) => x.id === target)?.name.split(' ')[0] : null
              return (
                <div className={cx(base, 'border-[#f5d58a] bg-[#fff4d6] text-[#5a3d00]')}>
                  <span>
                    {who ? `Sending to ${who} in ${countdown}…` : <>Sending in {countdown}…{!inline && <span className="font-normal"> to {going} staff</span>}</>}
                  </span>
                  <button type="button" onClick={cancelSend} className={cx('shrink-0 rounded-md border border-[#5a3d00]/30 bg-white font-semibold hover:bg-[#fff8e6]', inline ? 'px-2 py-1 text-[11.5px]' : 'px-3 py-1.5 text-[12.5px]')}>Cancel</button>
                </div>
              )
            }
            if (justSent || allSent)
              return (
                <HoldButton
                  onHold={() => startSend('all')}
                  disabled={justSent}
                  title="Hold for 2 seconds to send the roster to everyone again"
                  className={cx(base, 'border-[#9fdcb5] bg-ok-tint text-ok-ink')}
                >
                  <span>✓ Roster sent{inline || justSent ? '' : ' to everyone'}</span>
                  {!justSent && <span className={cx('shrink-0 font-normal', inline ? 'text-[10.5px]' : 'text-[11.5px]')}>hold to resend to all</span>}
                </HoldButton>
              )
            return (
              <button type="button" disabled={team === 0} onClick={() => startSend()} className={cx(base, 'border-[#9cc3ff] bg-[#e3efff] text-[#143d7a] hover:bg-[#d4e6ff] disabled:cursor-not-allowed disabled:opacity-50')}>
                <span>Send roster{team > 0 && <span className="font-normal"> · {going} staff</span>}</span>
                {!inline && <span className="text-[11.5px] font-normal">{team === 0 ? 'Assign staff first' : '6 s to cancel after you press'}</span>}
              </button>
            )
          })()}
          {inline && (
            <button type="button" onClick={() => setNotesOpen(true)} className="flex w-full min-w-0 items-center justify-between gap-1.5 rounded-lg border border-[#dcdcd9] bg-surface px-2.5 py-2 text-left text-[12.5px] leading-tight font-semibold hover:border-ink">
              <span>Management notes - please read</span>
              <span aria-hidden className="shrink-0 text-muted">›</span>
            </button>
          )}
          {event.rosterSentAt && <p className={cx('text-[11px] text-muted', inline ? 'col-span-2 -mt-1' : 'mt-1.5')}>Roster first sent {stamp12(event.rosterSentAt)}</p>}
        </div>
        {/* management notes: in the day view they open in a sheet over the page; in the side panel they are written out */}
        {inline ? null : (
          <div className={cx('border-t border-line-2 px-4 py-3', card)}>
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
        <div className={cx('px-4', inline ? '-mt-1.5 pb-1.5' : 'border-t border-line-2', confirmDelete ? (inline ? 'pt-1' : 'py-3') : inline ? '' : 'py-1.5', card)}>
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
            /* just a small Delete button, tucked to the right */
            <div className="flex justify-end">
              <button type="button" onClick={() => setConfirmDelete(true)} className="rounded-md border border-[#e4e4e1] px-2 py-0.5 text-[11px] font-medium text-bad-ink hover:border-bad hover:bg-bad-tint">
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
      className="inline-flex max-w-full min-w-0 items-center gap-1 select-none [-webkit-touch-callout:none]"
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

/** A bar you press and hold for two seconds. Lifting early, or moving more than 8 px, cancels. Mouse and touch. */
function HoldButton({ onHold, disabled, title, className, children }: { onHold: () => void; disabled?: boolean; title?: string; className?: string; children: ReactNode }) {
  const press = useRef<{ t: number; x: number; y: number } | null>(null)
  const [holding, setHolding] = useState(false)
  const end = () => { if (press.current) window.clearTimeout(press.current.t); press.current = null; setHolding(false) }
  useEffect(() => end, [])
  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      style={{ touchAction: 'none' }}
      onPointerDown={(e) => {
        if (disabled || (e.pointerType === 'mouse' && e.button !== 0)) return
        end()
        press.current = { x: e.clientX, y: e.clientY, t: window.setTimeout(() => { press.current = null; setHolding(false); onHold() }, 2000) }
        setHolding(true)
        try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* best effort */ }
      }}
      onTouchStart={(e) => {
        if (disabled || press.current) return
        const t = e.touches[0]
        if (!t) return
        press.current = { x: t.clientX, y: t.clientY, t: window.setTimeout(() => { press.current = null; setHolding(false); onHold() }, 2000) }
        setHolding(true)
      }}
      onTouchEnd={end}
      onPointerMove={(e) => { if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 8) end() }}
      onPointerUp={end}
      onPointerCancel={end}
      onContextMenu={(e) => e.preventDefault()}
      className={cx(className, 'select-none [-webkit-touch-callout:none] [-webkit-user-drag:none] [-webkit-user-select:none] transition-[transform,box-shadow]', holding && 'scale-[.98] ring-2 ring-ok/40', disabled && 'cursor-default')}
    >
      {children}
    </button>
  )
}

/**
 * Team slots: numbered, drag a name to any slot, × to remove.
 * Each chip is coloured by that person's reply: plain = not sent yet, yellow = sent and awaiting their reply (the same
 * yellow as the event's "Awaiting reply" badge), green = confirmed, red = declined.
 * Press and hold a chip for two seconds to text that one person their roster: the Send roster bar at the bottom of the
 * panel counts down six seconds, with Cancel, exactly like sending to the whole team.
 * On a touch screen (phone, iPad) the chip is moved with our own pointer handling rather than the browser's drag and
 * drop: iOS starts a native drag after half a second, which would swallow the two-second hold.
 */
const COARSE = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches
function TeamSlots({ event, staff, onRemove, onReorder, onHold, pending, onFill }: { event: Event; staff: Staff[]; onRemove: (id: string) => void; onReorder: (order: string[]) => void; onHold: (id: string) => void; pending: string | null; onFill: () => void }) {
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const team = event.runSheet.team
  // No empty circles: the row is just the people on the event, then one + button. Add as many as you like.

  const moveTo = (id: string, index: number) => {
    const from = team.indexOf(id)
    if (from < 0) return
    const next = team.filter((x) => x !== id)
    next.splice(Math.min(index, next.length), 0, id)
    if (next.join() !== team.join()) onReorder(next)
  }

  // Press: a 2 s timer for hold-to-send, cancelled by lifting the finger or moving more than 8 px.
  // On touch, moving instead becomes a drag: the chip follows the finger and lands on the slot it's over.
  const press = useRef<{ id: string; t: number; x: number; y: number; drag: boolean } | null>(null)
  const [holding, setHolding] = useState<string | null>(null)
  const rowRef = useRef<HTMLSpanElement>(null)
  const slotAt = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y)?.closest('[data-slot]') as HTMLElement | null
    return el ? Number(el.dataset.slot) : null
  }
  const endPress = () => { if (press.current) window.clearTimeout(press.current.t); press.current = null; setHolding(null) }
  const begin = (id: string, x: number, y: number) => {
    endPress()
    press.current = { id, x, y, drag: false, t: window.setTimeout(() => { press.current = null; setHolding(null); onHold(id) }, 2000) }
    setHolding(id)
  }
  const onDown = (id: string, e: React.PointerEvent<HTMLSpanElement>) => {
    if (pending || (e.target as HTMLElement).closest('button')) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    begin(id, e.clientX, e.clientY)
    if (COARSE) { try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* some Safari builds refuse; the hold still runs */ } }
  }
  // Fallback for a touch that never arrives as a pointer event: start the same timer from touchstart.
  const onTouchStartFallback = (id: string, e: React.TouchEvent<HTMLSpanElement>) => {
    if (press.current?.id === id || pending || (e.target as HTMLElement).closest('button')) return
    const t = e.touches[0]
    if (t) begin(id, t.clientX, t.clientY)
  }
  const onTouchMoveFallback = (e: React.TouchEvent<HTMLSpanElement>) => {
    const p = press.current; const t = e.touches[0]
    if (p && !p.drag && t && Math.hypot(t.clientX - p.x, t.clientY - p.y) > 8) endPress()
  }
  const onMove = (e: React.PointerEvent<HTMLSpanElement>) => {
    const p = press.current
    if (!p) return
    if (!p.drag) {
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) <= 8) return
      window.clearTimeout(p.t)
      setHolding(null)
      if (!COARSE) { press.current = null; return } // the mouse uses the browser's own drag and drop
      p.drag = true
      setDragging(p.id)
    }
    setOver(slotAt(e.clientX, e.clientY))
  }
  const onUp = (e: React.PointerEvent<HTMLSpanElement>) => {
    const p = press.current
    if (p?.drag) {
      const at = slotAt(e.clientX, e.clientY)
      if (at != null) moveTo(p.id, at)
    }
    endPress()
    setDragging(null)
    setOver(null)
  }
  useEffect(() => endPress, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { endPress(); setDragging(null); setOver(null) }, [event.id]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <span ref={rowRef} className="flex flex-wrap items-center gap-1.5">
      {team.map((id, i) => {
        const s = staff.find((x) => x.id === id)
        const cs = event.crewStatus[id]
        if (!s) return null
        const isOver = over === i && dragging !== null && dragging !== id
        return (
          <span
            key={id}
            data-slot={i}
            onDragOver={(e) => { e.preventDefault(); setOver(i) }}
            onDragLeave={() => setOver((o) => (o === i ? null : o))}
            onDrop={(e) => { e.preventDefault(); const d = e.dataTransfer.getData('text/staff') || dragging; if (d) moveTo(d, i); setDragging(null); setOver(null) }}
            className={cx('inline-flex items-center rounded-md transition-shadow', isOver && 'ring-2 ring-ink ring-offset-1')}
          >
            <span
              draggable={!COARSE}
              onDragStart={(e) => { endPress(); e.dataTransfer.setData('text/staff', id); e.dataTransfer.effectAllowed = 'move'; setDragging(id) }}
              onDragEnd={() => { setDragging(null); setOver(null) }}
              onPointerDown={(e) => onDown(id, e)}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onTouchStart={(e) => onTouchStartFallback(id, e)}
              onTouchMove={onTouchMoveFallback}
              onTouchEnd={() => { if (!press.current?.drag) endPress() }}
              onContextMenu={(e) => e.preventDefault()}
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); moveTo(id, i - 1) }
                if (e.key === 'ArrowRight' && i < team.length - 1) { e.preventDefault(); moveTo(id, i + 1) }
                if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); onRemove(id) }
              }}
              tabIndex={0}
              title={`${s.name} · ${crewMeta[cs].label.toLowerCase()} · hold 2 s to send their roster · drag to move`}
              style={COARSE ? { touchAction: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' } as React.CSSProperties : undefined}
              className={cx(
                'inline-flex cursor-grab items-center gap-1.5 rounded-md border py-[3px] pr-1.5 pl-[3px] text-[13px] font-medium transition-[transform,background-color,box-shadow] select-none [-webkit-touch-callout:none] [-webkit-user-drag:none] [-webkit-user-select:none] active:cursor-grabbing',
                cs === 'confirmed' ? 'border-[#9fd9b3] bg-ok-tint text-ok-ink' : cs === 'sent' ? 'border-[#f0d27a] bg-warn-tint text-warn-ink' : cs === 'declined' ? 'border-[#f0b3b3] bg-bad-tint text-bad-ink' : 'border-[#dcdcd9] bg-surface',
                dragging === id && 'opacity-40',
                holding === id && 'scale-95 ring-2 ring-ink/30',
                pending === id && 'border-[#f5d58a] bg-[#fff4d6] text-[#5a3d00] ring-2 ring-[#f5d58a] animate-pulse',
              )}
            >
              <span className="ml-1 w-3 text-center text-[10px] text-faint tabular-nums">{i + 1}</span>
              <Avatar name={s.name} src={s.photoUrl} size={26} tone={s.photoUrl || cs === 'confirmed' ? undefined : cs === 'declined' ? 'declined' : 'unconfirmed'} />
              {s.name.split(' ')[0]}
              <button
                type="button"
                aria-label={`Remove ${s.name} from this event`}
                onClick={(e) => { e.stopPropagation(); onRemove(id) }}
                className="ml-0.5 inline-flex size-5 items-center justify-center rounded text-[13px] leading-none text-muted hover:bg-bad-tint hover:text-bad-ink"
              >
                ×
              </button>
            </span>
          </span>
        )
      })}
      <button type="button" data-slot={team.length} onClick={onFill} aria-label="Add someone to the team" title="Add someone" className="inline-flex size-8 items-center justify-center rounded-full border border-[#dcdcd9] bg-surface text-[16px] leading-none font-semibold hover:border-ink">
        +
      </button>
    </span>
  )
}
