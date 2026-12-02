import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { cx, inputCls } from './ui'

interface Suggestion { text: string; main: string; secondary: string; placeId: string }

/**
 * Text box with Google address suggestions. Typing is local and instant; suggestions arrive after a
 * short pause and never overwrite what's typed until one is picked. `onCommit` fires when a suggestion
 * is chosen or the field loses focus with a changed value.
 */
export function AddressInput({
  value,
  onCommit,
  placeholder,
  className,
  autoFocus,
  id,
}: {
  value: string
  onCommit: (v: string) => void
  placeholder?: string
  className?: string
  autoFocus?: boolean
  id?: string
}) {
  const [text, setText] = useState(value)
  const [items, setItems] = useState<Suggestion[]>([])
  const [open, setOpen] = useState(false)
  const [idx, setIdx] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const committed = useRef(value)
  const session = useRef(crypto.randomUUID())
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const seq = useRef(0)

  // outside edits (e.g. a reload) only apply when the user isn't mid-typing
  useEffect(() => {
    if (value !== committed.current) {
      committed.current = value
      setText(value)
    }
  }, [value])

  const fetchSuggestions = (q: string) => {
    if (timer.current) clearTimeout(timer.current)
    if (q.trim().length < 3) { setItems([]); return }
    timer.current = setTimeout(async () => {
      const my = ++seq.current
      const { data, error } = await supabase.functions.invoke('places', { body: { input: q, session: session.current } })
      if (my !== seq.current) return
      if (error) { setError(error.message); return }
      if (data?.error) { setError(String(data.error)); setItems([]); return }
      setError(null)
      setItems(data?.suggestions ?? [])
      setIdx(0)
      setOpen(true)
    }, 280)
  }

  const commit = (v: string) => {
    const t = v.trim()
    setText(t)
    setOpen(false)
    setItems([])
    if (t !== committed.current) {
      committed.current = t
      onCommit(t)
    }
    session.current = crypto.randomUUID()
  }

  return (
    <div className="relative">
      <input
        id={id}
        className={cx(inputCls, 'w-full', className)}
        value={text}
        placeholder={placeholder}
        autoFocus={autoFocus}
        autoComplete="off"
        onChange={(e) => { setText(e.target.value); fetchSuggestions(e.target.value) }}
        onFocus={() => items.length && setOpen(true)}
        onBlur={() => setTimeout(() => { setOpen(false); commit(text) }, 120)}
        onKeyDown={(e) => {
          if (!open || !items.length) { if (e.key === 'Enter') { e.preventDefault(); commit(text) } return }
          if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(items.length - 1, i + 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)) }
          else if (e.key === 'Enter') { e.preventDefault(); commit(items[idx].text) }
          else if (e.key === 'Escape') setOpen(false)
        }}
      />
      {open && items.length > 0 && (
        <ul className="absolute top-full right-0 left-0 z-30 mt-1 max-h-60 overflow-auto rounded-lg border border-line bg-surface py-1 shadow-xl">
          {items.map((s, i) => (
            <li key={s.placeId}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => commit(s.text)}
                onMouseEnter={() => setIdx(i)}
                className={cx('flex w-full flex-col items-start px-3 py-1.5 text-left', i === idx ? 'bg-surface-3' : '')}
              >
                <span className="text-[13px] font-medium">{s.main || s.text}</span>
                {s.secondary && <span className="text-[11.5px] text-muted">{s.secondary}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="mt-1 text-[11px] text-bad-ink">Suggestions unavailable: {error}</p>}
    </div>
  )
}
