# Twista Bros HQ

Front-end prototype of the rostering app. No back end yet: all data is seeded in the browser and saved to localStorage, so you can click through everything, change things, and reset with **Reset demo** in the sidebar.

## Run it

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

## What's in it

**Admin (desktop)**
- `/` Week board: calendar grid, click an event for the run sheet panel, assign staff / trailer / car, send rosters
- `/events` and `/events/:id` list and full-page event with run sheet, notes, standing rules, activity
- `/availability` staff × days grid, ask and nudge
- `/reports` post-event hours, sales and notes, chase overdue
- `/staff` directory with person panel and editing
- `/fleet` trailers & cars with This week / Maintenance / Equipment tabs
- `/automations` switches (display only) and the message log
- ⌘K jumps anywhere

**Staff (phone, no login, the link is the key)**
- `/s/:eventId/:staffId` the shift page a roster text opens: confirm, run sheet, trailer check, setup photos, notes
- `/me/:staffId` my shifts
- `/a/:weekStart/:staffId` availability reply
- `/r/:eventId/:staffId` submit hours, sales, notes

The demo clock is fixed at Tue 8 Dec 2026 (`src/lib/date.ts`). Seed data lives in `src/data/seed.ts`.

## Stack

Vite · React 19 · TypeScript · Tailwind v4 · React Router · Zustand (persisted to localStorage)

## Agent API

Bots (GrokBot etc.) get scoped API keys and call HQ through the `agent-api` edge function, as plain JSON (`/tools`, `/call`) or MCP (`/mcp`). See [docs/agent-api.md](docs/agent-api.md).
