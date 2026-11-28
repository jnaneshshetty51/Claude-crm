# Atlas CRM

A modular CRM for an internal team. **Module 1 — Sales** is built for a calling team: leads come in from
spreadsheets, a manager hands them out, reps work a prioritised call queue, follow up on WhatsApp and email,
and managers see how the team and each lead source is performing.

Single organisation, role-based (no multi-tenancy yet). Web app first.

## What's in the Sales module

| Area | Highlights |
| --- | --- |
| **Import** | CSV or Excel (.xlsx). Auto-matches columns, lets you fix them, keeps extra columns, dry-run review, de-duplicates by phone/email against the CRM and within the file, skip-or-fill-missing policy, error report, **undo a whole batch**. |
| **Distribution** | While importing: one rep, **round-robin** across chosen reps, a per-row "assigned rep" column, or unassigned. Later: bulk assign/stage/archive from the Leads list. |
| **Call queue** | Per rep, in order: due follow-ups → new leads (high priority, longest-waiting first) → retries of unanswered calls after N hours (up to M attempts). One-click outcomes, `1–8` keyboard shortcuts, follow-up presets, suggested next stage, `Ctrl+Enter` to save & move on. |
| **WhatsApp** | Template composer with merge fields. *Open in WhatsApp Web* (prefilled, logged) **or** link the rep's own number (QR) and send from the CRM; replies from known leads land on the timeline; `STOP` marks do-not-contact. |
| **Email** | Templates + SMTP send (Reply-To is the rep, logged on the lead) or open in the rep's mail app. |
| **Users & access** | Admin-managed people and roles: add/edit/deactivate people, reset passwords, sign out everywhere, build custom roles from permission checkboxes, access review (who can see payments, export leads…), safeguards against lock-out, full audit trail. |
| **Role dashboards** | Each role lands on its own dashboard: team targets & scoreboard (manager), lead pool & fair distribution (lead manager), my day with targets (rep), my schedule (onboarding), payment verification queue (finance), system health (admin). Managers can **view as** anyone. |
| **Sales process** | New → Contacted → Qualified → **Meeting → Onboarding → Payment → Paid**. Each stage asks for what it needs (meeting time, onboarding time, payment details, lost reason). Meetings agenda with reminders, payments with instalments, manager void. See **[docs/PROCESS.md](docs/PROCESS.md)**. |
| **Leads & pipeline** | Search, saved views (untouched, overdue, no contact 7d, stuck 7d+, high priority, unassigned, archived), drag-and-drop board, lead timeline, follow-up tasks, reminders, notifications, export to XLSX/CSV. |
| **Reports & payments** | Conversion funnel, rep performance, source quality and revenue, batch performance, calls per day, payments received / awaiting payment, CSV exports. Revenue = money actually received. |
| **Admin** | People, roles, work numbers, password reset, settings (sources, lost reasons, retry rules, default country code), audit log. |

**The admin decides who gets which access.** Roles are data: a name, 17 plain-English permissions and a dashboard
layout. Six built-in roles (Admin, Sales Manager, Lead Manager, Sales Rep, Onboarding Specialist, Finance) ship as
editable defaults; admins create their own, assign one to each person, and review who can do what — all from
**Users & access**, enforced on the server for every page, query and action. See **[docs/ROLES.md](docs/ROLES.md)**.

## Run it locally

```bash
npm install
cp .env.example .env              # set DATABASE_URL and SESSION_SECRET
npx prisma migrate deploy         # create the schema in your Postgres
npm run db:seed                   # optional demo data (refuses to run in production)
npm run dev                       # http://localhost:3000
```

Demo logins (after seeding; password `password123`): `admin@`, `manager@`, `leadmgr@`, `sam@`, `jordan@`, `onboarding@`, `finance@` — all `@crm.test`.

WhatsApp locally without a phone: `WHATSAPP_FAKE=1 npm run worker` simulates pairing, sending and replies.

## Deploy (production)
Full guide: **[docs/DEPLOY.md](docs/DEPLOY.md)** · security overview: **[docs/SECURITY.md](docs/SECURITY.md)** · after deploying run `node scripts/smoke.mjs https://your-domain`.

Quick version:

```bash
cp .env.example .env              # set DOMAIN, SESSION_SECRET, POSTGRES_PASSWORD, SMTP
docker compose up -d --build      # HTTPS proxy + app + Postgres + WhatsApp worker
docker compose exec app npm run admin:create -- "Your Name" you@company.com "temp-password-123" "+919876543210"
```

Put it behind HTTPS (Caddy / nginx / your cloud load balancer). See **[docs/OPERATIONS.md](docs/OPERATIONS.md)**
for backups, upgrades, the WhatsApp worker and security notes.

## Project layout

```
src/app/            routes (thin) — (app)/sales/* pages, api/health, api/reminders, api/whatsapp
src/components/     shell, modal, providers
src/lib/            db, auth/session, settings, audit, phone, timezone, spreadsheet, email
src/modules/        registry.ts (module list + nav) and sales/ (queries, actions, UI, pure logic + tests)
prisma/             schema + migrations + demo seed
worker/whatsapp/    separate process for linked WhatsApp sessions (talks to the app via the database)
e2e/                Playwright smoke suite      scripts/   admin bootstrap, backup
```

Adding another module (Marketing, Support, …): create `src/modules/<name>/` and routes under
`src/app/(app)/<name>/`, then switch its entry in `src/modules/registry.ts` to `live`.

## Quality gates

`npm run typecheck` · `npm test` (unit) · `npm run build` · `npm run e2e` (needs a running, seeded app).
CI (`.github/workflows/ci.yml`) runs all of them against a real Postgres on every push.
