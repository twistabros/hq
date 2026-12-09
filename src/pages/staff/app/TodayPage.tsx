import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { cx } from '../../../components/ui'
import { CHECKLIST } from '../../../data/types'
import { dayFull, dayLong, toLocal, toMin, weekLabel } from '../../../lib/date'
import { getFix, staffApi, t12, t5, uploadSlotPhoto, type Fix, type HomeShift } from '../../../lib/staffApi'
import { OnClock, useStaff } from './StaffApp'
import { count, distLabel, eodList, eodOwed, far, hm, hours, hoursOwed, minutesOf, stepOf, toConfirm, todayShift } from './shift'
import { EodForm } from '../EodForm'
import { Btn, Card, DayBox, Face, Label, Pill, Spinner, Stepper } from './ui'

const PinI = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" />
    <circle cx="12" cy="9.5" r="2.5" />
  </svg>
)
const ClockI = ({ s = 24 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
)
const CamI = ({ s = 22 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
    <circle cx="12" cy="13" r="3.5" />
  </svg>
)
const LockI = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
)
const TruckI = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M3 7h11v9H3z" />
    <path d="M14 10h4l3 3v3h-7z" />
    <circle cx="7" cy="18" r="2" />
    <circle cx="17" cy="18" r="2" />
  </svg>
)
const PhoneI = () => (
  <svg width="20" height="20" style={{ minWidth: 20 }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
  </svg>
)

function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15000)
    return () => clearInterval(t)
  }, [])
  return now
}

export function TodayPage() {
  const { home } = useStaff()
  const s = todayShift(home)
  const first = home.me.name.split(' ')[0]

  if (!s) {
    return (
      <>
        <div>
          <p className="text-[13.5px] text-muted">{dayFull(home.today)}</p>
          <h1 className="mt-0.5 text-[26px] font-extrabold tracking-tight lg:text-[32px]">Hi {first}</h1>
        </div>
        <Card className="items-start">
          <p className="text-[17px] font-bold">No shift today</p>
          <p className="-mt-2 text-sm text-muted">Enjoy the day off. Your next shift is below.</p>
        </Card>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 lg:grid-cols-2 lg:gap-5">
          <NextShift />
          <NeedsYou />
        </div>
      </>
    )
  }
  return <ShiftDay s={s} />
}

function ShiftDay({ s }: { s: HomeShift }) {
  const { home, token: staffToken, refresh } = useStaff()
  const step = stepOf(s)
  const notes = [
    s.clock_on_at ? `${hm(s.clock_on_at)} · warehouse` : 'At the warehouse',
    s.left_at ? `Left ${hm(s.left_at)}` : t12(s.leave_time) ? `Leave by ${t12(s.leave_time)}` : null,
    `${count(s.setup_urls)} of 2 photos`,
    step >= 4 ? `${count(s.packup_urls)} of 2 photos` : t12(s.closing) ? `After ${t12(s.closing)}` : null,
    s.clock_off_at ? hm(s.clock_off_at) : 'At the warehouse',
  ]
  const unconfirmed = s.status === 'sent' || s.status === 'unsent'

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13.5px] text-muted">
            {s.date === home.today ? `${dayFull(s.date)} · Today` : `${dayFull(s.date)} · still on the clock`}
            {s.clock_on_at && ` · clocked on ${hm(s.clock_on_at)}`}
          </p>
          <h1 className="mt-0.5 text-[24px] leading-tight font-extrabold tracking-tight lg:text-[32px]">{s.title}</h1>
        </div>
        {s.clock_on_at && !s.clock_off_at && <span className="hidden lg:inline-flex"><OnClock since={s.clock_on_at} big /></span>}
      </div>

      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <div className="md:min-w-[700px]">
          <Stepper step={step} notes={notes} />
        </div>
      </div>

      {unconfirmed && step === 1 && (
        <Card className="border-warn bg-warn-tint" label="Confirm">
          <p className="text-[15px] font-semibold text-warn-ink">You haven't confirmed this shift yet. Clocking on confirms it.</p>
          <Btn onClick={() => void staffApi.respond(s.token, 'declined').then(refresh)} className="self-start">I can't make it</Btn>
        </Card>
      )}

      <div className="flex flex-wrap items-start gap-3.5 lg:gap-5">
        <div className="flex min-w-0 flex-[999_1_440px] flex-col gap-3.5 lg:gap-5">
          {step === 1 && <ClockOnStep s={s} />}
          {step === 2 && <LoadUpStep s={s} />}
          {step === 3 && <PhotoStep s={s} stage="setup" />}
          {(step === 4 || step === 5) && (
            <>
              <PhotoStep s={s} stage="packup" />
              <ClockOffStep s={s} />
            </>
          )}
          {step === 6 && eodOwed(s, home.today) && <EodCard s={s} />}
          {step === 6 && !eodOwed(s, home.today) && <DoneCard s={s} />}
        </div>
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-3.5 lg:gap-5">
          <ShiftDetails s={s} />
          <TeamCard s={s} />
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-3.5 lg:grid-cols-2 lg:gap-5">
        <NeedsYou exclude={s.event_id} />
        {step === 6 && <NextShift />}
      </div>
      <p className="text-center text-[12.5px] text-muted">
        <Link to={`/s/${s.token}`} className="underline">Full run sheet</Link> · <Link to={`/me/${staffToken}/shifts`} className="underline">All my shifts</Link>
      </p>
    </>
  )
}

