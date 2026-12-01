import { Link, useParams } from 'react-router-dom'
import { useStore } from '../../store/useStore'
import { CHECKLIST } from '../../data/types'
import { TODAY, dayFull, fmtDuration, fromMin, toMin } from '../../lib/date'
import { Avatar, cx } from '../../components/ui'
import { CameraIcon, MapIcon, PhoneIcon } from '../../components/icons'
import { PButton, PCard, PLabel, StaffShell } from './StaffShell'

export function ShiftPage() {
  const { eventId = '', staffId = '' } = useParams()
  const events = useStore((s) => s.events)
  const staff = useStore((s) => s.staff)
  const trailers = useStore((s) => s.trailers)
  const cars = useStore((s) => s.cars)
  const equipment = useStore((s) => s.equipment)
  const respond = useStore((s) => s.respondToRoster)
  const tickChecklist = useStore((s) => s.tickChecklist)
  const addPhoto = useStore((s) => s.addPhoto)

  const event = events.find((e) => e.id === eventId)
  const me = staff.find((s) => s.id === staffId)
  if (!event || !me) return <div className="p-8 text-muted">This link doesn't match a shift. <Link to="/" className="underline">HQ</Link></div>

  const status = event.crewStatus[me.id] ?? 'unsent'
  const onTeam = event.runSheet.team.includes(me.id)
  const trailer = trailers.find((t) => t.id === event.runSheet.trailerId)
  const car = cars.find((c) => c.id === event.runSheet.carId)
  const gen = equipment.find((e) => e.id === event.runSheet.generatorId)
  const team = event.runSheet.team.filter((id) => id !== me.id).map((id) => staff.find((s) => s.id === id)!).filter(Boolean)
  const lead = team.find((s) => s.roles.includes('lead')) ?? (me.roles.includes('lead') ? me : undefined)
  const ticked = event.checklist[me.id] ?? []
  const photos = event.photos[me.id] ?? 0
  const leaveHome = event.runSheet.leave ? fromMin(toMin(event.runSheet.leave) - me.minToWarehouse - 5) : null
  const dayIndex = events.filter((e) => e.date === event.date).sort((a, b) => a.start.localeCompare(b.start)).findIndex((e) => e.id === event.id) + 1
  const isPast = event.date < TODAY

  return (
    <StaffShell
      kicker={`${dayFull(event.date).split(' ')[0]} · Event ${dayIndex}`}
      header={
        <>
          <p className="text-[13px] opacity-75">Hi {me.name.split(' ')[0]}, you're on</p>
          <h1 className="mt-1 text-[23px] leading-tight font-bold tracking-tight">{event.title}</h1>
          <p className="mt-1.5 text-[15px] font-medium">{dayFull(event.date)}</p>
          <div className="mt-3 flex flex-col gap-0.5 rounded-xl bg-yellow px-3.5 py-3 text-ink">
            <span className="text-xs font-semibold tracking-[.05em] uppercase">Leave warehouse</span>
            <span className="text-[30px] leading-none font-bold tracking-tight">{event.runSheet.leave ?? 'TBC'}</span>
            <span className="text-xs font-medium text-bad-ink">Exit warehouse by {event.runSheet.leave ?? '—'}. 5 min late = 1 hour unpaid.</span>
          </div>
        </>
      }
    >
      {!onTeam && <PCard className="border-brand bg-brand-tint"><p className="text-sm">You've been taken off this event. Check with Musti if that's a surprise.</p></PCard>}

      {onTeam && !isPast && status !== 'confirmed' && status !== 'declined' && (
        <PCard className="border-brand bg-brand-tint">
          <p className="text-sm text-ink-2">Can you make it? Confirm as soon as you can.</p>
          <div className="flex gap-2">
            <PButton variant="primary" className="flex-1" onClick={() => respond(event.id, me.id, 'confirmed')}>✓ Confirm</PButton>
            <PButton className="flex-1" onClick={() => respond(event.id, me.id, 'declined')}>Can't make it</PButton>
          </div>
        </PCard>
      )}
      {onTeam && status === 'confirmed' && !isPast && (
        <PCard className="flex-row items-center gap-3 border-[#b9e6c6] bg-ok-tint">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-ok text-lg text-white">✓</span>
          <span>
            <span className="block text-[15px] font-semibold">You're confirmed</span>
            <span className="text-[13px] text-ok-ink">Musti's been told. <Link to={`/me/${me.id}`} className="underline">See all my shifts</Link></span>
          </span>
        </PCard>
      )}
      {onTeam && status === 'declined' && (
        <PCard className="border-brand bg-brand-tint">
          <p className="text-sm">You said you can't make it. Musti will find someone else. Changed your mind?</p>
          <PButton variant="dark" onClick={() => respond(event.id, me.id, 'confirmed')}>Actually, I can do it</PButton>
        </PCard>
      )}

      <PCard>
        <PLabel>Run sheet</PLabel>
        <dl className="flex flex-col">
          {(
            [
              ['Team', <span className="flex flex-wrap items-center gap-1.5">{event.runSheet.team.map((id) => { const s = staff.find((x) => x.id === id)!; return <span key={id} className="inline-flex items-center gap-1.5"><Avatar name={s.name} size={26} tone={id === me.id ? 'dark' : undefined} />{id === me.id ? 'You' : s.name.split(' ')[0]}{s.roles.includes('lead') && <span className="text-[11px] text-muted">lead</span>}</span> })}</span>],
              ['Leave', <span className="font-semibold text-brand">{event.runSheet.leave ?? 'TBC'} · exit warehouse</span>, 'text-brand'],
              ['Trailer', trailer?.name ?? 'TBC'],
              ['Car', car?.name ?? 'TBC'],
              ['Potato', event.runSheet.potato != null ? `${event.runSheet.potato} boxes` : 'TBC', 'text-[#8a5a00]'],
              ['Lights', event.runSheet.lights ?? 'TBC'],
              ['Generator', gen ? gen.name : event.runSheet.generatorId === 'none' ? 'Not needed · power on site' : 'TBC · check with Musti'],
            ] as [string, React.ReactNode, string?][]
          ).map(([k, v, c]) => (
            <div key={k} className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-x-2.5 border-t border-line-2 py-2.5 text-[15px] first:border-t-0 first:pt-0">
              <dt className={cx('text-xs font-semibold tracking-[.04em] text-muted uppercase', c)}>{k}</dt>
              <dd className="font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      </PCard>

      <PCard>
        <PLabel>Address</PLabel>
        <p className="text-[15px] leading-snug font-medium">
          {event.venue}
          <br />
          <span className="font-normal text-ink-2">{event.address}</span>
        </p>
        <p className="text-[13px] text-muted">
          {event.km} km from warehouse · about {fmtDuration(event.mins)} · arrive {event.arrival}
          {leaveHome && ` · leave home by ${leaveHome}`}
        </p>
        <a href={`https://maps.google.com/?q=${encodeURIComponent(event.address)}`} target="_blank" rel="noreferrer" className="flex h-11 items-center justify-center gap-2 rounded-xl border border-[#dcdcd9] bg-surface text-sm font-semibold">
          <MapIcon /> Open in Maps
        </a>
      </PCard>

      {event.priorityNotes && (
        <PCard className="border-[#b5dd5a] bg-[#dff5a8]">
          <PLabel className="text-[#2f5a00]">Priority notes</PLabel>
          <p className="text-[14.5px] leading-relaxed font-medium">{event.priorityNotes}</p>
        </PCard>
      )}

      <PCard>
        <PLabel right={<span className={cx('text-xs font-semibold', ticked.length === CHECKLIST.length ? 'text-ok-ink' : 'text-[#8a5a00]')}>{ticked.length} of {CHECKLIST.length}</span>}>Trailer check · before you leave</PLabel>
        <div className="flex flex-col">
          {CHECKLIST.map((item) => (
            <label key={item} className="flex items-center gap-3 border-t border-line-2 py-2.5 text-[15px] first:border-t-0 first:pt-0">
              <input type="checkbox" className="size-6 accent-ink" checked={ticked.includes(item)} onChange={(e) => tickChecklist(event.id, me.id, item, e.target.checked)} />
              {item}
            </label>
          ))}
        </div>
      </PCard>

      <PCard className="border-brand">
        <PLabel className="text-brand">Setup · hot water → send 2 photos</PLabel>
        <p className="text-[13.5px] leading-snug text-ink-2">Your shift doesn't start until both photos are in. Musti sees them straight away.</p>
        <div className="flex gap-2.5">
          {[0, 1].map((i) => (
            <button
              key={i}
              type="button"
              disabled={photos > i}
              onClick={() => addPhoto(event.id, me.id)}
              className={cx('flex aspect-[4/3] flex-1 flex-col items-center justify-center gap-1 rounded-[10px] border text-xs', photos > i ? 'border-ok bg-ok-tint text-ok-ink' : 'border-[1.5px] border-dashed border-[#b8b8b4] bg-surface-2 text-muted')}
            >
              {photos > i ? <span className="text-2xl">✓</span> : <CameraIcon width={24} height={24} />}
              {photos > i ? 'Sent' : `Photo ${i + 1}`}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-muted">Prototype: tapping a slot stands in for taking a photo.</p>
      </PCard>

      <PCard>
        <PLabel>Every event</PLabel>
        <div className="flex gap-2.5 rounded-lg bg-bad-tint px-2.5 py-2 text-[13.5px] leading-snug"><span>⚠️</span><span>Do <b className="font-semibold">not</b> leave the generator inside trailers or cars. It must be back in the warehouse after the event.</span></div>
        <div className="flex gap-2.5 rounded-lg bg-surface-3 px-2.5 py-2 text-[13.5px] leading-snug"><span>📦</span><span>Cardboard → warehouse bin, cut in 4 pieces.</span></div>
        <div className="flex gap-2.5 rounded-lg bg-surface-3 px-2.5 py-2 text-[13.5px] leading-snug"><span>🚫</span><span>Do not put rubbish inside potato boxes.</span></div>
      </PCard>

      {(event.managementNotes || event.mapAttached) && (
        <PCard>
          <PLabel>Management notes · from the organiser</PLabel>
          {event.mapAttached && (
            <button type="button" onClick={() => alert('Opens the site map image.')} className="flex items-center gap-2.5 rounded-[10px] border border-line bg-surface-2 p-2.5 text-left">
              <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg bg-surface-3"><MapIcon width={20} height={20} /></span>
              <span>
                <span className="block text-sm font-medium">Site map</span>
                <span className="text-xs text-muted">Tap to open · shows your allocated spot</span>
              </span>
            </button>
          )}
          <p className="text-sm leading-relaxed whitespace-pre-line text-ink-2">{event.managementNotes}</p>
        </PCard>
      )}

      {team.length > 0 && (
        <PCard>
          <PLabel>Your team</PLabel>
          {team.map((s) => (
            <div key={s.id} className="flex items-center gap-3">
              <Avatar name={s.name} size={36} />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-medium">{s.name}</span>
                <span className="text-[13px] text-muted">{[s.roles.includes('lead') && 'Lead', car && lead?.id === s.id && 'driving', event.crewStatus[s.id] === 'confirmed' ? 'confirmed' : 'not confirmed yet'].filter(Boolean).join(' · ')}</span>
              </span>
              <a href={`tel:${s.phone.replace(/\s/g, '')}`} aria-label={`Call ${s.name}`} className="inline-flex size-9 items-center justify-center rounded-[10px] bg-surface-3"><PhoneIcon /></a>
            </div>
          ))}
        </PCard>
      )}

      <PButton onClick={() => alert('Would add an .ics to your calendar.')} className="h-11 text-sm">＋ Add to my calendar</PButton>
      <p className="text-center text-xs text-muted">
        After the event we'll text you a link for hours, sales and notes.{' '}
        {isPast && <Link to={`/r/${event.id}/${me.id}`} className="underline">Submit it now</Link>}
        {!isPast && <>Something wrong? <a href="sms:0477304055" className="underline">Message Musti</a></>}
      </p>
    </StaffShell>
  )
}
