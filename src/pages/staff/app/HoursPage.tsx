import { Link } from 'react-router-dom'
import { addDays, dayLong, weekLabel, weekStart } from '../../../lib/date'
import { t12, type HomeShift } from '../../../lib/staffApi'
import { useStaff } from './StaffApp'
import { hm, hours, minutesOf } from './shift'
import { Card, Label, Pill } from './ui'

/** Hours by week for the last 6 weeks: from the clock, else from the report. */
export function HoursPage() {
  const { home } = useStaff()
  const worked = home.shifts.filter((s) => s.date <= home.today && s.status === 'confirmed').reverse()
  const thisWeek = weekStart(home.today)
  const weeks: { ws: string; items: HomeShift[]; total: number }[] = []
  for (const s of worked) {
    const ws = weekStart(s.date)
    let w = weeks.find((x) => x.ws === ws)
    if (!w) weeks.push((w = { ws, items: [], total: 0 }))
    w.items.push(s)
    w.total += minutesOf(s) ?? 0
  }

  return (
    <>
      <h1 className="hidden text-[32px] font-extrabold tracking-tight lg:block">My hours</h1>
      <p className="px-1 text-[13.5px] text-muted">From your clock on and off times. Paid time runs from the warehouse and back.</p>
      {weeks.length === 0 && <p className="py-8 text-center text-sm text-muted">No shifts worked in the last 6 weeks.</p>}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 lg:grid-cols-2 lg:gap-5">
        {weeks.map((w) => (
          <Card key={w.ws} label={weekLabel(w.ws)} className="gap-0">
            <Label className="pb-1">{w.ws === thisWeek ? 'This week' : w.ws === addDays(thisWeek, -7) ? 'Last week' : weekLabel(w.ws)}</Label>
            <div className="flex items-baseline gap-2 pb-3">
              <span className="text-[32px] font-extrabold tracking-tight">{hours(w.total)}</span>
              <span className="text-[13px] text-muted">{w.items.length} shift{w.items.length === 1 ? '' : 's'}</span>
            </div>
            {w.items.map((s) => {
              const m = minutesOf(s)
              const range = s.clock_on_at ? `${hm(s.clock_on_at)} – ${hm(s.clock_off_at) ?? 'on now'}` : m != null ? `${t12(s.report_start)} – ${t12(s.report_end)} · from report` : null
              return (
                <div key={s.event_id} className="flex items-center gap-3 border-t border-line-2 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14.5px] font-semibold">{dayLong(s.date)} · {s.title}</span>
                    {range && <span className="text-[12.5px] text-muted">{range}</span>}
                  </span>
                  {m != null ? (
                    <span className="text-[15px] font-bold">{hours(m)}</span>
                  ) : s.clock_on_at ? (
                    <Pill tone="warn">On now</Pill>
                  ) : s.date < home.today ? (
                    <Link to={`/r/${s.token}`}><Pill tone="bad">Send hours</Pill></Link>
                  ) : (
                    <Pill tone="muted">Today</Pill>
                  )}
                </div>
              )
            })}
          </Card>
        ))}
      </div>
    </>
  )
}
