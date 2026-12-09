import { useMemo, useState } from 'react'
import { Link, NavLink, useParams } from 'react-router-dom'
import { findGenerator, trailerLabel, trailerSlots, useStore } from '../../store/useStore'
import { TODAY, addDays, dayMonth, dayShort, weekDays, weekStart } from '../../lib/date'
import { Button, Card, CardHeader, Chip, Field, Kpi, SectionLabel, Tag, cx, inputCls } from '../../components/ui'
import { CarIcon, GeneratorIcon, LightIcon, TrailerIcon } from '../../components/icons'
import { FleetItemForm, type FleetTarget } from '../../components/FleetItemForm'
import { create } from 'zustand'

const useEditTarget = create<{ target: FleetTarget | null; open: (t: FleetTarget) => void; close: () => void }>()((set) => ({ target: null, open: (target) => set({ target }), close: () => set({ target: null }) }))
const nameBtn = 'truncate text-left text-[13.5px] font-medium hover:text-brand hover:underline'

const tabs = [
  { id: 'week', label: 'This week' },
  { id: 'maintenance', label: 'Maintenance' },
  { id: 'equipment', label: 'Equipment' },
]

export function FleetPage() {
  const { tab = 'week' } = useParams()
  const target = useEditTarget((s) => s.target)
  const close = useEditTarget((s) => s.close)
  return (
    <div className="flex min-h-screen flex-col">
      {target && <FleetItemForm key={target.item.id} target={target} onClose={close} />}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 md:px-6">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="text-[16px] font-semibold tracking-tight">Trailers &amp; cars</h1>
          <div className="flex gap-4">
            {tabs.map((t) => (
              <NavLink key={t.id} to={t.id === 'week' ? '/fleet' : `/fleet/${t.id}`} end className={({ isActive }) => cx('border-b-2 px-0.5 py-[7px] text-[13px] font-medium', isActive ? 'border-ink text-ink' : 'border-transparent text-muted')}>
                {t.label}
              </NavLink>
            ))}
          </div>
        </div>
        <AddFleetItem />
      </header>
      {tab === 'week' && <WeekTab />}
      {tab === 'maintenance' && <MaintenanceTab />}
      {tab === 'equipment' && <EquipmentTab />}
    </div>
  )
}

/* ---------- Add trailer / car / equipment ---------- */

function AddFleetItem() {
  const addTrailer = useStore((s) => s.addTrailer)
  const addCar = useStore((s) => s.addCar)
  const addEquipment = useStore((s) => s.addEquipment)
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<'trailer' | 'car' | 'generator' | 'lights'>('trailer')
  const [name, setName] = useState('')
  const [detail, setDetail] = useState('')
  const [tows, setTows] = useState<'large' | 'small' | 'none'>('large')
  const [other, setOther] = useState(false)
  if (!open) return <Button variant="primary" onClick={() => setOpen(true)}>＋ Add</Button>
  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded-lg border border-line bg-surface-2 p-2"
      onSubmit={(e) => {
        e.preventDefault()
        const n = name.trim()
        if (!n) return
        if (kind === 'trailer') addTrailer(n, other)
        else if (kind === 'car') addCar(n, tows)
        else addEquipment(n, kind, detail.trim())
        setName(''); setDetail(''); setOpen(false)
      }}
    >
      <Field label="What">
        <select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          <option value="trailer">Trailer</option><option value="car">Car</option><option value="generator">Generator</option><option value="lights">Lights</option>
        </select>
      </Field>
      <Field label="Name"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'car' ? 'e.g. White ute' : kind === 'trailer' ? 'e.g. Crown 5' : 'e.g. Generator 4'} autoFocus /></Field>
      {kind === 'car' && (
        <Field label="Tows">
          <select className={inputCls} value={tows} onChange={(e) => setTows(e.target.value as typeof tows)}>
            <option value="large">Any trailer</option><option value="small">Small trailers only</option><option value="none">Can't tow</option>
          </select>
        </Field>
      )}
      {kind === 'trailer' && (
        <label className="flex h-8 items-center gap-1.5 text-xs text-muted"><input type="checkbox" checked={other} onChange={(e) => setOther(e.target.checked)} />Other brand</label>
      )}
      {(kind === 'generator' || kind === 'lights') && <Field label="Detail"><input className={inputCls} value={detail} onChange={(e) => setDetail(e.target.value)} placeholder="e.g. Honda 2.2 kVA" /></Field>}
      <Button type="submit" variant="primary">Add</Button>
      <Button type="button" onClick={() => setOpen(false)}>Cancel</Button>
    </form>
  )
}

