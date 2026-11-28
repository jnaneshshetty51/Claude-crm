# Security overview

What protects this application, how it was verified, and what is deliberately *not* covered. Read with docs/DEPLOY.md and docs/OPERATIONS.md.

## Controls in place
**Authentication & sessions**
- Passwords: bcrypt (cost 11); 10+ chars with letters and digits; rejects common passwords and ones built from the person's name/email. Temporary passwords force a change at first sign-in.
- Sessions are **server-side and revocable** (a `Session` row per browser, referenced by a signed cookie). Logout, password change, "sign out everywhere" and deactivation end them immediately — a copied cookie stops working. Idle timeout 12 h, absolute 7 days.
- Cookie: `HttpOnly`, `Secure`, `SameSite=Lax`, `__Host-` prefix (cannot be set from a subdomain or sent over http).
- Sign-in throttling is **database-backed**: 8 failures per account per 15 minutes (cannot be bypassed by changing IP or spoofing `X-Forwarded-For`), plus a per-IP limit when behind the trusted proxy. Password-change guessing is throttled too. Unknown emails take the same time as wrong passwords (no enumeration).

**Authorization**
- One permission catalog (17 capabilities); roles are admin-editable. Every page, download and **all 55 server actions** re-check the signed-in user's capability on the server; every lead lookup is scoped to what the person may see (no guessing IDs). Verified with a 149-case role × endpoint matrix.
- Access administration is admin-only with lock-out protection (Admin role locked, last administrator protected, no self-promotion). Every access change, import, export, payment event, "view as" and failed sign-in is in the append-only **audit log**.

**Web hardening**
- **CSP with a per-request nonce** (`script-src 'self' 'nonce-…' 'strict-dynamic'`, no `unsafe-inline`/`unsafe-eval`); verified that every script tag in every page carries the nonce. `frame-ancestors 'none'`, `object-src 'none'`, `form-action 'self'`, HSTS (2 years), `nosniff`, strict referrer policy, COOP/CORP, locked-down Permissions-Policy, API responses `no-store`.
- CSRF: Server Actions are same-origin only (`Origin` must match the host); verified a cross-site post is rejected and has no effect.
- XSS: React escapes all output; no `dangerouslySetInnerHTML`/`eval`. Verified with payloads in names, notes, tasks, notifications, imported columns and audit entries on every page that renders them.
- SQL injection: all queries via Prisma or parameterised tagged-template SQL; no string-built SQL.

**Data handling**
- Spreadsheet uploads: size and row caps, type sniffing by content, **zip-bomb guard** (rejects files that would expand beyond 120 MB), prototype-pollution-safe column handling. Exports neutralise spreadsheet formula injection (`=`, `+`, `-`, `@`).
- Leads are archived, not deleted; imports are undoable; payments are voided, never deleted; the audit log is append-only from the app.
- Rate caps: WhatsApp (per rep/day), email (per rep/day), bulk operations (5,000), imports (10,000 rows).
- Secrets live only in `.env` (never in git — history checked). The app **refuses to start in production** with a weak `SESSION_SECRET` or no `DATABASE_URL`.

**Infrastructure** (see docs/DEPLOY.md): container runs as a non-root user; only ports 80/443 are published; the database and worker are not reachable from the internet; automatic HTTPS; log rotation.

## Verification performed
Link crawl as all six roles on desktop and phone (~300 page loads, no errors); 149-case authorization matrix; 45-check interaction sweep; adversarial script (cookie flags, CSP, replay after logout, idle timeout, brute force with spoofed IPs, cross-site request, stored XSS on 11 pages, IDOR, zip bomb, privilege escalation); 88 unit tests; 80 end-to-end checks; `npm audit` = 0 vulnerabilities (production dependencies) after pinning patched transitive packages via `overrides`.

## Known limits and residual risks (be aware)
1. **Linked WhatsApp uses an unofficial library.** WhatsApp can restrict numbers; credentials in the `wa-auth` volume give access to that WhatsApp account — protect the server and volume, and back them up securely. Prefer "Open in WhatsApp Web" or the official Business API for anything critical.
2. **Not independently penetration-tested.** This audit was code review plus automated and scripted testing. Before storing highly sensitive data at scale, commission an external pen test.
3. **No two-factor authentication yet.** Compensating controls: strong password policy, throttling, short idle timeout, audit trail. Add 2FA (TOTP) next if admins/finance handle sensitive data.
4. **Single-region, single-server.** Database backups are your recovery plan — test the restore. There is no automatic failover.
5. **Email security** depends on your SMTP provider's SPF/DKIM/DMARC setup for your domain.
6. **Data protection compliance** (retention, access requests, consent where applicable) is an organisational decision, not something the software decides for you.
7. `INSECURE_COOKIES=1` weakens cookies. Never set it on an internet-facing deployment.

## Reporting a problem
Treat any suspected incident as: (1) **Users & access → deactivate** the account / "sign out everywhere", (2) rotate `SESSION_SECRET` (signs everyone out), (3) review the **Audit log**, (4) restore from backup if data was altered.
