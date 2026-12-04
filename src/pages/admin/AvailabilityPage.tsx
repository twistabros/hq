import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useStore } from '../../store/useStore'
import { TODAY, addDays, dayShort, stamp, weekDays, weekLabel, weekNumber, weekStart } from '../../lib/date'
import { slotLong, slotShort, slotsOf } from '../../lib/avail'
import { Avatar, Button, Card, CardHeader, Chip, cx } from '../../components/ui'
import { ChevronLeft, ChevronRight } from '../../components/icons'

export function AvailabilityPage() {
  const [params, setParams] = useSearchParams()
  const staff = useStore((s) => s.staff)
  const events = useStore((s) => s.events)
  const availability = useStore((s) => s.availability)
  const requestAvailability = useStore((s) => s.requestAvailability)
  const nudgeAvailability = useStore((s) => s.nudgeAvailability)
  const [auto, setAuto] = useState({ monday: true, nudge: true, flag: true })

  const ws = weekStart(params.get('week') ?? addDays(TODAY, 7))
  const days = weekDays(ws)
  const setWeek = (d: string) => setParams({ week: d }, { replace: true })

  const week = availability.find((a) => a.weekStart === ws)
  const active = staff.filter((s) => s.active)
  const replied = active.filter((s) => week?.replies[s.id])
  const waiting = active.filter((s) => !week?.replies[s.id])

  const needPerDay = useMemo(
    () =>
      Object.fromEntries(
        days.map((d) => {
          const evs = events.filter((e) => e.date === d)
          const need = evs.reduce((n, e) => n + e.neededCrew, 0)
          const have = active.filter((s) => { const a = week?.replies[s.id]?.days[d]; return (a && a !== 'no') || evs.some((e) => e.runSheet.team.includes(s.id)) }).length
          return [d, { need, have, events: evs.length }]
        }),
      ),
    [days, events, active, week],
  )
  const shiftsToFill = events.filter((e) => days.includes(e.date)).reduce((n, e) => n + Math.max(0, e.neededCrew - e.runSheet.team.length), 0)

  const cell = (sid: string, d: string) => {
    const rostered = events.some((e) => e.date === d && e.runSheet.team.includes(sid))
    if (rostered) return 's'
    const r = week?.replies[sid]
    if (!r) return week?.requestedAt ? 'w' : 'u'
    const a = r.days[d]
    return a === 'yes' ? 'y' : slotsOf(a).length ? 'p' : 'n'
  }
  const cellCls: Record<string, string> = {
    y: 'bg-ok-tint border-[#b9e6c6]',
    p: 'bg-ok-tint/50 border-[#b9e6c6] border-dashed',
    n: 'bg-bad-tint border-[#f3b4b4]',
    w: 'bg-warn-tint border-[#f1dc8a]',
    s: 'bg-[#dbeafe] border-[#93c5fd]',
    u: 'bg-surface-3 border-line',
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 md:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[16px] font-semibold tracking-tight">
            Availability · Week {weekNumber(ws)} · {weekLabel(ws)}
          </h1>
          <div className="inline-flex overflow-hidden rounded-md border border-[#dcdcd9]">
            <button type="button" aria-label="Previous week" onClick={() => setWeek(addDays(ws, -7))} className="px-2 py-1.5 hover:bg-surface-3"><ChevronLeft /></button>
            <button type="button" aria-label="Next week" onClick={() => setWeek(addDays(ws, 7))} className="border-l border-[#dcdcd9] px-2 py-1.5 hover:bg-surface-3"><ChevronRight /></button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {waiting.length > 0 && week?.requestedAt && (
            <Button onClick={() => waiting.forEach((s) => nudgeAvailability(ws, s.id))}>Remind {waiting.length} who haven't replied</Button>
          )}
          <Button variant="primary" onClick={() => requestAvailability(ws, active.map((s) => s.id))}>
            {week?.requestedAt ? 'Ask everyone again' : `Ask everyone for ${weekLabel(ws)}`}
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 md:px-6">
        <p className="text-[13px] text-ink-2">
          {week?.requestedAt ? (
            <>
              Asked <b className="font-semibold">{active.length} staff</b> on {stamp(week.requestedAt)} · <span className="font-semibold text-[#1f7a3e]">{replied.length} replied</span> ·{' '}
              <span className="font-semibold text-[#8a5a00]">{waiting.length} waiting</span>
            </>
          ) : (
            <>Not asked yet</>
          )}{' '}
          · this week has <b className="font-semibold">{events.filter((e) => days.includes(e.date)).length} events</b>, {shiftsToFill} shifts to fill
        </p>
        <div className="flex flex-wrap gap-3.5 text-xs text-muted">
          {[
            ['y', 'Available all day'],
            ['p', 'Part of the day'],
            ['n', 'Not available'],
            ['w', 'No reply yet'],
            ['s', 'Already rostered'],
          ].map(([k, l]) => (
            <span key={k} className="inline-flex items-center gap-1.5">
              <i className={cx('inline-block size-3.5 rounded border', cellCls[k])} />
              {l}
            </span>
          ))}
        </div>
      </div>

      <section className="flex flex-wrap items-start gap-4 px-4 py-3.5 md:px-6">
        {/* Phone: one box per staff member with the whole week inside it. No sideways scrolling. */}
        <div className="flex w-full flex-col gap-2.5 md:hidden">
          {active.map((s) => {
            const r = week?.replies[s.id]
            return (
              <div key={s.id} className="rounded-2xl border border-line bg-surface px-3.5 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,.05)]">
                <div className="flex items-center gap-3">
                  <Avatar name={s.name} src={s.photoUrl} size={40} />
                  <Link to={`/staff?id=${s.id}`} className="min-w-0 flex-1 truncate text-[15.5px] font-semibold">{s.name}</Link>
                  {r ? (
                    <Chip tone="ok">Replied</Chip>
                  ) : week?.requestedAt ? (
                    <Button size="sm" onClick={() => nudgeAvailability(ws, s.id)}>Nudge</Button>
                  ) : (
                    <span className="text-xs text-muted">Not asked</span>
                  )}
                </div>
                <div className="mt-3 grid grid-cols-7 gap-1.5">
                  {days.map((d) => {
                    const k = cell(s.id, d)
                    const [dow, date] = dayShort(d).split(' ')
                    return (
                      <div key={d} className="flex min-w-0 flex-col items-center gap-1">
                        <span className={cx('text-[10px] font-semibold tracking-[.03em] uppercase', d === TODAY ? 'text-ink' : 'text-muted')}>{dow}</span>
                        <i className={cx('flex h-9 w-full items-center justify-center rounded-lg border text-center text-[9.5px] leading-tight font-semibold not-italic text-ok-ink', cellCls[k])}>
                          {k === 'p' && slotShort(week?.replies[s.id]?.days[d])}
                        </i>
                        <span className="text-[10px] text-muted">{date}</span>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
        <div className="hidden min-w-0 flex-[999_1_620px] overflow-x-auto rounded-[10px] border border-line bg-surface md:block">
          <div className="min-w-[860px]">
            <div className="grid grid-cols-[220px_repeat(7,minmax(0,1fr))_130px] items-center bg-surface-2 text-[11px] font-semibold tracking-[.04em] text-muted uppercase">
              <span className="px-3 py-2.5">Staff</span>
              {days.map((d) => (
                <span key={d} className={cx('px-3 py-2.5 text-center', d === TODAY && 'text-ink')}>{dayShort(d)}</span>
              ))}
              <span className="px-3 py-2.5 text-center">Reply</span>
            </div>
            {active.map((s) => {
              const r = week?.replies[s.id]
              return (
                <div key={s.id} className="grid grid-cols-[220px_repeat(7,minmax(0,1fr))_130px] items-center border-t border-line-2">
                  <div className="flex items-center gap-2.5 px-3 py-2.5">
                    <Avatar name={s.name} src={s.photoUrl} size={30} tone={!r && week?.requestedAt ? 'unconfirmed' : undefined} />
                    <span className="min-w-0">
                      <Link to={`/staff?id=${s.id}`} className="block truncate text-[13px] font-medium hover:text-brand">{s.name}</Link>
                      <span className="block truncate text-[11px] text-muted">
                        {[s.roles.includes('drive') && 'drives', s.suburb].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  </div>
                  {days.map((d) => {
                    const k = cell(s.id, d)
                    const ev = events.find((e) => e.date === d && e.runSheet.team.includes(s.id))
                    return (
                      <span key={d} className="flex justify-center px-1.5 py-2" title={ev ? ev.title : k === 'y' ? 'Available all day' : k === 'p' ? slotLong(week?.replies[s.id]?.days[d]) : k === 'n' ? 'Not available' : 'No reply'}>
                        <i className={cx('flex min-h-[30px] w-full max-w-[64px] items-center justify-center rounded-md border px-0.5 py-0.5 text-center text-[10px] leading-tight font-semibold not-italic text-ok-ink', cellCls[k])}>
                          {k === 'p' && slotShort(week?.replies[s.id]?.days[d])}
                        </i>
                      </span>
                    )
                  })}
                  <span className="flex justify-center px-3">
                    {r ? (
                      <Chip tone="ok">{stamp(r.at)}</Chip>
                    ) : week?.requestedAt ? (
                      <Button size="sm" onClick={() => nudgeAvailability(ws, s.id)}>Nudge</Button>
                    ) : (
                      <span className="text-xs text-muted">—</span>
                    )}
                  </span>
                </div>
              )
            })}
            <div className="grid grid-cols-[220px_repeat(7,minmax(0,1fr))_130px] items-center border-t border-line-2 bg-surface-2 text-[11px] text-muted">
              <span className="px-3 py-2">Shifts needed · available</span>
              {days.map((d) => {
                const x = needPerDay[d]
                return (
                  <span key={d} className="py-2 text-center">
                    {x.need} · <b className={cx('font-semibold', x.need === 0 ? '' : x.have >= x.need ? 'text-[#1f7a3e]' : 'text-brand')}>{x.have}</b>
                  </span>
                )
              })}
              <span />
            </div>
          </div>
        </div>

        <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-4 lg:max-w-[340px]">
          <Card>
            <CardHeader>What staff receive</CardHeader>
            <div className="flex flex-col gap-2.5 px-4 py-3.5">
              <div className="max-w-[260px] rounded-[12px_12px_12px_2px] bg-surface-3 px-3 py-2.5 text-[12.5px] leading-snug">
                Hey Sam 👋 Twista Bro’s here. When can you work next week ({weekLabel(ws)})? Tap to answer, takes 10 sec:{' '}
                <Link to={`/a/${ws}/${staff.find((s) => s.active)?.linkToken ?? ''}`} className="text-brand underline">hq.twistabros.com.au/a/{ws.slice(5)}</Link>
              </div>
              <p className="text-[11.5px] text-muted">Sent by SMS · template "Weekly availability" · tap the link to try the staff side</p>
            </div>
          </Card>
          <Card>
            <CardHeader>Automation</CardHeader>
            <div className="flex flex-col gap-2.5 px-4 py-3.5 text-[13px]">
              {(
                [
                  ['monday', 'Ask every Monday 09:00 for the week after'],
                  ['nudge', 'Nudge non-repliers after 48 h'],
                  ['flag', 'Flag days where shifts > available'],
                ] as const
              ).map(([k, l]) => (
                <label key={k} className="flex items-center justify-between gap-2">
                  {l}
                  <input type="checkbox" checked={auto[k]} onChange={(e) => setAuto({ ...auto, [k]: e.target.checked })} />
                </label>
              ))}
            </div>
          </Card>
        </div>
      </section>
    </div>
  )
}