/* ---------- step 1: clock on ---------- */

function useClock(s: HomeShift, action: 'on' | 'off', extra?: () => Parameters<typeof staffApi.clock>[3]) {
  const { refresh } = useStaff()
  const [busy, setBusy] = useState<'locating' | 'saving' | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [noFix, setNoFix] = useState(false)
  const go = async (useLocation = true) => {
    setErr(null)
    let fix: Fix | null = null
    if (useLocation) {
      setBusy('locating')
      try {
        fix = await getFix()
      } catch (e) {
        setBusy(null)
        setErr((e as Error).message)
        setNoFix(true)
        return
      }
    }
    setBusy('saving')
    try {
      await staffApi.clock(s.token, action, fix, extra?.())
      await refresh()
    } catch (e) {
      setErr((e as Error).message)
    }
    setBusy(null)
  }
  // Tapping Clock on / Clock off counts down 6 seconds first, so a tap by mistake can be cancelled before anything is recorded.
  const [count, setCount] = useState<number | null>(null)
  const timer = useRef<number | null>(null)
  const goRef = useRef(go)
  goRef.current = go
  const cancel = () => {
    if (timer.current != null) window.clearInterval(timer.current)
    timer.current = null
    setCount(null)
  }
  const start = () => {
    if (timer.current != null || busy) return
    setErr(null)
    let left = 6
    setCount(left)
    timer.current = window.setInterval(() => {
      left -= 1
      if (left <= 0) {
        cancel()
        void goRef.current()
      } else setCount(left)
    }, 1000)
  }
  useEffect(() => () => { if (timer.current != null) window.clearInterval(timer.current) }, [])
  return { busy, err, noFix, go, start, cancel, count }
}

