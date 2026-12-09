import { useState } from 'react'
import type { Event, EventType } from '../data/types'
import { useStore, type EventInput } from '../store/useStore'
import { TODAY } from '../lib/date'
import { Button, Field, cx, inputCls } from './ui'
import { AddressInput } from './AddressInput'
import { XIcon } from './icons'

const TYPES: EventType[] = ['Market', 'School', 'Festival', 'Council', 'Corporate', 'Private', 'Cultural']

/** Add or edit an event by hand. Calendar events keep their title/time from Google; everything else is editable. */
export function EventForm({ event, initial, onClose, onSaved }: { event?: Event; /** prefill for a new event (e.g. from an enquiry email) */ initial?: Partial<EventInput>; onClose: () => void; onSaved?: (id: string) => void }) {
  const createEvent = useStore((s) => s.createEvent)
  const updateEvent = useStore((s) => s.updateEvent)
  const deleteEvent = useStore((s) => s.deleteEvent)
  const fromCalendar = event?.source === 'gcal'
  const [f, setF] = useState({
    title: event?.title ?? initial?.title ?? '',
    date: event?.date ?? initial?.date ?? TODAY,
    start: event?.start ?? initial?.start ?? '10:00',
    end: event?.end ?? initial?.end ?? '16:00',
    venue: event?.venue ?? initial?.venue ?? '',
    address: event?.address ?? initial?.address ?? '',
    suburb: event?.suburb ?? initial?.suburb ?? '',
    type: (event?.type ?? initial?.type ?? 'Market') as EventType,
    crowd: event?.crowd != null ? String(event.crowd) : initial?.crowd != null ? String(initial.crowd) : '',
    arrival: event?.arrival ?? '',
    closing: event?.closing ?? '',
    neededCrew: String(event?.neededCrew ?? initial?.neededCrew ?? 2),
    km: String(event?.km ?? ''),
    mins: String(event?.mins ?? ''),
  })
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f, v: string) => setF({ ...f, [k]: v })
  const can = f.title.trim() && f.date && f.start && f.end

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-black/30 p-4 pt-[6vh]" onClick={onClose}>
      <form
        className="w-full max-w-[560px] rounded-xl border border-line bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault()
          if (!can) return
          setBusy(true)
          const patch = {
            title: f.title.trim(), date: f.date, start: f.start, end: f.end, venue: f.venue.trim(), address: f.address.trim(), suburb: f.suburb.trim(), type: f.type,
            crowd: f.crowd ? Number(f.crowd) : null, arrival: f.arrival || f.start, closing: f.closing || f.end, neededCrew: Math.max(1, Number(f.neededCrew) || 2),
            km: Number(f.km) || 0, mins: Number(f.mins) || 0,
          }
          const id = event ? (await updateEvent(event.id, patch), event.id) : await createEvent(patch)
          setBusy(false)
          onSaved?.(id)
          onClose()
        }}
      >
        <div className="flex items-center justify-between border-b border-line-2 px-5 py-3.5">
          <h2 className="text-[15px] font-semibold">{event ? 'Edit event' : 'New event'}</h2>
          <Button variant="ghost" type="button" onClick={onClose} aria-label="Close"><XIcon /></Button>
        </div>
        <div className="grid gap-3 px-5 py-4 sm:grid-cols-2">
          <Field label="Title" className="sm:col-span-2">
            <input className={inputCls} value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Wilandra Rise PS Fun Fair" autoFocus />
            {fromCalendar && <span className="text-[11px] text-muted">You can rename it here. Google Calendar keeps its own title. The date and times still come from Google Calendar.</span>}
          </Field>
          <Field label="Date"><input type="date" className={inputCls} value={f.date} onChange={(e) => set('date', e.target.value)} disabled={fromCalendar} /></Field>
          <Field label="Type">
            <select className={inputCls} value={f.type} onChange={(e) => set('type', e.target.value)}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
          </Field>
          <Field label="Trade from"><input type="time" className={inputCls} value={f.start} onChange={(e) => set('start', e.target.value)} disabled={fromCalendar} /></Field>
          <Field label="Trade until"><input type="time" className={inputCls} value={f.end} onChange={(e) => set('end', e.target.value)} disabled={fromCalendar} /></Field>
          <Field label="Arrival window (from organiser)"><input type="time" className={inputCls} value={f.arrival} onChange={(e) => set('arrival', e.target.value)} /></Field>
          <Field label="Closing time"><input type="time" className={inputCls} value={f.closing} onChange={(e) => set('closing', e.target.value)} /></Field>
          <Field label="Venue" className="sm:col-span-2"><input className={inputCls} value={f.venue} onChange={(e) => set('venue', e.target.value)} placeholder="e.g. Wilandra Rise PS" /></Field>
          <Field label="Address" className="sm:col-span-2">
            <AddressInput value={f.address} placeholder="Start typing the street…" onCommit={(addr) => {
              const parts = addr.split(',').map((x) => x.trim()).filter(Boolean)
              const loc = [...parts].reverse().find((x) => /[A-Za-z]/.test(x) && !/australia/i.test(x) && !/^\d/.test(x)) ?? ''
              const suburb = loc.replace(/\b(VIC|NSW|QLD|SA|WA|TAS|NT|ACT)\b.*$/i, '').trim()
              setF((cur) => ({ ...cur, address: addr, suburb: cur.suburb || suburb, km: '', mins: '' }))
            }} />
          </Field>
          <Field label="Suburb"><input className={inputCls} value={f.suburb} onChange={(e) => set('suburb', e.target.value)} /></Field>
          <Field label="Crew needed"><input type="number" min={1} className={inputCls} value={f.neededCrew} onChange={(e) => set('neededCrew', e.target.value)} /></Field>
          <Field label="Expected crowd"><input type="number" className={inputCls} value={f.crowd} onChange={(e) => set('crowd', e.target.value)} placeholder="optional" /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="km from warehouse"><input type="number" className={inputCls} value={f.km} onChange={(e) => set('km', e.target.value)} placeholder="auto" /></Field>
            <Field label="Drive min"><input type="number" className={inputCls} value={f.mins} onChange={(e) => set('mins', e.target.value)} placeholder="auto" /></Field>
          </div>
          <p className="text-[11.5px] text-muted sm:col-span-2">Leave km and minutes blank to have them worked out from the address (needs the warehouse address set under Automations).</p>
        </div>
        <div className={cx('flex items-center gap-2 border-t border-line-2 px-5 py-3', event ? 'justify-between' : 'justify-end')}>
          {event && (
            <Button
              type="button"
              variant="ghost"
              className="text-bad-ink"
              onClick={() => {
                if (confirm(`Delete "${event.title}"? The crew assignments go with it.`)) {
                  void deleteEvent(event.id)
                  onClose()
                }
              }}
            >
              Delete event
            </Button>
          )}
          <div className="flex gap-2">
            <Button type="button" onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={!can || busy}>{busy ? 'Saving…' : event ? 'Save' : 'Add event'}</Button>
          </div>
        </div>
      </form>
    </div>
  )
}
