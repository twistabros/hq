import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useStore } from '../../store/useStore'
import type { Avail } from '../../data/types'
import { DAY_FULL, dayMonth, parse, weekDays, weekLabel, weekStart } from '../../lib/date'
import { cx } from '../../components/ui'
import { PButton, PCard, StaffShell } from './StaffShell'

export function AvailabilityReplyPage() {
  const { weekStart: wsParam = '', staffId = '' } = useParams()
  const staff = useStore((s) => s.staff)
  const availability = useStore((s) => s.availability)
  const events = useStore((s) => s.events)
  const setAvailability = useStore((s) => s.setAvailability)
  const me = staff.find((s) => s.id === staffId)
  const ws = weekStart(wsParam || '2026-12-14')
  const days = weekDays(ws)
  const existing = availability.find((a) => a.weekStart === ws)?.replies[staffId]
  const [days2, setDays] = useState<Record<string, Avail>>(() => existing?.days ?? Object.fromEntries(days.map((d) => [d, 'yes' as Avail])))
  const [sent, setSent] = useState(false)

  if (!me) return <div className="p-8 text-muted">Unknown link. <Link to="/" className="underline">HQ</Link></div>

  const yes = days.filter((d) => days2[d] === 'yes').length
  const toggle = (d: string) => setDays({ ...days2, [d]: days2[d] === 'yes' ? 'no' : 'yes' })

  return (
    <StaffShell
      kicker="availability"
      header={
        <>
          <p className="text-[13px] opacity-75">Hi {me.name.split(' ')[0]}</p>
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
          const on = days2[d] === 'yes'
          const x = parse(d)
          const rostered = events.find((e) => e.date === d && e.runSheet.team.includes(me.id))
          return (
            <button
              key={d}
              type="button"
              onClick={() => !rostered && toggle(d)}
              className={cx('flex min-h-[56px] items-center gap-3 rounded-[10px] px-3 py-2 text-left', on ? 'bg-ok-tint' : 'bg-transparent', rostered && 'opacity-70')}
            >
              <span className={cx('inline-flex size-7 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold', on ? 'border-ok bg-ok text-white' : 'border-[#c9c9c5] text-transparent')}>✓</span>
              <span className="flex-1">
                <span className={cx('block text-[15px] font-medium', !on && 'text-muted line-through')}>{DAY_FULL[x.getDay()]}</span>
                <span className="text-xs text-muted">{dayMonth(d)}{rostered ? ` · already on ${rostered.title}` : ''}</span>
              </span>
              <span className={cx('text-xs font-medium', on ? 'text-ok-ink' : 'text-muted')}>{on ? 'Can work' : "Can't"}</span>
            </button>
          )
        })}
      </PCard>

      <PButton
        variant="primary"
        onClick={() => {
          setAvailability(ws, me.id, days2)
          setSent(true)
        }}
      >
        {sent ? 'Update' : `Send · ${yes} day${yes === 1 ? '' : 's'}`}
      </PButton>
      <p className="text-center text-xs text-muted">Takes 10 seconds. Musti rosters from this, so keep it honest 🙏</p>
    </StaffShell>
  )
}
