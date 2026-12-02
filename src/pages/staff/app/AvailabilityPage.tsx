import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { cx } from '../../../components/ui'
import type { Avail, Slot } from '../../../data/types'
import { SLOTS, slotsOf, toAvail } from '../../../lib/avail'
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
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const days = weekDays(ws)

  useEffect(() => {
    setV(null)
    setErr(null)
    staffApi
      .availability(token, ws)
      .then((d) => {
        setV(d)
        setPicked(d?.days ?? Object.fromEntries(weekDays(ws).map((x) => [x, 'yes' as Avail])))
        setSent(!!d?.days)
      })
      .catch((e) => setErr((e as Error).message))
  }, [token, ws])

  const yes = days.filter((d) => slotsOf(picked[d]).length > 0).length
  const set = (d: string, slots: Slot[]) => {
    setPicked({ ...picked, [d]: toAvail(slots) })
    setSent(false)
  }
  const label = ws === thisWeek ? 'This week' : ws === addDays(thisWeek, 7) ? 'Next week' : `In ${Math.round((parse(ws).getTime() - parse(thisWeek).getTime()) / 604800000)} weeks`
  const asked = ws === home.next_week.week_start && home.next_week.asked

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
          <p className="rounded-xl bg-ok-tint px-3.5 py-2.5 text-[13.5px] font-medium text-ok-ink">✓ Sent. You're free {yes} day{yes === 1 ? '' : 's'}. You can change it any time.</p>
        ) : (
          <p className="px-1 text-[13.5px] text-muted">Tap a day for all day or off. Or just pick the times you're free.</p>
        )}

        {!v && !err && <div className="flex justify-center py-10 text-muted"><Spinner /></div>}
        {v && (
          <div className="flex flex-col gap-1 rounded-[18px] border border-line bg-surface p-1.5">
            {days.map((d) => {
              const have = slotsOf(picked[d])
              const all = have.length === SLOTS.length
              const rostered = v.rostered?.[d]
              const x = parse(d)
              const past = d < home.today
              const locked = !!rostered || past
              return (
                <div key={d} className={cx('rounded-[14px] px-2 pt-1 pb-2', rostered ? 'bg-surface-3' : all ? 'bg-ok-tint' : have.length ? 'bg-[#eef9f1]' : 'bg-surface', past && 'opacity-50')}>
                  <button
                    type="button"
                    disabled={locked}
                    aria-label={`${DAY_FULL[x.getDay()]}: ${all ? 'switch off' : 'all day'}`}
                    onClick={() => set(d, all ? [] : SLOTS.map((z) => z.key))}
                    className="flex min-h-[52px] w-full items-center gap-3 px-1.5 text-left"
                  >
                    <span
                      className={cx(
                        'inline-flex size-[30px] shrink-0 items-center justify-center rounded-full text-[15px] font-extrabold',
                        rostered ? 'bg-ink text-[10px] text-yellow' : all ? 'bg-ok text-white' : have.length ? 'border-2 border-ok text-ok' : 'border-2 border-[#c9c9c5] text-transparent',
                      )}
                    >
                      {rostered ? 'ON' : all ? '✓' : have.length ? '½' : '✓'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cx('block text-[16px] font-bold', !have.length && !rostered && 'text-muted')}>{DAY_FULL[x.getDay()]}</span>
                      <span className="block truncate text-[13px] text-muted">{dayMonth(d)}{rostered ? ` · ${rostered}` : ''}</span>
                    </span>
                    <span className={cx('shrink-0 text-right text-[13px] font-bold', rostered ? 'text-ink' : have.length ? 'text-ok-ink' : 'text-muted')}>
                      {rostered ? 'Rostered' : all ? 'All day' : have.length ? 'Part day' : "Can't"}
                    </span>
                  </button>
                  {!rostered && (
                    <div className="grid grid-cols-3 gap-1.5">
                      {SLOTS.map((z) => {
                        const on = have.includes(z.key)
                        return (
                          <button
                            key={z.key}
                            type="button"
                            disabled={locked}
                            aria-pressed={on}
                            onClick={() => set(d, on ? have.filter((k) => k !== z.key) : [...have, z.key])}
                            className={cx(
                              'flex min-h-[48px] min-w-0 flex-col items-center justify-center rounded-xl border px-1 leading-tight',
                              on ? 'border-ok bg-ok text-white' : 'border-line bg-surface text-ink-2',
                            )}
                          >
                            <span className="text-[14px] font-bold">{z.label}</span>
                            <span className={cx('text-[11px]', on ? 'text-white/85' : 'text-muted')}>{z.hint}</span>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {err && <p className="px-1 text-[13px] text-bad-ink">Couldn't load or save: {err}</p>}
        <Btn
          variant="dark"
          busy={busy} disabled={!v}
          className="h-[60px] text-[17px]"
          onClick={async () => {
            setBusy(true)
            try {
              await staffApi.setAvailability(token, ws, picked)
              setSent(true)
              setErr(null)
              void refresh()
            } catch (e) {
              setErr((e as Error).message)
            }
            setBusy(false)
          }}
        >
          {busy ? <Spinner /> : sent ? 'Update' : `Send · ${yes} day${yes === 1 ? '' : 's'}`}
        </Btn>
        <p className="text-center text-[12.5px] text-muted">We roster from this, so keep it honest 🙏</p>
      </div>
    </>
  )
}
