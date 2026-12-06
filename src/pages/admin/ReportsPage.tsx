import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { trailerLabel, useStore } from '../../store/useStore'
import { TODAY, addDays, dayLong, stamp, toMin, weekDays, weekLabel, weekNumber, weekStart, fmtRange } from '../../lib/date'
import { Avatar, Button, Chip, Kpi, SectionLabel, cx } from '../../components/ui'
import { ChevronDown, ChevronLeft, ChevronRight } from '../../components/icons'
import type { Event } from '../../data/types'

type Tab = 'attention' | 'all' | 'sales'

export function ReportsPage() {
  const [params, setParams] = useSearchParams()
  const events = useStore((s) => s.events)
  const staff = useStore((s) => s.staff)
  const trailers = useStore((s) => s.trailers)
  const chaseReport = useStore((s) => s.chaseReport)
  const messages = useStore((s) => s.messages)
  const [tab, setTab] = useState<Tab>('attention')
  const [open, setOpen] = useState<Record<string, boolean>>({})

  const ws = weekStart(params.get('week') ?? addDays(TODAY, -7))
  const days = weekDays(ws)
  const setWeek = (d: string) => setParams({ week: d }, { replace: true })

  const weekEvents = useMemo(
    () => events.filter((e) => days.includes(e.date) && e.runSheet.team.length > 0 && (e.date < TODAY || (e.date === TODAY && toMin(e.end) < 10 * 60))).sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start)),
    [events, days],
  )

  const info = (e: Event) => {
    const missing = e.runSheet.team.filter((id) => !e.reports[id])
    const sales = e.runSheet.team.reduce((n, id) => n + (e.reports[id]?.sales ?? 0), 0)
    const hours = e.runSheet.team.reduce((n, id) => {
      const r = e.reports[id]
      return r ? n + (toMin(r.end) - toMin(r.start)) / 60 : n
    }, 0)
    const daysOver = Math.round((new Date(TODAY).getTime() - new Date(e.date).getTime()) / 86400000)
    const notes = e.runSheet.team.filter((id) => e.reports[id]?.notes).length
    return { missing, sales, hours, daysOver, notes, complete: missing.length === 0 }
  }

  const stats = useMemo(() => {
    let sales = 0, hours = 0, overdue = 0, notes = 0, reported = 0
    for (const e of weekEvents) {
      const i = info(e)
      sales += i.sales
      hours += i.hours
      overdue += i.missing.length
      notes += i.notes
      if (i.sales > 0) reported++
    }
    return { sales, hours, overdue, notes, reported }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekEvents])

  const attention = weekEvents.filter((e) => !info(e).complete)
  const complete = weekEvents.filter((e) => info(e).complete)
  const shown = tab === 'attention' ? attention : weekEvents

  const name = (id: string) => staff.find((s) => s.id === id)?.name ?? id
  const tname = (id: string | null) => trailerLabel(trailers, id) ?? 'no trailer'
  const chasedTimes = (eventId: string, sid: string) => messages.filter((m) => m.eventId === eventId && m.to === sid && m.kind === 'nudge').map((m) => stamp(m.at))

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 md:px-6">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="text-[16px] font-semibold tracking-tight">
            Reports · Week {weekNumber(ws)} · {weekLabel(ws)}
          </h1>
          <div className="inline-flex overflow-hidden rounded-md border border-[#dcdcd9]">
            <button type="button" aria-label="Previous week" onClick={() => setWeek(addDays(ws, -7))} className="px-2 py-1.5 hover:bg-surface-3"><ChevronLeft /></button>
            <button type="button" aria-label="Next week" onClick={() => setWeek(addDays(ws, 7))} className="border-l border-[#dcdcd9] px-2 py-1.5 hover:bg-surface-3"><ChevronRight /></button>
          </div>
          <div className="flex gap-4">
            {(
              [
                ['attention', `Needs attention · ${attention.length}`],
                ['all', `All · ${weekEvents.length}`],
                ['sales', 'Sales'],
              ] as [Tab, string][]
            ).map(([t, l]) => (
              <button key={t} type="button" onClick={() => setTab(t)} className={cx('border-b-2 px-0.5 py-[7px] text-[13px] font-medium', tab === t ? 'border-ink text-ink' : 'border-transparent text-muted')}>
                {l}
              </button>
            ))}
          </div>
        </div>
        <div className="flex gap-2">
          <Button
            onClick={() => {
              const rows = [['Date', 'Event', 'Trailer', 'Staff', 'Start', 'End', 'Hours', 'Cash', 'EFT', 'Sales', 'Trailer reported', 'Notes', 'Submitted']]
              for (const e of weekEvents)
                for (const sid of e.runSheet.team) {
                  const r = e.reports[sid]
                  rows.push([e.date, e.title, tname(e.runSheet.trailerId), name(sid), r?.start ?? '', r?.end ?? '', r ? ((toMin(r.end) - toMin(r.start)) / 60).toFixed(2) : '', r?.cash != null ? String(r.cash) : '', r?.eft != null ? String(r.eft) : '', r?.sales != null ? String(r.sales) : '', r?.trailer ?? '', r?.notes ?? '', r?.submittedAt ?? ''])
                }
              const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
              const a = document.createElement('a')
              a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
              a.download = `twista-reports-week-${weekNumber(ws)}-${ws}.csv`
              a.click()
            }}
          >
            Export week (CSV)
          </Button>
          <Button
            variant="primary"
            disabled={stats.overdue === 0}
            onClick={() => attention.forEach((e) => info(e).missing.forEach((sid) => chaseReport(e.id, sid)))}
          >
            Chase all overdue {stats.overdue > 0 && <span className="opacity-70">· {stats.overdue}</span>}
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap gap-2.5 px-4 pt-4 pb-1.5 md:px-6">
        <Kpi value={`$${stats.sales.toLocaleString()}`} label={`sales reported · ${stats.reported} of ${weekEvents.length} events`} />
        <Kpi value={`${stats.hours.toFixed(1)} h`} label="crew hours reported" />
        <Kpi value={stats.overdue} label="reports overdue" tone={stats.overdue ? 'bad' : undefined} />
        <Kpi value={stats.notes} label="notes to read" tone={stats.notes ? 'warn' : undefined} />
        <Kpi value={weekEvents.length ? `$${Math.round(stats.sales / Math.max(1, stats.reported)).toLocaleString()}` : '—'} label="avg per reporting event" dashed />
      </div>

      {tab === 'sales' ? (
        <section className="px-4 py-3 md:px-6">
          <div className="overflow-x-auto rounded-[10px] border border-line bg-surface">
            <div className="grid min-w-[700px] grid-cols-[minmax(0,1.6fr)_140px_120px_120px_120px] gap-3 bg-surface-2 px-4 py-2.5 text-[11.5px] font-semibold tracking-[.04em] text-muted uppercase">
              <span>Event</span><span>Date</span><span>Trailer</span><span className="text-right">Hours</span><span className="text-right">Sales</span>
            </div>
            {[...weekEvents].sort((a, b) => info(b).sales - info(a).sales).map((e) => {
              const i = info(e)
              return (
                <div key={e.id} className="grid min-w-[700px] grid-cols-[minmax(0,1.6fr)_140px_120px_120px_120px] gap-3 border-t border-line-2 px-4 py-2.5 text-[13px]">
                  <Link to={`/events/${e.id}`} className="truncate font-medium hover:text-brand">{e.title}</Link>
                  <span className="text-muted">{dayLong(e.date)}</span>
                  <span className="text-muted">{tname(e.runSheet.trailerId)}</span>
                  <span className="text-right tabular-nums">{i.hours ? `${i.hours.toFixed(1)} h` : '—'}</span>
                  <span className={cx('text-right font-semibold tabular-nums', !i.sales && 'font-normal text-muted')}>{i.sales ? `$${i.sales.toLocaleString()}` : 'not in'}</span>
                </div>
              )
            })}
          </div>
        </section>
      ) : (
        <section className="flex flex-col gap-3.5 px-4 py-3 md:px-6">
          {tab === 'attention' && <SectionLabel>Overdue or incomplete · auto-chased once after midnight</SectionLabel>}
          {shown.length === 0 && <p className="rounded-[10px] border border-dashed border-line px-4 py-10 text-center text-muted">All reports are in for this week. 🎉</p>}
          {shown.map((e) => {
            const i = info(e)
            const isOpen = open[e.id] ?? !i.complete
            return (
              <div key={e.id} className="overflow-hidden rounded-[10px] border border-line bg-surface">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 md:grid-cols-[minmax(0,1fr)_130px_110px_150px_36px]">
                  <span className="min-w-0">
                    <Link to={`/events/${e.id}`} className="block truncate text-[13.5px] font-medium hover:text-brand">{e.title}</Link>
                    <span className="block text-xs text-muted">
                      {dayLong(e.date)} · {fmtRange(e.start, e.end)} · {tname(e.runSheet.trailerId)}
                    </span>
                  </span>
                  <span className="hidden text-[12.5px] text-muted md:block">
                    Sales <b className="font-semibold text-ink tabular-nums">{i.sales ? `$${i.sales.toLocaleString()}` : '—'}</b>
                  </span>
                  <span className="hidden text-[12.5px] text-muted md:block">
                    Hours <b className="font-semibold text-ink">{i.complete ? `${i.hours.toFixed(1)} h` : `${e.runSheet.team.length - i.missing.length} of ${e.runSheet.team.length}`}</b>
                  </span>
                  <span className="hidden md:block">
                    {i.complete ? (
                      <Chip tone="ok">Complete{i.notes ? ` · ${i.notes} note${i.notes > 1 ? 's' : ''}` : ''}</Chip>
                    ) : i.daysOver <= 0 ? (
                      <Chip tone="warn">Due tonight</Chip>
                    ) : (
                      <Chip tone="bad">{i.missing.length} missing · {i.daysOver} day{i.daysOver > 1 ? 's' : ''}</Chip>
                    )}
                  </span>
                  <button type="button" aria-label={isOpen ? 'Collapse' : 'Expand'} onClick={() => setOpen({ ...open, [e.id]: !isOpen })} className={cx('rounded p-1 text-muted hover:bg-surface-3', isOpen && 'rotate-180')}>
                    <ChevronDown />
                  </button>
                </div>
                {isOpen && (
                  <div className="bg-surface-2">
                    {e.runSheet.team.map((sid) => {
                      const r = e.reports[sid]
                      const chased = chasedTimes(e.id, sid)
                      return (
                        <div key={sid} className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3 border-t border-line-2 px-4 py-2 pl-7 text-[12.5px] md:grid-cols-[28px_150px_110px_70px_minmax(0,1fr)_90px]">
                          <Avatar name={name(sid)} src={staff.find((s) => s.id === sid)?.photoUrl} size={28} />
                          <span className="truncate font-medium">{name(sid)}</span>
                          <span className="hidden tabular-nums text-muted md:block">{r ? fmtRange(r.start, r.end) : 'No report'}</span>
                          <span className="hidden tabular-nums md:block">{r ? `${((toMin(r.end) - toMin(r.start)) / 60).toFixed(1)} h` : '—'}</span>
                          <span className={cx('hidden truncate md:block', r ? 'text-[#1f7a3e]' : 'text-[#8a5a00]')}>
                            {r
                              ? `Submitted ${stamp(r.submittedAt)}${r.cash != null && r.eft != null ? ` · cash $${r.cash.toLocaleString()} · EFT $${r.eft.toLocaleString()}` : r.sales ? ` · $${r.sales.toLocaleString()}` : ''}${r.trailer ? ` · ${r.trailer}` : ''}${r.notes ? ` · "${r.notes}"` : ''}`
                              : chased.length ? `Chased ${chased.join(', ')}` : 'Not chased yet'}
                          </span>
                          <span className="flex justify-end gap-1.5">
                            {!r && (
                              <>
                                <Button size="sm" onClick={() => chaseReport(e.id, sid)}>Chase</Button>
                                <Link to={`/r/${e.crewTokens?.[sid] ?? ''}`} className="inline-flex h-7 items-center rounded-md border border-[#dcdcd9] px-2 text-xs font-medium text-ink-2 hover:border-[#b8b8b4]" title="Open the staff form">
                                  Form
                                </Link>
                              </>
                            )}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
          {tab === 'attention' && complete.length > 0 && (
            <>
              <SectionLabel>Complete · {complete.length} events</SectionLabel>
              {complete.slice(0, 4).map((e) => {
                const i = info(e)
                return (
                  <div key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-[10px] border border-line bg-surface px-4 py-3 md:grid-cols-[minmax(0,1fr)_130px_110px_150px]">
                    <span className="min-w-0">
                      <Link to={`/events/${e.id}`} className="block truncate text-[13.5px] font-medium hover:text-brand">{e.title}</Link>
                      <span className="block text-xs text-muted">{dayLong(e.date)} · {tname(e.runSheet.trailerId)}</span>
                    </span>
                    <span className="hidden text-[12.5px] text-muted md:block">Sales <b className="font-semibold text-ink tabular-nums">${i.sales.toLocaleString()}</b></span>
                    <span className="hidden text-[12.5px] text-muted md:block">Hours <b className="font-semibold text-ink">{i.hours.toFixed(1)} h</b></span>
                    <Chip tone="ok">Complete{i.notes ? ` · ${i.notes} note${i.notes > 1 ? 's' : ''}` : ''}</Chip>
                  </div>
                )
              })}
              {complete.length > 4 && <p className="text-xs text-muted">{complete.length - 4} more under "All"</p>}
            </>
          )}
        </section>
      )}
    </div>
  )
}
