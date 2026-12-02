import { useState } from 'react'
import { useStore } from '../../store/useStore'
import { stamp, toLocal } from '../../lib/date'
import { Button, Card, CardHeader, Chip, cx, inputCls } from '../../components/ui'

const defaults = {
  rosterOnAssign: true,
  reminderDayBefore: true,
  reminderTime: '16:00',
  leaveCheckin: true,
  photosGate: true,
  reportAfter: true,
  reportDelay: '30',
  chaseAfter: '12',
  availMonday: true,
  availNudge: true,
  generatorMidnight: true,
}

type S = typeof defaults
type Setter = (k: keyof S, v: boolean | string) => void

function Row({ s, set, k, label, hint, input }: { s: S; set: Setter; k: keyof S; label: string; hint?: string; input?: React.ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-3 border-t border-line-2 px-4 py-3 text-[13px] first:border-t-0">
      <span>
        {label}
        {hint && <span className="block text-[11.5px] text-muted">{hint}</span>}
      </span>
      <span className="flex items-center gap-2">
        {input}
        <input type="checkbox" checked={s[k] as boolean} onChange={(e) => set(k, e.target.checked)} />
      </span>
    </label>
  )
}
function Time({ s, set, k }: { s: S; set: Setter; k: keyof S }) {
  return <input type="time" value={String(s[k])} onChange={(e) => set(k, e.target.value)} className="h-7 rounded-md border border-[#dcdcd9] px-1.5 text-xs" />
}
function Num({ s, set, k, unit }: { s: S; set: Setter; k: keyof S; unit: string }) {
  return (
    <span className="flex items-center gap-1 text-xs text-muted">
      <input type="number" value={String(s[k])} onChange={(e) => set(k, e.target.value)} className="h-7 w-14 rounded-md border border-[#dcdcd9] px-1.5 text-xs text-ink" />
      {unit}
    </span>
  )
}

