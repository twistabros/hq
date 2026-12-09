# Agent API (GrokBot and other bots)

One set of HQ tools, served two ways from the `agent-api` Supabase Edge Function:

| | |
|---|---|
| Base URL | `https://mkejtwqlgfuwthxedjoj.supabase.co/functions/v1/agent-api` |
| Auth | `Authorization: Bearer hq_…`, `x-api-key: hq_…`, or `?key=hq_…` (for connector UIs that only take a URL) |
| `GET /tools` | Tool schemas in OpenAI / xAI function-calling format, filtered to the key's scopes |
| `POST /call` | `{"name": "list_events", "arguments": {…}}` → `{"ok": true, "result": …}` or `{"ok": false, "error": "…"}`. `arguments` may be an object or the JSON string the model returned. |
| `POST /mcp` | MCP over streamable HTTP (stateless JSON-RPC): `initialize`, `tools/list`, `tools/call`, `ping` |
| `GET /` | Who am I: key name, scopes, today's Melbourne date |

## Keys and scopes

Admins create keys in **Account → Agent API keys**. The key is shown once; only its SHA-256 is stored (`agent_keys`). Revoke there too.

| Scope | Tools |
|---|---|
| `read` | `list_events`, `get_event`, `list_staff`, `get_staff_schedule`, `get_availability`, `find_available_staff`, `list_fleet`, `get_reports`, `list_messages`, `get_maintenance_log`, `find_leads`, `query_records` |
| `write` | `create_event`, `update_event`, `assign_staff`, `unassign_staff`, `set_crew_status`, `add_maintenance_log`, `upsert_leads`, `create_records`, `update_records`, `delete_records` |
| `message` | `send_roster`, `nudge_crew`, `request_report`, `request_availability`, `send_message`, `get_staff_inbox`, `reply_to_staff`, `mark_staff_messages_handled` |

Every call (ok or not, with its arguments) is logged to `agent_audit` and shown on the Account page.
Messages from agents are written to `messages` with `status = 'queued'` and `sent_by = 'agent:<key name>'`, the same pipeline the automations use. They go out as real SMS once the messaging phase sends queued rows.

**Full access.** `query_records`, `create_records` (with `on_conflict` for upserts), `update_records` and `delete_records` reach every column of every app table: staff, trailers, cars, equipment, events, event_crew, availability, availability_requests, messages, maintenance_log, settings, staff_chat, companies and people. A `write` key can add, edit or delete most of what the admin app can, with these exceptions kept for safety: admin accounts (`admin_users`) are not reachable; the `admin_emails`, `site_url` and `agent_inbox` settings can only be changed by an admin in HQ; and staff link tokens (`staff.link_token`, `event_crew.token`) are never returned, filtered on or written. Links inside message bodies come back as `[link]`.

`assign_staff` never refuses: double-booking, a day the person said no to, an inactive person or a cancelled event come back as `warnings`. The only checks left: `update_records` / `delete_records` need a non-empty `match` (so a slip can't wipe a whole table), the database's own constraints still apply (e.g. trailer status must be ready, gas-due or service), and `agent_keys` / `agent_audit` are off-limits so an agent can't mint keys or erase its audit trail.

## Staff messages ("Message Twista Bros")

Staff write from the staff app's **Message Twista Bros** screen. Messages land in `staff_chat` and wait for the agent:

- `get_staff_inbox`: everyone with unanswered messages, oldest first, with their recent chat, shifts for the next 7 days and phone.
- `reply_to_staff` `{staff_id, body}`: the reply appears in their app straight away (no SMS) and marks their messages handled. Pass `keep_open: true` for things an admin should follow up (pay, complaints, injuries).
- `mark_staff_messages_handled` `{staff_id}`: nothing to say back.
- `get_staff_chat` `{staff_id}` (read): the whole thread.

**Waking the agent.** Set a webhook on **Account → Staff messages** and every new staff message is POSTed there as JSON (`type: "staff_message"`, `staff_id`, `staff_name`, `staff_phone`, `body`, `at`), so a bot you run (e.g. `examples/grokbot`) can answer at once. Grok in the grok.com app can't be woken by a webhook: give it a scheduled task such as *every 10 minutes, check get_staff_inbox and reply to anyone waiting*.

Admins see every chat on the Staff page (open a person) and can reply there too; people with messages waiting get a red badge in the list.

## Sales leads

Leads are `companies` and the `people` at them, shown on **Sales → Leads**. Each has a `stage` (new, contacted, replied, won, lost), a `source` (manual, agent, csv) and a `source_detail` saying where it came from. People also have `do_not_email`.

- `upsert_leads` `{companies?, people?, source?, source_detail?}` (write): bulk import, up to 500 of each per call, and safe to re-run. People match on email (stored lower-case), or on name + company when there's no email. Companies match on website domain (`https://www.x.com.au/about` → `x.com.au`), or on name. A matched row only gets the fields you pass, so blanks never wipe data. Give a person's company as `company_id`, `company_domain` or `company_name`; a company that doesn't exist is created from `company_name`. The result lists what was created, updated and skipped, with the reason for each skip.
- `find_leads` `{kind?: "people" | "companies", search?, stage?, company_id?, limit?}` (read): people come with their company; companies with a head count.

```json
{"name": "upsert_leads", "arguments": {
  "source_detail": "Inner-north primary schools",
  "companies": [{"name": "Brunswick Primary School", "website": "brunswickps.vic.edu.au", "type": "School", "suburb": "Brunswick"}],
  "people": [{"name": "Sarah Nguyen", "email": "s.nguyen@brunswickps.vic.edu.au", "role": "Business manager", "company_domain": "brunswickps.vic.edu.au"}]
}}
```

Change a stage or other field with `update_records` on `people` / `companies`.

## Grok (subscription app)

1. HQ → **Account → Agent API keys**: create a key named `Grok` with the scopes you want. Copy the **Grok connector URL** it shows (`…/agent-api/mcp?key=hq_…`).
2. grok.com → **Connectors → New connector → Custom**: paste the URL as the MCP server URL. No other sign-in is needed: the key in the URL is the sign-in.
3. Ask Grok things like "which events this week are short on crew?".

The URL contains the key, so treat it like a password. If it leaks, revoke it on the Account page and make a new one.

## Your own bot on the xAI API

For a bot you run yourself with xAI function calling: `GET /tools` output goes straight into the `tools` field of `https://api.x.ai/v1/chat/completions`, and each tool call is forwarded to `POST /call`. See `examples/grokbot/hq-agent.ts` for the whole loop (about 60 lines, no dependencies).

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

## Delivering messages (outbox)

HQ never sends texts itself. Anything it wants sent (rosters, reminders, nudges, availability requests, end-of-day prompts) sits in `messages` with `status = queued`. A bot with a WhatsApp or SMS channel delivers them:

1. Every minute call `get_outbox` (scope `message`). It returns up to 50 queued messages, oldest first, each with `to_name`, `to_phone` (+61…), and the exact `body` to send. The rows are claimed for 10 minutes so a second poller won't double-send. Messages older than 24 h are expired, not handed out.
2. Send each `body` to `to_phone` as written. Don't reword: the links inside are what staff tap to confirm, clock on and report.
3. Call `mark_sent` with `[{ "id": …, "status": "sent", "channel": "whatsapp" }]` or `{ "status": "failed", "error": "…" }`. Failed or unreported rows show up again on the next poll once the claim lapses.

The Inbox (`get_inbox`, `get_thread`, `update_thread`) is the other direction: customer email HQ has read from the business mailbox.
