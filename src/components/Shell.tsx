import { useEffect, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore'
import { useAuth } from '../store/useAuth'
import { OPEN_ACCESS } from '../lib/supabase'
import { TODAY } from '../lib/date'
import { Button, Kbd, cx } from './ui'
import { CalendarIcon, CheckIcon, GearIcon, InboxIcon, LeadsIcon, MailIcon, ListIcon, PersonIcon, SearchIcon, TrailerIcon } from './icons'
import { CommandBar } from './CommandBar'

type NavItem = { to: string; label: string; icon: typeof CalendarIcon; end?: boolean; badge?: boolean }
const sections: { title: string; items: NavItem[] }[] = [
  {
    title: 'Operations',
    items: [
      { to: '/', label: 'Roster', icon: CalendarIcon, end: true },
      { to: '/events', label: 'Events', icon: ListIcon },
      { to: '/availability', label: 'Availability', icon: CheckIcon },
      { to: '/reports', label: 'Reports', icon: InboxIcon, badge: true },
      { to: '/staff', label: 'Staff', icon: PersonIcon },
      { to: '/fleet', label: 'Trailers & cars', icon: TrailerIcon },
    ],
  },
  {
    title: 'Sales',
    items: [
      { to: '/sales/inbox', label: 'Inbox', icon: MailIcon },
      { to: '/sales/leads', label: 'Leads', icon: LeadsIcon },
    ],
  },
]

export function Shell() {
  const [cmd, setCmd] = useState(false)
  const [menu, setMenu] = useState(false)
  const navigate = useNavigate()
  const events = useStore((s) => s.events)
  const lastSync = useStore((s) => s.lastSync)
  const storeError = useStore((s) => s.error)
  const email = useAuth((s) => s.email)
  const signOut = useAuth((s) => s.signOut)

  const overdue = events.filter((e) => e.date < TODAY).reduce((n, e) => n + e.runSheet.team.filter((id) => !e.reports[id]).length, 0)

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault()
        setCmd((v) => !v)
      }
      if (ev.key === 'Escape') setCmd(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="flex min-h-full flex-col md:flex-row">
      {/* mobile top bar */}
      <div className="flex items-center justify-between border-b border-[#e6e600] bg-[#FFFF00] px-4 py-2.5 text-[#111111] md:hidden">
        <div className="flex items-center gap-2.5">
          <img src="/logo.png" alt="" className="size-7 object-contain" />
          <span className="text-[13px] font-bold">Twista Bro’s HQ</span>
        </div>
        <Button variant="ghost" className="font-semibold text-[#111111] hover:bg-black/10" onClick={() => setMenu((v) => !v)} aria-label="Menu">
          Menu
        </Button>
      </div>

      <aside
        className={cx(
          'w-full shrink-0 flex-col gap-1.5 border-r border-line bg-surface p-2.5 pt-3.5 max-md:bg-surface-2 max-md:px-4 max-md:pb-6 md:flex md:w-[220px] md:sticky md:top-0 md:h-screen',
          menu ? 'flex' : 'hidden',
        )}
      >
        <div className="-mx-2.5 -mt-3.5 mb-2.5 hidden items-center gap-2.5 border-b border-[#e6e600] bg-[#FFFF00] px-4 py-3 text-[#111111] md:flex">
          <img src="/logo.png" alt="Twista Bro’s" className="size-8 object-contain" />
          <div className="flex flex-col leading-tight">
            <span className="text-[13px] font-bold tracking-tight">Twista Bro’s HQ</span>
            <span className="text-[11px] text-[#5a5a00]">Melbourne</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setCmd(true)}
          className="mb-2 flex h-[30px] w-full items-center justify-between rounded-md border border-[#dcdcd9] bg-surface px-2.5 text-[12.5px] text-muted hover:border-[#b8b8b4] max-md:h-11 max-md:rounded-xl max-md:px-3.5 max-md:text-[14px]"
        >
          <span className="flex items-center gap-2">
            <SearchIcon width={14} height={14} />
            Search or do…
          </span>
          <span className="max-md:hidden"><Kbd>⌘K</Kbd></span>
        </button>

        <nav className="flex flex-col gap-0.5 max-md:gap-2">
          {sections.map((sec, i) => (
            <div key={sec.title} className="flex flex-col gap-0.5 max-md:gap-2">
              <p className={cx('px-2.5 pb-1 text-[11px] font-semibold text-faint', i ? 'pt-4' : 'pt-0')}>{sec.title}</p>
              {sec.items.map((n) => (
                <NavLink
                  key={n.to}
                  to={n.to}
                  end={n.end}
                  onClick={() => setMenu(false)}
                  className={({ isActive }) =>
                    cx(
                      'flex items-center justify-between rounded-md px-2.5 py-[7px] text-[13px] font-medium max-md:rounded-2xl max-md:border max-md:px-4 max-md:py-3.5 max-md:text-[15px] max-md:shadow-[0_1px_2px_rgba(0,0,0,.05)]',
                      isActive ? 'bg-[#fff6b8] font-semibold text-ink max-md:border-[#e6d800]' : 'text-[#444] hover:bg-surface-3 hover:text-ink max-md:border-line max-md:bg-surface',
                    )
                  }
                >
                  {() => (
                    <>
                      <span className="flex items-center gap-2.5">
                        <n.icon />
                        {n.label}
                      </span>
                      {n.badge && overdue > 0 && (
                        <span className={cx('rounded-full px-[7px] py-px text-[11px] font-semibold', 'bg-brand text-white')}>
                          {overdue}
                        </span>
                      )}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="mt-auto flex flex-col gap-0.5 max-md:mt-4 max-md:gap-2">
          <NavLink
            to="/automations"
            onClick={() => setMenu(false)}
            className={({ isActive }) =>
              cx('flex items-center gap-2.5 rounded-md px-2.5 py-[7px] text-[13px] font-medium max-md:rounded-2xl max-md:border max-md:px-4 max-md:py-3.5 max-md:text-[15px] max-md:shadow-[0_1px_2px_rgba(0,0,0,.05)]', isActive ? 'bg-[#fff6b8] font-semibold text-ink max-md:border-[#e6d800]' : 'text-[#444] hover:bg-surface-3 hover:text-ink max-md:border-line max-md:bg-surface')
            }
          >
            <GearIcon />
            Automations
          </NavLink>
          <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-xs text-muted">
            <NavLink to="/account" onClick={() => setMenu(false)} className="flex min-w-0 items-center gap-2 rounded-md hover:text-ink" title={email ?? 'Account'}>
              <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-ink text-[9px] font-semibold text-white">{(email ?? 'A').slice(0, 2).toUpperCase()}</span>
              <span className="truncate">{OPEN_ACCESS ? 'Admin' : email?.split('@')[0] ?? 'Admin'}</span>
            </NavLink>
            {OPEN_ACCESS ? (
              <span className="shrink-0 text-[11px] text-faint" title="Sign-in is switched off while the app is being set up">open access</span>
            ) : (
              <button type="button" className="shrink-0 text-[11px] text-faint hover:text-brand" onClick={() => void signOut().then(() => navigate('/'))}>
                Sign out
              </button>
            )}
          </div>
          <div className={cx('px-2.5 pb-1 text-[10.5px]', storeError ? 'text-bad-ink' : 'text-faint')} title={storeError ?? ''}>
            {storeError ? 'Save failed · check connection' : lastSync ? `Live · synced ${lastSync.slice(11)}` : ''}{` · v${__BUILD__}`}
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1 md:h-screen md:overflow-y-auto">
        <Outlet />
      </main>

      {cmd && <CommandBar onClose={() => setCmd(false)} />}
    </div>
  )
}
