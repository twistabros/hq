import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cx } from '../../components/ui'

/** Phone-first wrapper for everything a staff member sees. No login: the link is the key. */
export function StaffShell({ children, header, kicker }: { children: ReactNode; header: ReactNode; kicker?: string }) {
  return (
    <div className="min-h-screen bg-ground">
      <div className="mx-auto flex min-h-screen max-w-[430px] flex-col bg-ground">
        <div className="bg-ink px-5 pt-[max(20px,env(safe-area-inset-top))] pb-5 text-white">
          <div className="mb-3 flex items-center gap-2.5">
            <img src="/logo.png" alt="" className="size-[30px] rounded-lg bg-white object-contain" />
            <span className="text-xs font-medium opacity-80">Twista Bro’s{kicker ? ` · ${kicker}` : ''}</span>
          </div>
          {header}
        </div>
        <div className="flex flex-1 flex-col gap-3 px-3.5 pt-3.5 pb-8">{children}</div>
        <p className="px-4 pb-6 text-center text-[11px] text-faint">
          Prototype · <Link to="/" className="underline">back to HQ admin</Link>
        </p>
      </div>
    </div>
  )
}

export function PCard({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('flex flex-col gap-3 rounded-[14px] border border-line bg-surface p-4', className)}>{children}</div>
}

export function PLabel({ children, right, className }: { children: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <span className={cx('flex items-center justify-between text-[11px] font-semibold tracking-[.06em] text-muted uppercase', className)}>
      <span>{children}</span>
      {right}
    </span>
  )
}

export function PButton({ children, onClick, variant = 'default', className, to, disabled }: { children: ReactNode; onClick?: () => void; variant?: 'default' | 'primary' | 'dark'; className?: string; to?: string; disabled?: boolean }) {
  const cls = cx(
    'flex h-12 w-full items-center justify-center gap-2 rounded-xl border text-[15px] font-semibold',
    variant === 'default' && 'border-[#dcdcd9] bg-surface text-ink',
    variant === 'primary' && 'border-brand bg-brand text-white active:bg-brand-dark',
    variant === 'dark' && 'border-ink bg-ink text-white',
    disabled && 'opacity-50',
    className,
  )
  if (to) return <Link to={to} className={cls}>{children}</Link>
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={cls}>
      {children}
    </button>
  )
}
