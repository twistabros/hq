import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { dayFull, fromMin, toMin } from '../../lib/date'
import { staffApi, t5, type ShiftView } from '../../lib/staffApi'
import { cx } from '../../components/ui'
import { PButton, PCard, PLabel, StaffShell } from './StaffShell'
import { Bad, Wait } from './ShiftPage'
import { EodForm } from './EodForm'

export function ReportSubmitPage() {
  const { token = '' } = useParams()
  const [v, setV] = useState<ShiftView | null | undefined>(undefined)
  const [err, setErr] = useState<string | null>(null)
  const [start, setStart] = useState('09:00')
  const [end, setEnd] = useState('17:00')
  const [sales, setSales] = useState('')
  const [notes, setNotes] = useState('')
  const [genBack, setGenBack] = useState(true)
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const [eodSent, setEodSent] = useState<{ cash: number; eft: number } | null>(null)

  useEffect(() => {
    staffApi
      .shift(token)
      .then((d) => {
        setV(d)
        if (!d) return
        const c = d.crew
        setStart(t5(c.report_start) ?? t5(d.event.leave_time) ?? t5(d.event.start_time) ?? '09:00')
        setEnd(t5(c.report_end) ?? fromMin(toMin(t5(d.event.end_time) ?? '17:00') + 30))
        setSales(c.report_sales != null ? String(c.report_sales) : '')
        setNotes(c.report_notes ?? '')
        setDone(!!c.report_submitted_at)
        if (c.report_eod_at && c.report_cash != null && c.report_eft != null) setEodSent({ cash: c.report_cash, eft: c.report_eft })
      })
      .catch((e) => setErr(e.message))
  }, [token])

  if (v === undefined && !err) return <Wait />
  if (!v) return <Bad reason={err} />

  const { event: e, me } = v
  const hasGen = !!e.generator && !/^no\b/i.test(e.generator)
  const hours = Math.max(0, (toMin(end) - toMin(start)) / 60)
  const inputCls = 'h-12 w-full rounded-xl border border-[#dcdcd9] bg-surface px-3.5 text-[16px] outline-none focus:border-ink'
  const money = (n: number) => '$' + n.toLocaleString(undefined, { maximumFractionDigits: 2 })

  // First name on the roster: the end-of-day report (trailer, cash, EFT, notes) instead of the hours form.
  if (v.crew.eod_required) {
    const c = v.crew
    return (
      <StaffShell
        kicker="end of day"
        header={
          <>
            <p className="text-[13px] opacity-75">How did it go, {me.name.split(' ')[0]}?</p>
            <h1 className="mt-1 text-[22px] leading-tight font-bold tracking-tight">{e.title}</h1>
            <p className="mt-1.5 text-[15px] font-medium">{dayFull(e.date)}</p>
          </>
        }
      >
        {eodSent ? (
          <PCard className="flex-row items-center gap-3 border-[#b9e6c6] bg-ok-tint">
            <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-ok text-lg text-white">✓</span>
            <span>
              <span className="block text-[15px] font-semibold">Report sent</span>
              <span className="text-[13px] text-ok-ink">Cash {money(eodSent.cash)} · EFT {money(eodSent.eft)}. Thanks! <Link to={'/me/' + me.link_token} className="underline">My shifts</Link></span>
            </span>
          </PCard>
        ) : (
          <p className="px-1 text-sm text-ink-2">Trailer, cash and EFT for the day, plus anything we should know. 30 seconds.</p>
        )}
        <PCard>
          <PLabel>End-of-day report</PLabel>
          <EodForm
            token={token}
            trailer={c.report_trailer ?? e.trailer_name}
            cash={c.report_cash}
            eft={c.report_eft}
            notes={c.report_notes}
            needHours={!c.clock_off_at}
            start={start}
            end={end}
            sent={!!eodSent}
            onDone={(r) => { setEodSent(r); setDone(true); window.scrollTo({ top: 0, behavior: 'smooth' }) }}
            compact
          />
        </PCard>
      </StaffShell>
    )
  }

  return (
    <StaffShell
      kicker="after the event"
      header={
        <>
          <p className="text-[13px] opacity-75">How did it go, {me.name.split(' ')[0]}?</p>
          <h1 className="mt-1 text-[22px] leading-tight font-bold tracking-tight">{e.title}</h1>
          <p className="mt-1.5 text-[15px] font-medium">{dayFull(e.date)}</p>
        </>
      }
    >
      {done ? (
        <PCard className="flex-row items-center gap-3 border-[#b9e6c6] bg-ok-tint">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-ok text-lg text-white">✓</span>
          <span>
            <span className="block text-[15px] font-semibold">Report sent</span>
            <span className="text-[13px] text-ok-ink">{hours.toFixed(1)} h. Thanks! <Link to={`/me/${me.link_token}`} className="underline">My shifts</Link></span>
          </span>
        </PCard>
      ) : (
        <p className="px-1 text-sm text-ink-2">30 seconds. Times are pre-filled from the roster, fix them if they're off.</p>
      )}

      <PCard>
        <PLabel>Your hours</PLabel>
        <div className="grid grid-cols-2 gap-2.5">
          <label className="flex flex-col gap-1 text-xs text-muted">Started<input type="time" className={inputCls} value={start} onChange={(x) => setStart(x.target.value)} /></label>
          <label className="flex flex-col gap-1 text-xs text-muted">Finished<input type="time" className={inputCls} value={end} onChange={(x) => setEnd(x.target.value)} /></label>
        </div>
        <p className="text-sm text-muted">= <b className="font-semibold text-ink">{hours.toFixed(1)} hours</b> including the drive from the warehouse</p>
      </PCard>

      {hasGen && (
        <PCard>
          <PLabel>Generator</PLabel>
          <label className="flex items-center gap-3 text-[15px]">
            <input type="checkbox" className="size-6 accent-ink" checked={genBack} onChange={(x) => setGenBack(x.target.checked)} />
            {e.generator} is back in the warehouse
          </label>
          {!genBack && <p className="text-[13px] text-bad-ink">It has to come home tonight. We'll see it's out.</p>}
        </PCard>
      )}

      <PCard>
        <PLabel>Notes</PLabel>
        <textarea rows={3} placeholder="Ran out of anything? Problems with the trailer? Anything we should know." className={cx(inputCls, 'h-auto resize-y py-3 text-[15px]')} value={notes} onChange={(x) => setNotes(x.target.value)} />
      </PCard>

      {err && <p className="px-1 text-[12.5px] text-bad-ink">Couldn't save: {err}</p>}
      <PButton
        variant="dark"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            await staffApi.report(token, { start, end, sales: Number(sales) || 0, notes, generatorBack: hasGen ? genBack : null })
            setDone(true)
            setErr(null)
          } catch (x) {
            setErr((x as Error).message)
          }
          setBusy(false)
        }}
      >
        {busy ? 'Sending…' : done ? 'Update report' : 'Submit report'}
      </PButton>
    </StaffShell>
  )
}
