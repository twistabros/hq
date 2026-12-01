import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { findGenerator, useStore } from '../../store/useStore'
import { dayFull, fromMin, toMin } from '../../lib/date'
import { cx } from '../../components/ui'
import { PButton, PCard, PLabel, StaffShell } from './StaffShell'

export function ReportSubmitPage() {
  const { eventId = '', staffId = '' } = useParams()
  const events = useStore((s) => s.events)
  const staff = useStore((s) => s.staff)
  const submitReport = useStore((s) => s.submitReport)
  const markReturned = useStore((s) => s.markEquipmentReturned)
  const equipment = useStore((s) => s.equipment)
  const event = events.find((e) => e.id === eventId)
  const me = staff.find((s) => s.id === staffId)
  const existing = event?.reports[staffId]
  const [start, setStart] = useState(existing?.start ?? event?.runSheet.leave ?? event?.start ?? '09:00')
  const [end, setEnd] = useState(existing?.end ?? (event ? fromMin(toMin(event.end) + 30) : '17:00'))
  const [sales, setSales] = useState(existing ? String(existing.sales) : '')
  const [notes, setNotes] = useState(existing?.notes ?? '')
  const [genBack, setGenBack] = useState(true)
  const [done, setDone] = useState(false)

  if (!event || !me) return <div className="p-8 text-muted">Unknown link. <Link to="/" className="underline">HQ</Link></div>

  const gen = findGenerator(equipment, event.runSheet.generatorId)
  const isLead = me.roles.includes('lead') || !event.runSheet.team.some((id) => staff.find((s) => s.id === id)?.roles.includes('lead'))
  const hours = Math.max(0, (toMin(end) - toMin(start)) / 60)
  const inputCls = 'h-12 w-full rounded-xl border border-[#dcdcd9] bg-surface px-3.5 text-[16px] outline-none focus:border-ink'

  return (
    <StaffShell
      kicker="after the event"
      header={
        <>
          <p className="text-[13px] opacity-75">How did it go, {me.name.split(' ')[0]}?</p>
          <h1 className="mt-1 text-[22px] leading-tight font-bold tracking-tight">{event.title}</h1>
          <p className="mt-1.5 text-[15px] font-medium">{dayFull(event.date)}</p>
        </>
      }
    >
      {done || existing ? (
        <PCard className="flex-row items-center gap-3 border-[#b9e6c6] bg-ok-tint">
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-ok text-lg text-white">✓</span>
          <span>
            <span className="block text-[15px] font-semibold">Report sent</span>
            <span className="text-[13px] text-ok-ink">{hours.toFixed(1)} h{sales ? ` · $${Number(sales).toLocaleString()}` : ''}. Thanks! <Link to={`/me/${me.id}`} className="underline">My shifts</Link></span>
          </span>
        </PCard>
      ) : (
        <p className="px-1 text-sm text-ink-2">30 seconds. Times are pre-filled from the roster, fix them if they're off.</p>
      )}

      <PCard>
        <PLabel>Your hours</PLabel>
        <div className="grid grid-cols-2 gap-2.5">
          <label className="flex flex-col gap-1 text-xs text-muted">Started<input type="time" className={inputCls} value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label className="flex flex-col gap-1 text-xs text-muted">Finished<input type="time" className={inputCls} value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        </div>
        <p className="text-sm text-muted">= <b className="font-semibold text-ink">{hours.toFixed(1)} hours</b> including the drive from the warehouse</p>
      </PCard>

      <PCard>
        <PLabel right={!isLead && <span className="text-[11px] normal-case tracking-normal">lead usually does this</span>}>Sales</PLabel>
        <label className="flex items-center gap-2 rounded-xl border border-[#dcdcd9] bg-surface px-3.5">
          <span className="text-[18px] text-muted">$</span>
          <input inputMode="decimal" placeholder="0" className="h-12 flex-1 bg-transparent text-[20px] font-semibold outline-none" value={sales} onChange={(e) => setSales(e.target.value.replace(/[^\d.]/g, ''))} />
        </label>
        <p className="text-xs text-muted">Total from Eftpos + cash. Leave blank if someone else is sending it.</p>
      </PCard>

      {gen && (
        <PCard>
          <PLabel>Generator</PLabel>
          <label className="flex items-center gap-3 text-[15px]">
            <input type="checkbox" className="size-6 accent-ink" checked={genBack} onChange={(e) => setGenBack(e.target.checked)} />
            {gen.name} is back in the warehouse
          </label>
          {!genBack && <p className="text-[13px] text-bad-ink">It has to come home tonight. Musti will see it's out.</p>}
        </PCard>
      )}

      <PCard>
        <PLabel>Notes</PLabel>
        <textarea rows={3} placeholder="Ran out of anything? Problems with the trailer? Anything Musti should know." className={cx(inputCls, 'h-auto resize-y py-3 text-[15px]')} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </PCard>

      <PButton
        variant="dark"
        disabled={done}
        onClick={() => {
          submitReport(event.id, me.id, { start, end, sales: Number(sales) || 0, notes })
          if (gen && genBack) markReturned(gen.id)
          setDone(true)
        }}
      >
        {existing ? 'Update report' : 'Submit report'}
      </PButton>
    </StaffShell>
  )
}
