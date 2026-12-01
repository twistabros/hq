import { Link, useParams } from 'react-router-dom'
import { trailerLabel, useStore } from '../../store/useStore'
import { TODAY, addDays, parse, weekStart, DAY_NAMES } from '../../lib/date'
import { cx } from '../../components/ui'
import { PButton, PCard, PLabel, StaffShell } from './StaffShell'

export function MyShiftsPage() {
  const { staffId = '' } = useParams()
  const events = useStore((s) => s.events)
  const staff = useStore((s) => s.staff)
  const trailers = useStore((s) => s.trailers)
  const me = staff.find((s) => s.id === staffId)
  if (!me) return <div className="p-8 text-muted">Unknown link. <Link to="/" className="underline">HQ</Link></div>

  const mine = events.filter((e) => e.runSheet.team.includes(me.id))
  const upcoming = mine.filter((e) => e.date >= TODAY).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
  const toConfirm = upcoming.filter((e) => e.crewStatus[me.id] !== 'confirmed' && e.crewStatus[me.id] !== 'declined')
  const owing = mine.filter((e) => e.date < TODAY && !e.reports[me.id]).sort((a, b) => b.date.localeCompare(a.date))
  const name = (id: string) => staff.find((s) => s.id === id)?.name.split(' ')[0] ?? id

  const DayBox = ({ d, bad }: { d: string; bad?: boolean }) => {
    const x = parse(d)
    return (
      <span className={cx('flex w-11 shrink-0 flex-col items-center rounded-[10px] py-1.5 text-[11px] font-semibold uppercase', bad ? 'bg-bad-tint text-bad-ink' : 'bg-surface-3 text-muted')}>
        {DAY_NAMES[x.getDay()]}
        <b className={cx('text-[17px] leading-tight font-semibold', bad ? 'text-bad-ink' : 'text-ink')}>{x.getDate()}</b>
      </span>
    )
  }

  return (
    <StaffShell
      kicker="my shifts"
      header={
        <>
          <h1 className="text-[24px] font-bold tracking-tight">Hi {me.name.split(' ')[0]}</h1>
          <p className="text-sm opacity-80">
            {upcoming.length} shift{upcoming.length === 1 ? '' : 's'} coming up{toConfirm.length > 0 && ` · ${toConfirm.length} to confirm`}
          </p>
        </>
      }
    >
      {owing.length > 0 && (
        <PCard>
          <PLabel>Waiting on you</PLabel>
          {owing.map((e) => (
            <div key={e.id} className="flex items-center gap-3">
              <DayBox d={e.date} bad />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium">{e.title}</span>
                <span className="text-[13px] text-bad-ink">Hours + sales not sent yet</span>
              </span>
              <Link to={`/r/${e.id}/${me.id}`} className="flex h-9 shrink-0 items-center rounded-lg bg-ink px-3 text-[13px] font-semibold text-white">Submit</Link>
            </div>
          ))}
        </PCard>
      )}

      <PCard>
        <PLabel>Next up</PLabel>
        {upcoming.length === 0 && <p className="text-sm text-muted">Nothing rostered yet. We'll text you.</p>}
        <div className="flex flex-col">
          {upcoming.map((e) => {
            const st = e.crewStatus[me.id]
            const others = e.runSheet.team.filter((id) => id !== me.id).map(name)
            return (
              <Link key={e.id} to={`/s/${e.id}/${me.id}`} className="flex items-center gap-3 border-t border-line-2 py-3 first:border-t-0 first:pt-0 last:pb-0">
                <DayBox d={e.date} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium">{e.title}</span>
                  <span className="block truncate text-[13px] text-muted">
                    Leave {e.runSheet.leave ?? 'TBC'} · {trailerLabel(trailers, e.runSheet.trailerId) ?? 'trailer TBC'}
                    {others.length > 0 && ` · with ${others.join(', ')}`}
                  </span>
                </span>
                <span className={cx('shrink-0 rounded-full px-2 py-[3px] text-[11px] font-medium', st === 'confirmed' ? 'bg-ok-tint text-ok-ink' : st === 'declined' ? 'bg-bad-tint text-bad-ink' : 'bg-warn-tint text-warn-ink')}>
                  {st === 'confirmed' ? 'Confirmed' : st === 'declined' ? 'Declined' : 'Confirm'}
                </span>
              </Link>
            )
          })}
        </div>
      </PCard>

      <PButton to={`/a/${weekStart(addDays(TODAY, 7))}/${me.id}`} className="h-11 text-sm">Update my availability</PButton>
    </StaffShell>
  )
}