/* ---------- This week ---------- */

function WeekTab() {
  const trailers = useStore((s) => s.trailers)
  const cars = useStore((s) => s.cars)
  const events = useStore((s) => s.events)
  const staff = useStore((s) => s.staff)
  const equipment = useStore((s) => s.equipment)
  const days = weekDays(weekStart(TODAY))
  const name = (id: string) => staff.find((s) => s.id === id)?.name.split(' ')[0] ?? id

  const trailerDays = (id: string) => days.map((d) => events.filter((e) => e.date === d && trailerSlots(e).includes(id)))
  const carDays = (id: string) => days.map((d) => events.filter((e) => e.date === d && e.runSheet.carId === id))
  const nextOut = (xs: ReturnType<typeof trailerDays>) => xs.flat().find((e) => e.date >= TODAY)
  const clashes = trailers.filter((t) => trailerDays(t.id).some((x) => x.length > 1))
  const gasDue = trailers.filter((t) => t.status === 'gas-due').length

  const Strip = ({ xs }: { xs: ReturnType<typeof trailerDays> }) => (
    <span className="inline-flex gap-0.5">
      {xs.map((evs, i) => (
        <i
          key={i}
          title={evs.map((e) => e.title).join(' + ') || dayShort(days[i])}
          className={cx(
            'inline-flex h-3.5 w-5 items-center justify-center rounded-[3px] border text-[8px]',
            evs.length > 1 ? 'border-brand bg-bad-tint text-bad-ink' : evs.length === 1 ? 'border-ink bg-ink text-white' : 'border-line bg-surface-3 text-muted',
          )}
        >
          {evs.length > 1 ? evs.length : evs.length === 1 ? 'MTWTFSS'[i] : ''}
        </i>
      ))}
    </span>
  )

  const rowCls = 'grid grid-cols-[minmax(0,1.2fr)_190px_minmax(0,1.3fr)_120px_110px] items-center gap-3 border-t border-line-2 px-4 text-[12.5px]'

  return (
    <>
      <div className="flex flex-wrap gap-2.5 px-4 pt-4 pb-1.5 md:px-6">
        <Kpi value={trailers.length} label={`trailers · ${trailers.filter((t) => t.status === 'ready').length} ready`} />
        <Kpi value={clashes.length} label={clashes.length ? `clash this week · ${clashes.map((t) => t.name).join(', ')}` : 'no clashes this week'} tone={clashes.length ? 'bad' : 'ok'} />
        <Kpi value={gasDue} label="gas checks due" tone={gasDue ? 'warn' : undefined} />
        <Kpi value={cars.length} label={`cars · ${cars.filter((c) => c.tows !== 'none').length} tow-rated`} />
        <Kpi value={`${equipment.filter((e) => e.kind === 'generator').length} · ${equipment.filter((e) => e.kind === 'lights').length}`} label="generators · light sets" dashed />
      </div>
      <section className="flex flex-col gap-4 px-4 py-3 md:px-6">
        <div>
          <SectionLabel right={<span className="text-muted">Mon → Sun squares: black booked, red double-booked</span>}>Trailers · {trailers.length}</SectionLabel>
          <div className="overflow-x-auto rounded-[10px] border border-line bg-surface">
            <div className="min-w-[900px]">
              <div className={cx(rowCls, 'h-9 border-t-0 bg-surface-2 text-[11.5px] font-semibold tracking-[.04em] text-muted uppercase')}>
                <span>Trailer</span><span>This week</span><span>Next out</span><span>Gas · oil</span><span>Status</span>
              </div>
              {trailers.map((t) => {
                const xs = trailerDays(t.id)
                const n = nextOut(xs)
                const clash = xs.some((x) => x.length > 1)
                return (
                  <div key={t.id} className={cx(rowCls, 'h-[50px]', clash && 'bg-brand-tint')}>
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-3"><TrailerIcon width={18} height={18} /></span>
                      <span className="flex min-w-0 flex-col items-start gap-0.5">
                        <button type="button" className={nameBtn} onClick={() => useEditTarget.getState().open({ kind: 'trailer', item: t })}>{t.name}</button>
                        {(t.otherBrand || !t.needsGenerator) && (
                          <span className="flex gap-1">
                            {t.otherBrand && <Tag className="h-[16px] px-1.5 text-[10px]">Other brand</Tag>}
                            {!t.needsGenerator && <Tag className="h-[16px] bg-surface-3 px-1.5 text-[10px] text-muted">No generator</Tag>}
                          </span>
                        )}
                      </span>
                    </span>
                    <Strip xs={xs} />
                    <span className="min-w-0">
                      {n ? (
                        <>
                          <Link to={`/events/${n.id}`} className="block truncate hover:text-brand">{dayShort(n.date)} · {n.title}</Link>
                          <span className="block truncate text-[11px] text-muted">{n.runSheet.team.map(name).join(', ') || 'unrostered'}{n.runSheet.leave ? ` · leave ${n.runSheet.leave}` : ''}</span>
                        </>
                      ) : (
                        <span className="text-muted">Free all week</span>
                      )}
                    </span>
                    <span className={cx('text-xs', t.status === 'gas-due' ? 'text-[#8a5a00]' : 'text-[#1f7a3e]')}>
                      {t.status === 'gas-due' ? 'Due' : dayMonth(t.gasChecked) + ' ✓'} · {t.oilEventsSince >= 6 ? 'oil due' : dayMonth(t.oilChecked) + ' ✓'}
                    </span>
                    <span>
                      {clash ? <Chip tone="bad">Clash</Chip> : t.status === 'ready' ? <Chip tone="ok">Ready</Chip> : t.status === 'gas-due' ? <Chip tone="warn">Gas check</Chip> : <Chip tone="warn">In service</Chip>}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        <div>
          <SectionLabel>Cars · {cars.length}</SectionLabel>
          <div className="overflow-x-auto rounded-[10px] border border-line bg-surface">
            <div className="min-w-[900px]">
              <div className={cx(rowCls, 'h-9 border-t-0 bg-surface-2 text-[11.5px] font-semibold tracking-[.04em] text-muted uppercase')}>
                <span>Car</span><span>This week</span><span>Next out</span><span>Rego due</span><span>Status</span>
              </div>
              {cars.map((c) => {
                const xs = carDays(c.id)
                const n = nextOut(xs)
                const regoSoon = c.regoDue <= addDays(TODAY, 14)
                return (
                  <div key={c.id} className={cx(rowCls, 'h-[50px]')}>
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-3"><CarIcon width={18} height={18} /></span>
                      <button type="button" className={nameBtn} onClick={() => useEditTarget.getState().open({ kind: 'car', item: c })}>{c.name}</button>
                      <Tag tone={c.tows === 'large' ? 'ok' : c.tows === 'small' ? 'warn' : undefined}>{c.tows === 'large' ? 'Tows large' : c.tows === 'small' ? 'Small only' : 'No tow'}</Tag>
                    </span>
                    <Strip xs={xs} />
                    <span className="min-w-0">
                      {n ? (
                        <>
                          <Link to={`/events/${n.id}`} className="block truncate hover:text-brand">{dayShort(n.date)} · {n.title}</Link>
                          <span className="block truncate text-[11px] text-muted">{n.runSheet.team.map(name).join(', ') || 'driver not set'}</span>
                        </>
                      ) : (
                        <span className="text-muted">Free · staff transport</span>
                      )}
                    </span>
                    <span className={cx('text-xs', regoSoon ? 'font-semibold text-brand' : '')}>{dayMonth(c.regoDue)} {c.regoDue.slice(0, 4)}</span>
                    <span>{regoSoon ? <Chip tone="warn">Rego due</Chip> : c.tyres === 'worn' ? <Chip tone="warn">Tyres</Chip> : <Chip tone="ok">Ready</Chip>}</span>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </section>
    </>
  )
}

/* ---------- Maintenance ---------- */

function MaintenanceTab() {
  const trailers = useStore((s) => s.trailers)
  const cars = useStore((s) => s.cars)
  const log = useStore((s) => s.maintenanceLog)
  const logMaintenance = useStore((s) => s.logMaintenance)
  const [form, setForm] = useState({ what: 'Gas bottle swapped', target: trailers[0]?.name ?? '', date: TODAY, cost: '', note: '' })

  const gasDays = (t: { gasChecked: string }) => Math.round((new Date(TODAY).getTime() - new Date(t.gasChecked).getTime()) / 86400000)
  const ranked = useMemo(
    () =>
      [...trailers].sort((a, b) => {
        const score = (t: (typeof trailers)[0]) => (t.status === 'service' ? 1 : 0) + (gasDays(t) > 14 ? 3 : gasDays(t) > 10 ? 1 : 0) + (t.oilEventsSince >= 6 ? 2 : t.oilEventsSince >= 5 ? 1 : 0)
        return score(b) - score(a)
      }),
    [trailers],
  )
  const overdue = trailers.filter((t) => gasDays(t) > 14 || t.oilEventsSince >= 6).length
  const dueSoon = trailers.filter((t) => !(gasDays(t) > 14 || t.oilEventsSince >= 6) && (gasDays(t) > 10 || t.oilEventsSince >= 5)).length

  const cols = 'grid-cols-[minmax(0,1.2fr)_118px_118px_118px_118px_120px]'
  const C = ({ ok, due, bad, children, small }: { ok?: boolean; due?: boolean; bad?: boolean; children: React.ReactNode; small?: string }) => (
    <span className={cx('flex flex-col text-[12.5px]', bad && 'font-semibold text-bad-ink', due && !bad && 'text-[#8a5a00]', ok && !due && !bad && 'text-[#1f7a3e]')}>
      {children}
      {small && <small className="font-normal text-muted">{small}</small>}
    </span>
  )

  return (
    <>
      <div className="flex flex-wrap gap-2.5 px-4 pt-4 pb-1.5 md:px-6">
        <Kpi value={overdue} label="overdue · do before next out" tone={overdue ? 'bad' : undefined} />
        <Kpi value={dueSoon} label="due soon" tone={dueSoon ? 'warn' : undefined} />
        <Kpi value={trailers.filter((t) => t.status === 'service').length} label={`in service · ${trailers.filter((t) => t.status === 'service').map((t) => t.name).join(', ') || 'none'}`} />
        <Kpi value={cars.filter((c) => c.regoDue <= addDays(TODAY, 14)).map((c) => c.name.split(' ·')[0]).join(', ') || '—'} label="car rego due in 14 days" tone="warn" />
        <Kpi value={`$${log.filter((l) => l.at >= TODAY.slice(0, 8) + '01').reduce((n, l) => n + (l.cost ?? 0), 0).toLocaleString()}`} label="spend this month" dashed />
      </div>
      <section className="flex flex-wrap items-start gap-4 px-4 py-3 md:px-6">
        <div className="flex min-w-0 flex-[999_1_620px] flex-col gap-4">
          <div>
            <SectionLabel right={<span className="text-muted">Gas every 14 days · oil every 6 events · tyres 6-monthly · rego yearly</span>}>Trailers</SectionLabel>
            <div className="overflow-x-auto rounded-[10px] border border-line bg-surface">
              <div className="min-w-[860px]">
                <div className={cx('grid h-9 items-center gap-3 bg-surface-2 px-4 text-[11.5px] font-semibold tracking-[.04em] text-muted uppercase', cols)}>
                  <span>Trailer</span><span>Gas bottle</span><span>Fryer oil</span><span>Tyres · bearings</span><span>Rego</span><span>Next action</span>
                </div>
                {ranked.map((t) => {
                  const g = gasDays(t)
                  const gasBad = g > 14
                  const oilBad = t.oilEventsSince >= 6
                  const next = t.status === 'service' ? 'In service' : gasBad && oilBad ? 'Gas + oil' : gasBad ? 'Swap gas' : oilBad ? 'Change oil' : g > 10 ? `Gas by ${dayMonth(addDays(t.gasChecked, 14))}` : t.oilEventsSince >= 5 ? 'Oil after next' : 'Nothing'
                  const tone = t.status === 'service' ? 'warn' : gasBad || oilBad ? 'bad' : next === 'Nothing' ? 'ok' : 'warn'
                  return (
                    <div key={t.id} className={cx('grid h-[50px] items-center gap-3 border-t border-line-2 px-4', cols, tone === 'bad' && 'bg-brand-tint')}>
                      <button type="button" className={nameBtn} onClick={() => useEditTarget.getState().open({ kind: 'trailer', item: t })}>{t.name}</button>
                      <C ok bad={gasBad} due={g > 10} small={`last ${dayMonth(t.gasChecked)}`}>{gasBad ? `Overdue ${g - 14} d` : g > 10 ? `Due ${14 - g} d` : 'OK'}</C>
                      <C ok bad={oilBad} due={t.oilEventsSince >= 5} small={`${t.oilEventsSince} events ago`}>{oilBad ? 'Due' : 'OK'}</C>
                      <C ok bad={t.status === 'service'} small={t.status === 'service' ? 'Werribee Tyres' : dayMonth(t.tyresChecked)}>{t.status === 'service' ? 'In service' : 'OK'}</C>
                      <C ok due={t.regoDue <= addDays(TODAY, 45)} small={t.regoDue.slice(0, 4)}>{dayMonth(t.regoDue)}</C>
                      <Chip tone={tone}>{next}</Chip>
                    </div>
                  )
                })}
                <div className="border-t border-line-2 bg-surface-2 px-4 py-2.5 text-xs text-muted">Oil counts up from staff trailer checks and resets when a crew ticks "oil changed" or you log one here.</div>
              </div>
            </div>
          </div>
          <div>
            <SectionLabel>Cars</SectionLabel>
            <div className="overflow-x-auto rounded-[10px] border border-line bg-surface">
              <div className="min-w-[860px]">
                <div className={cx('grid h-9 items-center gap-3 bg-surface-2 px-4 text-[11.5px] font-semibold tracking-[.04em] text-muted uppercase', cols)}>
                  <span>Car</span><span>Rego</span><span>Service</span><span>Odometer</span><span>Tyres</span><span>Next action</span>
                </div>
                {cars.map((c) => {
                  const regoDays = Math.round((new Date(c.regoDue).getTime() - new Date(TODAY).getTime()) / 86400000)
                  const serviceIn = c.serviceKm - c.odometer
                  const next = regoDays <= 14 ? 'Pay rego' : serviceIn <= 1000 ? 'Book service' : c.tyres === 'worn' ? 'Tyres this month' : 'Nothing'
                  return (
                    <div key={c.id} className={cx('grid h-[50px] items-center gap-3 border-t border-line-2 px-4', cols, regoDays <= 14 && 'bg-brand-tint')}>
                      <button type="button" className={nameBtn} onClick={() => useEditTarget.getState().open({ kind: 'car', item: c })}>{c.name}</button>
                      <C ok bad={regoDays <= 14} small={dayMonth(c.regoDue)}>{regoDays <= 14 ? `${regoDays} days` : c.regoDue.slice(0, 7)}</C>
                      <C ok due={serviceIn <= 1000} small={`every 10,000`}>{serviceIn <= 1000 ? `Due ${serviceIn.toLocaleString()} km` : 'OK'}</C>
                      <span className="text-[12.5px] tabular-nums">{c.odometer.toLocaleString()} km</span>
                      <C ok due={c.tyres === 'worn'}>{c.tyres === 'worn' ? 'Rear worn' : 'OK'}</C>
                      <Chip tone={next === 'Nothing' ? 'ok' : next === 'Pay rego' ? 'bad' : 'warn'}>{next}</Chip>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-4 lg:max-w-[360px]">
          <Card>
            <CardHeader right={<span className="text-muted">30 seconds</span>}>Log a check</CardHeader>
            <form
              className="flex flex-col gap-2.5 px-4 py-3.5"
              onSubmit={(e) => {
                e.preventDefault()
                logMaintenance({ what: form.what, target: form.target, by: 'Admin', at: form.date, cost: form.cost ? Number(form.cost) : undefined, note: form.note || undefined })
                setForm({ ...form, cost: '', note: '' })
              }}
            >
              <Field label="What">
                <select className={inputCls} value={form.what} onChange={(e) => setForm({ ...form, what: e.target.value })}>
                  {['Gas bottle swapped', 'Fryer oil changed', 'Tyres / bearings', 'Rego paid', 'Repair'].map((x) => <option key={x}>{x}</option>)}
                </select>
              </Field>
              <Field label="Trailer or car">
                <select className={inputCls} value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })}>
                  {trailers.map((t) => <option key={t.id}>{t.name}</option>)}
                  {cars.map((c) => <option key={c.id}>{c.name}</option>)}
                </select>
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Date"><input type="date" className={inputCls} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
                <Field label="Cost"><input placeholder="$" className={inputCls} value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} /></Field>
              </div>
              <Field label="Note"><input placeholder="Optional" className={inputCls} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
              <Button variant="primary" type="submit" className="h-[34px]">Save</Button>
            </form>
          </Card>
          <Card>
            <CardHeader>History</CardHeader>
            {log.slice(0, 10).map((l) => (
              <div key={l.id} className="flex gap-2.5 border-t border-line-2 px-4 py-2 text-[12.5px] first:border-t-0">
                <time className="w-12 shrink-0 text-[11.5px] text-muted">{dayMonth(l.at)}</time>
                <span>
                  {l.what} · {l.target}{l.cost ? ` · $${l.cost}` : ''} <span className="text-muted">· {l.by}</span>
                  {l.note && <span className="block text-[11.5px] text-muted">{l.note}</span>}
                </span>
              </div>
            ))}
          </Card>
          <div className="rounded-[10px] border border-line bg-surface-2 px-4 py-3 text-[12.5px] leading-relaxed text-ink-2">
            <b className="font-semibold">Why this matters for rostering:</b> the assign panel won't offer a trailer that's in service, and the week board flags any event whose trailer has an overdue check on the day.
          </div>
        </div>
      </section>
    </>
  )
}

/* ---------- Equipment ---------- */

function EquipmentTab() {
  const equipment = useStore((s) => s.equipment)
  const events = useStore((s) => s.events)
  const staff = useStore((s) => s.staff)
  const trailers = useStore((s) => s.trailers)
  const markReturned = useStore((s) => s.markEquipmentReturned)
  const name = (id: string) => staff.find((s) => s.id === id)?.name.split(' ')[0] ?? id
  const days = weekDays(weekStart(TODAY))

  const nextUse = (e: (typeof equipment)[0]) =>
    events
      .filter((x) => days.includes(x.date) && x.date >= TODAY && (e.kind === 'generator' ? findGenerator(equipment, x.runSheet.generatorId)?.id === e.id : (x.runSheet.lights ?? '').toLowerCase().includes(e.name.toLowerCase())))
      .sort((a, b) => a.date.localeCompare(b.date))[0]

  const notReturned = equipment.filter((e) => !e.returned)
  const todayEvents = events.filter((e) => e.date === TODAY || e.date === addDays(TODAY, 1)).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)).slice(0, 2)

  const kit: [string, number, number][] = [
    ['Eftpos terminals', 14, 13],
    ['Money boxes', 13, 13],
    ['Price signs', 15, 13],
    ['Flags', 12, 13],
    ['Speakers', 13, 13],
    ['Batter boxes', 18, 13],
    ['Gas bottles (9 kg)', 22, 13],
  ]
  const consumables: [string, number, string, 'ok' | 'warn' | 'bad'][] = [
    ['Potato boxes', 41, 'week needs 38', 'warn'],
    ['Fryer oil (20 L)', 9, 'OK', 'ok'],
    ['Flour (12.5 kg)', 6, 'OK', 'ok'],
    ['Salts · Moroccan', 2, 'low · reorder', 'bad'],
    ['Sticks & bags', 14, 'OK', 'ok'],
  ]

  return (
    <>
      <div className="flex flex-wrap gap-2.5 px-4 pt-4 pb-1.5 md:px-6">
        <Kpi value={notReturned.length} label="not back in warehouse" tone={notReturned.length ? 'bad' : 'ok'} />
        <Kpi value={equipment.filter((e) => e.kind === 'generator').length} label={`generators · ${equipment.filter((e) => e.kind === 'generator' && e.returned).length} in warehouse`} />
        <Kpi value={equipment.filter((e) => e.kind === 'lights').length} label="light sets" />
        <Kpi value={14} label="Eftpos · 13 assigned, 1 spare" dashed />
      </div>
      <section className="flex flex-wrap items-start gap-4 px-4 py-3 md:px-6">
        <div className="flex min-w-0 flex-[999_1_620px] flex-col gap-4">
          <div>
            <SectionLabel right={<span className="text-muted">Rule: back in the warehouse after every event, never left in a trailer or car</span>}>Generators &amp; lights</SectionLabel>
            <div className="overflow-x-auto rounded-[10px] border border-line bg-surface">
              <div className="min-w-[860px]">
                <div className="grid h-9 grid-cols-[minmax(0,1.3fr)_170px_minmax(0,1.3fr)_130px_150px] items-center gap-3 bg-surface-2 px-4 text-[11.5px] font-semibold tracking-[.04em] text-muted uppercase">
                  <span>Item</span><span>Where now</span><span>Next use</span><span>Fuel · service</span><span>Status</span>
                </div>
                {equipment.map((e) => {
                  const n = nextUse(e)
                  return (
                    <div key={e.id} className={cx('grid min-h-[50px] grid-cols-[minmax(0,1.3fr)_170px_minmax(0,1.3fr)_130px_150px] items-center gap-3 border-t border-line-2 px-4 py-1.5', !e.returned && 'bg-brand-tint')}>
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-3">{e.kind === 'generator' ? <GeneratorIcon width={18} height={18} /> : <LightIcon width={18} height={18} />}</span>
                        <span className="min-w-0">
                          <button type="button" className={nameBtn + ' block'} onClick={() => useEditTarget.getState().open({ kind: 'equipment', item: e })}>{e.name}</button>
                          <span className="block truncate text-[11px] text-muted">{e.detail}</span>
                        </span>
                      </span>
                      <span className={cx('flex items-center gap-1.5 text-[12.5px]', !e.returned && 'font-semibold text-bad-ink')}>
                        <i className={cx('size-2 rounded-sm', e.returned ? 'bg-ok' : 'bg-brand')} />
                        <span className="truncate">{e.where}</span>
                      </span>
                      <span className="min-w-0 text-[12.5px]">
                        {n ? (
                          <>
                            <Link to={`/events/${n.id}`} className="block truncate hover:text-brand">{dayShort(n.date)} · {n.title}</Link>
                            <span className="block truncate text-[11px] text-muted">{trailerLabel(trailers, n.runSheet.trailerId) ?? 'no trailer'} · {n.runSheet.team.map(name).join(', ') || 'unrostered'}</span>
                          </>
                        ) : (
                          <span className="text-muted">Not booked this week</span>
                        )}
                      </span>
                      <span className="text-[12.5px]">
                        {e.fuel ?? 'n/a'} · <span className={e.service === 'due' ? 'text-[#8a5a00]' : 'text-[#1f7a3e]'}>{e.service === 'due' ? 'service due' : 'OK'}</span>
                        {e.note && <small className="block text-muted">{e.note}</small>}
                      </span>
                      <span className="flex items-center gap-1.5">
                        {!e.returned ? (
                          <>
                            <Chip tone="bad">Not returned</Chip>
                            <Button size="sm" onClick={() => markReturned(e.id)}>Back</Button>
                          </>
                        ) : e.service === 'due' ? (
                          <Chip tone="warn">Service due</Chip>
                        ) : e.note ? (
                          <Chip tone="warn">{e.note}</Chip>
                        ) : (
                          <Chip tone="ok">Ready</Chip>
                        )}
                      </span>
                    </div>
                  )
                })}
                <div className="border-t border-line-2 bg-surface-2 px-4 py-2.5 text-xs text-muted">"Where now" updates when a crew ticks "generator back in warehouse" on pack-down. No tick by midnight → red, and the lead gets a text.</div>
              </div>
            </div>
          </div>

          <div>
            <SectionLabel right={<button type="button" className="text-muted hover:text-ink" onClick={() => window.print()}>Print</button>}>Load list · next 2 events, from the run sheets</SectionLabel>
            <div className="grid overflow-hidden rounded-[10px] border border-line bg-surface md:grid-cols-2">
              {todayEvents.map((e, i) => {
                const gen = findGenerator(equipment, e.runSheet.generatorId)
                return (
                  <div key={e.id} className={cx('px-4 py-3', i === 1 && 'border-t border-line-2 md:border-t-0 md:border-l')}>
                    <p className="mb-1.5 text-[13px] font-semibold">
                      {dayShort(e.date)} · {e.title} · {trailerLabel(trailers, e.runSheet.trailerId) ?? 'no trailer'} · leave {e.runSheet.leave ?? '—'}
                    </p>
                    <p className="text-[12.5px] leading-7 text-ink-2">
                      Potato {e.runSheet.potato ?? '?'} boxes · Generator: {e.runSheet.generatorId ?? 'TBC'}
                      {gen && !gen.returned && <span className="font-semibold text-bad-ink"> (still in {gen.where})</span>} · Lights: {e.runSheet.lights ?? 'TBC'} · Gas:{' '}
                      {trailers.find((t) => t.id === e.runSheet.trailerId)?.status === 'gas-due' ? <span className="font-semibold text-bad-ink">swap first</span> : 'OK'} · Eftpos · Money box · Flag, speaker, price sign
                    </p>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-4 lg:max-w-[360px]">
          <Card>
            <CardHeader>Per-trailer kit · from the trailer check</CardHeader>
            <div className="grid grid-cols-[minmax(0,1fr)_56px_56px_70px] gap-2.5 bg-surface-2 px-4 py-2 text-[11px] font-semibold tracking-[.04em] text-muted uppercase">
              <span>Item</span><span className="text-center">Have</span><span className="text-center">Need</span><span className="text-center">Spare</span>
            </div>
            {kit.map(([k, have, need]) => (
              <div key={k} className="grid grid-cols-[minmax(0,1fr)_56px_56px_70px] items-center gap-2.5 border-t border-line-2 px-4 py-2 text-[12.5px]">
                <span>{k}</span>
                <b className="text-center font-semibold tabular-nums">{have}</b>
                <b className="text-center font-semibold tabular-nums">{need}</b>
                <small className={cx('text-center text-[11.5px]', have - need < 0 ? 'text-bad-ink' : have - need === 0 ? 'text-[#8a5a00]' : 'text-[#1f7a3e]')}>{have - need}</small>
              </div>
            ))}
            <div className="border-t border-line-2 px-4 py-2 text-xs text-muted">Counts fall when a crew reports something missing or broken on the trailer check.</div>
          </Card>
          <Card>
            <CardHeader right={<span className="text-muted">Sample counts · stock tracking is a later phase</span>}>Consumables · warehouse</CardHeader>
            {consumables.map(([k, n, s, tone]) => (
              <div key={k} className="grid grid-cols-[minmax(0,1fr)_70px_100px] items-center gap-2.5 border-t border-line-2 px-4 py-2 text-[12.5px] first:border-t-0">
                <span>{k}</span>
                <b className="text-center font-semibold tabular-nums">{n}</b>
                <small className={cx('text-center text-[11.5px]', tone === 'bad' ? 'text-bad-ink' : tone === 'warn' ? 'text-[#8a5a00]' : 'text-[#1f7a3e]')}>{s}</small>
              </div>
            ))}
          </Card>
        </div>
      </section>
    </>
  )
}
