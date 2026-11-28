# Atlas CRM

A modular CRM. Each module is built separately and plugs into a shared shell (auth, navigation, theming).
**Module 1 — Sales** is live: lead management, call logging, pipeline, follow-ups and team reporting.

## Quick start

```bash
npm install
cp .env.example .env          # then set SESSION_SECRET (openssl rand -base64 32)
npm run db:push               # create the SQLite database
npm run db:seed               # optional demo data (refuses to run in production)
npm run dev                   # http://localhost:3000
```

Demo logins (after seeding, password `password123`): `admin@crm.test`, `manager@crm.test`, `sam@crm.test`.

Scripts: `npm run build`, `npm start`, `npm test`, `npm run typecheck`.

## Sales module

| Area | What it does |
| --- | --- |
| **Overview** | KPIs (new leads, open pipeline, won revenue, calls & connect rate, win rate) with period-over-period deltas, stage funnel, lead sources, today's follow-ups, recent activity, top closers (managers). |
| **Leads** | Search + filter (stage, source, owner), pagination, add lead, CSV import with duplicate detection (email / phone). |
| **Lead detail** | Stage stepper, log a call (outcome, duration, notes, suggested next stage, optional follow-up), notes, follow-up tasks, full activity timeline, edit / reassign / delete. |
| **Pipeline** | Drag-and-drop kanban. Moving to *Lost* requires a reason. Won/Lost show the last 30 days. |
| **Follow-ups** | Overdue / today / next 7 days / later, one-click complete, tap-to-call. |
| **Team** | Managers see per-person pipeline & wins; admins add people, change roles, deactivate. |

**Call lifecycle:** *New → Contacted → Qualified → Proposal → Negotiation → Won / Lost*. Logging a call stamps
last-contact, suggests the next stage from the outcome (never moves a lead backwards, never auto-loses), and can
schedule the next follow-up in the same step. Closing a lead completes its open follow-ups.

**Roles:** `REP` sees and edits only their own leads. `MANAGER` sees everything and can reassign / delete.
`ADMIN` additionally manages people. Enforced server-side in every query and action, not just hidden in the UI.

## Architecture

```
src/
  app/                 Next.js App Router (routes only; thin)
    (app)/sales/...    pages for the Sales module, behind the shared shell + auth
  components/          shared shell, modal, icons
  lib/                 db client, session/auth, formatting — shared by all modules
  modules/
    registry.ts        the list of CRM modules + their navigation
    sales/             everything Sales: constants, queries, server actions, UI, pure logic + tests
prisma/schema.prisma   data model (User, Lead, Activity, Task)
```

### Adding the next module (e.g. Marketing)

1. Create `src/modules/marketing/` (queries, actions, UI) and routes under `src/app/(app)/marketing/`.
2. Add Prisma models for it; modules reference shared entities (e.g. `Lead`) by id rather than reaching into each other's code.
3. In `src/modules/registry.ts` flip its `status` to `"live"` and list its nav items — the sidebar picks it up.

## Production notes

- **Database:** SQLite is used for local dev. For production set `provider = "postgresql"` in `prisma/schema.prisma`,
  point `DATABASE_URL` at Postgres, and run `prisma migrate dev` once to create migrations (`db push` is for dev).
  `contains` search will need `mode: "insensitive"` on Postgres.
- **Secrets:** `SESSION_SECRET` is required (16+ chars). Sessions are signed JWTs in an `httpOnly`, `SameSite=Lax`, `Secure`
  (in production) cookie, valid 7 days; every request re-checks that the user still exists and is active.
- **Login throttling** is in-memory (per instance). Use a shared store (Redis) when running more than one instance.
- Security headers (`X-Frame-Options`, `nosniff`, `Referrer-Policy`) are set in `next.config.mjs`.
- Server Actions validate every input with Zod and re-authorize on every call.

## Roadmap ideas for the Sales module

Email/calendar sync, click-to-call telephony (Twilio), lead-assignment rules (round robin), web-form lead capture API,
custom fields, saved views, exports, audit log, and a native/mobile client on top of the same server actions
(extract them into a REST/tRPC layer first).
