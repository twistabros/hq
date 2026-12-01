import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import type { Avail } from '../../data/types'
import { DAY_FULL, dayMonth, parse, weekDays, weekLabel, weekStart } from '../../lib/date'
import { staffApi, type AvailabilityView } from '../../lib/staffApi'
import { cx } from '../../components/ui'
import { PButton, PCard, StaffShell } from './StaffShell'
import { Bad, Wait } from './ShiftPage'

export function AvailabilityReplyPage() {
  const { weekStart: wsParam = '', staffToken = '' } = useParams()
  const ws = weekStart(wsParam || new Date().toISOString().slice(0, 10))
  const days = weekDays(ws)
  const [v, setV] = useState<AvailabilityView | null | undefined>(undefined)
  const [err, setErr] = useState<string | null>(null)
  const [picked, setPicked] = useState<Record<string, Avail>>({})
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    staffApi
      .availability(staffToken, ws)
      .then((d) => {
        setV(d)
        setPicked(d?.days ?? Object.fromEntries(days.map((x) => [x, 'yes' as Avail])))
        setSent(!!d?.days)
      })
      .catch((e) => setErr(e.message))
  }, [staffToken, ws]) // eslint-disable-line react-hooks/exhaustive-deps

  if (v === undefined && !err) return <Wait />
  if (!v) return <Bad reason={err} />

  const yes = days.filter((d) => picked[d] === 'yes').length
  const toggle = (d: string) => {
    setPicked({ ...picked, [d]: picked[d] === 'yes' ? 'no' : 'yes' })
    setSent(false)
  }

  return (
    <StaffShell
      kicker="availability"
      header={
        <>
          <p className="text-[13px] opacity-75">Hi {v.me.name.split(' ')[0]}</p>
          <h1 className="mt-1 text-[22px] leading-tight font-bold tracking-tight">Which days can you work?</h1>
          <p className="mt-1.5 text-[15px] font-medium">Week of {weekLabel(ws)}</p>
        </>
      }
    >
      {sent ? (
        <PCard className="flex-row items-center gap-3 border-[#b9e6c6] bg-ok-tint">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-ok text-lg text-white">✓</span>
          <span>
            <span className="block text-[15px] font-semibold">Thanks, got it</span>
            <span className="text-[13px] text-ok-ink">{yes} day{yes === 1 ? '' : 's'} available. You can change it anytime from this link.</span>
          </span>
        </PCard>
      ) : (
        <p className="px-1 text-sm text-ink-2">Tap a day to turn it off. Everything's on to start with.</p>
      )}

      <PCard className="gap-0 p-2">
        {days.map((d) => {
          const on = picked[d] === 'yes'
          const x = parse(d)
          const rostered = v.rostered?.[d]
          return (
            <button key={d} type="button" onClick={() => !rostered && toggle(d)} className={cx('flex min-h-[56px] items-center gap-3 rounded-[10px] px-3 py-2 text-left', on ? 'bg-ok-tint' : 'bg-transparent', rostered && 'opacity-70')}>
              <span className={cx('inline-flex size-7 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold', on ? 'border-ok bg-ok text-white' : 'border-[#c9c9c5] text-transparent')}>✓</span>
              <span className="flex-1">
                <span className={cx('block text-[15px] font-medium', !on && 'text-muted line-through')}>{DAY_FULL[x.getDay()]}</span>
                <span className="text-xs text-muted">{dayMonth(d)}{rostered ? ` · already on ${rostered}` : ''}</span>
              </span>
              <span className={cx('text-xs font-medium', on ? 'text-ok-ink' : 'text-muted')}>{on ? 'Can work' : "Can't"}</span>
            </button>
          )
        })}
      </PCard>

      {err && <p className="px-1 text-[12.5px] text-bad-ink">Couldn't save: {err}</p>}
      <PButton
        variant="primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            await staffApi.setAvailability(staffToken, ws, picked)
            setSent(true)
            setErr(null)
          } catch (x) {
            setErr((x as Error).message)
          }
          setBusy(false)
        }}
      >
        {busy ? 'Sending…' : sent ? 'Update' : `Send · ${yes} day${yes === 1 ? '' : 's'}`}
      </PButton>
      <p className="text-center text-xs text-muted">Takes 10 seconds. Musti rosters from this, so keep it honest 🙏</p>
    </StaffShell>
  )
}
