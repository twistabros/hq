import { useLayoutEffect, useRef, useState, type TextareaHTMLAttributes } from 'react'
import { useStore } from '../store/useStore'
import { cx } from './ui'

/** A one-line box that grows to fit as you type, so long items wrap onto a second line instead of scrolling sideways. */
function GrowingText({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const fit = () => { const el = ref.current; if (!el) return; el.style.height = '0px'; el.style.height = `${el.scrollHeight}px` }
  useLayoutEffect(fit)
  return <textarea ref={ref} rows={1} {...props} onInput={(e) => { fit(); props.onInput?.(e) }} className={cx('block w-full resize-none overflow-hidden bg-transparent leading-[1.4] outline-none', className)} />
}

/**
 * Management's to-do list for one day, above event 1 on the day view. Staff never see it.
 * Works like iPhone Reminders: tap the circle to tick a line off, it dims, gets a strike-through and drops to the bottom.
 * Tap the text to edit it; clear the text to remove the line.
 */
export function DayChecklist({ date }: { date: string }) {
  const tasks = useStore((s) => s.dayTasks)
  const addDayTask = useStore((s) => s.addDayTask)
  const toggleDayTask = useStore((s) => s.toggleDayTask)
  const renameDayTask = useStore((s) => s.renameDayTask)
  const [draft, setDraft] = useState('')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const copy = (t: { id: string; text: string }) => {
    void navigator.clipboard?.writeText(t.text).then(() => { setCopiedId(t.id); setTimeout(() => setCopiedId((c) => (c === t.id ? null : c)), 1800) })
  }
  const mine = tasks.filter((t) => t.date === date)
  const open = mine.filter((t) => !t.done)
  const done = mine.filter((t) => t.done)
  const commit = () => {
    if (draft.trim()) addDayTask(date, draft)
    setDraft('')
  }
  // Two blank lines are always there to type into; more come from the + button.
  const blanks = Math.max(0, 2 - mine.length)
  return (
    <div className="mx-4 mb-1 rounded-[20px] bg-white px-4 pt-3.5 pb-1 shadow-[0_1px_2px_rgba(0,0,0,.04),0_10px_30px_rgba(0,0,0,.07)]">
      {/* one line: 'Moe Read' on the left, the heading dead centre */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center pb-1">
        <span className="text-[13px] font-medium text-[#8e8e93]">Moe Read</span>
        <h3 className="text-[16px] font-bold tracking-[-.02em] text-ink">Important today:</h3>
        <span />
      </div>
      <ul>
        {[...open, ...done].map((t) => (
          <li key={t.id} className="flex items-start gap-3 py-[9px] [&+li]:border-t [&+li]:border-[#f0f0f2]">
            <button
              type="button"
              aria-label={t.done ? 'Mark not done' : 'Mark done'}
              onClick={() => toggleDayTask(t.id)}
              className={cx('mt-[2px] inline-flex size-[21px] shrink-0 items-center justify-center rounded-full border-[1.5px] transition-all duration-200 active:scale-90', t.done ? 'border-ink bg-ink text-white' : 'border-[#c7c7cc] bg-white')}
            >
              {t.done && <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
            </button>
            <GrowingText
              defaultValue={t.text}
              key={t.text}
              onBlur={(e) => { if (e.target.value.trim() !== t.text) renameDayTask(t.id, e.target.value) }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLTextAreaElement).blur() } }}
              className={cx('min-w-0 flex-1 text-[14.5px] tracking-[-.01em] transition-colors', t.done ? 'text-[#b4b4b8] line-through decoration-[#b4b4b8]' : 'text-ink')}
            />
            <button
              type="button"
              onClick={() => copy(t)}
              title="Copy this line"
              className={cx('inline-flex h-6 w-[60px] shrink-0 items-center justify-center rounded-md text-[12px] leading-none font-semibold transition-colors', copiedId === t.id ? 'bg-[#34c759] text-white' : 'bg-[#f2f2f7] text-[#6e6e73] active:bg-[#e5e5ea]')}
            >
              {copiedId === t.id ? 'Copied' : 'Copy'}
            </button>
          </li>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <li key={`blank-${i}`} className="flex items-start gap-3 py-[9px] [&+li]:border-t [&+li]:border-[#f0f0f2]">
            <span className="mt-[2px] inline-flex size-[21px] shrink-0 rounded-full border-[1.5px] border-[#c7c7cc] bg-white" />
            <GrowingText
              placeholder={`Checklist ${mine.length + i + 1}`}
              onBlur={(e) => { if (e.target.value.trim()) { addDayTask(date, e.target.value); e.target.value = '' } }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLTextAreaElement).blur() } }}
              className="min-w-0 flex-1 text-[14.5px] tracking-[-.01em] text-ink placeholder:text-[#c7c7cc]"
            />
          </li>
        ))}
      </ul>
      {blanks === 0 && (
        /* always-there add line: type, press return (or tap away) and it becomes an item */
        <div className="flex items-start gap-3 border-t border-[#f0f0f2] py-[9px]">
          <span className="mt-[2px] inline-flex size-[21px] shrink-0 items-center justify-center rounded-full bg-[#8e8e93] text-[15px] leading-none font-medium text-white">+</span>
          <GrowingText
            value={draft}
            placeholder="Add text"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit() } if (e.key === 'Escape') setDraft('') }}
            onBlur={commit}
            className="min-w-0 flex-1 text-[14.5px] tracking-[-.01em] text-ink placeholder:font-semibold placeholder:text-[#8e8e93]"
          />
        </div>
      )}
    </div>
  )
}
