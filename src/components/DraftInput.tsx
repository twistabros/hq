import { useEffect, useRef, useState, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react'

/**
 * Inputs whose typing stays local and is committed a moment after you stop (or on blur).
 * Outside changes (another admin, a reload) only apply when you're not mid-edit.
 */
function useDraft(value: string, onCommit: (v: string) => void, delay = 500) {
  const [text, setText] = useState(value)
  const committed = useRef(value)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const dirty = useRef(false)

  useEffect(() => {
    if (!dirty.current && value !== committed.current) {
      committed.current = value
      setText(value)
    }
  }, [value])

  const flush = (v?: string) => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    const next = v ?? text
    dirty.current = false
    if (next !== committed.current) {
      committed.current = next
      onCommit(next)
    }
  }
  const change = (v: string) => {
    setText(v)
    dirty.current = true
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => flush(v), delay)
  }
  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); if (dirty.current) flush() } }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return { text, change, flush }
}

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: string; onCommit: (v: string) => void; delay?: number }

export function DraftInput({ value, onCommit, delay, ...rest }: InputProps) {
  const d = useDraft(value, onCommit, delay)
  return <input {...rest} value={d.text} onChange={(e) => d.change(e.target.value)} onBlur={() => d.flush()} />
}

type AreaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> & { value: string; onCommit: (v: string) => void; delay?: number; autoGrow?: boolean }

export function DraftTextarea({ value, onCommit, delay, autoGrow, ...rest }: AreaProps) {
  const d = useDraft(value, onCommit, delay)
  const ref = useRef<HTMLTextAreaElement>(null)
  // autoGrow: the box is as tall as its text, so nothing is hidden behind a scrollbar.
  useEffect(() => {
    const el = ref.current
    if (!autoGrow || !el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [autoGrow, d.text])
  return <textarea ref={ref} {...rest} value={d.text} onChange={(e) => d.change(e.target.value)} onBlur={() => d.flush()} />
}
