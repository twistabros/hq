import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { initials } from '../store/useStore'

export function cx(...xs: Array<string | false | null | undefined>): string {
  return xs.filter(Boolean).join(' ')
}

/* ---------- buttons ---------- */

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'default' | 'primary' | 'ghost' | 'danger'
  size?: 'sm' | 'md' | 'lg'
}

export function Button({ variant = 'default', size = 'md', className, ...rest }: BtnProps) {
  return (
    <button
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-md border font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' && 'h-7 px-2 text-xs',
        size === 'md' && 'h-[30px] px-2.5 text-[12.5px]',
        size === 'lg' && 'h-11 px-4 text-sm rounded-lg',
        variant === 'default' && 'border-[#dcdcd9] bg-surface text-ink-2 hover:border-[#b8b8b4]',
        variant === 'primary' && 'border-ink bg-ink text-white hover:border-brand hover:bg-brand',
        variant === 'danger' && 'border-brand bg-brand text-white hover:bg-brand-dark',
        variant === 'ghost' && 'border-transparent bg-transparent text-muted hover:bg-surface-3 hover:text-ink',
        className,
      )}
      {...rest}
    />
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <span className="rounded border border-[#dcdcd9] bg-surface-2 px-1 text-[10.5px] text-muted">{children}</span>
  )
}

/* ---------- status ---------- */

export type Tone = 'ok' | 'warn' | 'bad' | 'neutral' | 'dark'

const toneChip: Record<Tone, string> = {
  ok: 'bg-ok-tint text-ok-ink',
  warn: 'bg-warn-tint text-warn-ink',
  bad: 'bg-bad-tint text-bad-ink',
  neutral: 'bg-surface-3 text-ink-2',
  dark: 'bg-ink text-white',
}
const toneDot: Record<Tone, string> = {
  ok: 'bg-ok',
  warn: 'bg-warn',
  bad: 'bg-bad',
  neutral: 'bg-faint',
  dark: 'bg-white',
}

export function Chip({ tone = 'neutral', dot = true, children, className }: { tone?: Tone; dot?: boolean; children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex h-[22px] items-center gap-1.5 rounded-full px-2 text-[11.5px] font-medium whitespace-nowrap', toneChip[tone], className)}>
      {dot && <span className={cx('size-[7px] shrink-0 rounded-full', toneDot[tone])} />}
      {children}
    </span>
  )
}

export function Dot({ tone, className }: { tone: Tone; className?: string }) {
  return <span className={cx('inline-block size-[7px] shrink-0 rounded-full', toneDot[tone], className)} />
}

export function Tag({ children, tone, className }: { children: ReactNode; tone?: Tone; className?: string }) {
  return (
    <span className={cx('inline-flex items-center rounded px-[7px] py-[2px] text-[11px] font-medium whitespace-nowrap', tone ? toneChip[tone] : 'bg-surface-3 text-ink-2', className)}>
      {children}
    </span>
  )
}

/* ---------- avatars ---------- */

export function Avatar({
  name,
  size = 26,
  tone,
  className,
  stacked,
  title,
  src,
}: {
  name: string
  /** photo; falls back to initials */
  src?: string | null
  size?: number
  tone?: 'unconfirmed' | 'dark' | 'declined'
  className?: string
  stacked?: boolean
  title?: string
}) {
  return (
    <span
      title={title ?? name}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
      className={cx(
        'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-white font-semibold',
        tone === 'unconfirmed' && 'bg-warn-tint text-warn-ink',
        tone === 'declined' && 'bg-bad-tint text-bad-ink line-through',
        tone === 'dark' && 'bg-ink text-white',
        !tone && 'bg-surface-3 text-ink',
        stacked && '-ml-1.5 first:ml-0',
        className,
      )}
    >
      {src ? <img src={src} alt="" draggable={false} className={cx('pointer-events-none size-full rounded-full object-cover select-none [-webkit-touch-callout:none] [-webkit-user-drag:none]', tone === 'unconfirmed' && 'opacity-60', tone === 'declined' && 'opacity-40 grayscale')} /> : initials(name)}
    </span>
  )
}

export function EmptySlot({ size = 26, onClick, className, stacked, label = 'Add more' }: { size?: number; onClick?: () => void; className?: string; stacked?: boolean; label?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.5) }}
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-full border-[1.5px] border-dashed border-[#b8b8b4] bg-surface text-muted leading-none hover:border-ink hover:text-ink',
        stacked && '-ml-1.5 first:ml-0',
        className,
      )}
    >
      +
    </button>
  )
}

/* ---------- layout ---------- */

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cx('rounded-[10px] border border-line bg-surface', className)}>{children}</section>
}

export function CardHeader({ children, right, className }: { children: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <div className={cx('flex items-center justify-between gap-2 border-b border-line-2 px-4 py-3 text-xs font-semibold tracking-[.05em] text-muted uppercase', className)}>
      <span>{children}</span>
      {right && <span className="font-normal tracking-normal normal-case">{right}</span>}
    </div>
  )
}

export function Kpi({ value, label, tone, dashed }: { value: ReactNode; label: string; tone?: 'ok' | 'warn' | 'bad'; dashed?: boolean }) {
  return (
    <div className={cx('flex min-w-[140px] flex-col gap-0.5 rounded-lg border border-line px-4 py-3', dashed ? 'border-dashed bg-transparent' : 'bg-surface')}>
      <b className={cx('text-[22px] font-semibold tracking-tight', tone === 'ok' && 'text-[#1f7a3e]', tone === 'warn' && 'text-[#8a5a00]', tone === 'bad' && 'text-brand')}>{value}</b>
      <span className="text-xs text-muted">{label}</span>
    </div>
  )
}

export function SectionLabel({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <p className="flex items-center justify-between px-0.5 pb-2 text-[11.5px] font-semibold tracking-[.05em] text-muted uppercase">
      <span>{children}</span>
      {right && <span className="font-normal tracking-normal normal-case">{right}</span>}
    </p>
  )
}

export function TrailerPill({ name, clash, className }: { name: string; clash?: boolean; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-[3px] text-xs font-medium whitespace-nowrap',
        clash ? 'border-brand bg-brand-tint text-bad-ink' : 'border-[#e2e2df] bg-surface-2 text-ink-2',
        className,
      )}
    >
      {name}
      {clash && <span className="text-[10px]">· clash</span>}
    </span>
  )
}

export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={cx('flex flex-col gap-1 text-xs text-muted', className)}>
      {label}
      {children}
    </label>
  )
}

export const inputCls =
  'h-8 rounded-md border border-[#dcdcd9] bg-surface px-2.5 text-[13px] text-ink outline-none focus:border-ink'