export function AutomationsPage() {
  const saved = useStore((st) => st.settings.automations as Partial<typeof defaults> | undefined)
  const lastRun = useStore((st) => st.settings.automations_last_run as { at?: string; result?: Record<string, unknown> } | undefined)
  const [s, setS] = useState<typeof defaults>({ ...defaults, ...(saved ?? {}) })
  const messages = useStore((s) => s.messages)
  const settings = useStore((s) => s.settings)
  const setSetting = useStore((s) => s.setSetting)
  const syncNow = useStore((s) => s.syncNow)
  const syncing = useStore((s) => s.syncing)
  const recalc = useStore((s) => s.recalcDriveTimes)
  const [recalcMsg, setRecalcMsg] = useState<string | null>(null)
  const sync = settings.gcal_sync as { status?: string; last_at?: string; error?: string; added?: number; updated?: number; cancelled?: number; planned?: number; trigger?: string } | undefined
  const watch = settings.gcal_watch as { id?: string; expiration?: number; error?: string } | undefined
  const plan = (settings.calendar_auto_plan ?? {}) as { on?: boolean; assign?: 'off' | 'booked' | 'all' }
  const warehouse = (settings.warehouse ?? {}) as { name?: string; suburb?: string; address?: string; lat?: number; lng?: number }
  const [pinMsg, setPinMsg] = useState<string | null>(null)
  const staff = useStore((s) => s.staff)
  const name = (id: string) => (id === 'all' ? 'everyone' : staff.find((x) => x.id === id)?.name ?? id)
  const set = (k: keyof typeof defaults, v: boolean | string) => {
    const next = { ...s, [k]: v }
    setS(next)
    setSetting('automations', next)
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 md:px-6">
        <h1 className="text-[16px] font-semibold tracking-tight">Automations</h1>
        <Chip tone={sync?.status === 'ok' ? 'ok' : sync?.status === 'error' ? 'bad' : 'neutral'}>{sync?.status === 'ok' ? 'Google Calendar connected' : sync?.status === 'error' ? 'Google Calendar not connected' : 'Google Calendar never synced'}</Chip>
      </header>
      <section className="flex flex-wrap items-start gap-4 px-4 py-4 md:px-6">
        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-4">
          <Card>
            <CardHeader right={<Button size="sm" disabled={syncing} onClick={() => void syncNow()}>{syncing ? 'Syncing…' : 'Sync now'}</Button>}>Google Calendar</CardHeader>
            <div className="flex flex-col gap-2 px-4 py-3 text-[13px]">
              {sync?.status === 'ok' ? (
                <>
                <p>
                  Last sync {stamp(toLocal(sync.last_at) ?? '')}{sync.trigger === 'push' ? ' (calendar change)' : ''} · {sync.added ?? 0} added, {sync.updated ?? 0} updated, {sync.cancelled ?? 0} cancelled
                  {sync.planned ? `, ${sync.planned} run sheets filled in` : ''}.
                </p>
                <p className="text-[12.5px] text-ink-2">
                  {watch?.id && watch.expiration && watch.expiration > Date.now() ? (
                    <><b className="font-semibold text-ok-ink">Instant:</b> calendar changes arrive within seconds. Every 5 minutes as a backup.</>
                  ) : (
                    <>Every 5 minutes.{watch?.error ? <span className="text-bad-ink"> Instant updates aren't on: {watch.error}</span> : ' Instant updates switch on at the next sync.'}</>
                  )}
                </p>
                </>
              ) : (
                <>
                  <p className="text-bad-ink">{sync?.error ?? 'Not set up yet.'}</p>
                  <p className="text-[12.5px] leading-relaxed text-ink-2">
                    To connect: in Supabase → Edge Functions → Secrets add <code className="rounded bg-surface-3 px-1">GOOGLE_SA_EMAIL</code>, <code className="rounded bg-surface-3 px-1">GOOGLE_SA_PRIVATE_KEY</code> and{' '}
                    <code className="rounded bg-surface-3 px-1">GOOGLE_CALENDAR_ID</code>, and share the calendar with the service account email (see Settings → Calendar). Then press Sync now.
                  </p>
                </>
              )}
              <div className="mt-1 flex flex-col gap-2 border-t border-line-2 pt-3">
                <label className="flex items-start gap-2.5">
                  <input type="checkbox" className="mt-0.5 size-4 accent-brand" checked={!!plan.on} onChange={(e) => setSetting('calendar_auto_plan', { ...plan, on: e.target.checked })} />
                  <span>
                    <b className="font-semibold">Fill in run sheets from the calendar</b>
                    <span className="block text-[12px] text-muted">
                      For upcoming events: crowd and arrival time from the description, a trailer named in the title or on an "SOT:" line, crew 4 for 5,000+ people, lights "No" when it finishes before dark, and leave time from drive time. Only empty fields, once each, so your changes stick.
                    </span>
                  </span>
                </label>
                <label className={cx('flex flex-col gap-1 pl-[26px] text-[12px] text-muted', !plan.on && 'opacity-50')}>
                  Also hand out free trailers, cars and lights
                  <select className={cx(inputCls, 'w-auto')} disabled={!plan.on} value={plan.assign ?? 'off'} onChange={(e) => setSetting('calendar_auto_plan', { ...plan, assign: e.target.value })}>
                    <option value="off">No, I'll pick them</option>
                    <option value="booked">For booked events ("We are booked in", paid, 🥔 or ✅ in the title)</option>
                    <option value="all">For every calendar event</option>
                  </select>
                  <span>Picks the first ready Twista trailer not already out that day (2 Fryer first for 3,000+ people), a car that can tow it, and a lights kit if it runs past sunset.</span>
                </label>
              </div>
            </div>
          </Card>
          <Card>
            <CardHeader right={<span className="text-muted">Drive times are measured from here</span>}>Warehouse</CardHeader>
            <div className="flex flex-col gap-2.5 px-4 py-3">
              <label className="flex flex-col gap-1 text-xs text-muted">
                Address
                <input
                  className={inputCls}
                  defaultValue={warehouse.address ?? ''}
                  placeholder="e.g. 12 Example Rd, Laverton North VIC 3026"
                  onBlur={(e) => e.target.value !== (warehouse.address ?? '') && setSetting('warehouse', { ...warehouse, address: e.target.value })}
                />
              </label>
              <div className="flex items-center gap-2">
                <Button size="sm" onClick={() => void recalc().then(setRecalcMsg)}>Recalculate staff drive times</Button>
                {recalcMsg && <span className="text-xs text-muted">{recalcMsg}</span>}
              </div>
              <label className="flex flex-col gap-1 text-xs text-muted">
                Location pin (latitude, longitude) · staff clock on/off is checked against this
                <input
                  key={`${warehouse.lat},${warehouse.lng}`}
                  className={inputCls}
                  defaultValue={warehouse.lat != null && warehouse.lng != null ? `${warehouse.lat}, ${warehouse.lng}` : ''}
                  placeholder="e.g. -37.8472, 144.7821"
                  onBlur={(e) => {
                    const m = e.target.value.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/)
                    if (!e.target.value.trim()) return setSetting('warehouse', { ...warehouse, lat: null, lng: null })
                    if (!m) return setPinMsg('Type it as latitude, longitude')
                    setPinMsg(null)
                    setSetting('warehouse', { ...warehouse, lat: Number(m[1]), lng: Number(m[2]) })
                  }}
                />
              </label>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    setPinMsg('Getting this device\'s location…')
                    navigator.geolocation?.getCurrentPosition(
                      (p) => {
                        setSetting('warehouse', { ...warehouse, lat: Number(p.coords.latitude.toFixed(6)), lng: Number(p.coords.longitude.toFixed(6)) })
                        setPinMsg(`Pinned (±${Math.round(p.coords.accuracy)} m)`)
                      },
                      () => setPinMsg("Couldn't get a location. Allow location for this site, or type the pin."),
                      { enableHighAccuracy: true, timeout: 15000 },
                    )
                  }}
                >
                  Use this device's location
                </Button>
                <span className="text-xs text-muted">{pinMsg ?? (warehouse.lat == null ? 'Not set: clock on/off is recorded but not checked' : 'Over 300 m away is flagged')}</span>
              </div>
              <p className="text-[11.5px] text-muted">Needs the GOOGLE_MAPS_KEY secret (an API key with the Routes API enabled). New calendar events get their distance and drive time automatically once the address above is set.</p>
            </div>
          </Card>
          <Card>
            <CardHeader>Rostering</CardHeader>
            <Row s={s} set={set} k="rosterOnAssign" label="Text the roster as soon as someone is assigned" hint="Otherwise you press Send roster yourself" />
            <Row s={s} set={set} k="reminderDayBefore" label="Day-before reminder" input={<Time s={s} set={set} k="reminderTime" />} />
            <Row s={s} set={set} k="leaveCheckin" label="Leave check-in" hint="Staff tap 'Leaving now' at the warehouse. Late = flagged on the board" />
          </Card>
          <Card>
            <CardHeader>On the day</CardHeader>
            <Row s={s} set={set} k="photosGate" label="Shift doesn't start until 2 setup photos are in" hint="You get a notification when both land" />
            <Row s={s} set={set} k="generatorMidnight" label="Generator not ticked back by midnight → text the lead" />
          </Card>
          <Card>
            <CardHeader>After the event</CardHeader>
            <Row s={s} set={set} k="reportAfter" label="Ask for hours, sales and notes" input={<Num s={s} set={set} k="reportDelay" unit="min after end" />} />
            <Row s={s} set={set} k="chaseAfter" label="Chase missing reports" input={<Num s={s} set={set} k="chaseAfter" unit="h later" />} />
          </Card>
          <Card>
            <CardHeader>Availability</CardHeader>
            <Row s={s} set={set} k="availMonday" label="Ask everyone each Monday 09:00 for the week after" />
            <Row s={s} set={set} k="availNudge" label="Nudge non-repliers after 48 h" />
          </Card>
          <p className="text-xs text-muted">Switches save instantly. The scheduler runs every 15 minutes{lastRun?.at ? ` · last run ${stamp(toLocal(lastRun.at) ?? '')}` : ''}. Messages are written to the log on the right; they go out as texts once Twilio is connected.</p>
        </div>
        <div className="min-w-0 flex-[1_1_380px]">
          <Card>
            <CardHeader right={<span className="text-muted">{messages.length} sent</span>}>Message log</CardHeader>
            <div className="max-h-[70vh] overflow-auto">
              {[...messages].reverse().map((m) => (
                <div key={m.id} className="flex gap-2.5 border-t border-line-2 px-4 py-2.5 text-[12.5px] first:border-t-0">
                  <time className="w-[76px] shrink-0 text-[11.5px] text-muted">{stamp(m.at)}</time>
                  <span className="min-w-0">
                    <span className={cx('mr-1.5 rounded px-1.5 py-px text-[10.5px] font-semibold uppercase', m.kind === 'roster' ? 'bg-ink text-white' : m.kind === 'nudge' ? 'bg-warn-tint text-warn-ink' : 'bg-surface-3')}>{m.kind}</span>
                    → {name(m.to)}
                    <span className="block text-[11.5px] text-muted">{m.text}</span>
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </section>
    </div>
  )
}
