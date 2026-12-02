# Agent API (GrokBot and other bots)

One set of HQ tools, served two ways from the `agent-api` Supabase Edge Function:

| | |
|---|---|
| Base URL | `https://mkejtwqlgfuwthxedjoj.supabase.co/functions/v1/agent-api` |
| Auth | `Authorization: Bearer hq_…` (or `x-api-key: hq_…`) |
| `GET /tools` | Tool schemas in OpenAI / xAI function-calling format, filtered to the key's scopes |
| `POST /call` | `{"name": "list_events", "arguments": {…}}` → `{"ok": true, "result": …}` or `{"ok": false, "error": "…"}`. `arguments` may be an object or the JSON string the model returned. |
| `POST /mcp` | MCP over streamable HTTP (stateless JSON-RPC): `initialize`, `tools/list`, `tools/call`, `ping` |
| `GET /` | Who am I: key name, scopes, today's Melbourne date |

## Keys and scopes

Admins create keys in **Account → Agent API keys**. The key is shown once; only its SHA-256 is stored (`agent_keys`). Revoke there too.

| Scope | Tools |
|---|---|
| `read` | `list_events`, `get_event`, `list_staff`, `get_staff_schedule`, `get_availability`, `find_available_staff`, `list_fleet`, `get_reports`, `list_messages`, `get_maintenance_log` |
| `write` | `create_event`, `update_event`, `assign_staff`, `unassign_staff`, `set_crew_status`, `add_maintenance_log` |
| `message` | `send_roster`, `nudge_crew`, `request_report`, `request_availability`, `send_message` |

Every call (ok or not, with its arguments) is logged to `agent_audit` and shown on the Account page.
Messages from agents are written to `messages` with `status = 'queued'` and `sent_by = 'agent:<key name>'`, the same pipeline the automations use. They go out as real SMS once the messaging phase sends queued rows.

Guard rails: `assign_staff` refuses double-booking or a day the person said no to unless `force: true`. `send_message` to everyone needs `to_all: true`. Staff link tokens are never returned by read tools; messaging tools build the links server-side.

## GrokBot

GrokBot uses xAI function calling. `GET /tools` output goes straight into the `tools` field of `https://api.x.ai/v1/chat/completions`, and each tool call is forwarded to `POST /call`. See `examples/grokbot/hq-agent.ts` for the whole loop (about 60 lines, no dependencies).

```bash
curl -s $URL/tools -H "Authorization: Bearer $HQ_AGENT_KEY"
curl -s $URL/call  -H "Authorization: Bearer $HQ_AGENT_KEY" -H 'content-type: application/json' \
  -d '{"name":"find_available_staff","arguments":{"date":"2026-12-12","role":"lead"}}'
```

## MCP clients

Point any remote-MCP client (Claude, xAI remote MCP tools, Cursor…) at `…/agent-api/mcp` with the bearer header.

## Deploy

```bash
scripts/db.sh supabase/migrations/0016_agent_api.sql
supabase functions deploy agent-api --no-verify-jwt   # the agent key is checked in the function, not the gateway
```

Adding a tool: add an entry to `tools` in `supabase/functions/agent-api/index.ts` (name, scope, description, JSON-schema parameters, `run`). It shows up in `/tools` and MCP automatically.
