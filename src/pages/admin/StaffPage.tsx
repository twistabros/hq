import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { reliabilityOf, useStore } from '../../store/useStore'
import type { Event, Role, Staff } from '../../data/types'
import { TODAY, addDays, dayShort, fmtPhone, stamp, weekDays, weekLabel, weekStart } from '../../lib/date'
import { Avatar, Button, CardHeader, Field, Tag, cx, inputCls } from '../../components/ui'
import { AddressInput } from '../../components/AddressInput'
import { XIcon } from '../../components/icons'
import { uploadStaffPhoto } from '../../lib/staffApi'
import { PhotoCropper } from '../../components/PhotoCropper'
import { slotLong } from '../../lib/avail'
import { StaffChatSection, useWaitingChats } from '../../components/StaffChat'

const roleLabel: Record<Role, string> = { drive: 'Drive', english: 'English' }
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
/** usual_days is stored as 'Mon, Tue, Sat' so older free-text values still read fine. */
const usualList = (v: string) => DAYS.filter((d) => new RegExp(`\\b${d}`, 'i').test(v))

export function StaffPage() {
  const [params, setParams] = useSearchParams()
  const staff = useStore((s) => s.staff)
  const events = useStore((s) => s.events)
  const waiting = useWaitingChats()
  const availability = useStore((s) => s.availability)
  const requestAvailability = useStore((s) => s.requestAvailability)
  const updateStaff = useStore((s) => s.updateStaff)
  const addStaff = useStore((s) => s.addStaff)
  const deleteStaff = useStore((s) => s.deleteStaff)
  const recalcDriveTimes = useStore((s) => s.recalcDriveTimes)
  const deleteStaffMany = useStore((s) => s.deleteStaffMany)
  const [editing, setEditing] = useState(false)

  const selectedId = params.get('id')
  const selected = staff.find((s) => s.id === selectedId) ?? null
  const select = (id: string | null) => {
    setParams(id ? { id } : {}, { replace: true })
    setEditing(false)
  }

  const next7 = weekDays(weekStart(addDays(TODAY, 7)))
  // the shift count is this week's: Monday to Sunday, upcoming days included
  const wk0 = weekStart(TODAY)
  const wk1 = addDays(wk0, 6)
  const list = useMemo(() => [...staff].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })), [staff])
  // multi-select for bulk delete / make inactive. Shift-click selects a range.
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [selecting, setSelecting] = useState(false)
  const [asked, setAsked] = useState<number | null>(null)
  const askPicked = () => {
    const ids = pickedStaff.map((x) => x.id)
    if (ids.length === 0) return
    requestAvailability(weekStart(addDays(TODAY, 7)), ids)
    setAsked(ids.length)
    setPicked(new Set())
    setSelecting(false)
    setTimeout(() => setAsked(null), 4000)
  }
  const [lastPick, setLastPick] = useState<string | null>(null)
  const shown = new Set(list.map((x) => x.id))
  const pickedShown = [...picked].filter((id) => shown.has(id))
  const allPicked = list.length > 0 && pickedShown.length === list.length
  const pick = (id: string, range: boolean) => {
    const next = new Set(picked)
    const on = !next.has(id)
    const ids = list.map((x) => x.id)
    const [a, b] = [ids.indexOf(lastPick ?? id), ids.indexOf(id)].sort((x, y) => x - y)
    for (const x of range && lastPick ? ids.slice(a, b + 1) : [id]) on ? next.add(x) : next.delete(x)
    setPicked(next)
    setLastPick(id)
  }
  const pickedStaff = staff.filter((x) => picked.has(x.id) && shown.has(x.id))
  const bulkDelete = () => {
    const names = pickedStaff.map((x) => x.name)
    const shownNames = names.length > 6 ? `${names.slice(0, 6).join(', ')} and ${names.length - 6} more` : names.join(', ')
    if (!confirm(`Delete ${names.length} staff: ${shownNames}?\n\nThey come off every roster and their history, availability and messages go too. This can't be undone. To keep history, use Make inactive instead.`)) return
    deleteStaffMany(pickedStaff.map((x) => x.id))
    if (selectedId && picked.has(selectedId)) select(null)
    setPicked(new Set())
  }
  const bulkInactive = () => {
    pickedStaff.forEach((x) => x.active && updateStaff(x.id, { active: false }))
    setPicked(new Set())
  }

  const stats = (s: Staff) => {
    const week = events.filter((e) => e.date >= wk0 && e.date <= wk1 && e.runSheet.team.includes(s.id))
    // Hours actually worked this week: from each clock-on to its clock-off in the staff app. A shift still on the clock isn't counted yet.
    const hours = week.reduce((n, e) => {
      const c = e.clock?.[s.id]
      if (!c?.on || !c.off) return n
      const ms = new Date(c.off).getTime() - new Date(c.on).getTime()
      return ms > 0 ? n + ms / 3_600_000 : n
    }, 0)
    return { shifts: week.length, hours: Math.round(hours * 10) / 10, reliability: reliabilityOf(s.id, events, TODAY) ?? s.reliability }
  }

  const cell = (sid: string, d: string) => {
    if (events.some((e) => e.date === d && e.runSheet.team.includes(sid))) return 'bg-[#dbeafe] border-[#93c5fd] text-[#1e40af]'
    const w = availability.find((a) => a.weekStart === weekStart(d))
    const r = w?.replies[sid]
    if (!r) return 'bg-surface-3 border-line text-faint'
    const a = r.days[d]
    return a === 'yes' ? 'bg-ok-tint border-[#b9e6c6] text-ok-ink' : Array.isArray(a) ? 'bg-[linear-gradient(135deg,var(--color-ok-tint)_50%,var(--color-surface-3)_50%)] border-[#b9e6c6] text-ok-ink' : 'bg-bad-tint border-[#f3b4b4] text-bad-ink'
  }

  const colsInner = 'grid-cols-[minmax(0,1.6fr)_160px_120px_108px_96px_84px]'
  const cols = 'grid-cols-[36px_minmax(0,1.6fr)_160px_120px_108px_96px_84px]'

  return (
    <div className="flex min-h-screen md:h-full md:min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-nowrap items-center justify-between gap-2 border-b border-line bg-surface px-4 py-3 md:px-6">
          <div className="flex min-w-0 items-center gap-2 md:gap-3">
            <h1 className="text-[16px] font-semibold tracking-tight">Staff</h1>
            <span className="truncate text-[12.5px] text-muted">
              {staff.filter((s) => s.active).length} active<span className="max-[400px]:hidden"> · {staff.filter((s) => !s.active).length} inactive</span>
            </span>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button onClick={() => { setSelecting((v) => !v); setPicked(new Set()); select(null) }}>{selecting ? 'Cancel' : 'Select'}</Button>
            <Button
              variant="primary"
              onClick={() => {
                const id = addStaff({ name: 'New staff member', phone: '', suburb: '', address: '', kmToWarehouse: 0, minToWarehouse: 0, roles: [], since: TODAY.slice(0, 7), licence: 'Full', usualDays: '', notes: '', active: true, reliability: null, trial: true })
                select(id)
                setEditing(true)
              }}
            >
              + Add staff
            </Button>
          </div>
        </header>

        <section className="min-h-0 flex-1 overflow-auto px-4 py-4 md:px-5">
          {asked !== null && <p className="mb-3 rounded-[10px] bg-ok-tint px-3 py-2 text-center text-[13px] font-medium text-ok-ink">Asking {asked} {asked === 1 ? 'person' : 'people'} for next week…</p>}
          {(pickedStaff.length > 0 || selecting) && (
            <div className="sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-[10px] border border-ink bg-ink px-3 py-2 text-[13px] text-white md:min-w-[860px]">
              <b className="font-semibold">{pickedStaff.length === 0 ? 'Tap the staff to ask' : `${pickedStaff.length} selected`}</b>
              <button type="button" className="text-white/70 hover:text-white" onClick={() => setPicked(allPicked ? new Set() : new Set(list.map((x) => x.id)))}>{allPicked ? 'Clear' : `Select all ${list.length}`}</button>
              {!allPicked && <button type="button" className="text-white/70 hover:text-white" onClick={() => setPicked(new Set())}>Clear</button>}
              <span className="flex-1" />
              {pickedStaff.length > 0 && <button type="button" onClick={askPicked} className="h-8 rounded-md bg-yellow px-3 font-semibold text-ink hover:brightness-95">Ask availability</button>}
              {pickedStaff.length > 0 && pickedStaff.some((x) => x.active) && (
                <button type="button" onClick={bulkInactive} className="h-7 rounded-md border border-white/30 px-2.5 text-[12px] font-medium hover:bg-white/10">Make inactive</button>
              )}
              {pickedStaff.length > 0 && <button type="button" onClick={bulkDelete} className="h-7 rounded-md bg-brand px-2.5 text-[12px] font-semibold hover:brightness-110">Delete {pickedStaff.length}</button>}
            </div>
          )}
          {/* Phone: two columns of half-width cards, men on the left and women on the right. The full table is for bigger screens. */}
          <div className="mx-auto grid w-[90%] grid-cols-2 gap-2.5 md:hidden">
            {[list.filter((s) => s.gender !== 'f'), list.filter((s) => s.gender === 'f')].map((col, k) => (
              <div key={k} className="flex flex-col gap-2.5">
                {col.map((s) => {
                  const st = stats(s)
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => (selecting ? pick(s.id, false) : select(s.id === selectedId ? null : s.id))}
                      className={cx('relative flex w-full flex-col items-center gap-0.5 rounded-2xl border border-line bg-surface px-2 pt-2.5 pb-2 text-center shadow-[0_1px_2px_rgba(0,0,0,.05)] active:bg-surface-2', s.id === selectedId && 'border-ink', !s.active && 'border-transparent bg-[#e5e5ea] text-[#6e6e73] shadow-none [&_img]:grayscale', selecting && picked.has(s.id) && 'border-ink bg-[#fff6d6] ring-2 ring-yellow')}
                    >
                      {selecting && <span className={cx('absolute top-2 left-2 inline-flex size-[18px] items-center justify-center rounded-full border text-[11px] leading-none font-bold', picked.has(s.id) ? 'border-ink bg-yellow text-ink' : 'border-[#c7c7cc] bg-white')}>{picked.has(s.id) ? '✓' : ''}</span>}
                      {!!waiting[s.id] && <span className="absolute top-2 right-2 rounded-full bg-brand px-1.5 text-[10px] leading-[15px] font-semibold text-white">{waiting[s.id]}</span>}
                      <Avatar name={s.name} src={s.photoUrl} size={38} />
                      <span className="mt-0.5 w-full truncate text-[12px] font-semibold">{s.name}</span>
                      <span className="text-[10.5px] text-muted">{[s.dob ? `${ageOf(s.dob)} yrs` : '', s.active ? `${st.shifts} shift${st.shifts === 1 ? '' : 's'}${s.trial ? ' · trial' : ''}` : 'Inactive'].filter(Boolean).join(' · ')}</span>
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
          <div className="hidden min-w-[860px] overflow-hidden rounded-[10px] border border-line bg-surface md:block">
            <div className={cx('grid h-9 items-center gap-3.5 bg-surface-2 pr-4 pl-1 text-[11.5px] font-semibold tracking-[.04em] text-muted uppercase', cols)}>
              <label className="flex h-9 cursor-pointer items-center justify-center" title={allPicked ? 'Clear selection' : 'Select all'}>
                <input type="checkbox" className="size-4 accent-brand" aria-label="Select all staff" checked={allPicked} ref={(el) => { if (el) el.indeterminate = picked.size > 0 && !allPicked }} onChange={() => setPicked(allPicked ? new Set() : new Set(list.map((x) => x.id)))} />
              </label>
              <span>Name</span><span>Can do</span><span>Home</span><span>Next week</span><span>This month</span><span>Reliability</span>
            </div>
            {list.map((s) => {
              const st = stats(s)
              return (
                <div
                  key={s.id}
                  className={cx('grid h-14 w-full items-center gap-3.5 border-t border-line-2 pr-4 pl-1 text-left hover:bg-surface-2', cols, s.id === selectedId && 'bg-brand-tint shadow-[inset_3px_0_0_#d40000]', picked.has(s.id) && 'bg-[#fff6d6]', !s.active && 'bg-[#ececef] text-[#6e6e73] [&_img]:grayscale')}
                >
                  <label className="flex h-14 cursor-pointer items-center justify-center" onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" className="size-4 accent-brand" aria-label={`Select ${s.name}`} checked={picked.has(s.id)} onChange={(e) => pick(s.id, (e.nativeEvent as MouseEvent).shiftKey)} />
                  </label>
                  <button type="button" onClick={() => select(s.id === selectedId ? null : s.id)} className={cx('col-span-6 grid h-14 min-w-0 items-center gap-3.5 text-left', colsInner)}>
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Avatar name={s.name} src={s.photoUrl} size={30} />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 truncate text-[13.5px] font-medium">{s.name}{!!waiting[s.id] && <span className="rounded-full bg-brand px-1.5 text-[10.5px] leading-[16px] font-semibold text-white" title="Messages waiting for a reply">{waiting[s.id]} msg</span>}</span>
                      <span className="block truncate text-[11.5px] text-muted">
                        {s.dob ? `${ageOf(s.dob)} yrs · ` : ''}since {s.since.slice(0, 4)}{s.trial ? ' · trial' : ''}{!s.active ? ' · inactive' : ''}
                      </span>
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1">
                    {s.roles.map((r) => (
                      <Tag key={r}>{roleLabel[r]}</Tag>
                    ))}
                  </span>
                  <span className="text-[12.5px]">
                    {s.suburb}
                  </span>
                  <span className="inline-flex gap-[3px]">
                    {next7.map((d, i) => (
                      <i key={d} className={cx('flex h-4 w-3.5 items-center justify-center rounded-[3px] border text-[9px] not-italic font-semibold leading-none', cell(s.id, d))} title={dayShort(d)}>
                        {'MTWTFSS'[i]}
                      </i>
                    ))}
                  </span>
                  <span className="text-[12.5px]">
                    <b className="font-semibold">{st.shifts}</b> shifts
                    <span className="block text-[11px] text-muted">{st.hours} h clocked</span>
                  </span>
                  <span>
                    {st.reliability == null ? (
                      <Tag>new</Tag>
                    ) : (
                      <Tag tone={st.reliability >= 95 ? 'ok' : st.reliability >= 85 ? 'warn' : 'bad'}>{st.reliability}%</Tag>
                    )}
                  </span>
                  </button>
                </div>
              )
            })}
            <div className="border-t border-line-2 bg-surface-2 px-4 py-2.5 text-xs text-muted">
              Reliability = on-time leave check-ins + setup photos sent + reports submitted, last 90 days. Next-week squares: green available, half green part of the day, red not available, blue rostered, grey no reply.
            </div>
          </div>
        </section>
      </div>

      {selected && (
        <div className="fixed inset-0 z-40 bg-surface md:static md:z-auto md:h-full md:w-[360px] md:shrink-0 md:border-l md:border-line">
          <div className="flex h-full flex-col overflow-auto">
            <div className="flex items-center gap-3 border-b border-line-2 px-4 pt-4 pb-3.5">
              <StaffPhoto s={selected} onSet={(url) => updateStaff(selected.id, { photoUrl: url })} />
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-[16px] font-semibold">{selected.name}</h2>
                <p className="truncate text-[12.5px] text-muted">
                  {[selected.roles.includes('drive') && 'drives', selected.suburb, `since ${selected.since}`].filter(Boolean).join(' · ')}
                </p>
              </div>
              <Button size="sm" onClick={() => setEditing((v) => !v)}>{editing ? 'Done' : 'Edit'}</Button>
              <Button variant="ghost" aria-label="Close" onClick={() => select(null)}><XIcon /></Button>
            </div>

            {editing ? (
              <>
                <EditForm key={selected.id} s={selected} onChange={(p) => updateStaff(selected.id, p)} onAddressChange={() => void recalcDriveTimes(selected.id)} />
                <div className="mt-auto border-t border-line-2 px-4 py-3">
                  <Button
                    variant="ghost"
                    className="text-bad-ink"
                    onClick={() => {
                      if (confirm(`Delete ${selected.name}? They come off every roster and their history goes too. To keep history, untick Active instead.`)) {
                        deleteStaff(selected.id)
                        select(null)
                      }
                    }}
                  >
                    Delete {selected.name.split(' ')[0]}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className="flex gap-2 px-4 pt-3.5">
                  {(() => {
                    const st = stats(selected)
                    return (
                      <>
                        <Stat v={st.shifts} l="shifts this week" />
                        <Stat v={`${st.hours} h`} l="hours clocked" />
                        <Stat v={st.reliability == null ? '—' : `${st.reliability}%`} l="reliability" tone={st.reliability != null && st.reliability >= 95 ? 'ok' : undefined} />
                      </>
                    )
                  })()}
                </div>
                <dl className="grid grid-cols-[100px_minmax(0,1fr)] gap-x-3 gap-y-2 px-4 py-3.5 text-[13px]">
                  <dt className="text-muted">Phone</dt><dd className="font-medium tabular-nums">{fmtPhone(selected.phone) || '—'}</dd>
                  <dt className="text-muted">Born</dt>
                  <dd className="min-w-0 font-medium">
                    {selected.dob ? <>{fmtDob(selected.dob)} <span className="font-normal text-muted">· {ageOf(selected.dob)} yrs</span></> : <button type="button" className="text-muted underline hover:text-ink" onClick={() => setEditing(true)}>Add date of birth</button>}
                  </dd>
                  <dt className="text-muted">Home</dt><dd className="font-medium">{selected.address || selected.suburb}</dd>
                  <dt className="text-muted">Can do</dt><dd className="font-medium">{selected.roles.map((r) => roleLabel[r]).join(' · ') || '—'}</dd>
                  <dt className="text-muted">Licence</dt><dd className="font-medium">{selected.licence}</dd>
                  <dt className="text-muted">Usual days</dt><dd className="font-medium">{usualList(selected.usualDays).length === 7 ? 'Any day' : usualList(selected.usualDays).join(', ') || selected.usualDays || '—'}</dd>
                  <dt className="text-muted">Notes</dt><dd>{selected.notes || '—'}</dd>
                </dl>
                <UsualWeekCard s={selected} />
                <StaffChatSection staffId={selected.id} firstName={selected.name.split(' ')[0]} />
                <CardHeader className="border-t">Upcoming</CardHeader>
                {events.filter((e) => e.date >= TODAY && e.runSheet.team.includes(selected.id)).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6).map((e) => (
                  <Row key={e.id} t={dayShort(e.date)}>
                    <Link to={`/events/${e.id}`} className="hover:text-brand">{e.title}</Link> · leave {e.runSheet.leave ?? '—'}
                    <span className={cx('ml-1.5', e.crewStatus[selected.id] === 'confirmed' ? 'text-[#1f7a3e]' : 'text-[#8a5a00]')}>{e.crewStatus[selected.id] === 'confirmed' ? '✓' : e.crewStatus[selected.id]}</span>
                  </Row>
                ))}
                {events.filter((e) => e.date >= TODAY && e.runSheet.team.includes(selected.id)).length === 0 && <p className="px-4 py-2.5 text-xs text-muted">Nothing rostered.</p>}
                <CardHeader className="border-t">Shifts by week</CardHeader>
                <WeekHistory staffId={selected.id} />
                <div className="mt-auto flex gap-2 border-t border-line-2 px-4 py-3">
                  <a href={`sms:${selected.phone.replace(/\s/g, '')}`} className="inline-flex h-[30px] flex-1 items-center justify-center rounded-md border border-[#dcdcd9] px-2 whitespace-nowrap text-[12.5px] font-medium text-ink-2 hover:border-[#b8b8b4]">Text {selected.name.split(' ')[0]}</a>
                  <Link to={`/me/${selected.linkToken ?? ''}`} className="inline-flex h-[30px] flex-1 items-center justify-center rounded-md border border-[#dcdcd9] px-2 whitespace-nowrap text-[12.5px] font-medium text-ink-2 hover:border-[#b8b8b4]">
                    View as {selected.name.split(' ')[0]}
                  </Link>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/** Age in whole years from a YYYY-MM-DD date of birth, as of today (Melbourne). */
function ageOf(dob: string): number {
  const [y, m, d] = dob.split('-').map(Number)
  const [ty, tm, td] = TODAY.split('-').map(Number)
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0)
}
/** 14 Mar 1998 */
function fmtDob(dob: string): string {
  const [y, m, d] = dob.split('-').map(Number)
  return `${d} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${y}`
}

function Stat({ v, l, tone }: { v: React.ReactNode; l: string; tone?: 'ok' }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-lg border border-line bg-surface-2 px-3 py-2.5">
      <b className={cx('text-[18px] font-semibold', tone === 'ok' && 'text-[#1f7a3e]')}>{v}</b>
      <span className="text-[11px] text-muted">{l}</span>
    </div>
  )
}

/**
 * Every week the person has worked, newest first: "Mon 8 – Sun 14 Dec · 3 shifts". Tap a week to see the dates and
 * events in it. Weeks with nothing on them are skipped. The current week sits at the top, upcoming days included.
 */
function WeekHistory({ staffId }: { staffId: string }) {
  const events = useStore((s) => s.events)
  const [open, setOpen] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const weeks = useMemo(() => {
    const by = new Map<string, Event[]>()
    for (const e of events) if (e.runSheet.team.includes(staffId)) { const w = weekStart(e.date); by.set(w, [...(by.get(w) ?? []), e]) }
    return [...by.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([w, evs]) => ({ w, evs: evs.sort((a, b) => a.date.localeCompare(b.date)) }))
  }, [events, staffId])
  const shown = all ? weeks : weeks.slice(0, 8)
  if (weeks.length === 0) return <p className="px-4 py-2.5 text-xs text-muted">No shifts yet.</p>
  return (
    <div>
      {shown.map(({ w, evs }) => {
        const thisWeek = w === weekStart(TODAY)
        const isOpen = open === w
        return (
          <div key={w} className="border-t border-line-2 first:border-t-0">
            <button type="button" onClick={() => setOpen(isOpen ? null : w)} className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[12.5px] active:bg-surface-2">
              <span className="min-w-0 flex-1 truncate font-medium">
                Mon {weekLabel(w).replace(' – ', ' – Sun ')}
                {thisWeek && <span className="ml-1.5 rounded-full bg-yellow px-1.5 text-[10px] font-semibold text-ink">this week</span>}
              </span>
              <span className="shrink-0 text-muted">{evs.length} shift{evs.length === 1 ? '' : 's'}</span>
              <span className={cx('shrink-0 text-[10px] text-muted transition-transform', isOpen && 'rotate-90')}>›</span>
            </button>
            {isOpen && (
              <div className="bg-surface-2 pb-1">
                {evs.map((e) => {
                  const r = e.reports[staffId]
                  const past = e.date < TODAY
                  return (
                    <Row key={e.id} t={dayShort(e.date)}>
                      <Link to={`/events/${e.id}`} className="hover:text-brand">{e.title}</Link>
                      {past
                        ? <> · <span className={r ? 'text-[#1f7a3e]' : 'text-[#8a5a00]'}>{r ? `report ${stamp(r.submittedAt)}` : 'report missing'}</span></>
                        : <> · leave {e.runSheet.leave ?? '—'}<span className={cx('ml-1.5', e.crewStatus[staffId] === 'confirmed' ? 'text-[#1f7a3e]' : 'text-[#8a5a00]')}>{e.crewStatus[staffId] === 'confirmed' ? '✓' : e.crewStatus[staffId]}</span></>}
                    </Row>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}
      {weeks.length > shown.length && (
        <button type="button" onClick={() => setAll(true)} className="w-full border-t border-line-2 px-4 py-2 text-left text-[12px] text-muted hover:text-ink">Show all {weeks.length} weeks</button>
      )}
    </div>
  )
}

function Row({ t, children }: { t: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2.5 border-t border-line-2 px-4 py-2 text-[12.5px] first:border-t-0">
      <time className="w-14 shrink-0 text-[11.5px] text-muted">{t}</time>
      <span className="min-w-0">{children}</span>
    </div>
  )
}

function EditForm({ s, onChange, onAddressChange }: { s: Staff; onChange: (p: Partial<Staff>) => void; onAddressChange: () => void }) {
  // Typing stays local; the store (and database) get the value a moment after you stop typing or when
  // the field loses focus. Live reloads from other admins can't overwrite what you're mid-way through.
  const [d, setD] = useState<Staff>(s)
  const pending = useRef<Partial<Staff>>({})
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const flush = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    const p = pending.current
    pending.current = {}
    if (Object.keys(p).length) onChange(p)
  }
  const edit = (p: Partial<Staff>) => {
    setD((cur) => ({ ...cur, ...p }))
    pending.current = { ...pending.current, ...p }
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(flush, 500)
  }
  useEffect(() => () => flush(), []) // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (r: Role) => edit({ roles: d.roles.includes(r) ? d.roles.filter((x) => x !== r) : [...d.roles, r] })
  const suburbOf = (addr: string) => {
    const parts = addr.split(',').map((x) => x.trim()).filter(Boolean)
    const loc = [...parts].reverse().find((x) => /[A-Za-z]/.test(x) && !/australia/i.test(x) && !/^\d/.test(x)) ?? ''
    return loc.replace(/\b(VIC|NSW|QLD|SA|WA|TAS|NT|ACT)\b.*$/i, '').trim()
  }
  return (
    <div className="flex flex-col gap-3 px-4 py-3.5">
      <Field label="Name"><input className={inputCls} value={d.name} onChange={(e) => edit({ name: e.target.value })} onBlur={flush} /></Field>
      <Field label="Phone"><input className={inputCls} inputMode="tel" value={d.phone} onChange={(e) => edit({ phone: e.target.value })} onBlur={() => { const f = fmtPhone(d.phone); if (f !== d.phone) edit({ phone: f }); flush() }} /></Field>
      <Field label="Gender">
        <div className="flex gap-2">
          {(['m', 'f'] as const).map((g) => (
            <button key={g} type="button" onClick={() => { edit({ gender: d.gender === g ? null : g }); flush() }} className={cx('h-9 rounded-md border px-4 text-[13.5px] font-medium', d.gender === g ? 'border-ink bg-ink text-white' : 'border-[#dcdcd9] bg-surface hover:border-ink')}>
              {g === 'm' ? 'Man' : 'Woman'}
            </button>
          ))}
        </div>
      </Field>
      <Field label="Date of birth"><input type="date" className={inputCls} value={d.dob ?? ''} max={TODAY} onChange={(e) => { const v = e.target.value; edit({ dob: v && ageOf(v) >= 12 ? v : null }) }} onBlur={flush} />{d.dob && <span className="mt-1 block text-[12px] text-muted">{ageOf(d.dob)} years old</span>}</Field>
      <Field label="Home address">
        <AddressInput
          value={d.address ?? ''}
          placeholder="Start typing the street…"
          onCommit={(addr) => {
            const suburb = suburbOf(addr) || d.suburb
            setD((cur) => ({ ...cur, address: addr, suburb }))
            pending.current = { ...pending.current, address: addr, suburb }
            flush()
            if (addr) onAddressChange()
          }}
        />
        {d.suburb && <span className="text-[11px] text-muted">{d.suburb}</span>}
      </Field>
      <div>
        <p className="mb-1 text-xs text-muted">Can do</p>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(roleLabel) as Role[]).map((r) => (
            <button key={r} type="button" onClick={() => toggle(r)} className={cx('rounded-md border px-2.5 py-1 text-xs font-medium', d.roles.includes(r) ? 'border-ink bg-ink text-white' : 'border-[#dcdcd9]')}>
              {roleLabel[r]}
            </button>
          ))}
        </div>
      </div>
      <Field label="Licence"><input className={inputCls} value={d.licence} onChange={(e) => edit({ licence: e.target.value })} onBlur={flush} /></Field>
      <div>
        <p className="mb-1 text-xs text-muted">Usual days</p>
        <div className="flex flex-wrap gap-1.5">
          {DAYS.map((day) => {
            const on = usualList(d.usualDays).includes(day)
            return (
              <button
                key={day}
                type="button"
                onClick={() => {
                  const cur = usualList(d.usualDays)
                  const next = on ? cur.filter((x) => x !== day) : [...cur, day]
                  edit({ usualDays: DAYS.filter((x) => next.includes(x)).join(', ') })
                }}
                className={cx('rounded-md border px-2.5 py-1 text-xs font-medium', on ? 'border-ink bg-ink text-white' : 'border-[#dcdcd9]')}
              >
                {day}
              </button>
            )
          })}
        </div>
      </div>
      <Field label="Notes"><textarea rows={3} className={cx(inputCls, 'h-auto py-2')} value={d.notes} onChange={(e) => edit({ notes: e.target.value })} onBlur={flush} /></Field>
      <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={d.active} onChange={(e) => edit({ active: e.target.checked })} />Active</label>
      <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={!!d.trial} onChange={(e) => edit({ trial: e.target.checked })} />On trial</label>
    </div>
  )
}

/** The photo at the top of a person's panel. Click to add or change it. */
function StaffPhoto({ s, onSet }: { s: Staff; onSet: (url: string | null) => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [picked, setPicked] = useState<File | null>(null)
  return (
    <span className="relative shrink-0">
      <label className={cx('group relative block cursor-pointer rounded-full', busy && 'pointer-events-none opacity-60')} title={s.photoUrl ? 'Change photo' : 'Add photo'}>
        <Avatar name={s.name} src={s.photoUrl} size={52} />
        <span className="absolute -right-0.5 -bottom-0.5 inline-flex size-[22px] items-center justify-center rounded-full border-2 border-white bg-ink text-white group-hover:bg-brand">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
            <circle cx="12" cy="13" r="3.5" />
          </svg>
        </span>
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          aria-label={s.photoUrl ? `Change ${s.name}'s photo` : `Add a photo of ${s.name}`}
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            setErr(null)
            setPicked(f) // opens the adjust-photo step; nothing is uploaded until Save
          }}
        />
      </label>
      {picked && (
        <PhotoCropper
          file={picked}
          onCancel={() => setPicked(null)}
          onSave={async (photo) => {
            setBusy(true)
            try {
              onSet(await uploadStaffPhoto(s.id, photo))
              setPicked(null)
            } finally {
              setBusy(false)
            }
          }}
        />
      )}
      {s.photoUrl && (
        <button
          type="button"
          aria-label={`Remove ${s.name}'s photo`}
          title="Remove photo"
          onClick={() => confirm(`Remove ${s.name}'s photo?`) && onSet(null)}
          className="absolute -top-0.5 -right-0.5 inline-flex size-[18px] items-center justify-center rounded-full border-2 border-white bg-surface-3 text-[11px] leading-none text-muted hover:bg-bad-tint hover:text-bad-ink"
        >
          ×
        </button>
      )}
      {err && <span className="absolute top-full left-0 mt-0.5 text-[10.5px] whitespace-nowrap text-bad-ink">Upload failed</span>}
    </span>
  )
}

/** Their usual week, as they last told us in the staff app. */
function UsualWeekCard({ s }: { s: Staff }) {
  const u = s.usualWeek ?? {}
  const keys = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
  if (!keys.some((k) => u[k])) return null
  return (
    <>
      <CardHeader className="border-t">Their usual week</CardHeader>
      <dl className="grid grid-cols-[44px_minmax(0,1fr)] gap-x-3 gap-y-1.5 px-4 pt-1 pb-3.5 text-[13px]">
        {keys.map((k) => {
          const a = u[k]
          return (
            <Fragment key={k}>
              <dt className="text-muted capitalize">{k}</dt>
              <dd className={cx('font-medium', !a ? 'text-faint' : a === 'no' ? 'text-bad-ink' : 'text-ok-ink')}>{a ? slotLong(a) : '—'}</dd>
            </Fragment>
          )
        })}
      </dl>
    </>
  )
}
