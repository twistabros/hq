import { create } from 'zustand'
import { supabase } from '../lib/supabase'
import { useStore } from './useStore'
import type { Company, LeadStage, Person } from '../data/types'

/* Sales data lives in its own store so the rest of HQ doesn't load every lead on start.
   Same pattern as useStore: the database is the source of truth, writes go straight through
   and are applied locally at once, and realtime changes (e.g. an agent import) reload it. */

type Row = Record<string, any>
const db = supabase

const mapCompany = (r: Row): Company => ({
  id: r.id, name: r.name, domain: r.domain, website: r.website, type: r.type, suburb: r.suburb, phone: r.phone, notes: r.notes,
  stage: r.stage, source: r.source, sourceDetail: r.source_detail, createdAt: r.created_at,
})
const mapPerson = (r: Row): Person => ({
  id: r.id, companyId: r.company_id, firstName: r.first_name, lastName: r.last_name, email: r.email, phone: r.phone, role: r.role, notes: r.notes,
  stage: r.stage, doNotEmail: r.do_not_email, source: r.source, sourceDetail: r.source_detail, createdAt: r.created_at,
})
const companyRow = (p: Partial<Company>): Row => {
  const r: Row = {}
  for (const [k, v] of Object.entries({ name: p.name, domain: p.domain, website: p.website, type: p.type, suburb: p.suburb, phone: p.phone, notes: p.notes, stage: p.stage }))
    if (v !== undefined) r[k] = v === '' ? null : v
  return r
}
const personRow = (p: Partial<Person>): Row => {
  const r: Row = {}
  const m = { company_id: p.companyId, first_name: p.firstName, last_name: p.lastName, email: p.email, phone: p.phone, role: p.role, notes: p.notes, stage: p.stage, do_not_email: p.doNotEmail }
  for (const [k, v] of Object.entries(m)) if (v !== undefined) r[k] = v === '' && k !== 'first_name' && k !== 'last_name' ? null : v
  return r
}

export const personName = (p: Pick<Person, 'firstName' | 'lastName' | 'email'>) => `${p.firstName} ${p.lastName}`.trim() || p.email || 'No name'

/** Supabase returns at most 1000 rows a request, so read in pages. */
async function all(table: string, order: string) {
  const out: Row[] = []
  for (let from = 0; ; from += 1000) {
    const res = await db.from(table).select('*').order(order).range(from, from + 999)
    if (res.error) throw new Error(res.error.message)
    out.push(...res.data)
    if (res.data.length < 1000) return out
  }
}

function report(where: string, error: { message: string } | null) {
  if (!error) return false
  console.error(`[hq] ${where}:`, error.message)
  useStore.setState({ error: `${where}: ${error.message}` })
  return true
}

/** A save error in words a person can act on. */
function why(error: { message: string }) {
  const m = error.message
  if (/duplicate key/.test(m) && /email/.test(m)) return 'Another lead already has this email.'
  if (/duplicate key/.test(m) && /domain/.test(m)) return 'Another company already has this website.'
  if (/people_check|violates check/.test(m)) return 'A person needs a name or an email.'
  return m
}

interface Sales {
  companies: Company[]
  people: Person[]
  status: 'idle' | 'loading' | 'ready' | 'error'
  error: string | null
  load: () => Promise<void>
  subscribe: () => () => void
  addCompany: (c: Partial<Company> & { name: string }) => Promise<string | null>
  /** Resolves to an error message, or null when saved. */
  updateCompany: (id: string, patch: Partial<Company>) => Promise<string | null>
  addPerson: (p: Partial<Person>) => Promise<string | null>
  updatePerson: (id: string, patch: Partial<Person>) => Promise<string | null>
  setStage: (kind: 'companies' | 'people', ids: string[], stage: LeadStage) => void
  remove: (kind: 'companies' | 'people', ids: string[]) => void
}

export const useSales = create<Sales>()((set, get) => ({
  companies: [], people: [], status: 'idle', error: null,

  load: async () => {
    if (get().status === 'idle') set({ status: 'loading' })
    try {
      const [c, p] = await Promise.all([all('companies', 'name'), all('people', 'first_name')])
      set({ companies: c.map(mapCompany), people: p.map(mapPerson), status: 'ready', error: null })
    } catch (e) {
      set({ status: 'error', error: (e as Error).message })
    }
  },

  subscribe: () => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const reload = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => void get().load(), 400)
    }
    const channel = db
      .channel('hq-sales')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'companies' }, reload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'people' }, reload)
      .subscribe()
    return () => {
      if (timer) clearTimeout(timer)
      void db.removeChannel(channel)
    }
  },

  addCompany: async (c) => {
    const res = await db.from('companies').insert(companyRow(c)).select('*').single()
    if (report('add company', res.error)) return null
    set((s) => ({ companies: [...s.companies, mapCompany(res.data)].sort((a, b) => a.name.localeCompare(b.name)) }))
    return res.data.id as string
  },

  updateCompany: async (id, patch) => {
    const before = get().companies
    set((s) => ({ companies: s.companies.map((c) => (c.id === id ? { ...c, ...patch } : c)) }))
    const res = await db.from('companies').update(companyRow(patch)).eq('id', id).select('*').single()
    if (res.error) {
      console.error(`[hq] save company:`, res.error.message)
      set({ companies: before })
      return why(res.error)
    }
    set((s) => ({ companies: s.companies.map((c) => (c.id === id ? mapCompany(res.data) : c)) }))
    return null
  },

  addPerson: async (p) => {
    const res = await db.from('people').insert(personRow(p)).select('*').single()
    if (report('add person', res.error)) return null
    set((s) => ({ people: [...s.people, mapPerson(res.data)] }))
    return res.data.id as string
  },

  updatePerson: async (id, patch) => {
    const before = get().people
    set((s) => ({ people: s.people.map((p) => (p.id === id ? { ...p, ...patch } : p)) }))
    const res = await db.from('people').update(personRow(patch)).eq('id', id).select('*').single()
    if (res.error) {
      console.error(`[hq] save person:`, res.error.message)
      set({ people: before })
      return why(res.error)
    }
    set((s) => ({ people: s.people.map((p) => (p.id === id ? mapPerson(res.data) : p)) }))
    return null
  },

  setStage: (kind, ids, stage) => {
    const ids_ = new Set(ids)
    if (kind === 'companies') set((s) => ({ companies: s.companies.map((c) => (ids_.has(c.id) ? { ...c, stage } : c)) }))
    else set((s) => ({ people: s.people.map((p) => (ids_.has(p.id) ? { ...p, stage } : p)) }))
    void db.from(kind).update({ stage }).in('id', ids).then((r) => report('set stage', r.error))
  },

  remove: (kind, ids) => {
    const ids_ = new Set(ids)
    if (kind === 'companies')
      set((s) => ({ companies: s.companies.filter((c) => !ids_.has(c.id)), people: s.people.map((p) => (p.companyId && ids_.has(p.companyId) ? { ...p, companyId: null } : p)) }))
    else set((s) => ({ people: s.people.filter((p) => !ids_.has(p.id)) }))
    void db.from(kind).delete().in('id', ids).then((r) => report('delete', r.error))
  },
}))
