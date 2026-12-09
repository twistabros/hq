import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { CHECKLIST } from '../../data/types'
import { TODAY, dayFull, fromMin, toMin } from '../../lib/date'
import { staffApi, t12, t5, uploadSlotPhoto, type ShiftView } from '../../lib/staffApi'
import { Avatar, cx } from '../../components/ui'
import { CameraIcon, MapIcon, PhoneIcon } from '../../components/icons'
import { PButton, PCard, PLabel, StaffShell } from './StaffShell'

export function ShiftPage() {
  const { token = '' } = useParams()
  const [v, setV] = useState<ShiftView | null | undefined>(undefined)
  const [err, setErr] = useState<string | null>(null)
  const [uploading, setUploading] = useState<number | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const slotRef = useRef(0)

  const refresh = () => staffApi.shift(token).then(setV).catch((e) => setErr(e.message))
  useEffect(() => void refresh(), [token]) // eslint-disable-line react-hooks/exhaustive-deps

  if (v === undefined && !err) return <Wait />
  if (!v) return <Bad reason={err} />

  const { event: e, me, crew, team } = v
  const status = crew.status
  const trailer = e.trailer_name
  const extraCars = ((e as unknown as { auto_plan?: { extraCarNames?: string } | null }).auto_plan?.extraCarNames ?? '').trim()
  const car = [e.car_name, extraCars].filter(Boolean).join(', ') || null
  const leave = t5(e.leave_time)
  const leave12 = t12(leave)
  // a title renamed on the website wins over the calendar's
  const title = ((e as unknown as { auto_plan?: { customTitle?: string } | null }).auto_plan?.customTitle ?? '').trim() || e.title
  const permanent = /dandenong\s+market/i.test(title) // permanent site: staff go straight there
  const others = team.filter((s) => s.id !== me.id)
  const driver = team.find((s) => s.roles.includes('drive'))
  const ticked = crew.checklist ?? []
  const leaveHome = leave ? fromMin(toMin(leave) - me.min_to_warehouse - 5) : null
  const isPast = e.date < TODAY

  const act = async (fn: () => Promise<unknown>, optimistic?: (c: ShiftView['crew']) => Partial<ShiftView['crew']>) => {
    if (optimistic) setV((cur) => (cur ? { ...cur, crew: { ...cur.crew, ...optimistic(cur.crew) } } : cur))
    try { await fn(); await refresh() } catch (x) { setErr((x as Error).message); await refresh() }
  }

  return (
    <StaffShell
      header={
        <>
          <p className="text-[13px] opacity-75">Hi {me.name.split(' ')[0]}, you're on</p>
          <h1 className="mt-1 text-[23px] leading-tight font-bold tracking-tight">{title}</h1>
          <p className="mt-1.5 text-[15px] font-medium">{dayFull(e.date)}</p>
          <div className="mt-3 flex flex-col gap-0.5 rounded-xl bg-yellow px-3.5 py-3 text-ink">
            <span className="text-xs font-semibold tracking-[.05em] uppercase">{permanent ? 'Arrive' : 'Leave warehouse'}</span>
            <span className="text-[30px] leading-none font-bold tracking-tight">{leave12 ?? 'TBC'}</span>
            {!permanent && <span className="text-xs font-medium text-bad-ink">Exit warehouse by {leave12 ?? '—'}. 5 min late = 1 hour unpaid.</span>}
          </div>
        </>
      }
    >
      {err && <PCard className="border-brand bg-brand-tint"><p className="text-sm">Something didn't save: {err}. Check your signal and try again.</p></PCard>}

      {!isPast && status !== 'confirmed' && status !== 'declined' && (
        <PCard className="border-brand bg-brand-tint">
          <p className="text-sm text-ink-2">Please confirm your shift.</p>
          <div className="flex gap-2">
            <PButton variant="primary" className="flex-1" onClick={() => act(() => staffApi.respond(token, 'confirmed'), () => ({ status: 'confirmed' }))}>✓ Confirm</PButton>
            <PButton className="flex-1" onClick={() => act(() => staffApi.respond(token, 'declined'), () => ({ status: 'declined' }))}>Can't make it</PButton>
          </div>
        </PCard>
      )}
      {status === 'confirmed' && !isPast && (
        <PCard className="flex-row items-center gap-3 border-[#b9e6c6] bg-ok-tint">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-ok text-lg text-white">✓</span>
          <span>
            <span className="block text-[15px] font-semibold">You're confirmed</span>
            <span className="text-[13px] text-ok-ink">We've been told. <Link to={`/me/${me.link_token}`} className="underline">See all my shifts</Link></span>
          </span>
        </PCard>
      )}
      {status === 'declined' && (
        <PCard className="border-brand bg-brand-tint">
          <p className="text-sm">You said you can't make it. We'll find someone else. Changed your mind?</p>
          <PButton variant="dark" onClick={() => act(() => staffApi.respond(token, 'confirmed'))}>Actually, I can do it</PButton>
        </PCard>
      )}

      {status === 'confirmed' && e.date === TODAY && (
        <PCard className={cx(crew.left_at ? 'border-[#b9e6c6] bg-ok-tint' : 'border-ink')}>
          <PLabel>Leave check-in</PLabel>
          {crew.left_at ? (
            <p className="text-[14px] font-medium text-ok-ink">Left the warehouse at {t12(crew.left_at.slice(11))}. Safe trip.</p>
          ) : (
            <>
              <p className="text-[13.5px] text-ink-2">Tap this as you pull out of the warehouse. It's how the lateness rule is tracked, so don't forget.</p>
              <PButton variant="dark" onClick={() => act(() => staffApi.left(token))}>🚚 Leaving now</PButton>
            </>
          )}
        </PCard>
      )}

      <PCard>
        <PLabel>Run sheet</PLabel>
        <dl className="flex flex-col">
          {(
            [
              ['Team', <span className="flex flex-wrap items-center gap-1.5">{team.map((s) => <span key={s.id} className="inline-flex items-center gap-1.5"><Avatar name={s.name} src={s.photo_url} size={26} tone={s.id === me.id ? 'dark' : undefined} />{s.id === me.id ? 'You' : s.name.split(' ')[0]}{s.id === driver?.id && <span className="text-[11px] text-muted">driving</span>}</span>)}</span>],
              [permanent ? 'Arrive' : 'Leave', <span className="font-semibold text-brand">{leave12 ?? 'TBC'}{permanent ? '' : ' · exit warehouse'}</span>, 'text-brand'],
              ['Trailer', trailer ?? 'TBC'],
              ['Car', car ?? 'TBC'],
              ['Potato', e.potato != null ? `${e.potato} boxes` : 'TBC', 'text-[#8a5a00]'],
              ...(e.price ? [['Price', e.price] as [string, React.ReactNode]] : []),
              ['Lights', e.lights ?? 'TBC'],
              ['Generator', e.generator ? <span className={/^(no\b|none\b|not needed|venue power|site power|mains)/i.test(e.generator) ? 'text-muted' : undefined}>{e.generator}</span> : 'TBC · check with us'],
            ] as [string, React.ReactNode, string?][]
          ).map(([k, val, c]) => (
            <div key={k} className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-x-2.5 border-t border-line-2 py-2.5 text-[15px] first:border-t-0 first:pt-0">
              <dt className={cx('text-xs font-semibold tracking-[.04em] text-muted uppercase', c)}>{k}</dt>
              <dd className="font-medium">{val}</dd>
            </div>
          ))}
        </dl>
      </PCard>

      <PCard>
        <PLabel>Address</PLabel>
        <p className="text-[15px] leading-snug font-medium">
          {e.venue}
          <br />
          <span className="font-normal text-ink-2">{e.address}</span>
        </p>
        <p className="text-[13px] text-muted">
          {[e.arrival && `Arrive ${t12(e.arrival)}`, leaveHome && `leave home by ${t12(leaveHome)}`].filter(Boolean).join(' · ')}
        </p>
        <a href={`https://maps.google.com/?q=${encodeURIComponent(e.address || e.venue)}`} target="_blank" rel="noreferrer" className="flex h-11 items-center justify-center gap-2 rounded-xl border border-[#dcdcd9] bg-surface text-sm font-semibold">
          <MapIcon /> Open in Maps
        </a>
      </PCard>

      {e.priority_notes && (
        <PCard className="border-[#9cc3ff] bg-[#e3efff]">
          <PLabel className="text-[#143d7a]">Priority notes</PLabel>
          <p className="text-[14.5px] leading-relaxed font-medium whitespace-pre-line">{e.priority_notes}</p>
        </PCard>
      )}

      <PCard>
        <PLabel right={<span className={cx('text-xs font-semibold', ticked.length === CHECKLIST.length ? 'text-ok-ink' : 'text-[#8a5a00]')}>{ticked.length} of {CHECKLIST.length}</span>}>Trailer check · before you leave</PLabel>
        <div className="flex flex-col">
          {CHECKLIST.map((item) => (
            <label key={item} className="flex items-center gap-3 border-t border-line-2 py-2.5 text-[15px] first:border-t-0 first:pt-0">
              <input type="checkbox" className="size-6 accent-ink" checked={ticked.includes(item)} onChange={(ev) => { const on = ev.target.checked; act(() => staffApi.tick(token, item, on), (c) => ({ checklist: on ? Array.from(new Set([...c.checklist, item])) : c.checklist.filter((x) => x !== item) })) }} />
              {item}
            </label>
          ))}
        </div>
      </PCard>

      <PCard className="border-brand">
        <PLabel className="text-brand">Setup · send 2 photos: front + inside</PLabel>
        <p className="text-[13.5px] leading-snug text-ink-2">Your shift doesn't start until both photos are in. We see them straight away.</p>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={async (ev) => {
            const f = ev.target.files?.[0]
            ev.target.value = ''
            if (!f) return
            const slot = slotRef.current
            setUploading(slot)
            try {
              await uploadSlotPhoto(token, e.id, me.id, f, 'setup', (slot + 1) as 1 | 2)
              await refresh()
              setErr(null)
            } catch (x) {
              setErr((x as Error).message)
            }
            setUploading(null)
          }}
        />
        <div className="flex gap-2.5">
          {[0, 1].map((i) => {
            const url = crew.photo_urls?.[i]
            const real = url && url.startsWith('http')
            return (
              <button
                key={i}
                type="button"
                disabled={uploading !== null}
                onClick={() => { slotRef.current = i; fileRef.current?.click() }}
                className={cx('relative flex aspect-[4/3] flex-1 flex-col items-center justify-center gap-1 overflow-hidden rounded-[10px] border text-xs', url ? 'border-ok bg-ok-tint text-ok-ink' : 'border-[1.5px] border-dashed border-[#b8b8b4] bg-surface-2 text-muted')}
              >
                {real && <img src={url} alt="" className="absolute inset-0 size-full object-cover" />}
                {uploading === i ? <span>Uploading…</span> : url ? <span className={cx('rounded-full px-2 py-0.5 text-[11px] font-semibold', real ? 'bg-white/90 text-ok-ink' : '')}>✓ Sent{real ? ' · retake' : ''}</span> : <><CameraIcon width={24} height={24} />{i === 0 ? 'Front' : 'Inside'}</>}
              </button>
            )
          })}
        </div>
        <p className="text-[11px] text-muted">Tap a slot: one of the front of the trailer, one of the inside. We see them straight away. Clock on/off and pack-up photos are in <Link to={`/me/${me.link_token}`} className="underline">your Today page</Link>.</p>
      </PCard>

      <PCard>
        <PLabel>Every event</PLabel>
        <div className="flex gap-2.5 rounded-lg bg-bad-tint px-2.5 py-2 text-[13.5px] leading-snug"><span>⚠️</span><span>Do <b className="font-semibold">not</b> leave the generator inside trailers or cars. It must be back in the warehouse after the event.</span></div>
        <div className="flex gap-2.5 rounded-lg bg-surface-3 px-2.5 py-2 text-[13.5px] leading-snug"><span>📦</span><span>Cardboard → warehouse bin, cut in 4 pieces.</span></div>
        <div className="flex gap-2.5 rounded-lg bg-surface-3 px-2.5 py-2 text-[13.5px] leading-snug"><span>🚫</span><span>Do not put rubbish inside potato boxes.</span></div>
      </PCard>

      {e.map_url && (
        <PCard>
          <PLabel>Site map</PLabel>
          <a href={e.map_url.startsWith('http') ? e.map_url : '#'} target="_blank" rel="noreferrer" className="flex items-center gap-2.5 rounded-[10px] border border-line bg-surface-2 p-2.5 text-left">
              <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg bg-surface-3"><MapIcon width={20} height={20} /></span>
              <span>
                <span className="block text-sm font-medium">Site map</span>
                <span className="text-xs text-muted">Tap to open · shows your allocated spot</span>
              </span>
          </a>
        </PCard>
      )}

      {others.length > 0 && (
        <PCard>
          <PLabel>Your team</PLabel>
          {others.map((s) => (
            <div key={s.id} className="flex items-center gap-3">
              <Avatar name={s.name} src={s.photo_url} size={36} />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-medium">{s.name}</span>
                <span className="text-[13px] text-muted">{[driver?.id === s.id && 'driving', s.status === 'confirmed' ? 'confirmed' : 'not confirmed yet'].filter(Boolean).join(' · ')}</span>
              </span>
              {s.phone && <a href={`tel:${s.phone.replace(/\s/g, '')}`} aria-label={`Call ${s.name}`} className="inline-flex size-9 items-center justify-center rounded-[10px] bg-surface-3"><PhoneIcon /></a>}
            </div>
          ))}
        </PCard>
      )}

      <p className="text-center text-xs text-muted">
        {isPast || (e.date === TODAY && crew.left_at) ? (
          <>Finished? <Link to={`/r/${token}`} className="underline">Send your hours, sales and notes</Link></>
        ) : (
          <>After the event we'll text you a link for hours, sales and notes. Something wrong? <Link to={`/me/${me.link_token}/messages`} className="underline">Message Twista Bro’s</Link></>
        )}
      </p>
    </StaffShell>
  )
}

export function Wait() {
  return <div className="flex min-h-screen items-center justify-center text-[13px] text-muted">Loading your shift…</div>
}
export function Bad({ reason }: { reason?: string | null }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-2 px-6 text-center text-[13px] text-muted">
      <p>This link doesn't match a shift{reason ? ` (${reason})` : ''}.</p>
      <p>Check the latest text from Twista Bro’s, or message us.</p>
    </div>
  )
}
