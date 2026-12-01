import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { TODAY, addDays, parse, weekStart, DAY_NAMES } from '../../lib/date'
import { staffApi, t5, type MyShifts } from '../../lib/staffApi'
import { cx } from '../../components/ui'
import { PButton, PCard, PLabel, StaffShell } from './StaffShell'
import { Bad, Wait } from './ShiftPage'

export function MyShiftsPage() {
  const { staffToken = '' } = useParams()
  const [v, setV] = useState<MyShifts | null | undefined>(undefined)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => void staffApi.myShifts(staffToken).then(setV).catch((e) => setErr(e.message)), [staffToken])

  if (v === undefined && !err) return <Wait />
  if (!v) return <Bad reason={err} />

  const upcoming = v.shifts.filter((s) => s.date >= TODAY)
  const toConfirm = upcoming.filter((s) => s.status !== 'confirmed' && s.status !== 'declined')
  const owing = v.shifts.filter((s) => s.date < TODAY && !s.report_submitted).sort((a, b) => b.date.localeCompare(a.date))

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
          <h1 className="text-[24px] font-bold tracking-tight">Hi {v.me.name.split(' ')[0]}</h1>
          <p className="text-sm opacity-80">
            {upcoming.length} shift{upcoming.length === 1 ? '' : 's'} coming up{toConfirm.length > 0 && ` · ${toConfirm.length} to confirm`}
          </p>
        </>
      }
    >
      {owing.length > 0 && (
        <PCard>
          <PLabel>Waiting on you</PLabel>
          {owing.map((s) => (
            <div key={s.event_id} className="flex items-center gap-3">
              <DayBox d={s.date} bad />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium">{s.title}</span>
                <span className="text-[13px] text-bad-ink">Hours + sales not sent yet</span>
              </span>
              <Link to={`/r/${s.token}`} className="flex h-9 shrink-0 items-center rounded-lg bg-ink px-3 text-[13px] font-semibold text-white">Submit</Link>
            </div>
          ))}
        </PCard>
      )}

      <PCard>
        <PLabel>Next up</PLabel>
        {upcoming.length === 0 && <p className="text-sm text-muted">Nothing rostered yet. We'll text you.</p>}
        <div className="flex flex-col">
          {upcoming.map((s) => (
            <Link key={s.event_id} to={`/s/${s.token}`} className="flex items-center gap-3 border-t border-line-2 py-3 first:border-t-0 first:pt-0 last:pb-0">
              <DayBox d={s.date} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium">{s.title}</span>
                <span className="block truncate text-[13px] text-muted">
                  Leave {t5(s.leave_time) ?? 'TBC'} · {s.trailer_name ?? 'trailer TBC'}
                  {s.others.length > 0 && ` · with ${s.others.join(', ')}`}
                </span>
              </span>
              <span className={cx('shrink-0 rounded-full px-2 py-[3px] text-[11px] font-medium', s.status === 'confirmed' ? 'bg-ok-tint text-ok-ink' : s.status === 'declined' ? 'bg-bad-tint text-bad-ink' : 'bg-warn-tint text-warn-ink')}>
                {s.status === 'confirmed' ? 'Confirmed' : s.status === 'declined' ? 'Declined' : 'Confirm'}
              </span>
            </Link>
          ))}
        </div>
      </PCard>

      <PButton to={`/a/${weekStart(addDays(TODAY, 7))}/${v.me.link_token}`} className="h-11 text-sm">Update my availability</PButton>
    </StaffShell>
  )
}
