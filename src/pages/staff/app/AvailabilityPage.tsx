import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { cx } from '../../../components/ui'
import type { Avail, Slot, UsualWeek } from '../../../data/types'
import { SLOTS, dowOf, fmtT, fromUsual, partHint, partsOf, setTimes, timeChoices, toggle } from '../../../lib/avail'
import { DAY_FULL, addDays, dayMonth, parse, weekDays, weekLabel, weekStart } from '../../../lib/date'
import { staffApi, type AvailabilityView } from '../../../lib/staffApi'
import { useStaff } from './StaffApp'
import { Btn, Spinner } from './ui'

const Chev = ({ left }: { left?: boolean }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={left ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} />
  </svg>
)

export function AvailabilityPage() {
  const { home, token, refresh } = useStaff()
  const thisWeek = weekStart(home.today)
  const [params] = useSearchParams()
  const asked0 = params.get('week')
  const [ws, setWs] = useState(() => {
    const w = asked0 ? weekStart(asked0) : home.next_week.week_start
    return w < thisWeek ? thisWeek : w > addDays(thisWeek, 21) ? home.next_week.week_start : w
  })
  const [v, setV] = useState<AvailabilityView | null>(null)
  const [picked, setPicked] = useState<Record<string, Avail>>({})
  const [fromUsualWeek, setFromUsualWeek] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const days = weekDays(ws)

  useEffect(() => {
    setV(null)
    setErr(null)
    setOpen(null)
    staffApi
      .availability(token, ws)
      .then((d) => {
        setV(d)
        const usual = d?.usual && Object.keys(d.usual).length ? d.usual : null
        setPicked(d?.days ?? fromUsual(weekDays(ws), usual))
        setFromUsualWeek(!d?.days && !!usual)
        setSent(!!d?.days)
      })
      .catch((e) => setErr((e as Error).message))
  }, [token, ws])

  const yes = days.filter((d) => partsOf(picked[d]).length > 0).length
  const set = (d: string, a: Avail) => {
    setPicked({ ...picked, [d]: a })
    setSent(false)
  }
  const label = ws === thisWeek ? 'This week' : ws === addDays(thisWeek, 7) ? 'Next week' : `In ${Math.round((parse(ws).getTime() - parse(thisWeek).getTime()) / 604800000)} weeks`
  const asked = ws === home.next_week.week_start && home.next_week.asked

  const send = async () => {
    setBusy(true)
    try {
      const all: Record<string, Avail> = Object.fromEntries(days.map((d) => [d, picked[d] ?? 'no']))
      // the days they could change become their usual for that day of the week
      const usual: UsualWeek = Object.fromEntries(days.filter((d) => !v?.rostered?.[d] && d >= home.today).map((d) => [dowOf(d), all[d]]))
      await staffApi.setAvailability(token, ws, all, usual)
      setSent(true)
      setOpen(null)
      setErr(null)
      void refresh()
    } catch (e) {
      setErr((e as Error).message)
    }
    setBusy(false)
  }

  return (
    <>
      <h1 className="hidden text-[32px] font-extrabold tracking-tight lg:block">Availability</h1>
      <div className="flex max-w-xl flex-col gap-3">
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Previous week" disabled={ws <= thisWeek} onClick={() => setWs(addDays(ws, -7))} className="inline-flex size-11 items-center justify-center rounded-xl border border-line bg-surface disabled:opacity-40">
            <Chev left />
          </button>
          <div className="flex-1 text-center">
            <div className="text-[18px] font-extrabold">{weekLabel(ws)}</div>
            <div className="text-[12.5px] text-muted">{label}{asked && ' · asked Monday'}</div>
          </div>
          <button type="button" aria-label="Next week" disabled={ws >= addDays(thisWeek, 21)} onClick={() => setWs(addDays(ws, 7))} className="inline-flex size-11 items-center justify-center rounded-xl border border-line bg-surface disabled:opacity-40">
            <Chev />
          </button>
        </div>

        {sent ? (
          <p className="rounded-xl bg-ok-tint px-3.5 py-2.5 text-[13.5px] font-medium text-ok-ink">✓ Sent, and saved as your usual week. You're free {yes} day{yes === 1 ? '' : 's'}. You can change it any time.</p>
        ) : fromUsualWeek ? (
          <p className="rounded-xl bg-warn-tint px-3.5 py-2.5 text-[13.5px] font-medium text-warn-ink">Filled in from your usual week. Check it, change anything that's different, then send.</p>
        ) : (
          <p className="px-1 text-[13.5px] text-muted">Tap a day for all day or off. Or pick the parts you're free, and set exact times if you need to.</p>
        )}

        {!v && !err && <div className="flex justify-center py-10 text-muted"><Spinner /></div>}
        {v && (
          <div className="flex flex-col gap-1 rounded-[18px] border border-line bg-surface p-1.5">
            {days.map((d) => {
              const parts = partsOf(picked[d])
              const all = picked[d] === 'yes'
              const rostered = v.rostered?.[d]
              const x = parse(d)
              const past = d < home.today
              const locked = !!rostered || past
              const custom = parts.some((p) => p.custom)
              return (
                <div key={d} className={cx('rounded-[14px] px-2 pt-1 pb-2', rostered ? 'bg-surface-3' : all ? 'bg-ok-tint' : parts.length ? 'bg-[#eef9f1]' : 'bg-surface', past && 'opacity-50')}>
                  <button
                    type="button"
                    disabled={locked}
                    aria-label={`${DAY_FULL[x.getDay()]}: ${all ? 'switch off' : 'all day'}`}
                    onClick={() => {
                      set(d, all ? 'no' : 'yes')
                      if (open === d) setOpen(null)
                    }}
                    className="flex min-h-[52px] w-full items-center gap-3 px-1.5 text-left"
                  >
                    <span
                      className={cx(
                        'inline-flex size-[30px] shrink-0 items-center justify-center rounded-full text-[15px] font-extrabold',
                        rostered ? 'bg-ink text-[10px] text-yellow' : all ? 'bg-ok text-white' : parts.length ? 'border-2 border-ok text-ok' : 'border-2 border-[#c9c9c5] text-transparent',
                      )}
                    >
                      {rostered ? 'ON' : all ? '✓' : parts.length ? '½' : '✓'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cx('block text-[16px] font-bold', !parts.length && !rostered && 'text-muted')}>{DAY_FULL[x.getDay()]}</span>
                      <span className="block truncate text-[13px] text-muted">{dayMonth(d)}{rostered ? ` · ${rostered}` : ''}</span>
                    </span>
                    <span className={cx('shrink-0 text-right text-[13px] font-bold', rostered ? 'text-ink' : parts.length ? 'text-ok-ink' : 'text-muted')}>
                      {rostered ? 'Rostered' : all ? 'All day' : parts.length ? 'Part day' : "Can't"}
                    </span>
                  </button>
                  {!rostered && (
                    <>
                      <div className="grid grid-cols-3 gap-1.5">
                        {SLOTS.map((z) => {
                          const p = parts.find((q) => q.slot === z.key)
                          return (
                            <button
                              key={z.key}
                              type="button"
                              disabled={locked}
                              aria-pressed={!!p}
                              onClick={() => set(d, toggle(picked[d], z.key))}
                              className={cx(
                                'flex min-h-[48px] min-w-0 flex-col items-center justify-center rounded-xl border px-1 leading-tight',
                                p ? 'border-ok bg-ok text-white' : 'border-line bg-surface text-ink-2',
                              )}
                            >
                              <span className="text-[14px] font-bold">{z.label}</span>
                              <span className={cx('text-[11px]', p ? 'text-white/85' : 'text-muted', p?.custom && 'font-bold text-white')}>{partHint(p, z.key)}</span>
                            </button>
                          )
                        })}
                      </div>
                      {!locked && parts.length > 0 && (
                        <button
                          type="button"
                          aria-expanded={open === d}
                          onClick={() => setOpen(open === d ? null : d)}
                          className="mt-1.5 flex w-full items-center justify-center gap-1.5 py-1.5 text-[13px] font-semibold text-ink-2"
                        >
                          <ClockI />
                          {open === d ? 'Done' : custom ? 'Change exact times' : 'Set exact times'}
                        </button>
                      )}
                      {open === d && !locked && (
                        <div className="mt-0.5 flex flex-col gap-2 rounded-xl border border-line bg-surface p-2.5">
                          {parts.map((p) => (
                            <TimeRow key={p.slot} slot={p.slot} from={p.from} to={p.to} onChange={(f, t) => set(d, setTimes(picked[d], p.slot, f, t))} />
                          ))}
                          <p className="px-0.5 text-[12px] text-muted">We'll use these times for {DAY_FULL[x.getDay()]}s from now on.</p>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {err && <p className="px-1 text-[13px] text-bad-ink">Couldn't load or save: {err}</p>}
        <Btn variant="dark" busy={busy} disabled={!v} className="h-[60px] text-[17px]" onClick={send}>
          {busy ? <Spinner /> : sent ? 'Update' : `Send · ${yes} day${yes === 1 ? '' : 's'}`}
        </Btn>
        <p className="text-center text-[12.5px] text-muted">What you send becomes your usual week, so next time it's already filled in.</p>
      </div>
    </>
  )
}

const ClockI = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
)

/** From / to for one part of the day, in half hours inside that part. */
function TimeRow({ slot, from, to, onChange }: { slot: Slot; from: string; to: string; onChange: (from: string, to: string) => void }) {
  const z = SLOTS.find((s) => s.key === slot)!
  const opts = timeChoices(slot)
  const sel = 'h-11 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-[15px] font-semibold'
  return (
    <div className="flex items-center gap-2">
      <span className="w-[76px] shrink-0 text-[13.5px] font-bold">{z.label}</span>
      <select aria-label={`${z.label} from`} className={sel} value={from} onChange={(e) => onChange(e.target.value, e.target.value >= to ? opts[opts.indexOf(e.target.value) + 1] ?? to : to)}>
        {opts.slice(0, -1).map((t) => <option key={t} value={t}>{fmtT(t)}</option>)}
      </select>
      <span className="text-muted">–</span>
      <select aria-label={`${z.label} to`} className={sel} value={to} onChange={(e) => onChange(e.target.value <= from ? opts[opts.indexOf(e.target.value) - 1] ?? from : from, e.target.value)}>
        {opts.slice(1).map((t) => <option key={t} value={t}>{fmtT(t)}</option>)}
      </select>
    </div>
  )
}