function Countdown({ n, what, onCancel }: { n: number; what: string; onCancel: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border-2 border-[#f5d58a] bg-[#fff4d6] px-4 py-3.5 text-[#5a3d00]">
      <span className="text-[17px] font-bold">{what} in {n}…</span>
      <button type="button" onClick={onCancel} className="h-12 rounded-xl border border-[#5a3d00]/30 bg-white px-5 text-[16px] font-bold">Cancel</button>
    </div>
  )
}

function ClockOnStep({ s }: { s: HomeShift }) {
  const now = useNow()
  const { busy, err, noFix, go, start, cancel, count } = useClock(s, 'on')
  const leave = t12(s.leave_time)
  return (
    <Card className="gap-4 border-2 border-ink" label="Clock on">
      <div className="flex items-center gap-3 rounded-xl bg-surface-3 p-3">
        <span className="text-ink-2"><PinI /></span>
        <span>
          <span className="block text-[15px] font-bold">Clock on when you get to the warehouse</span>
          <span className="text-[13px] text-muted">Your location is checked when you tap</span>
        </span>
      </div>
      <div className="text-center">
        <div className="text-[52px] leading-none font-extrabold tracking-tight">{t12(toLocal(now)?.slice(11, 16))}</div>
        <p className="mt-1.5 text-[13.5px] text-muted">Your paid time starts when you clock on{leave && ` · leave the warehouse by ${leave}`}</p>
      </div>
      {count != null ? (
        <Countdown n={count} what="Clocking on" onCancel={cancel} />
      ) : (
        <Btn variant="go" onClick={start} busy={!!busy} className="h-[68px] text-[20px]">
          {busy ? <><Spinner /> {busy === 'locating' ? 'Checking location…' : 'Clocking on…'}</> : <><ClockI /> Clock on</>}
        </Btn>
      )}
      {err && <Problem err={err} noFix={noFix} onWithout={() => void go(false)} what="Clock on" />}
    </Card>
  )
}

function Problem({ err, noFix, onWithout, what }: { err: string; noFix: boolean; onWithout: () => void; what: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-bad-tint p-3 text-[13.5px] text-bad-ink">
      <p>{err}</p>
      {noFix && (
        <button type="button" onClick={onWithout} className="self-start text-[13.5px] font-semibold underline">
          {what} without location (it'll be flagged)
        </button>
      )}
    </div>
  )
}

/* ---------- step 2: load up and leave ---------- */

function LoadUpStep({ s }: { s: HomeShift }) {
  const { refresh } = useStaff()
  const now = useNow()
  const [ticked, setTicked] = useState<string[]>(s.checklist ?? [])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const leave = t5(s.leave_time)
  const nowHm = toLocal(now)?.slice(11, 16) ?? '00:00'
  const minsLeft = leave ? toMin(leave) - toMin(nowHm) : null

  const tick = (item: string, on: boolean) => {
    setTicked((t) => (on ? [...new Set([...t, item])] : t.filter((x) => x !== item)))
    staffApi.tick(s.token, item, on).catch((e) => setErr((e as Error).message))
  }

  return (
    <Card className="border-2 border-ink" label="Load up">
      {far(s.clock_on_distance_m) && (
        <p className="rounded-xl bg-warn-tint p-3 text-[13px] text-warn-ink">You clocked on {distLabel(s.clock_on_distance_m!)} from the warehouse. This is flagged on your shift.</p>
      )}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-[20px] font-extrabold tracking-tight">Load up and go</h2>
          <p className="mt-0.5 text-[13.5px] text-muted">Tick the trailer check, then tap Leaving now as you pull out.</p>
        </div>
        {leave && (
          <div className="rounded-xl bg-yellow px-3 py-2 text-right">
            <span className="block text-[11px] font-bold tracking-[.06em] uppercase">Leave by</span>
            <span className="text-[26px] leading-none font-extrabold">{t12(leave)}</span>
          </div>
        )}
      </div>
      {minsLeft != null && minsLeft < 0 && <p className="text-[13.5px] font-semibold text-bad-ink">You're {-minsLeft} min past the leave time. 5 min late = 1 hour unpaid.</p>}
      <div>
        <Label right={<span className={cx('tracking-normal', ticked.length === CHECKLIST.length ? 'text-ok-ink' : 'text-warn-ink')}>{ticked.length} of {CHECKLIST.length}</span>}>Trailer check</Label>
        <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {CHECKLIST.map((item) => {
            const on = ticked.includes(item)
            return (
              <label key={item} className={cx('flex min-h-12 cursor-pointer items-center gap-2.5 rounded-xl px-3 text-[15px] font-medium', on ? 'bg-ok-tint text-ok-ink' : 'bg-surface-3')}>
                <input type="checkbox" className="size-5 accent-ink" checked={on} onChange={(e) => tick(item, e.target.checked)} />
                {item}
              </label>
            )
          })}
        </div>
      </div>
      <Btn
        variant="red"
        busy={busy}
        className="h-16 text-[18px]"
        onClick={async () => {
          setBusy(true)
          try {
            await staffApi.left(s.token)
            await refresh()
          } catch (e) {
            setErr((e as Error).message)
          }
          setBusy(false)
        }}
      >
        {busy ? <Spinner /> : <TruckI />} Leaving now
      </Btn>
      {err && <p className="text-[13px] text-bad-ink">Didn't save: {err}</p>}
    </Card>
  )
}

/* ---------- steps 3 and 4: photos ---------- */

const PHOTO = {
  setup: {
    title: 'Set up? Take 2 photos',
    sub: 'One of the front, one of the inside. We see them straight away.',
    slots: [
      { name: 'Front', hint: 'Whole trailer, sign showing' },
      { name: 'Inside', hint: 'Fryer, hot water, counter' },
    ],
  },
  packup: {
    title: 'Packed up? 2 photos inside the trailer',
    sub: 'Needed before you can clock off.',
    slots: [
      { name: 'Inside 1', hint: 'Front end of the trailer' },
      { name: 'Inside 2', hint: 'Back end of the trailer' },
    ],
  },
} as const

function PhotoStep({ s, stage }: { s: HomeShift; stage: 'setup' | 'packup' }) {
  const { home, refresh } = useStaff()
  const input = useRef<HTMLInputElement>(null)
  const slotRef = useRef<1 | 2>(1)
  const [uploading, setUploading] = useState<1 | 2 | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const urls = stage === 'setup' ? s.setup_urls : s.packup_urls
  const cfg = PHOTO[stage]
  const missing = ([1, 2] as const).find((n) => !urls?.[n - 1])
  const pick = (n: 1 | 2) => {
    slotRef.current = n
    input.current?.click()
  }

  return (
    <Card className="border-2 border-ink" label={stage === 'setup' ? 'Setup photos' : 'Pack-up photos'}>
      <div>
        <h2 className="text-[20px] font-extrabold tracking-tight">{cfg.title}</h2>
        <p className="mt-0.5 text-[13.5px] text-muted">{cfg.sub}{stage === 'packup' && t12(s.closing) ? ` The event closes at ${t12(s.closing)}.` : ''}</p>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          const n = slotRef.current
          setUploading(n)
          setErr(null)
          try {
            await uploadSlotPhoto(s.token, s.event_id, home.me.id, f, stage, n)
            await refresh()
          } catch (x) {
            setErr((x as Error).message)
          }
          setUploading(null)
        }}
      />
      <div className="grid grid-cols-2 gap-2.5 lg:gap-3.5">
        {cfg.slots.map((slot, i) => {
          const n = (i + 1) as 1 | 2
          const url = urls?.[i]
          const real = !!url && url.startsWith('http')
          return (
            <button
              key={slot.name}
              type="button"
              disabled={uploading !== null}
              onClick={() => pick(n)}
              className={cx(
                'relative flex aspect-[3/4] flex-col items-center justify-center gap-1.5 overflow-hidden rounded-[14px] p-2.5 text-[14px] font-bold sm:aspect-[4/3]',
                url ? 'justify-between bg-ink-2 text-white' : 'border-2 border-dashed border-[#b8b8b4] bg-surface-2 text-ink',
              )}
            >
              {real && <img src={url} alt={`${slot.name} photo`} className="absolute inset-0 size-full object-cover" />}
              {uploading === n ? (
                <span className="relative flex items-center gap-2 self-center rounded-full bg-white/90 px-3 py-1.5 text-[13px] text-ink"><Spinner /> Uploading…</span>
              ) : url ? (
                <>
                  <span className="relative self-start rounded-full bg-black/55 px-2.5 py-0.5 text-xs">{slot.name}</span>
                  <span className="relative rounded-full bg-white px-2.5 py-1 text-[12.5px] text-ok-ink">✓ Done · retake</span>
                </>
              ) : (
                <>
                  <CamI s={34} />
                  {slot.name}
                  <span className="text-xs font-medium text-muted">{slot.hint}</span>
                </>
              )}
            </button>
          )
        })}
      </div>
      {missing && (
        <Btn variant="dark" className="h-[60px] text-[17px]" busy={uploading !== null} onClick={() => pick(missing)}>
          <CamI /> Take {cfg.slots[missing - 1].name.toLowerCase()} photo
        </Btn>
      )}
      {err && <p className="text-[13px] text-bad-ink">Upload failed: {err}. Check your signal and try again.</p>}
    </Card>
  )
}

/* ---------- step 5: clock off ---------- */

function ClockOffStep({ s }: { s: HomeShift }) {
  const hasGen = !!s.generator && !/^(no\b|none\b|not needed|venue power|site power|mains)/i.test(s.generator)
  const [notes, setNotes] = useState('')
  const [gen, setGen] = useState(false)
  const ready = count(s.packup_urls) >= 2
  // The first name on the roster writes their notes in the end-of-day report that follows, so no notes box here for them.
  const { busy, err, noFix, go, start, cancel, count: countdown } = useClock(s, 'off', () => ({ notes: s.eod_required ? '' : notes, generatorBack: hasGen ? gen : null }))
  const field = 'h-[52px] w-full rounded-xl border border-[#d6d6d2] bg-surface px-3.5 text-[16px] outline-none focus:border-ink'

  return (
    <Card label="Clock off">
      <Label right={<span className="tracking-normal normal-case">Step 5</span>}>Clock off at the warehouse</Label>
      {hasGen && (
        <label className="flex min-h-12 items-center gap-3 rounded-xl bg-surface-3 px-3 text-[15px]">
          <input type="checkbox" className="size-5 accent-ink" checked={gen} onChange={(e) => setGen(e.target.checked)} />
          {s.generator} is back in the warehouse
        </label>
      )}
      {!s.eod_required && (
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
          Notes (optional)
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ran low on anything? Trailer problems?" className={cx(field, 'h-auto resize-none py-2.5 text-[15px] text-ink')} />
        </label>
      )}
      {countdown != null ? (
        <Countdown n={countdown} what="Clocking off" onCancel={cancel} />
      ) : (
        <Btn variant="go" disabled={!ready} busy={!!busy} onClick={start} className="h-16 text-[18px]">
          {busy ? <><Spinner /> {busy === 'locating' ? 'Checking location…' : 'Clocking off…'}</> : ready ? <><ClockI /> Clock off</> : <><LockI /> Clock off</>}
        </Btn>
      )}
      <p className="text-center text-[13px] text-muted">{ready ? "Tap when you're back at the warehouse. Your location is checked." : 'Unlocks when both pack-up photos are in.'}</p>
      {err && <Problem err={err} noFix={noFix} onWithout={() => void go(false)} what="Clock off" />}
    </Card>
  )
}

/* ---------- after clock-off: the end-of-day report, first name on the roster only ---------- */

function EodCard({ s }: { s: HomeShift }) {
  const { refresh } = useStaff()
  return (
    <Card label="End of day" className="border-ink">
      <Label right={<span className="rounded-full bg-brand px-2 py-0.5 tracking-normal text-white normal-case">To do</span>}>End of day</Label>
      <div>
        <p className="text-[18px] font-extrabold">Shift done. One last thing.</p>
        <p className="mt-0.5 text-[14px] text-muted">How did {s.title} go? Takes 30 seconds.</p>
      </div>
      <EodForm token={s.token} trailer={s.trailer_name} cash={s.report_cash} eft={s.report_eft} notes={s.report_notes} onDone={() => void refresh()} />
    </Card>
  )
}

function DoneCard({ s }: { s: HomeShift }) {
  const m = minutesOf(s)
  const money = (n: number) => '$' + n.toLocaleString(undefined, { maximumFractionDigits: 2 })
  return (
    <Card className="border-[#b9e6c6] bg-ok-tint" label="Shift done">
      <div className="flex items-center gap-3">
        <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-ok text-xl text-white">✓</span>
        <span>
          <span className="block text-[18px] font-extrabold">All done. Thanks!</span>
          <span className="text-[14px] text-ok-ink">
            {hm(s.clock_on_at)} – {hm(s.clock_off_at)}{m != null && ` · ${hours(m)}`}
          </span>
        </span>
      </div>
      {far(s.clock_off_distance_m) && <p className="text-[13px] text-warn-ink">Clocked off {distLabel(s.clock_off_distance_m!)} from the warehouse.</p>}
      {s.report_eod_at && s.report_cash != null && s.report_eft != null && (
        <p className="rounded-xl bg-surface/70 px-3 py-2 text-[13.5px] text-ok-ink">
          Report sent · {s.report_trailer ? s.report_trailer + ' · ' : ''}cash {money(s.report_cash)} · EFT {money(s.report_eft)}
        </p>
      )}
      <div className="grid grid-cols-4 gap-2">
        {[...s.setup_urls, ...s.packup_urls].filter((u) => u?.startsWith('http')).map((u) => (
          <a key={u} href={u} target="_blank" rel="noreferrer" className="block aspect-square overflow-hidden rounded-lg">
            <img src={u} alt="" className="size-full object-cover" />
          </a>
        ))}
      </div>
    </Card>
  )
}

/* ---------- side cards ---------- */

function ShiftDetails({ s }: { s: HomeShift }) {
  const leave = t12(s.leave_time)
  const rows: [string, string | null][] = [
    ['Leave warehouse', leave ? `by ${leave}` : 'TBC'],
    ['Arrive at site', t12(s.arrival)],
    ['Open', t12(s.start_time) && t12(s.end_time) ? `${t12(s.start_time)} – ${t12(s.end_time)}` : null],
    ['Trailer · car', [s.trailer_name ?? 'TBC', s.car_name].filter(Boolean).join(' · ')],
    ['Potato', s.potato != null ? `${s.potato} boxes` : null],
    ['Generator', s.generator],
  ]
  return (
    <Card label="Shift details" className="gap-0">
      <Label className="pb-2">Shift details</Label>
      {rows.filter(([, v]) => v).map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3 border-t border-line-2 py-2.5 text-[14px]">
          <span className="shrink-0 text-muted">{k}</span>
          <b className={cx('text-right font-semibold', k === 'Leave warehouse' && 'text-brand-dark')}>{v}</b>
        </div>
      ))}
      <div className="border-t border-line-2 py-2.5">
        <p className="text-[14.5px] font-semibold">{s.venue || s.title}</p>
        <p className="text-[13px] text-muted">{s.address || s.suburb}</p>
      </div>
      {s.priority_notes && <p className="rounded-xl bg-[#e3efff] p-3 text-[13.5px] leading-relaxed font-medium whitespace-pre-line">{s.priority_notes}</p>}
      <div className="flex gap-2 pt-2.5">
        <Btn href={`https://maps.google.com/?q=${encodeURIComponent(s.address || s.venue)}`} className="h-11 flex-1 text-sm">Maps</Btn>
        <Btn to={`/s/${s.token}`} className="h-11 flex-1 text-sm">Run sheet</Btn>
      </div>
    </Card>
  )
}

