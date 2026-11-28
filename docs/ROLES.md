# Roles and dashboards

Six roles, each with its own dashboard, menu and permissions. Permissions are defined once in
`src/lib/permissions.ts` and enforced **on the server** for every page, route and action — hiding a menu item is
never the only protection. Admins assign roles on **Team**.

| | Admin | Sales Manager | Lead Manager | Sales Rep | Onboarding | Finance |
| --- | :-: | :-: | :-: | :-: | :-: | :-: |
| Sees every lead | ✓ | ✓ | ✓ | own + assigned sessions | own + assigned sessions | only leads with a payment (read-only) |
| Works leads (calls, stages, notes, messages) | ✓ | ✓ | – | ✓ | ✓ | – |
| Call queue | – | ✓ | – | ✓ | – | – |
| Import / export leads, assign / distribute | ✓ | ✓ | ✓ | – | – | – |
| Archive, bulk stage change, templates, void payments | ✓ | ✓ | – | – | – | – |
| Record a payment | ✓ | ✓ | – | ✓ | ✓ | – |
| See payments, **verify** payments | ✓ | ✓ | – | – | – | ✓ |
| Reports, team page, set targets | ✓ | ✓ | – | – | – | – |
| Settings, audit log, people & roles | ✓ | – | – | – | – | – |

## Dashboards (what each role sees on landing)
- **Admin — overview:** active people, revenue and pipeline at a glance, failed sign-ins (24h), system status (database, WhatsApp service, email), people by role, data-health alerts (unowned leads, missing phones, stuck leads, unverified payments, unlogged sessions), recent audit events.
- **Sales Manager — team overview:** revenue / meetings / calls vs the team's targets with "on pace" tracking, a needs-attention list (unassigned pool, stuck leads, unlogged meetings, unverified payments, overdue follow-ups), a **team scoreboard** per person with **View** buttons, pipeline by stage, stuck leads, top earners, lead sources.
- **Lead Manager — lead pool:** unassigned pool with a one-click **Distribute** (fair split by who has the fewest waiting), who has how many leads waiting and for how long, waiting-age buckets, time-to-first-call, import volume, data health (no phone, duplicates skipped, rejected rows), source quality (without revenue), recent import batches.
- **Sales Rep — my day:** queue size and **Start calling**, calls today vs target, meetings and revenue vs monthly targets with pace, today's schedule, my pipeline, who is waiting to pay, recently verified payments.
- **Onboarding Specialist — my schedule:** sessions today, results not yet logged, onboarded this month, coming up, leads waiting for payment after their onboarding, meeting→onboarding conversion.
- **Finance — collections:** payments to verify (with one-click **Verify** / **Verify all**), how long they've waited, collected vs verified this month, collections by mode, who is still to pay, recently verified, voided payments.

**View as:** admins and managers can open anyone's dashboard (read-only) from the picker at the top of Overview. Managers can't view the admin's.

## How the roles work together
1. **Lead Manager** imports leads and distributes them → reps are notified.
2. **Reps** call and qualify, then book a meeting. They can assign **who takes the meeting / onboarding call** (e.g. an Onboarding Specialist); that person gets it on their schedule and can open that lead. The rep stays the owner and keeps the credit.
3. When money arrives a rep / onboarding specialist **records the payment**; the lead becomes Paid and managers are notified.
4. **Finance verifies** the payment; the rep is notified. Revenue counts as soon as it is recorded; "verified" is tracked separately.
5. **Managers** set monthly targets per person (calls per day, meetings, revenue) and watch progress.

Don't need a role? Just don't create anyone in it. If the same people do meetings and calling, use **Sales Rep** for everyone and skip Onboarding.

## Demo logins (after `npm run db:seed`, password `password123`)
`admin@`, `manager@`, `leadmgr@`, `sam@` (rep), `jordan@` (rep), `onboarding@`, `finance@` — all `@crm.test`.
