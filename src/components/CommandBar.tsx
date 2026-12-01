import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore'
import { dayLong, weekStart } from '../lib/date'
import { Kbd, cx } from './ui'
import { CalendarIcon, CheckIcon, InboxIcon, ListIcon, PersonIcon, TrailerIcon } from './icons'

interface Item {
  id: string
  label: string
  hint?: string
  group: string
  icon?: React.ComponentType<React.SVGProps<SVGSVGElement>>
  run: () => void
}

export function CommandBar({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('')
  const [idx, setIdx] = useState(0)
  const ref = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const events = useStore((s) => s.events)
  const staff = useStore((s) => s.staff)
  const trailers = useStore((s) => s.trailers)

  useEffect(() => ref.current?.focus(), [])

  const items = useMemo<Item[]>(() => {
    const go = (to: string) => () => {
      navigate(to)
      onClose()
    }
    const pages: Item[] = [
      { id: 'p1', label: 'Week board', group: 'Go to', icon: CalendarIcon, run: go('/') },
      { id: 'p2', label: 'Events', group: 'Go to', icon: ListIcon, run: go('/events') },
      { id: 'p3', label: 'Availability', group: 'Go to', icon: CheckIcon, run: go('/availability') },
      { id: 'p4', label: 'Reports', group: 'Go to', icon: InboxIcon, run: go('/reports') },
      { id: 'p5', label: 'Staff', group: 'Go to', icon: PersonIcon, run: go('/staff') },
      { id: 'p6', label: 'Trailers & cars', group: 'Go to', icon: TrailerIcon, run: go('/fleet') },
    ]
    const evs: Item[] = events.map((e) => ({
      id: e.id,
      label: e.title,
      hint: `${dayLong(e.date)} · ${e.suburb}`,
      group: 'Events',
      run: go(`/?week=${weekStart(e.date)}&event=${e.id}`),
    }))
    const sts: Item[] = staff
      .filter((s) => s.active)
      .map((s) => ({ id: s.id, label: s.name, hint: s.suburb, group: 'Staff', run: go(`/staff?id=${s.id}`) }))
    const trs: Item[] = trailers.map((t) => ({ id: t.id, label: t.name, hint: 'Trailer', group: 'Trailers', run: go('/fleet') }))
    return [...pages, ...evs, ...sts, ...trs]
  }, [events, staff, trailers, navigate, onClose])

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return items.slice(0, 12)
    return items.filter((i) => i.label.toLowerCase().includes(s) || i.hint?.toLowerCase().includes(s)).slice(0, 14)
  }, [q, items])

  useEffect(() => setIdx(0), [q])

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setIdx((i) => Math.min(filtered.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setIdx((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter') {
      filtered[idx]?.run()
    }
  }

  let lastGroup = ''

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 p-4 pt-[12vh]" onClick={onClose}>
      <div className="w-full max-w-[560px] overflow-hidden rounded-xl border border-line bg-surface shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-line-2 px-4">
          <input
            ref={ref}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder="Jump to an event, a person, a trailer…"
            className="h-12 flex-1 bg-transparent text-[14px] outline-none"
          />
          <Kbd>esc</Kbd>
        </div>
        <div className="max-h-[50vh] overflow-auto py-1.5">
          {filtered.length === 0 && <p className="px-4 py-6 text-center text-muted">Nothing matches.</p>}
          {filtered.map((it, i) => {
            const showGroup = it.group !== lastGroup
            lastGroup = it.group
            return (
              <div key={it.id}>
                {showGroup && <p className="px-4 pt-2 pb-1 text-[11px] font-semibold tracking-wider text-muted uppercase">{it.group}</p>}
                <button
                  type="button"
                  onMouseEnter={() => setIdx(i)}
                  onClick={it.run}
                  className={cx('flex w-full items-center gap-3 px-4 py-2 text-left', i === idx ? 'bg-surface-3' : '')}
                >
                  {it.icon ? <it.icon className="text-muted" /> : <span className="size-4" />}
                  <span className="flex-1 truncate text-[13px] font-medium">{it.label}</span>
                  {it.hint && <span className="truncate text-xs text-muted">{it.hint}</span>}
                </button>
              </div>
            )
          })}
        </div>
        <div className="flex gap-3 border-t border-line-2 px-4 py-2 text-[11px] text-muted">
          <span>
            <Kbd>↑↓</Kbd> move
          </span>
          <span>
            <Kbd>↵</Kbd> open
          </span>
        </div>
      </div>
    </div>
  )
}
