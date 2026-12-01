import { useEffect, type ReactNode } from 'react'
import { useAuth } from '../store/useAuth'
import { useStore } from '../store/useStore'
import { Login } from '../pages/Login'

/** Admin pages only render for a signed-in admin, with the store loaded and live. */
export function AuthGate({ children }: { children: ReactNode }) {
  const status = useAuth((s) => s.status)
  const init = useAuth((s) => s.init)
  const load = useStore((s) => s.load)
  const subscribe = useStore((s) => s.subscribe)
  const storeStatus = useStore((s) => s.status)
  const storeError = useStore((s) => s.error)

  useEffect(() => init(), [init])

  useEffect(() => {
    if (status !== 'admin') return
    void load()
    return subscribe()
  }, [status, load, subscribe])

  if (status === 'loading' || status === 'checking') return <Splash text="Signing in…" />
  if (status === 'signed-out' || status === 'no-access') return <Login />
  if (storeStatus === 'loading' || storeStatus === 'idle') return <Splash text="Loading the board…" />
  if (storeStatus === 'error') return <Splash text={`Couldn't load data: ${storeError ?? 'unknown error'}`} bad />
  return <>{children}</>
}

function Splash({ text, bad }: { text: string; bad?: boolean }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-ground">
      <div className="flex items-center gap-3 text-[13px] text-muted">
        <img src="/logo.png" alt="" className={bad ? 'size-8 object-contain grayscale' : 'size-8 animate-pulse object-contain'} />
        <span className={bad ? 'text-bad-ink' : ''}>{text}</span>
      </div>
    </div>
  )
}
