import { useState } from 'react'
import { staffApi } from '../../lib/staffApi'
import { cx } from '../../components/ui'

/**
 * End-of-day report: trailer, cash, EFT and a note. One short form, nothing else to find.
 * Shown to the first name on the roster once their shift is over (the Today page right after clock-off, the /r link
 * and the "Needs you" list until it's sent). Everyone else on the roster never sees it.
 */
export function EodForm({
  token, trailer: trailer0, cash: cash0, eft: eft0, notes: notes0, needHours, start: start0, end: end0, sent, onDone, compact,
}: {
  token: string
  trailer: string | null | undefined
  cash?: number | null
  eft?: number | null
  notes?: string | null
  /** The shift wasn't clocked, so ask for the hours as well. */
  needHours?: boolean
  start?: string | null
  end?: string | null
  /** Already sent once: the button reads "Update". */
  sent?: boolean
  onDone?: (r: { cash: number; eft: number }) => void
  compact?: boolean
}) {
  const [trailer, setTrailer] = useState(trailer0 ?? '')
  const [cash, setCash] = useState(cash0 != null ? String(cash0) : '')
  const [eft, setEft] = useState(eft0 != null ? String(eft0) : '')
  const [notes, setNotes] = useState(notes0 ?? '')
  const [start, setStart] = useState(start0 ?? '09:00')
  const [end, setEnd] = useState(end0 ?? '17:00')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const money = (v: string) => v.replace(/[^\d.]/g, '').replace(/^(\d*\.\d{0,2}).*$/, '$1')
  const ready = cash !== '' && eft !== '' && !Number.isNaN(Number(cash)) && !Number.isNaN(Number(eft))
  const total = ready ? Number(cash) + Number(eft) : null
  const box = 'h-[52px] w-full rounded-xl border border-[#d6d6d2] bg-surface px-3.5 text-[16px] text-ink outline-none focus:border-ink'
  const label = 'flex flex-col gap-1.5 text-[12.5px] font-semibold text-muted'

  const send = async () => {
    if (!ready || busy) return
    setBusy(true)
    setErr(null)
    try {
      await staffApi.eod(token, { trailer, cash: Number(cash), eft: Number(eft), notes, start: needHours ? start : null, end: needHours ? end : null })
      onDone?.({ cash: Number(cash), eft: Number(eft) })
    } catch (x) {
      setErr((x as Error).message)
    }
    setBusy(false)
  }

  return (
    <div className={cx('flex flex-col', compact ? 'gap-3' : 'gap-3.5')}>
      <label className={label}>
        Trailer
        <input value={trailer} onChange={(e) => setTrailer(e.target.value)} placeholder="Which trailer did you take?" autoCapitalize="words" className={box} />
      </label>
      <div className="grid grid-cols-2 gap-2.5">
        {([['Cash', cash, setCash], ['EFT', eft, setEft]] as const).map(([name, val, set]) => (
          <label key={name} className={label}>
            {name}
            <span className={cx(box, 'flex items-center gap-1.5 px-3')}>
              <span className="text-[18px] text-muted">$</span>
              <input inputMode="decimal" placeholder="0" value={val} onChange={(e) => set(money(e.target.value))} className="min-w-0 flex-1 bg-transparent text-[20px] font-bold text-ink tabular-nums outline-none" />
            </span>
          </label>
        ))}
      </div>
      <p className={cx('-mt-1 text-right text-[13px] tabular-nums', total == null ? 'text-faint' : 'text-muted')}>
        Total <b className="font-bold text-ink">{total == null ? '—' : `$${total.toLocaleString(undefined, { minimumFractionDigits: total % 1 ? 2 : 0, maximumFractionDigits: 2 })}`}</b>
      </p>
      {needHours && (
        <div className="grid grid-cols-2 gap-2.5">
          <label className={label}>Started<input type="time" className={box} value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label className={label}>Finished<input type="time" className={box} value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        </div>
      )}
      <label className={label}>
        Notes
        <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything you'd like to mention about this event?" className={cx(box, 'h-auto resize-none py-3 text-[15px] leading-relaxed')} />
      </label>
      {err && <p className="text-[13px] text-bad-ink">Couldn't send: {err}</p>}
      <button
        type="button"
        onClick={() => void send()}
        disabled={!ready || busy}
        className={cx(
          'flex h-14 w-full items-center justify-center rounded-[14px] border text-[16px] font-bold transition-colors',
          ready && !busy ? 'border-ink bg-ink text-white active:bg-ink-2' : 'cursor-not-allowed border-[#ececea] bg-[#ececea] text-muted',
        )}
      >
        {busy ? 'Sending…' : sent ? 'Update report' : 'Send report'}
      </button>
      {!ready && <p className="-mt-1 text-center text-[12.5px] text-muted">Put 0 in cash or EFT if there was none.</p>}
    </div>
  )
}
