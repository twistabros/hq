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
- `/me/:staffToken` the staff app, with a left nav (sidebar on desktop, slide-out on phones):
  - **Today**: event day in 5 steps: clock on at the warehouse (location checked) → load up + Leaving now → 2 setup photos (front, inside) → 2 pack-up photos (inside the trailer) → clock off at the warehouse (locked until the pack-up photos are in; leads add sales here)
  - **My shifts**: upcoming (confirm in place) and past
  - **Availability**: per day, Morning / Afternoon / Evening, with optional exact times (e.g. 12–3pm). What they send becomes their usual week and fills in weeks they haven't answered
  - **Message Twista Bros**: in-app chat answered by the connected agent (Agent API `get_staff_inbox` / `reply_to_staff`) or an admin
  - **Your photo**: tap your name at the bottom of the menu to add or change it
  - **Email their link**: add an email on the Staff page, then "Email link" (or select several and "Email links"). Set up once on the Account page with a Resend key and a "send from" address on your verified domain
  - **My hours**: hours by week, from clock on/off
  - The warehouse location pin is set under Automations → Warehouse; clocking on/off more than 300 m away is flagged to admin
- `/a/:weekStart/:staffToken` old availability text link, now opens the staff app's Availability page
- `/r/:eventId/:staffId` submit hours, sales, notes

The demo clock is fixed at Tue 8 Dec 2026 (`src/lib/date.ts`). Seed data lives in `src/data/seed.ts`.

## Stack

Vite · React 19 · TypeScript · Tailwind v4 · React Router · Zustand (persisted to localStorage)

## Agent API

Bots (GrokBot etc.) get scoped API keys and call HQ through the `agent-api` edge function, as plain JSON (`/tools`, `/call`) or MCP (`/mcp`). See [docs/agent-api.md](docs/agent-api.md).
