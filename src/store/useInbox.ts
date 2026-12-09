import { create } from 'zustand'
import { supabase } from '../lib/supabase'
import { useStore } from './useStore'
import type { Enquiry, MailMessage, MailThread } from '../data/types'

/* The Inbox tab: a live copy of the business mailbox, kept fresh by the sync-gmail function every 2 minutes.
   Same shape as useSales: the database is the source of truth, writes apply locally at once, realtime reloads. */

type Row = Record<string, any>
const db = supabase

const mapThread = (r: Row): MailThread => ({
  id: r.id, subject: r.subject, snippet: r.snippet, firstAt: r.first_at, lastAt: r.last_at,
  lastFrom: r.last_from, lastFromName: r.last_from_name, lastDirection: r.last_direction,
  lastInboundAt: r.last_inbound_at, lastOutboundAt: r.last_outbound_at,
  contactEmail: r.contact_email, contactName: r.contact_name, personId: r.person_id, companyId: r.company_id,
  stage: r.stage, stageSetBy: r.stage_set_by, eventId: r.event_id, enquiry: r.enquiry ?? {}, notes: r.notes ?? '',
  messageCount: r.message_count ?? 0, unread: !!r.unread, labels: r.labels ?? [],
})
const mapMessage = (r: Row): MailMessage => ({
  id: r.id, threadId: r.thread_id, at: r.at, direction: r.direction, fromEmail: r.from_email, fromName: r.from_name,
  to: r.to_emails ?? [], cc: r.cc_emails ?? [], subject: r.subject, body: r.body, hasAttachments: !!r.has_attachments,
})

export type InboxState = { email?: string; connected_at?: string; disconnected_at?: string; last_sync_at?: string; last_error?: string | null; threads?: number; history_id?: string }

interface Inbox {
  threads: MailThread[]
  messages: Record<string, MailMessage[]>
  status: 'idle' | 'loading' | 'ready' | 'error'
  error: string | null
  syncing: boolean
  load: () => Promise<void>
  loadMessages: (threadId: string) => Promise<void>
  subscribe: () => () => void
  update: (id: string, patch: Partial<Pick<MailThread, 'stage' | 'notes' | 'eventId' | 'unread' | 'enquiry' | 'personId' | 'companyId'>>) => Promise<string | null>
  setEnquiry: (id: string, enquiry: Enquiry) => Promise<string | null>
  /** Ask the function to pull new mail now. Resolves to an error message, or null. */
  syncNow: (full?: boolean) => Promise<string | null>
  /** Save the Google refresh token after the "Connect inbox" sign-in. */
  connect: (refreshToken: string, email: string) => Promise<string | null>
  disconnect: () => Promise<string | null>
}

const threadRow = (p: Partial<MailThread>): Row => {
  const r: Row = {}
  if (p.stage !== undefined) { r.stage = p.stage; r.stage_set_by = 'admin' }
  if (p.notes !== undefined) r.notes = p.notes
  if (p.eventId !== undefined) r.event_id = p.eventId
  if (p.unread !== undefined) r.unread = p.unread
  if (p.enquiry !== undefined) r.enquiry = p.enquiry
  if (p.personId !== undefined) r.person_id = p.personId
  if (p.companyId !== undefined) r.company_id = p.companyId
  return r
}

export const useInbox = create<Inbox>()((set, get) => ({
  threads: [], messages: {}, status: 'idle', error: null, syncing: false,

  load: async () => {
    if (get().status === 'idle') set({ status: 'loading' })
    const since = new Date(Date.now() - 120 * 86400e3).toISOString()
    const res = await db.from('mail_threads').select('*').gte('last_at', since).order('last_at', { ascending: false }).limit(1000)
    if (res.error) { set({ status: 'error', error: res.error.message }); return }
    set({ threads: res.data.map(mapThread), status: 'ready', error: null })
  },

  loadMessages: async (threadId) => {
    const res = await db.from('mail_messages').select('*').eq('thread_id', threadId).order('at')
    if (res.error) { set({ error: res.error.message }); return }
    set((s) => ({ messages: { ...s.messages, [threadId]: res.data.map(mapMessage) } }))
  },

  subscribe: () => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const reload = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        void get().load()
        // refresh any open thread too
        for (const id of Object.keys(get().messages)) void get().loadMessages(id)
      }, 500)
    }
    const channel = db.channel('hq-inbox').on('postgres_changes', { event: '*', schema: 'public', table: 'mail_threads' }, reload).subscribe()
    const tick = setInterval(() => void get().load(), 90_000) // belt and braces if realtime drops
    return () => {
      if (timer) clearTimeout(timer)
      clearInterval(tick)
      void db.removeChannel(channel)
    }
  },

  update: async (id, patch) => {
    const before = get().threads
    set((s) => ({ threads: s.threads.map((t) => (t.id === id ? { ...t, ...patch, ...(patch.stage !== undefined ? { stageSetBy: 'admin' } : {}) } : t)) }))
    const res = await db.from('mail_threads').update(threadRow(patch)).eq('id', id)
    if (res.error) { set({ threads: before }); return res.error.message }
    return null
  },

  setEnquiry: (id, enquiry) => get().update(id, { enquiry: { ...enquiry, manual: true } }),

  syncNow: async (full) => {
    if (get().syncing) return null
    set({ syncing: true })
    try {
      const { data, error } = await db.functions.invoke('sync-gmail', { body: full ? { full: true } : {} })
      await Promise.all([get().load(), useStore.getState().load()])
      if (error) {
        // the function returns its message in the body when it fails
        const ctx = (error as { context?: Response }).context
        const text = ctx ? await ctx.json().catch(() => null) : null
        return text?.error ?? error.message
      }
      return data?.ok === false ? String(data.error) : null
    } finally {
      set({ syncing: false })
    }
  },

  connect: async (refreshToken, email) => {
    const { data, error } = await db.rpc('inbox_connect', { p_refresh_token: refreshToken, p_email: email })
    if (error) return error.message
    useStore.setState((s) => ({ settings: { ...s.settings, inbox: data } }))
    return null
  },

  disconnect: async () => {
    const { error } = await db.rpc('inbox_disconnect')
    if (error) return error.message
    await useStore.getState().load()
    return null
  },
}))
