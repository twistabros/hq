import { useState } from 'react'
import { Link } from 'react-router-dom'
import { cx } from '../../../components/ui'
import { addDays, dayLong, weekLabel, weekStart } from '../../../lib/date'
import { staffApi, t12, type HomeShift } from '../../../lib/staffApi'
import { useStaff } from './StaffApp'
import { count, hours, minutesOf } from './shift'
import { Btn, DayBox, Pill } from './ui'

export function ShiftsPage() {
  const { home } = useStaff()
  const [tab, setTab] = useState<'up' | 'past'>('up')
  const upcoming = home.shifts.filter((s) => s.date >= home.today)
  const past = home.shifts.filter((s) => s.date < home.today).reverse()
  const list = tab === 'up' ? upcoming : past

  const thisWeek = weekStart(home.today)
  const group = (s: HomeShift) => {
    const w = weekStart(s.date)
    if (w === thisWeek) return 'This week'
    if (w === addDays(thisWeek, 7)) return 'Next week'
    if (w === addDays(thisWeek, -7)) return 'Last week'
    return weekLabel(w)
  }
  const groups: [string, HomeShift[]][] = []
  for (const s of list) {
    const g = group(s)
    const last = groups[groups.length - 1]
    if (last && last[0] === g) last[1].push(s)
    else groups.push([g, [s]])
  }

  return (
    <>
      <h1 className="hidden text-[32px] font-extrabold tracking-tight lg:block">My shifts</h1>
      <div role="tablist" aria-label="Shifts" className="grid grid-cols-2 rounded-xl bg-[#ececea] p-1 lg:max-w-sm">
        {(
          [
            ['up', `Upcoming · ${upcoming.length}`],
            ['past', 'Past'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx('h-10 rounded-[9px] text-sm font-bold', tab === k ? 'bg-surface text-ink shadow-sm' : 'text-ink-2')}>
            {label}
          </button>
        ))}
      </div>

      {list.length === 0 && <p className="py-8 text-center text-sm text-muted">{tab === 'up' ? "Nothing rostered yet. We'll text you." : 'No past shifts in the last 6 weeks.'}</p>}

      {groups.map(([g, items]) => (
        <section key={g} className="flex flex-col gap-2.5">
          <h2 className="px-1 pt-1.5 text-xs font-bold tracking-[.06em] text-muted uppercase">{g}</h2>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 lg:grid-cols-2 lg:gap-3.5">
            {items.map((s) => (tab === 'up' ? <UpcomingRow key={s.event_id} s={s} /> : <PastRow key={s.event_id} s={s} />))}
          </div>
        </section>
      ))}
    </>
  )
}

function UpcomingRow({ s }: { s: HomeShift }) {
  const { home, refresh } = useStaff()
  const [busy, setBusy] = useState(false)
  const isToday = s.date === home.today
  const ask = s.status === 'sent' || s.status === 'unsent'
  const others = s.team.filter((t) => t.id !== home.me.id).map((t) => t.name.split(' ')[0])
  const respond = async (a: 'confirmed' | 'declined') => {
    setBusy(true)
    await staffApi.respond(s.token, a).catch(() => {})
    await refresh()
    setBusy(false)
  }
  const body = (
    <div className="flex items-center gap-3">
      <DayBox date={s.date} tone={isToday ? 'today' : undefined} />
      <span className="min-w-0 flex-1">
        <span className={cx('block truncate text-[16px] font-bold', s.status === 'declined' && 'text-muted line-through')}>{s.title}</span>
        <span className="block truncate text-[13.5px] text-muted">
          Leave {t12(s.leave_time) ?? 'TBC'} · {s.trailer_name ?? 'trailer TBC'}
          {others.length > 0 && ` · with ${others.join(', ')}`}
        </span>
      </span>
      {isToday ? <Pill>Today</Pill> : s.status === 'confirmed' ? <Pill>✓</Pill> : s.status === 'declined' ? <Pill tone="muted">Declined</Pill> : null}
    </div>
  )
  return (
    <div className={cx('flex min-w-0 flex-col gap-3 rounded-2xl border bg-surface p-3.5', isToday ? 'border-2 border-ok' : ask ? 'border-2 border-warn' : 'border-line')}>
      {ask ? body : <Link to={isToday ? `/me/${home.me.link_token}` : `/s/${s.token}`}>{body}</Link>}
      {ask && (
        <div className="flex gap-2">
          <Btn variant="dark" busy={busy} className="h-[46px] flex-1" onClick={() => void respond('confirmed')}>✓ I can do it</Btn>
          <Btn busy={busy} className="h-[46px] flex-1" onClick={() => void respond('declined')}>Can't</Btn>
        </div>
      )}
      {ask && <Link to={`/s/${s.token}`} className="-mt-1 text-center text-[12.5px] text-muted underline">Details</Link>}
    </div>
  )
}

function PastRow({ s }: { s: HomeShift }) {
  const m = minutesOf(s)
  const photos = count(s.setup_urls) + count(s.packup_urls)
  const owed = s.status === 'confirmed' && m == null
  return (
    <Link to={owed ? `/r/${s.token}` : `/s/${s.token}`} className="flex min-w-0 items-center gap-3 rounded-2xl border border-line bg-surface p-3.5">
      <DayBox date={s.date} tone={owed ? 'bad' : undefined} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-bold">{s.title}</span>
        <span className="block truncate text-[13px] text-muted">
          {dayLong(s.date)}
          {s.status === 'declined' ? ' · declined' : ` · ${photos} photo${photos === 1 ? '' : 's'}`}
        </span>
      </span>
      {s.status === 'declined' ? null : owed ? <Pill tone="bad">Send hours</Pill> : <span className="text-[15px] font-bold">{hours(m!)}</span>}
    </Link>
  )
}
