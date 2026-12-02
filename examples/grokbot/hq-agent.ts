// Minimal GrokBot ↔ Twista HQ wiring: xAI function calling + the HQ agent API.
// No dependencies (Node 18+ / Deno / Bun). Drop `runHqAgent` into GrokBot, or run this file to try it:
//
//   XAI_API_KEY=... HQ_AGENT_KEY=hq_... npx tsx examples/grokbot/hq-agent.ts "Who can work Saturday? Fill the Dandenong Market crew."
//
// Env: XAI_API_KEY, HQ_AGENT_KEY (from HQ → Account → Agent API keys),
//      HQ_API_URL (default below), GROK_MODEL (default grok-4; use whichever Grok model GrokBot already runs).

const HQ_API_URL = process.env.HQ_API_URL ?? 'https://mkejtwqlgfuwthxedjoj.supabase.co/functions/v1/agent-api'
const HQ_KEY = process.env.HQ_AGENT_KEY ?? ''
const XAI_KEY = process.env.XAI_API_KEY ?? ''
const MODEL = process.env.GROK_MODEL ?? 'grok-4'

type Msg = { role: 'system' | 'user' | 'assistant' | 'tool'; content: string | null; tool_calls?: ToolCall[]; tool_call_id?: string }
type ToolCall = { id: string; type: 'function'; function: { name: string; arguments: string } }

const hq = (path: string, init?: RequestInit) =>
  fetch(`${HQ_API_URL}${path}`, { ...init, headers: { Authorization: `Bearer ${HQ_KEY}`, 'Content-Type': 'application/json', ...init?.headers } })

/** Tool schemas, already in the OpenAI / xAI `tools` format and filtered to the key's scopes. Cache these. */
export async function hqTools() {
  const r = await hq('/tools')
  if (!r.ok) throw new Error(`HQ /tools ${r.status}: ${await r.text()}`)
  return (await r.json()).tools as unknown[]
}

/** Run one tool call. Returns the JSON text to hand back to the model, errors included, so Grok can correct itself. */
export async function hqCall(name: string, args: string) {
  const r = await hq('/call', { method: 'POST', body: JSON.stringify({ name, arguments: args }) })
  return await r.text()
}

const SYSTEM = `You are GrokBot, the operations assistant for Twista Bros, a hot-chip food-truck business in Melbourne.
You manage the roster through HQ tools. Today (Melbourne) is ${new Date().toLocaleDateString('en-CA', { timeZone: 'Australia/Melbourne' })}.
Look things up before changing them. Use find_available_staff before assign_staff.
Messaging tools text real staff: say who you will text and what, and only send when the user has asked for it.`

/** Agent loop: keeps calling HQ tools until Grok answers in plain text. */
export async function runHqAgent(userText: string, history: Msg[] = [], maxSteps = 12): Promise<string> {
  const tools = await hqTools()
  const messages: Msg[] = [{ role: 'system', content: SYSTEM }, ...history, { role: 'user', content: userText }]
  for (let step = 0; step < maxSteps; step++) {
    const r = await fetch('https://api.x.ai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${XAI_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, messages, tools, tool_choice: 'auto' }),
    })
    if (!r.ok) throw new Error(`xAI ${r.status}: ${await r.text()}`)
    const msg: Msg = (await r.json()).choices[0].message
    messages.push(msg)
    if (!msg.tool_calls?.length) return msg.content ?? ''
    for (const tc of msg.tool_calls) {
      messages.push({ role: 'tool', tool_call_id: tc.id, content: await hqCall(tc.function.name, tc.function.arguments) })
    }
  }
  return 'Stopped after too many tool steps.'
}

// CLI
if (process.argv[1]?.endsWith('hq-agent.ts')) {
  runHqAgent(process.argv.slice(2).join(' ') || 'What events are on this week and which are short on crew?')
    .then((t) => console.log(t))
    .catch((e) => { console.error(e); process.exit(1) })
}
