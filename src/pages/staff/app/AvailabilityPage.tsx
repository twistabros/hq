import { useEffect, useState } from 'react'
import { cx } from '../../../components/ui'
import type { Avail } from '../../../data/types'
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
  const [ws, setWs] = useState(home.next_week.week_start)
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

  const yes = days.filter((d) => picked[d] === 'yes').length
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
            <div className="text-[12.5px] text-muted">{label}{asked && ' · Musti asked Monday'}</div>
          </div>
          <button type="button" aria-label="Next week" disabled={ws >= addDays(thisWeek, 21)} onClick={() => setWs(addDays(ws, 7))} className="inline-flex size-11 items-center justify-center rounded-xl border border-line bg-surface disabled:opacity-40">
            <Chev />
          </button>
        </div>

        {sent ? (
          <p className="rounded-xl bg-ok-tint px-3.5 py-2.5 text-[13.5px] font-medium text-ok-ink">✓ Sent. {yes} day{yes === 1 ? '' : 's'} free. You can change it any time.</p>
        ) : (
          <p className="px-1 text-[13.5px] text-muted">Tap a day to switch it on or off.</p>
        )}

        {!v && !err && <div className="flex justify-center py-10 text-muted"><Spinner /></div>}
        {v && (
          <div className="flex flex-col gap-1 rounded-[18px] border border-line bg-surface p-1.5">
            {days.map((d) => {
              const on = picked[d] === 'yes'
              const rostered = v.rostered?.[d]
              const x = parse(d)
              const past = d < home.today
              return (
                <button
                  key={d}
                  type="button"
                  disabled={!!rostered || past}
                  onClick={() => {
                    setPicked({ ...picked, [d]: on ? 'no' : 'yes' })
                    setSent(false)
                  }}
                  className={cx('flex min-h-[60px] items-center gap-3.5 rounded-[14px] px-3.5 text-left', rostered ? 'bg-surface-3' : on ? 'bg-ok-tint' : 'bg-surface', past && 'opacity-50')}
                >
                  <span
                    className={cx(
                      'inline-flex size-[30px] shrink-0 items-center justify-center rounded-full text-[15px] font-extrabold',
                      rostered ? 'bg-ink text-[10px] text-yellow' : on ? 'bg-ok text-white' : 'border-2 border-[#c9c9c5] text-transparent',
                    )}
                  >
                    {rostered ? 'ON' : '✓'}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cx('block text-[16px] font-bold', !on && !rostered && 'text-muted')}>{DAY_FULL[x.getDay()]}</span>
                    <span className="block truncate text-[13px] text-muted">{dayMonth(d)}{rostered ? ` · ${rostered}` : ''}</span>
                  </span>
                  <span className={cx('text-[13px] font-bold', rostered ? 'text-ink' : on ? 'text-ok-ink' : 'text-muted')}>{rostered ? 'Rostered' : on ? 'Can work' : "Can't"}</span>
                </button>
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
        <p className="text-center text-[12.5px] text-muted">Musti rosters from this, so keep it honest 🙏</p>
      </div>
    </>
  )
}
