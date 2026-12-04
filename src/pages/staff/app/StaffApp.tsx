import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useOutletContext, useParams } from 'react-router-dom'
import { cx } from '../../../components/ui'
import { useAuth } from '../../../store/useAuth'
import { staffApi, uploadStaffPhoto, type StaffHome } from '../../../lib/staffApi'
import { Face } from './ui'
import { Bad, Wait } from '../ShiftPage'
import { stepOf, toConfirm, todayShift } from './shift'

export interface StaffCtx {
  home: StaffHome
  token: string
  refresh: () => Promise<void>
}
export const useStaff = () => useOutletContext<StaffCtx>()

const I = {
  today: <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2" />,
  shifts: <path d="M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM4 10h16M9 3v4M15 3v4" />,
  avail: <path d="M5 12l4 4 10-10" />,
  hours: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  chat: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
}
export const Ico = ({ d, size = 22 }: { d: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
)


/** The staff app: left nav (sidebar on wide screens, slide-out on phones) around Today, My shifts, Availability and My hours. */
export function StaffApp() {
  const { staffToken = '' } = useParams()
  const [home, setHome] = useState<StaffHome | null | undefined>(undefined)
  const [err, setErr] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  // admins who opened "View as" get a way back; staff never sign in, so they never see it
  const authStatus = useAuth((s) => s.status)
  const authInit = useAuth((s) => s.init)
  useEffect(() => authInit(), [authInit])
  const loc = useLocation()

  const refresh = useCallback(async () => {
    try {
      setHome(await staffApi.home(staffToken))
      setErr(null)
    } catch (e) {
      setErr((e as Error).message)
      setHome((h) => (h === undefined ? null : h))
    }
  }, [staffToken])

  useEffect(() => void refresh(), [refresh])
  // fresh data when they come back to the app (e.g. after taking a photo or switching apps)
  useEffect(() => {
    const on = () => document.visibilityState === 'visible' && void refresh()
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [refresh])
  useEffect(() => setOpen(false), [loc.pathname])

  if (home === undefined) return <Wait />
  if (!home) return <Bad reason={err} />

  const today = todayShift(home)
  const onShift = !!today && today.date === home.today && stepOf(today) < 6 && !!today.clock_on_at
  const confirmN = toConfirm(home).length
  const availReply = home.next_week.asked && !home.next_week.replied
  const base = `/me/${staffToken}`
  const first = home.me.name.split(' ')[0]

  const items: { to: string; label: string; icon: ReactNode; end?: boolean; badge?: ReactNode }[] = [
    { to: base, label: 'Today', icon: I.today, end: true, badge: onShift ? <Badge tone="go">On shift</Badge> : today && today.date === home.today && stepOf(today) < 6 ? <Badge tone="dark">Shift today</Badge> : null },
    { to: `${base}/shifts`, label: 'My shifts', icon: I.shifts, badge: confirmN > 0 ? <Badge tone="warn">{confirmN}<span className="lg:hidden"> to confirm</span></Badge> : null },
    { to: `${base}/availability`, label: 'Availability', icon: I.avail, badge: availReply ? <Badge tone="bad">Reply</Badge> : null },
    { to: `${base}/hours`, label: 'My hours', icon: I.hours },
  ]
  const title = loc.pathname.startsWith(`${base}/messages`) ? 'Messages' : items.find((x) => (x.end ? loc.pathname.replace(/\/$/, '') === base : loc.pathname.startsWith(x.to)))?.label ?? 'Today'

  const nav = (
    <nav aria-label="Main" className="flex h-full flex-col gap-1 px-3 pt-4 pb-5">
      <div className="flex items-center gap-2.5 px-1.5 pb-5">
        <img src="/logo.png" alt="Twista Bro’s" className="size-9 rounded-[9px] border border-line bg-white object-contain" />
        <span className="flex-1 text-[15px] font-bold">Twista Bro’s crew</span>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="inline-flex size-11 items-center justify-center rounded-xl lg:hidden">
          <Ico d={I.close} />
        </button>
      </div>
      {items.map((x) => (
        <NavLink
          key={x.label}
          to={x.to}
          end={x.end}
          className={({ isActive }) => cx('flex h-14 items-center gap-3.5 rounded-[14px] px-3.5 text-[16px] font-semibold lg:h-12 lg:text-[15px]', isActive ? 'bg-ink text-white' : 'text-ink hover:bg-surface-3')}
        >
          <Ico d={x.icon} />
          <span className="whitespace-nowrap">{x.label}</span>
          {x.badge && <span className="ml-auto">{x.badge}</span>}
        </NavLink>
      ))}
      <div className="mt-auto flex flex-col gap-3 pt-6">
        <NavLink
          to={`${base}/messages`}
          onClick={() => setOpen(false)}
          className={({ isActive }) => cx('flex h-[52px] items-center gap-2.5 rounded-[14px] border px-3 text-[14.5px] font-semibold whitespace-nowrap [&>svg]:shrink-0', isActive ? 'border-ink bg-ink text-white' : 'border-[#d6d6d2]')}
        >
          <Ico d={I.chat} /> Message Twista Bro’s
          {!!home.me.chat_unread && <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1.5 text-[11.5px] font-bold text-white">{home.me.chat_unread}</span>}
        </NavLink>
        <PhotoPicker ctx={{ home, token: staffToken, refresh }} className="flex items-center gap-2.5 rounded-[14px] px-1.5 py-1 hover:bg-surface-3">
          {(busy) => (
            <>
              <span className="relative">
                <Face name={home.me.name} src={home.me.photo_url} size={40} dark />
                <span className="absolute -right-1 -bottom-1 inline-flex size-[18px] items-center justify-center rounded-full border-2 border-surface bg-ink text-white">
                  <CamI size={9} />
                </span>
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{home.me.name}</span>
                <span className="block text-[12.5px] text-muted">{busy ? 'Uploading…' : home.me.photo_url ? 'Change photo' : 'Add your photo'}</span>
              </span>
            </>
          )}
        </PhotoPicker>
      </div>
    </nav>
  )

  return (
    <>
    {authStatus === 'admin' && (
      <div className="relative z-50 flex h-11 items-center gap-3 bg-brand px-3.5 text-[13.5px] text-white lg:px-5">
        <span className="min-w-0 flex-1 truncate">Admin view · you're seeing what <b className="font-semibold">{home.me.name}</b> sees</span>
        <Link to={`/staff?id=${home.me.id}`} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-white px-3 text-[13px] font-semibold text-brand">
          ← Back to admin
        </Link>
      </div>
    )}
    <div className="min-h-screen bg-ground text-ink lg:flex">
      {/* wide screens: fixed sidebar */}
      <aside className="hidden w-[248px] shrink-0 border-r border-line bg-surface lg:block">
        <div className={cx('sticky top-0', authStatus === 'admin' ? 'h-[calc(100vh-44px)]' : 'h-screen')}>{nav}</div>
      </aside>

      {/* phones: slide-out from the left */}
      <div className={cx('fixed inset-0 z-40 lg:hidden', open ? '' : 'pointer-events-none')} aria-hidden={!open}>
        <div onClick={() => setOpen(false)} className={cx('absolute inset-0 bg-ink/50 transition-opacity', open ? 'opacity-100' : 'opacity-0')} />
        <div className={cx('absolute inset-y-0 left-0 w-[304px] max-w-[85vw] bg-surface shadow-2xl transition-transform', open ? 'translate-x-0' : '-translate-x-full')}>{nav}</div>
      </div>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex h-[60px] items-center gap-2.5 border-b border-line bg-surface px-3 pt-[env(safe-area-inset-top)] lg:hidden">
          <button type="button" onClick={() => setOpen(true)} aria-label="Open menu" className="inline-flex size-11 items-center justify-center rounded-xl">
            <Ico d={I.menu} />
          </button>
          <span className="flex-1 text-[17px] font-bold">{title}</span>
          {onShift && today?.clock_on_at ? <OnClock since={today.clock_on_at} /> : <span aria-label={first}><Face name={home.me.name} src={home.me.photo_url} size={34} dark /></span>}
        </header>
        {err && <p className="bg-bad-tint px-4 py-2 text-[13px] text-bad-ink">Couldn't refresh: {err}. Check your signal.</p>}
        <main className="mx-auto flex w-full max-w-[1100px] flex-col gap-3.5 px-3.5 pt-4 pb-10 sm:px-6 lg:gap-5 lg:px-8 lg:pt-7">
          <Outlet context={{ home, token: staffToken, refresh } satisfies StaffCtx} />
        </main>
      </div>
    </div>
    </>
  )
}

function Badge({ children, tone }: { children: ReactNode; tone: 'go' | 'warn' | 'bad' | 'dark' }) {
  return (
    <span
      className={cx(
        'rounded-full px-2 py-0.5 text-[11.5px] font-bold whitespace-nowrap',
        tone === 'go' && 'bg-ok text-white',
        tone === 'warn' && 'bg-warn-tint text-warn-ink',
        tone === 'bad' && 'bg-bad-tint text-bad-ink',
        tone === 'dark' && 'bg-yellow text-ink',
      )}
    >
      {children}
    </span>
  )
}

/** "On the clock · 2 h 04" with a live minute count. */
export function OnClock({ since, big }: { since: string; big?: boolean }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(t)
  }, [])
  const m = Math.max(0, Math.floor((now - new Date(since).getTime()) / 60000))
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full bg-ok-tint font-bold text-ok-ink', big ? 'px-3.5 py-2 text-sm' : 'px-2.5 py-1 text-[12.5px]')}>
      <span className="size-2 rounded-full bg-ok" />
      On the clock · {Math.floor(m / 60)} h {String(m % 60).padStart(2, '0')}
    </span>
  )
}

export const CamI = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
    <circle cx="12" cy="13" r="3.5" />
  </svg>
)

/** Tap to take or choose a photo of yourself. Uploads it and saves it as your photo. */
export function PhotoPicker({ ctx, className, children }: { ctx?: StaffCtx; className?: string; children: (busy: boolean, err: string | null) => ReactNode }) {
  const outlet = useOutletContext<StaffCtx | undefined>()
  const { home, token, refresh } = (ctx ?? outlet)!
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  return (
    <label className={cx('cursor-pointer', busy && 'pointer-events-none', className)}>
      {children(busy, err)}
      <input
        type="file"
        accept="image/*"
        capture="user"
        className="sr-only"
        aria-label={home.me.photo_url ? 'Change your photo' : 'Add your photo'}
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          setBusy(true)
          setErr(null)
          try {
            await staffApi.setPhoto(token, await uploadStaffPhoto(home.me.id, f))
            await refresh()
          } catch (x) {
            setErr((x as Error).message)
          }
          setBusy(false)
        }}
      />
    </label>
  )
}