function TeamCard({ s }: { s: HomeShift }) {
  const { home } = useStaff()
  const others = s.team.filter((t) => t.id !== home.me.id)
  if (!others.length) return null
  return (
    <Card label="Team">
      <Label>Team</Label>
      {others.map((t) => (
        <div key={t.id} className="flex items-center gap-3">
          <Face name={t.name} src={t.photo_url} size={44} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold">{t.name}{t.roles.includes('lead') && <span className="ml-1.5 text-xs font-medium text-muted">lead</span>}</span>
            <span className="text-[13px] text-muted">{t.clock_on_at ? `On the clock since ${hm(t.clock_on_at)}` : t.status === 'confirmed' ? 'Confirmed' : 'Not confirmed yet'}</span>
          </span>
          {t.phone && <Btn href={`tel:${t.phone.replace(/\s/g, '')}`} label={`Call ${t.name}`} className="size-11 px-0"><PhoneI /></Btn>}
        </div>
      ))}
    </Card>
  )
}

export function NextShift() {
  const { home } = useStaff()
  const n = home.shifts.find((x) => x.date > home.today && x.status !== 'declined')
  return (
    <Card label="Next shift">
      <Label right={n && (n.status === 'confirmed' ? <Pill>Confirmed</Pill> : <Pill tone="warn">Confirm</Pill>)}>Next shift</Label>
      {!n ? (
        <p className="text-sm text-muted">Nothing rostered yet. We'll text you.</p>
      ) : (
        <>
          <Link to={`/s/${n.token}`} className="flex items-start gap-3">
            <DayBox date={n.date} />
            <span className="min-w-0">
              <span className="block text-[17px] leading-tight font-bold">{n.title}</span>
              <span className="mt-0.5 block text-[13.5px] text-muted">{dayLong(n.date)} · {n.suburb || n.venue}</span>
            </span>
          </Link>
          <div className="grid grid-cols-2 gap-3 text-[14px]">
            <div><Label>Leave warehouse</Label><b className="mt-0.5 block font-bold text-brand-dark">{t12(n.leave_time) ?? 'TBC'}</b></div>
            <div><Label>Trailer</Label><b className="mt-0.5 block font-semibold">{n.trailer_name ?? 'TBC'}</b></div>
          </div>
        </>
      )}
    </Card>
  )
}

