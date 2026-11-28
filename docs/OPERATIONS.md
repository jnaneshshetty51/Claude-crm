# Operations guide

## Configuration
| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string. |
| `SESSION_SECRET` | 16+ random chars; signs session cookies. Changing it signs everyone out. |
| `NEXT_PUBLIC_ORG_TIMEZONE`, `NEXT_PUBLIC_CURRENCY` | Baked in at **build** time (e.g. `Asia/Kolkata`, `INR`). Every "today", "overdue" and follow-up time uses this zone. |
| `SMTP_*` | Optional. Without it, email falls back to the rep's own mail app. |
| `WA_DAILY_CAP` | Max messages a rep can send from a linked WhatsApp per 24h (default 200). |
| `INSECURE_COOKIES=1` | Only when serving over plain http on a trusted network. Normally keep HTTPS. |

Admin-editable (Settings page): organisation name, lead sources, lost reasons, default country code,
no-answer retry hours, max call attempts.

## First run
1. `npx prisma migrate deploy` (the Docker image does this on start).
2. `npm run admin:create -- "Name" email "temp-password" "+91…"` — first admin; must change password at first sign-in.
3. Sign in → **Team**: add managers and reps, each with their work/WhatsApp number → **Settings**: sources, country code.
4. **Templates**: edit the WhatsApp/email messages your team will use.

## Backups and restore
`scripts/backup.sh` writes a compressed `pg_dump` and keeps the newest 14. Schedule it nightly and copy the
files off the server. Restore with `pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" <file>`.
Also back up the WhatsApp credentials volume (`wa-auth`) — without it every rep must re-scan their QR code.
**Test a restore before you rely on it.**

## Upgrades
`git pull && docker compose up -d --build`. Migrations are applied automatically on app start. Take a backup first.

## WhatsApp
Two ways to message from a lead:
1. **Open in WhatsApp Web** — opens `wa.me` with the message ready; the rep presses send in their own WhatsApp. The CRM logs
   "opened" (it can't confirm delivery). No setup, no policy risk.
2. **Send from my WhatsApp** — the rep scans a QR code on the WhatsApp page (Settings → Linked devices on their phone).
   A separate **worker** process holds that linked-device session, sends queued messages one at a time with an 8–20s
   gap, and records replies **only from numbers that match a lead**. If the paired number differs from the number
   assigned to the rep, linking is refused.

Things to know:
- `web.whatsapp.com` cannot be embedded in a page (WhatsApp forbids framing), which is why this is built as a linked device
  instead of an iframe.
- The worker uses an **unofficial** library (Baileys). It isn't a WhatsApp-sanctioned business API; WhatsApp can restrict
  numbers that message unwanted contacts or in bulk. Use it for leads who enquired; there is deliberately no broadcast
  feature. For cold outreach at scale, move to the official WhatsApp Business Cloud API (the app talks to the worker only
  through the `WaSession`/`WaOutbox` tables, so the worker can be swapped without touching the UI).
- Run **exactly one** worker. If it's down, the WhatsApp page says so and reps fall back to option 1.
- A lead who replies `STOP` is marked do-not-contact; calls, WhatsApp and email from the CRM are then blocked for that lead.

## Security notes
- Passwords: bcrypt, 10+ chars with letters and digits. Admin resets set a temporary password and sign the person out everywhere.
- Sessions are signed, httpOnly, SameSite=Lax cookies (Secure in production), revalidated against the database on every request.
- Strict CSP, `X-Frame-Options: DENY`, `nosniff`, referrer and permissions policies (`next.config.mjs`).
- Every server action re-checks the signed-in user's role and ownership of the lead.
- Sensitive actions are written to the audit log (Admin → Audit log): logins failed, password changes, imports/undo,
  reassignments, bulk actions, exports, archives, settings, templates, user changes.
- Login throttling is in-memory (one app instance). Use a shared store if you ever run several.
- Leads are archived, never hard-deleted from the UI; an import can be undone.
- Phone numbers and lead data are personal data. Decide your retention policy and whether you need consent / do-not-call
  checks for your region (e.g. DPDP Act in India, GDPR in the EU) before bulk outreach.

## Monitoring
`GET /api/health` returns 200 when the app can reach the database — point your uptime monitor at it. Server errors are
logged as JSON lines (`src/instrumentation.ts`); ship container logs to your log tool, or add Sentry there.
