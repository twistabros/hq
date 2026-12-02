import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Button, Card, CardHeader, Chip, Field, inputCls } from './ui'

type Scope = 'read' | 'write' | 'message'
type AgentKey = { id: string; name: string; prefix: string; scopes: Scope[]; active: boolean; created_at: string; last_used_at: string | null }
type Audit = { id: number; at: string; key_name: string | null; tool: string; ok: boolean; error: string | null }

const SCOPES: { id: Scope; label: string; hint: string }[] = [
  { id: 'read', label: 'Read', hint: 'events, staff, availability, fleet, reports, messages' },
  { id: 'write', label: 'Write', hint: 'assign crew, edit run sheets, create events, log maintenance' },
  { id: 'message', label: 'Message', hint: 'text staff: rosters, nudges, availability asks' },
]
const API_URL = `${import.meta.env.VITE_SUPABASE_URL ?? ''}/functions/v1/agent-api`
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'never')

/** API keys for bots (GrokBot etc.) that call the agent-api edge function. */
export function AgentKeysCard() {
  const [keys, setKeys] = useState<AgentKey[]>([])
  const [audit, setAudit] = useState<Audit[]>([])
  const [name, setName] = useState('GrokBot')
  const [scopes, setScopes] = useState<Scope[]>(['read', 'write', 'message'])
  const [fresh, setFresh] = useState<{ name: string; key: string } | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const refresh = useCallback(async () => {
    const [k, a] = await Promise.all([
      supabase.from('agent_keys').select('id, name, prefix, scopes, active, created_at, last_used_at').order('created_at', { ascending: false }),
      supabase.from('agent_audit').select('id, at, key_name, tool, ok, error').order('id', { ascending: false }).limit(15),
    ])
    setKeys((k.data ?? []) as AgentKey[])
    setAudit((a.data ?? []) as Audit[])
  }, [])
  useEffect(() => { void refresh() }, [refresh])

  return (
    <Card className="md:col-span-2">
      <CardHeader right={<span className="text-muted">For bots like GrokBot · <code className="text-[11.5px]">{API_URL}</code></span>}>Agent API keys</CardHeader>
      <div className="flex flex-col gap-4 px-4 py-4">
        {fresh && (
          <div className="flex flex-col gap-2 rounded-md border border-warn-ink/30 bg-warn-tint px-3 py-3 text-[13px]">
            <p className="font-medium">Key for {fresh.name}. Copy it now: it won't be shown again.</p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="rounded bg-surface px-2 py-1 text-[12px] break-all select-all">{fresh.key}</code>
              <Button size="sm" onClick={() => void navigator.clipboard.writeText(fresh.key)}>Copy</Button>
              <Button size="sm" onClick={() => setFresh(null)}>Done</Button>
            </div>
            <p className="mt-1 font-medium">Grok connector URL</p>
            <p className="text-[11.5px] text-muted">In Grok: Connectors → New connector → Custom, and paste this as the server URL. It contains the key, so treat it like a password.</p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="rounded bg-surface px-2 py-1 text-[12px] break-all select-all">{`${API_URL}/mcp?key=${fresh.key}`}</code>
              <Button size="sm" onClick={() => void navigator.clipboard.writeText(`${API_URL}/mcp?key=${fresh.key}`)}>Copy URL</Button>
            </div>
            <p className="text-[11.5px] text-muted">Other bots can send the key as <code>Authorization: Bearer &lt;key&gt;</code> instead. Never put it in code.</p>
          </div>
        )}

        {keys.length > 0 && (
          <div className="flex flex-col divide-y divide-line-2 rounded-md border border-line">
            {keys.map((k) => (
              <div key={k.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[13px]">
                <span className="font-medium">{k.name}</span>
                <code className="text-[11.5px] text-muted">{k.prefix}…</code>
                {k.scopes.map((s) => <Chip key={s} tone={s === 'message' ? 'warn' : s === 'write' ? 'neutral' : 'ok'} dot={false}>{s}</Chip>)}
                {!k.active && <Chip tone="bad" dot={false}>revoked</Chip>}
                <span className="ml-auto text-[11.5px] text-muted">last used {when(k.last_used_at)}</span>
                {k.active && (
                  <Button
                    size="sm"
                    onClick={async () => {
                      if (!confirm(`Revoke the key for ${k.name}? The bot stops working until it gets a new key.`)) return
                      const { error } = await supabase.from('agent_keys').update({ active: false }).eq('id', k.id)
                      setMsg(error ? { ok: false, text: error.message } : { ok: true, text: `${k.name} revoked` })
                      await refresh()
                    }}
                  >
                    Revoke
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}

        <form
          className="flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!name.trim() || !scopes.length) return
            const { data, error } = await supabase.rpc('create_agent_key', { p_name: name.trim(), p_scopes: scopes })
            if (error) return setMsg({ ok: false, text: error.message })
            setFresh({ name: data.name, key: data.key })
            setMsg(null)
            await refresh()
          }}
        >
          <div className="flex flex-wrap items-end gap-4">
            <Field label="New key for"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="GrokBot" /></Field>
            {SCOPES.map((s) => (
              <label key={s.id} className="flex items-center gap-1.5 pb-1.5 text-[13px]" title={s.hint}>
                <input
                  type="checkbox"
                  checked={scopes.includes(s.id)}
                  onChange={(e) => setScopes((cur) => (e.target.checked ? [...cur, s.id] : cur.filter((x) => x !== s.id)))}
                />
                {s.label}
              </label>
            ))}
            <Button type="submit" variant="primary" disabled={!name.trim() || !scopes.length}>Create key</Button>
            {msg && <span className={msg.ok ? 'text-xs text-ok-ink' : 'text-xs text-bad-ink'}>{msg.text}</span>}
          </div>
          <p className="text-[11.5px] text-muted">{SCOPES.map((s) => `${s.label}: ${s.hint}`).join(' · ')}</p>
        </form>

        {audit.length > 0 && (
          <div className="flex flex-col gap-1 border-t border-line-2 pt-3">
            <p className="text-xs font-medium text-muted">Recent agent activity</p>
            {audit.map((a) => (
              <div key={a.id} className="flex flex-wrap gap-x-3 text-[12.5px]">
                <span className="w-28 text-muted">{when(a.at)}</span>
                <span className="w-24">{a.key_name ?? '—'}</span>
                <code className="text-[12px]">{a.tool}</code>
                {a.ok ? <span className="text-ok-ink">ok</span> : <span className="text-bad-ink">{a.error}</span>}
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  )
}