/** Shifts to confirm, availability to send, hours owed. Hidden when there's nothing. */
export function NeedsYou({ exclude }: { exclude?: string }) {
  const { home, token, refresh } = useStaff()
  const confirm = toConfirm(home).filter((x) => x.event_id !== exclude)
  const owed = hoursOwed(home)
  const eod = eodList(home).filter((x) => x.event_id !== exclude)
  const avail = home.next_week.asked && !home.next_week.replied
  const n = confirm.length + owed.length + eod.length + (avail ? 1 : 0)
  if (!n) return null
  const respond = (t: string, a: 'confirmed' | 'declined') => void staffApi.respond(t, a).then(refresh)
  return (
    <Card label="Needs you">
      <Label right={<span className="rounded-full bg-brand px-2 py-0.5 tracking-normal text-white">{n}</span>}>Needs you</Label>
      {eod.map((x) => (
        <div key={x.event_id} className="flex items-center gap-3">
          <DayBox date={x.date} tone="bad" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold">{x.title}</span>
            <span className="text-[13px] text-bad-ink">End-of-day report not sent</span>
          </span>
          <Btn to={'/r/' + x.token} variant="dark" className="h-10 text-[13.5px]">Send</Btn>
        </div>
      ))}
      {owed.map((x) => (
        <div key={x.event_id} className="flex items-center gap-3">
          <DayBox date={x.date} tone="bad" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold">{x.title}</span>
            <span className="text-[13px] text-bad-ink">Hours not sent</span>
          </span>
          <Btn to={`/r/${x.token}`} variant="dark" className="h-10 text-[13.5px]">Send</Btn>
        </div>
      ))}
      {confirm.map((x) => (
        <div key={x.event_id} className="flex flex-col gap-2.5">
          <div className="flex items-center gap-3">
            <DayBox date={x.date} tone="warn" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold">{x.title}</span>
              <span className="block truncate text-[13px] text-muted">Leave {t12(x.leave_time) ?? 'TBC'} · {x.trailer_name ?? 'trailer TBC'}</span>
            </span>
          </div>
          <div className="flex gap-2 pl-[60px]">
            <Btn variant="dark" className="h-11 flex-1 text-sm" onClick={() => respond(x.token, 'confirmed')}>✓ I can do it</Btn>
            <Btn className="h-11 flex-1 text-sm" onClick={() => respond(x.token, 'declined')}>Can't</Btn>
          </div>
        </div>
      ))}
      {avail && (
        <div className="flex items-center gap-3">
          <span className="flex w-12 shrink-0 flex-col items-center rounded-xl bg-warn-tint py-1.5 text-[11px] font-bold text-warn-ink uppercase">Next<b className="text-[12px]">week</b></span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-semibold">When can you work?</span>
            <span className="text-[13px] text-muted">{weekLabel(home.next_week.week_start)} · 10 seconds</span>
          </span>
          <Btn to={`/me/${token}/availability`} variant="dark" className="h-10 text-[13.5px]">Answer</Btn>
        </div>
      )}
    </Card>
  )
}

