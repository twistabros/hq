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
  const [adding, setAdding] = useState(false)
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
    <div className="mx-4 mb-1 rounded-[22px] border border-line bg-surface px-4 pt-3 pb-2 shadow-[0_4px_14px_rgba(0,0,0,.05)]">
      <div className="flex items-center justify-between">
        <h3 className="text-[13px] font-semibold tracking-tight text-ink">Important today:</h3>
        <span className="text-[11px] tabular-nums text-muted">{mine.length ? `${done.length} of ${mine.length} done` : 'Management only'}</span>
      </div>
      <ul className="mt-1">
        {[...open, ...done].map((t) => (
          <li key={t.id} className="flex items-start gap-3 border-b border-line-2 py-2 last:border-b-0">
            <button
              type="button"
              aria-label={t.done ? 'Mark not done' : 'Mark done'}
              onClick={() => toggleDayTask(t.id)}
              className={cx('mt-[3px] inline-flex size-[18px] shrink-0 items-center justify-center rounded-full border transition-colors', t.done ? 'border-[#8e8e93] bg-[#8e8e93] text-white' : 'border-[#c7c7cc] bg-white')}
            >
              {t.done && <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
            </button>
            <GrowingText
              defaultValue={t.text}
              key={t.text}
              onBlur={(e) => { if (e.target.value.trim() !== t.text) renameDayTask(t.id, e.target.value) }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLTextAreaElement).blur() } }}
              className={cx('min-w-0 flex-1 text-[13.5px]', t.done ? 'text-[#aeaeb2] line-through' : 'text-ink')}
            />
          </li>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <li key={`blank-${i}`} className="flex items-start gap-3 border-b border-line-2 py-2 last:border-b-0">
            <span className="mt-[3px] inline-flex size-[18px] shrink-0 rounded-full border border-[#c7c7cc] bg-white" />
            <GrowingText
              placeholder={`Checklist ${mine.length + i + 1}`}
              onBlur={(e) => { if (e.target.value.trim()) { addDayTask(date, e.target.value); e.target.value = '' } }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLTextAreaElement).blur() } }}
              className="min-w-0 flex-1 text-[13.5px] text-ink placeholder:text-[#c7c7cc]"
            />
          </li>
        ))}
      </ul>
      {adding ? (
        <div className="flex items-start gap-3 py-2">
          <span className="mt-[3px] inline-flex size-[18px] shrink-0 rounded-full border border-[#c7c7cc] bg-white" />
          <GrowingText
            autoFocus
            value={draft}
            placeholder={`Checklist ${mine.length + 1}`}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit() } if (e.key === 'Escape') { setDraft(''); setAdding(false) } }}
            onBlur={() => { commit(); setAdding(false) }}
            className="min-w-0 flex-1 text-[13.5px] text-ink placeholder:text-[#c7c7cc]"
          />
        </div>
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="flex items-center gap-2 py-2 text-[13px] font-medium text-[#8e8e93] active:text-ink">
          <span className="inline-flex size-[18px] items-center justify-center rounded-full bg-[#8e8e93] text-[13px] leading-none text-white">+</span>
          Add item
        </button>
      )}
    </div>
  )
}
