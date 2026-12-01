import { useState } from 'react'
import { useStore } from '../../store/useStore'
import { stamp } from '../../lib/date'
import { Card, CardHeader, Chip, cx } from '../../components/ui'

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
  return <input type="time" value={s[k] as string} onChange={(e) => set(k, e.target.value)} className="h-7 rounded-md border border-[#dcdcd9] px-1.5 text-xs" />
}
function Num({ s, set, k, unit }: { s: S; set: Setter; k: keyof S; unit: string }) {
  return (
    <span className="flex items-center gap-1 text-xs text-muted">
      <input type="number" value={s[k] as string} onChange={(e) => set(k, e.target.value)} className="h-7 w-14 rounded-md border border-[#dcdcd9] px-1.5 text-xs text-ink" />
      {unit}
    </span>
  )
}

export function AutomationsPage() {
  const [s, setS] = useState(defaults)
  const messages = useStore((s) => s.messages)
  const staff = useStore((s) => s.staff)
  const name = (id: string) => (id === 'all' ? 'everyone' : staff.find((x) => x.id === id)?.name ?? id)
  const set = (k: keyof typeof defaults, v: boolean | string) => setS({ ...s, [k]: v })

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 md:px-6">
        <h1 className="text-[16px] font-semibold tracking-tight">Automations</h1>
        <Chip tone="ok">Google Calendar connected · hello@twistabros.com.au</Chip>
      </header>
      <section className="flex flex-wrap items-start gap-4 px-4 py-4 md:px-6">
        <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-4">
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
          <p className="text-xs text-muted">These switches are display-only in the prototype. The messages below are what the app has "sent" so far in this session.</p>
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
