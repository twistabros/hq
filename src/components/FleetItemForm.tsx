import { useState } from 'react'
import type { Car, Equipment, Trailer } from '../data/types'
import { useStore } from '../store/useStore'
import { Button, Field, inputCls } from './ui'
import { XIcon } from './icons'

export type FleetTarget = { kind: 'trailer'; item: Trailer } | { kind: 'car'; item: Car } | { kind: 'equipment'; item: Equipment }

/** Edit or delete a trailer, car, generator or light set. */
export function FleetItemForm({ target, onClose }: { target: FleetTarget; onClose: () => void }) {
  const updateTrailer = useStore((s) => s.updateTrailer)
  const updateCar = useStore((s) => s.updateCar)
  const updateEquipment = useStore((s) => s.updateEquipment)
  const deleteTrailer = useStore((s) => s.deleteTrailer)
  const deleteCar = useStore((s) => s.deleteCar)
  const deleteEquipment = useStore((s) => s.deleteEquipment)
  const events = useStore((s) => s.events)

  const [t, setT] = useState<Trailer>(target.kind === 'trailer' ? { ...target.item } : ({} as Trailer))
  const [c, setC] = useState<Car>(target.kind === 'car' ? { ...target.item } : ({} as Car))
  const [q, setQ] = useState<Equipment>(target.kind === 'equipment' ? { ...target.item } : ({} as Equipment))

  const title = target.kind === 'trailer' ? 'Trailer' : target.kind === 'car' ? 'Car' : target.item.kind === 'generator' ? 'Generator' : 'Lights'
  const inUse =
    target.kind === 'trailer'
      ? events.filter((e) => e.runSheet.trailerId === target.item.id && e.date >= new Date().toISOString().slice(0, 10)).length
      : target.kind === 'car'
        ? events.filter((e) => e.runSheet.carId === target.item.id && e.date >= new Date().toISOString().slice(0, 10)).length
        : 0

  const save = () => {
    if (target.kind === 'trailer') updateTrailer(t.id, { name: t.name.trim(), otherBrand: t.otherBrand, needsGenerator: t.needsGenerator !== false, status: t.status, note: t.note || undefined, gasChecked: t.gasChecked, oilChecked: t.oilChecked, tyresChecked: t.tyresChecked, regoDue: t.regoDue, gasCompliance: t.gasCompliance })
    else if (target.kind === 'car') updateCar(c.id, { name: c.name.trim(), tows: c.tows, regoDue: c.regoDue, serviceKm: Number(c.serviceKm) || 0, odometer: Number(c.odometer) || 0, tyres: c.tyres, fuelCard: c.fuelCard })
    else updateEquipment(q.id, { name: q.name.trim(), detail: q.detail, where: q.where, returned: q.returned, fuel: q.fuel || undefined, service: q.service, note: q.note || undefined })
    onClose()
  }
  const remove = () => {
    const name = target.item.name
    if (!confirm(`Delete ${name}?${inUse ? ` It's on ${inUse} upcoming event${inUse > 1 ? 's' : ''}; those run sheets will show no ${target.kind}.` : ''}`)) return
    if (target.kind === 'trailer') deleteTrailer(target.item.id)
    else if (target.kind === 'car') deleteCar(target.item.id)
    else deleteEquipment(target.item.id)
    onClose()
  }
  const date = (label: string, v: string, set: (x: string) => void) => (
    <Field label={label}><input type="date" className={inputCls} value={v || ''} onChange={(e) => set(e.target.value)} /></Field>
  )

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-black/30 p-4 pt-[8vh]" onClick={onClose}>
      <form className="w-full max-w-[520px] rounded-xl border border-line bg-surface shadow-2xl" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); save() }}>
        <div className="flex items-center justify-between border-b border-line-2 px-5 py-3.5">
          <h2 className="text-[15px] font-semibold">{title} · {target.item.name}</h2>
          <Button variant="ghost" type="button" onClick={onClose} aria-label="Close"><XIcon /></Button>
        </div>

        <div className="grid gap-3 px-5 py-4 sm:grid-cols-2">
          {target.kind === 'trailer' && (
            <>
              <Field label="Name" className="sm:col-span-2"><input className={inputCls} value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} autoFocus /></Field>
              <Field label="Status">
                <select className={inputCls} value={t.status} onChange={(e) => setT({ ...t, status: e.target.value as Trailer['status'] })}>
                  <option value="ready">Ready</option><option value="gas-due">Gas check due</option><option value="service">In service</option>
                </select>
              </Field>
              <label className="flex h-8 items-center gap-2 self-end text-[13px]"><input type="checkbox" checked={!!t.otherBrand} onChange={(e) => setT({ ...t, otherBrand: e.target.checked })} />Other brand (Chubby, Alien, Juice)</label>
              <label className="flex h-8 items-center gap-2 text-[13px] sm:col-span-2"><input type="checkbox" checked={t.needsGenerator !== false} onChange={(e) => setT({ ...t, needsGenerator: e.target.checked })} />Needs a generator <span className="text-muted">· untick for setups that run without power</span></label>
              {date('Gas bottle checked', t.gasChecked, (v) => setT({ ...t, gasChecked: v }))}
              {date('Fryer oil changed', t.oilChecked, (v) => setT({ ...t, oilChecked: v }))}
              {date('Tyres & bearings', t.tyresChecked, (v) => setT({ ...t, tyresChecked: v }))}
              {date('Rego due', t.regoDue, (v) => setT({ ...t, regoDue: v }))}
              {date('Gas compliance expires', t.gasCompliance, (v) => setT({ ...t, gasCompliance: v }))}
              <Field label="Note"><input className={inputCls} value={t.note ?? ''} onChange={(e) => setT({ ...t, note: e.target.value })} placeholder="e.g. at Werribee Tyres until Thu" /></Field>
            </>
          )}
          {target.kind === 'car' && (
            <>
              <Field label="Name" className="sm:col-span-2"><input className={inputCls} value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} autoFocus /></Field>
              <Field label="Tows">
                <select className={inputCls} value={c.tows} onChange={(e) => setC({ ...c, tows: e.target.value as Car['tows'] })}>
                  <option value="large">Any trailer</option><option value="small">Small trailers only</option><option value="none">Can't tow</option>
                </select>
              </Field>
              <Field label="Tyres">
                <select className={inputCls} value={c.tyres} onChange={(e) => setC({ ...c, tyres: e.target.value as Car['tyres'] })}><option value="ok">OK</option><option value="worn">Worn</option></select>
              </Field>
              {date('Rego due', c.regoDue, (v) => setC({ ...c, regoDue: v }))}
              <Field label="Fuel card"><input className={inputCls} value={c.fuelCard} onChange={(e) => setC({ ...c, fuelCard: e.target.value })} /></Field>
              <Field label="Odometer (km)"><input type="number" className={inputCls} value={c.odometer} onChange={(e) => setC({ ...c, odometer: Number(e.target.value) })} /></Field>
              <Field label="Next service at (km)"><input type="number" className={inputCls} value={c.serviceKm} onChange={(e) => setC({ ...c, serviceKm: Number(e.target.value) })} /></Field>
            </>
          )}
          {target.kind === 'equipment' && (
            <>
              <Field label="Name" className="sm:col-span-2"><input className={inputCls} value={q.name} onChange={(e) => setQ({ ...q, name: e.target.value })} autoFocus /></Field>
              <Field label="Detail" className="sm:col-span-2"><input className={inputCls} value={q.detail} onChange={(e) => setQ({ ...q, detail: e.target.value })} placeholder="e.g. Honda 2.2 kVA" /></Field>
              <Field label="Where now"><input className={inputCls} value={q.where} onChange={(e) => setQ({ ...q, where: e.target.value })} /></Field>
              <label className="flex h-8 items-center gap-2 self-end text-[13px]"><input type="checkbox" checked={q.returned} onChange={(e) => setQ({ ...q, returned: e.target.checked })} />Back in the warehouse</label>
              {q.kind === 'generator' && <Field label="Fuel"><input className={inputCls} value={q.fuel ?? ''} onChange={(e) => setQ({ ...q, fuel: e.target.value })} placeholder="Full / Half / Empty" /></Field>}
              <Field label="Service">
                <select className={inputCls} value={q.service} onChange={(e) => setQ({ ...q, service: e.target.value as Equipment['service'] })}><option value="ok">OK</option><option value="due">Due</option></select>
              </Field>
              <Field label="Note" className="sm:col-span-2"><input className={inputCls} value={q.note ?? ''} onChange={(e) => setQ({ ...q, note: e.target.value })} placeholder="e.g. 1 bulb out" /></Field>
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-line-2 px-5 py-3">
          <Button type="button" variant="ghost" className="text-bad-ink" onClick={remove}>Delete</Button>
          <div className="flex gap-2">
            <Button type="button" onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary">Save</Button>
          </div>
        </div>
      </form>
    </div>
  )
}
