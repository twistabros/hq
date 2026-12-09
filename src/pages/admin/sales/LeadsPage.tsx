import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { personName, useSales } from '../../../store/useSales'
import { LEAD_STAGES, type Company, type LeadSource, type LeadStage, type Person } from '../../../data/types'
import { Avatar, Button, Tag, cx, inputCls } from '../../../components/ui'
import { SearchIcon, XIcon } from '../../../components/icons'

type Kind = 'companies' | 'people'

const stageLabel: Record<LeadStage, string> = { new: 'New', contacted: 'Contacted', replied: 'Replied', won: 'Won', lost: 'Lost' }
const stageCls: Record<LeadStage, string> = {
  new: 'bg-surface-3 text-ink-2',
  contacted: 'bg-[#dbeafe] text-[#1e40af]',
  replied: 'bg-ok-tint text-ok-ink',
  won: 'bg-ok-tint text-ok-ink',
  lost: 'bg-bad-tint text-bad-ink',
}
function StageChip({ stage }: { stage: LeadStage }) {
  return (
    <span className={cx('inline-flex h-[22px] items-center gap-1.5 rounded-full px-2 text-[11.5px] font-medium whitespace-nowrap', stageCls[stage])}>
      <span className="size-[7px] rounded-full bg-current opacity-70" />
      {stageLabel[stage]}
    </span>
  )
}
const sourceLabel: Record<LeadSource, string> = { agent: 'via agent', csv: 'CSV', manual: 'typed in', email: 'from inbox' }
function SourceTag({ source, detail }: { source: LeadSource; detail?: string | null }) {
  return (
    <Tag className={source === 'agent' ? 'bg-[#ede7fb] text-[#4b2a99]' : undefined}>
      <span title={detail ?? undefined}>{sourceLabel[source]}</span>
    </Tag>
  )
}
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Australia/Melbourne' })

