import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cx } from '../../../components/ui'
import { DAY_NAMES, parse } from '../../../lib/date'
import { STEPS } from './shift'

export function Card({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <section aria-label={label} className={cx('flex min-w-0 flex-col gap-3.5 rounded-[18px] border border-line bg-surface p-4 sm:p-5', className)}>
      {children}
    </section>
  )
}

export function Label({ children, right, className }: { children: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <div className={cx('flex items-center justify-between gap-2 text-[11px] font-semibold tracking-[.06em] text-muted uppercase', className)}>
      <span>{children}</span>
      {right}
    </div>
  )
}

type BtnProps = { children: ReactNode; onClick?: () => void; to?: string; href?: string; variant?: 'default' | 'dark' | 'go' | 'red'; className?: string; disabled?: boolean; busy?: boolean; label?: string }

/** `disabled` greys the button out (locked); `busy` blocks taps but keeps its colour while something saves. */
export function Btn({ children, onClick, to, href, variant = 'default', className, disabled, busy, label }: BtnProps) {
  const locked = disabled && !busy
  const cls = cx(
    'inline-flex h-12 items-center justify-center gap-2.5 rounded-[14px] border px-4 text-[15px] font-bold whitespace-nowrap transition-colors [&>svg]:shrink-0',
    locked && 'cursor-not-allowed border-[#ececea] bg-[#ececea] text-muted',
    !locked && variant === 'default' && 'border-[#d6d6d2] bg-surface text-ink active:bg-surface-3',
    !locked && variant === 'dark' && 'border-ink bg-ink text-white active:bg-ink-2',
    !locked && variant === 'go' && 'border-ok bg-ok text-white active:bg-ok-ink',
    !locked && variant === 'red' && 'border-brand bg-brand text-white active:bg-brand-dark',
    busy && 'cursor-progress opacity-80',
    className,
  )
  if (to) return <Link to={to} className={cls} aria-label={label}>{children}</Link>
  if (href) return <a href={href} className={cls} aria-label={label} target={href.startsWith('http') ? '_blank' : undefined} rel="noreferrer">{children}</a>
  return (
    <button type="button" onClick={onClick} disabled={disabled || busy} aria-label={label} className={cls}>
      {children}
    </button>
  )
}

export function DayBox({ date, tone }: { date: string; tone?: 'today' | 'bad' | 'warn' }) {
  const x = parse(date)
  return (
    <span
      className={cx(
        'flex w-12 shrink-0 flex-col items-center rounded-xl py-1.5 text-[11px] font-bold uppercase',
        !tone && 'bg-surface-3 text-muted',
        tone === 'today' && 'bg-ink text-yellow',
        tone === 'bad' && 'bg-bad-tint text-bad-ink',
        tone === 'warn' && 'bg-warn-tint text-warn-ink',
      )}
    >
      {DAY_NAMES[x.getDay()]}
      <b className={cx('text-[19px] leading-tight', !tone && 'text-ink', tone === 'today' && 'text-white')}>{x.getDate()}</b>
    </span>
  )
}

export function Pill({ children, tone = 'ok' }: { children: ReactNode; tone?: 'ok' | 'warn' | 'bad' | 'muted' }) {
  return (
    <span
      className={cx(
        'shrink-0 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap',
        tone === 'ok' && 'bg-ok-tint text-ok-ink',
        tone === 'warn' && 'bg-warn-tint text-warn-ink',
        tone === 'bad' && 'bg-bad-tint text-bad-ink',
        tone === 'muted' && 'bg-surface-3 text-muted',
      )}
    >
      {children}
    </span>
  )
}

/** The five event-day steps. `step` is the one to do next (6 = all done). `notes` go under each label on wide screens. */
export function Stepper({ step, notes }: { step: number; notes?: (string | null)[] }) {
  return (
    <ol aria-label="Shift steps" className="grid grid-cols-5 gap-1 md:gap-2">
      {STEPS.map((name, i) => {
        const n = i + 1
        const done = n < step
        const cur = n === step
        return (
          <li
            key={name}
            aria-current={cur ? 'step' : undefined}
            className={cx(
              'flex flex-col items-center gap-1.5 text-center text-[11px] font-semibold md:flex-row md:gap-2.5 md:rounded-[14px] md:border md:bg-surface md:p-3 md:text-left',
              done ? 'text-ok-ink md:border-line' : cur ? 'text-ink md:border-2 md:border-ink' : 'text-muted md:border-line',
            )}
          >
            <span
              className={cx(
                'inline-flex size-[30px] shrink-0 items-center justify-center rounded-full text-[13px] font-bold',
                done && 'bg-ok text-white',
                cur && 'bg-ink text-white shadow-[0_0_0_4px_var(--color-yellow)]',
                !done && !cur && 'bg-[#ececea] text-muted',
              )}
            >
              {done ? '✓' : n}
            </span>
            <span className="min-w-0">
              <span className="block md:text-[14px] md:font-bold md:text-ink">{name}</span>
              {notes?.[i] && <span className="hidden truncate text-xs font-medium text-muted md:block">{notes[i]}</span>}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

export const Spinner = () => <span className="inline-block size-5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />

/** A person's photo, or their initials when there isn't one. */
export function Face({ name, src, size = 36, dark }: { name: string; src?: string | null; size?: number; dark?: boolean }) {
  return (
    <span
      style={{ width: size, height: size, fontSize: Math.round(size * 0.34) }}
      className={cx('inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold', dark ? 'bg-ink text-yellow' : 'bg-surface-3 text-ink')}
    >
      {src ? <img src={src} alt="" className="size-full object-cover" /> : name.split(' ').map((x) => x[0]).slice(0, 2).join('').toUpperCase()}
    </span>
  )
}