export function LeadsPage() {
  const [params, setParams] = useSearchParams()
  const { companies, people, status, error, load, subscribe, addCompany, addPerson, setStage, remove } = useSales()
  useEffect(() => {
    void load()
    return subscribe()
  }, [load, subscribe])

  const kind: Kind = params.get('tab') === 'companies' ? 'companies' : 'people'
  const selectedId = params.get('id')
  const go = (k: Kind, id: string | null) => setParams({ ...(k === 'companies' ? { tab: k } : {}), ...(id ? { id } : {}) }, { replace: true })

  const [q, setQ] = useState('')
  const [stage, setStageFilter] = useState<LeadStage | ''>('')
  const [source, setSource] = useState<LeadSource | ''>('')
  const [picked, setPicked] = useState<Set<string>>(new Set())

  const companyById = useMemo(() => new Map(companies.map((c) => [c.id, c])), [companies])
  const headcount = useMemo(() => {
    const m = new Map<string, number>()
    for (const p of people) if (p.companyId) m.set(p.companyId, (m.get(p.companyId) ?? 0) + 1)
    return m
  }, [people])

  const needle = q.trim().toLowerCase()
  const shownPeople = useMemo(
    () =>
      people
        .filter((p) => (!stage || p.stage === stage) && (!source || p.source === source))
        .filter((p) => !needle || [personName(p), p.email, p.role, p.companyId && companyById.get(p.companyId)?.name].some((x) => x?.toLowerCase().includes(needle)))
        .sort((a, b) => personName(a).localeCompare(personName(b))),
    [people, stage, source, needle, companyById],
  )
  const shownCompanies = useMemo(
    () =>
      companies
        .filter((c) => (!stage || c.stage === stage) && (!source || c.source === source))
        .filter((c) => !needle || [c.name, c.domain, c.suburb, c.type].some((x) => x?.toLowerCase().includes(needle)))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [companies, stage, source, needle],
  )
  const shownIds = (kind === 'people' ? shownPeople : shownCompanies).map((x) => x.id)
  const pickedShown = shownIds.filter((id) => picked.has(id))
  const allPicked = shownIds.length > 0 && pickedShown.length === shownIds.length
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  const selectedPerson = kind === 'people' ? people.find((p) => p.id === selectedId) ?? null : null
  const selectedCompany = kind === 'companies' ? companies.find((c) => c.id === selectedId) ?? null : null
  const [fresh, setFresh] = useState<string | null>(null) // just added: focus its first field

  const add = async () => {
    const id = kind === 'companies' ? await addCompany({ name: 'New company' }) : await addPerson({ firstName: 'New', lastName: 'person' })
    if (id) {
      setFresh(id)
      go(kind, id)
    }
  }
  const bulkDelete = () => {
    const n = pickedShown.length
    const what = kind === 'people' ? `${n} ${n === 1 ? 'person' : 'people'}` : `${n} ${n === 1 ? 'company' : 'companies'}`
    if (!confirm(`Delete ${what}? This can't be undone.${kind === 'companies' ? ' The people at them stay, without a company.' : ''}`)) return
    remove(kind, pickedShown)
    if (selectedId && picked.has(selectedId)) go(kind, null)
    setPicked(new Set())
  }

  const tab = (k: Kind, label: string, n: number) => (
    <button
      type="button"
      onClick={() => go(k, null)}
      className={cx('rounded-md px-3 py-[5px] text-[12.5px] font-medium whitespace-nowrap', kind === k ? 'bg-surface text-ink shadow-[0_1px_2px_rgba(0,0,0,.08)]' : 'text-muted hover:text-ink')}
    >
      {label} · {n}
    </button>
  )
  const selCls = 'h-[30px] rounded-md border border-[#dcdcd9] bg-surface px-2 text-[12.5px] text-ink-2 outline-none focus:border-ink'
  const empty = status === 'ready' && companies.length === 0 && people.length === 0

  return (
    <div className="flex min-h-screen md:h-full md:min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 md:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[16px] font-semibold tracking-tight">Leads</h1>
            <div className="inline-flex gap-0.5 rounded-lg bg-surface-3 p-[3px]">
              {tab('companies', 'Companies', companies.length)}
              {tab('people', 'People', people.length)}
            </div>
          </div>
          <Button variant="primary" onClick={() => void add()}>
            + Add {kind === 'people' ? 'person' : 'company'}
          </Button>
        </header>

        <section className="min-h-0 flex-1 overflow-auto px-4 py-4 md:px-5">
          {status === 'error' && <p className="mb-3 rounded-lg bg-bad-tint px-3 py-2 text-[13px] text-bad-ink">Couldn't load leads: {error}</p>}

          <div className="mb-3 flex flex-wrap items-center gap-2">
            <label className="flex h-[30px] min-w-[200px] flex-1 items-center gap-2 rounded-md border border-[#dcdcd9] bg-surface px-2.5 text-muted focus-within:border-ink sm:max-w-[280px] sm:flex-none">
              <SearchIcon width={14} height={14} />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${kind}…`} className="min-w-0 flex-1 bg-transparent text-[12.5px] text-ink outline-none" />
            </label>
            <select className={selCls} value={stage} onChange={(e) => setStageFilter(e.target.value as LeadStage | '')} aria-label="Stage">
              <option value="">Stage: all</option>
              {LEAD_STAGES.map((s) => <option key={s} value={s}>{stageLabel[s]}</option>)}
            </select>
            <select className={selCls} value={source} onChange={(e) => setSource(e.target.value as LeadSource | '')} aria-label="Source">
              <option value="">Source: all</option>
              {(Object.keys(sourceLabel) as LeadSource[]).map((s) => <option key={s} value={s}>{sourceLabel[s]}</option>)}
            </select>
          </div>

          {pickedShown.length > 0 && (
            <div className="sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-[10px] bg-ink px-3 py-2 text-[13px] text-white">
              <b className="font-semibold">{pickedShown.length} selected</b>
              <button type="button" className="text-white/70 hover:text-white" onClick={() => setPicked(new Set())}>Clear</button>
              <span className="flex-1" />
              <select
                className="h-8 rounded-md border border-white/30 bg-ink px-2 text-[12.5px] text-white"
                value=""
                onChange={(e) => {
                  if (!e.target.value) return
                  setStage(kind, pickedShown, e.target.value as LeadStage)
                  setPicked(new Set())
                }}
              >
                <option value="">Set stage…</option>
                {LEAD_STAGES.map((s) => <option key={s} value={s}>{stageLabel[s]}</option>)}
              </select>
              <button type="button" onClick={bulkDelete} className="h-8 rounded-md bg-brand px-3 font-semibold hover:brightness-110">Delete {pickedShown.length}</button>
            </div>
          )}

          {status === 'loading' ? (
            <p className="py-10 text-center text-[13px] text-muted">Loading leads…</p>
          ) : empty ? (
            <div className="rounded-[10px] border border-dashed border-[#cfcfca] bg-surface px-6 py-10 text-center">
              <p className="text-[14px] font-semibold">No leads yet</p>
              <p className="mx-auto mt-1 max-w-[460px] text-[13px] text-muted">
                Add a company or person with the button above, or ask the agent to import a list. It uses the <code className="rounded bg-surface-3 px-1 text-[12px]">upsert_leads</code> tool, which skips anyone already here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-[10px] border border-line bg-surface">
              <div className="min-w-[640px]">
                <div className={cx('grid h-9 items-center gap-3 bg-surface-2 pr-4 pl-1 text-[11.5px] font-medium text-muted', kind === 'people' ? peopleCols : companyCols)}>
                  <label className="flex h-9 cursor-pointer items-center justify-center" title={allPicked ? 'Clear selection' : 'Select all'}>
                    <input
                      type="checkbox"
                      className="size-4 accent-ink"
                      aria-label="Select all"
                      checked={allPicked}
                      ref={(el) => { if (el) el.indeterminate = pickedShown.length > 0 && !allPicked }}
                      onChange={() => setPicked(allPicked ? new Set() : new Set(shownIds))}
                    />
                  </label>
                  {kind === 'people' ? (
                    <><span>Person</span><span>Company</span><span>Stage</span><span>Source</span></>
                  ) : (
                    <><span>Company</span><span>Type</span><span>Suburb</span><span className="text-right">People</span><span>Stage</span><span>Source</span></>
                  )}
                </div>
                {kind === 'people'
                  ? shownPeople.map((p) => (
                      <ListRow key={p.id} cols={peopleCols} on={p.id === selectedId} picked={picked.has(p.id)} onPick={() => toggle(p.id)} onOpen={() => go('people', p.id === selectedId ? null : p.id)}>
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Avatar name={personName(p)} size={28} />
                          <span className="min-w-0">
                            <span className="block truncate text-[13px] font-medium">{personName(p)}{p.doNotEmail && <span className="ml-1.5 text-[11px] font-normal text-bad-ink">do not email</span>}</span>
                            <span className="block truncate text-[11.5px] text-muted">{p.email || 'no email'}{p.role ? ` · ${p.role}` : ''}</span>
                          </span>
                        </span>
                        <span className="truncate text-[12.5px]">{(p.companyId && companyById.get(p.companyId)?.name) || <span className="text-faint">—</span>}</span>
                        <span><StageChip stage={p.stage} /></span>
                        <span><SourceTag source={p.source} detail={p.sourceDetail} /></span>
                      </ListRow>
                    ))
                  : shownCompanies.map((c) => (
                      <ListRow key={c.id} cols={companyCols} on={c.id === selectedId} picked={picked.has(c.id)} onPick={() => toggle(c.id)} onOpen={() => go('companies', c.id === selectedId ? null : c.id)}>
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-medium">{c.name}</span>
                          <span className="block truncate text-[11.5px] text-muted">{c.domain || 'no website'}</span>
                        </span>
                        <span className="truncate text-[12.5px]">{c.type || <span className="text-faint">—</span>}</span>
                        <span className="truncate text-[12.5px]">{c.suburb || <span className="text-faint">—</span>}</span>
                        <span className="text-right text-[12.5px] tabular-nums">{headcount.get(c.id) ?? 0}</span>
                        <span><StageChip stage={c.stage} /></span>
                        <span><SourceTag source={c.source} detail={c.sourceDetail} /></span>
                      </ListRow>
                    ))}
                {(kind === 'people' ? shownPeople : shownCompanies).length === 0 && (
                  <p className="border-t border-line-2 px-4 py-6 text-center text-[12.5px] text-muted">Nothing matches these filters.</p>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      {(selectedPerson || selectedCompany) && (
        <aside className="fixed inset-0 z-40 bg-surface md:static md:z-auto md:h-full md:w-[360px] md:shrink-0 md:border-l md:border-line">
          {selectedPerson ? (
            <PersonPanel key={selectedPerson.id} p={selectedPerson} focus={fresh === selectedPerson.id} onClose={() => go('people', null)} onOpenCompany={(id) => go('companies', id)} />
          ) : (
            selectedCompany && <CompanyPanel key={selectedCompany.id} c={selectedCompany} focus={fresh === selectedCompany.id} onClose={() => go('companies', null)} onOpenPerson={(id) => go('people', id)} />
          )}
        </aside>
      )}
    </div>
  )
}

const peopleCols = 'grid-cols-[36px_minmax(0,1.6fr)_minmax(0,1.2fr)_100px_84px]'
const companyCols = 'grid-cols-[36px_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_56px_100px_84px]'

function ListRow({ cols, on, picked, onPick, onOpen, children }: { cols: string; on: boolean; picked: boolean; onPick: () => void; onOpen: () => void; children: React.ReactNode }) {
  return (
    <div className={cx('grid h-[52px] items-center gap-3 border-t border-line-2 pr-4 pl-1 hover:bg-surface-2', cols, on && 'bg-brand-tint shadow-[inset_3px_0_0_#d40000]', picked && 'bg-[#fff6d6]')}>
      <label className="flex h-[52px] cursor-pointer items-center justify-center">
        <input type="checkbox" className="size-4 accent-ink" aria-label="Select" checked={picked} onChange={onPick} />
      </label>
      <button type="button" onClick={onOpen} className="col-[2/-1] grid h-[52px] min-w-0 grid-cols-subgrid items-center gap-3 text-left">
        {children}
      </button>
    </div>
  )
}

/* ---------- record panels ---------- */

/** A text field that saves when you leave it (or press Enter), and shows why if it couldn't. */
function EditText({ label, value, onSave, placeholder, multiline, type = 'text', autoFocus }: {
  label: string
  value: string | null
  onSave: (v: string) => Promise<string | null>
  placeholder?: string
  multiline?: boolean
  type?: string
  autoFocus?: boolean
}) {
  const [v, setV] = useState(value ?? '')
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => setV(value ?? ''), [value])
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null)
  useEffect(() => {
    if (autoFocus) ref.current?.select()
  }, [autoFocus])
  const commit = async () => {
    if (v.trim() === (value ?? '').trim()) return
    const e = await onSave(v.trim())
    setErr(e)
    if (e) setV(value ?? '')
  }
  const common = {
    ref,
    value: v,
    placeholder,
    onChange: (e: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) => setV(e.target.value),
    onBlur: () => void commit(),
  }
  return (
    <label className="flex flex-col gap-1 text-xs text-muted">
      {label}
      {multiline ? (
        <textarea {...common} rows={4} className={cx(inputCls, 'h-auto py-2 leading-relaxed')} />
      ) : (
        <input {...common} type={type} className={inputCls} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      )}
      {err && <span className="text-[11.5px] text-bad-ink">{err}</span>}
    </label>
  )
}

function StageSelect({ value, onChange }: { value: LeadStage; onChange: (s: LeadStage) => void }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted">
      Stage
      <select className={inputCls} value={value} onChange={(e) => onChange(e.target.value as LeadStage)}>
        {LEAD_STAGES.map((s) => <option key={s} value={s}>{stageLabel[s]}</option>)}
      </select>
    </label>
  )
}

function PanelHead({ title, sub, onClose }: { title: string; sub: React.ReactNode; onClose: () => void }) {
  return (
    <div className="flex items-center gap-3 border-b border-line-2 px-4 pt-4 pb-3.5">
      <Avatar name={title} size={36} />
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-[16px] font-semibold">{title}</h2>
        <p className="truncate text-[12.5px] text-muted">{sub}</p>
      </div>
      <Button variant="ghost" aria-label="Close" onClick={onClose}><XIcon /></Button>
    </div>
  )
}

function Added({ at, source, detail }: { at: string; source: LeadSource; detail: string | null }) {
  return (
    <p className="text-[12px] text-muted">
      Added {fmtDate(at)} · <SourceTag source={source} detail={detail} />
      {detail && <span className="mt-1 block truncate">{detail}</span>}
    </p>
  )
}

function PersonPanel({ p, focus, onClose, onOpenCompany }: { p: Person; focus: boolean; onClose: () => void; onOpenCompany: (id: string) => void }) {
  const { companies, updatePerson, remove } = useSales()
  const company = companies.find((c) => c.id === p.companyId)
  const save = (patch: Partial<Person>) => updatePerson(p.id, patch)
  return (
    <div className="flex h-full flex-col overflow-auto">
      <PanelHead title={personName(p)} sub={[p.role, company?.name].filter(Boolean).join(' · ') || 'No company'} onClose={onClose} />
      <div className="flex flex-col gap-3 px-4 py-3.5">
        <div className="grid grid-cols-2 gap-2">
          <EditText label="First name" value={p.firstName} onSave={(v) => save({ firstName: v })} autoFocus={focus} />
          <EditText label="Last name" value={p.lastName} onSave={(v) => save({ lastName: v })} />
        </div>
        <EditText label="Email" type="email" value={p.email} onSave={(v) => save({ email: v || null })} placeholder="name@example.com" />
        <div className="grid grid-cols-2 gap-2">
          <EditText label="Phone" value={p.phone} onSave={(v) => save({ phone: v || null })} />
          <EditText label="Job title" value={p.role} onSave={(v) => save({ role: v || null })} />
        </div>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Company
          <span className="flex gap-2">
            <select className={cx(inputCls, 'min-w-0 flex-1')} value={p.companyId ?? ''} onChange={(e) => void save({ companyId: e.target.value || null })}>
              <option value="">No company</option>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {company && <Button size="sm" className="h-8" onClick={() => onOpenCompany(company.id)}>Open</Button>}
          </span>
        </label>
        <StageSelect value={p.stage} onChange={(stage) => void save({ stage })} />
        <label className="flex cursor-pointer items-center gap-2 text-[13px]">
          <input type="checkbox" className="size-4 accent-brand" checked={p.doNotEmail} onChange={(e) => void save({ doNotEmail: e.target.checked })} />
          Do not email
          <span className="text-[11.5px] text-muted">(never added to a sequence)</span>
        </label>
        <EditText label="Notes" multiline value={p.notes} onSave={(v) => save({ notes: v || null })} />
        <Added at={p.createdAt} source={p.source} detail={p.sourceDetail} />
      </div>
      <div className="mt-auto border-t border-line-2 px-4 py-3">
        <Button variant="ghost" className="text-bad-ink" onClick={() => { if (confirm(`Delete ${personName(p)}? This can't be undone.`)) { remove('people', [p.id]); onClose() } }}>
          Delete {p.firstName || 'person'}
        </Button>
      </div>
    </div>
  )
}

function CompanyPanel({ c, focus, onClose, onOpenPerson }: { c: Company; focus: boolean; onClose: () => void; onOpenPerson: (id: string) => void }) {
  const { people, updateCompany, addPerson, remove } = useSales()
  const staff = people.filter((p) => p.companyId === c.id).sort((a, b) => personName(a).localeCompare(personName(b)))
  const save = (patch: Partial<Company>) => updateCompany(c.id, patch)
  return (
    <div className="flex h-full flex-col overflow-auto">
      <PanelHead title={c.name} sub={[c.type, c.suburb, c.domain].filter(Boolean).join(' · ') || 'Company'} onClose={onClose} />
      <div className="flex flex-col gap-3 px-4 py-3.5">
        <EditText label="Name" value={c.name} onSave={(v) => (v ? save({ name: v }) : Promise.resolve('A company needs a name.'))} autoFocus={focus} />
        <EditText label="Website" value={c.website ?? c.domain} onSave={(v) => save({ website: v || null, domain: null })} placeholder="example.com.au" />
        <div className="grid grid-cols-2 gap-2">
          <EditText label="Type" value={c.type} onSave={(v) => save({ type: v || null })} placeholder="School, Council…" />
          <EditText label="Suburb" value={c.suburb} onSave={(v) => save({ suburb: v || null })} />
        </div>
        <EditText label="Phone" value={c.phone} onSave={(v) => save({ phone: v || null })} />
        <StageSelect value={c.stage} onChange={(stage) => void save({ stage })} />
        <EditText label="Notes" multiline value={c.notes} onSave={(v) => save({ notes: v || null })} />
        <Added at={c.createdAt} source={c.source} detail={c.sourceDetail} />
      </div>
      <div className="flex items-center justify-between border-t border-line-2 px-4 py-2.5">
        <span className="text-[12px] font-semibold text-muted">People · {staff.length}</span>
        <Button
          size="sm"
          onClick={async () => {
            const id = await addPerson({ firstName: 'New', lastName: 'person', companyId: c.id })
            if (id) onOpenPerson(id)
          }}
        >
          + Add person
        </Button>
      </div>
      {staff.map((p) => (
        <button key={p.id} type="button" onClick={() => onOpenPerson(p.id)} className="flex items-center gap-2.5 border-t border-line-2 px-4 py-2 text-left hover:bg-surface-2">
          <Avatar name={personName(p)} size={26} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium">{personName(p)}</span>
            <span className="block truncate text-[11.5px] text-muted">{[p.role, p.email].filter(Boolean).join(' · ') || 'no email'}</span>
          </span>
          <StageChip stage={p.stage} />
        </button>
      ))}
      {staff.length === 0 && <p className="border-t border-line-2 px-4 py-3 text-[12px] text-muted">No one here yet.</p>}
      <div className="mt-auto border-t border-line-2 px-4 py-3">
        <Button variant="ghost" className="text-bad-ink" onClick={() => { if (confirm(`Delete ${c.name}? This can't be undone. Its people stay, without a company.`)) { remove('companies', [c.id]); onClose() } }}>
          Delete company
        </Button>
      </div>
    </div>
  )
}
