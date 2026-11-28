# Users, roles and access

**The admin decides who gets which access.** Nothing about access is fixed in code: a *role* is a name, a
description, a set of **permissions** (checkboxes) and a **dashboard layout**. Every person has exactly one role.
Admins manage all of it from **Users & access** (sidebar, admin only).

## The admin's workspace — Users & access
**People**
- Add a person (name, email, work number, role, temporary password — they must choose their own at first sign-in).
- Edit name, email, number, role. Reset password. **Sign out everywhere** (ends all their sessions). Deactivate / reactivate (takes effect immediately; their leads stay where they are).
- Filter by role and status; see who is *Invited* (never signed in), on a *Temp password*, *Active* or *Inactive*, and when they last signed in.

**Roles & permissions**
- Six built-in roles ship by default (Admin, Sales Manager, Lead Manager, Sales Rep, Onboarding Specialist, Finance). Edit what any of them allow (except Admin), or **create your own** — start from an existing role and adjust.
- 17 permissions in five groups (Leads, Calling, Money, Team, Administration), each explained in plain English; the risky ones are marked *sensitive*.
- Live hints stop confusing combinations (e.g. "Open the Leads list" with neither "See every lead" nor "Work leads" would show nothing).
- Duplicate a role, reset a built-in role to its defaults, delete a custom role (only when nobody holds it).
- Changes apply to everyone with that role **immediately** — no one needs to sign in again.

**Access review**
- *Who can do the sensitive things*: see every lead, export leads, see / verify payments, see reports, manage the team, administer.
- Access health: single point of failure (only one administrator), people who never signed in, dormant accounts (30+ days), temporary passwords.
- A full role × permission matrix.

**Admin dashboard** adds access health and *recent access changes*; every change is also in the audit log.

## Safeguards
- Only people with the **Administer the system** permission can change users, roles or settings — enforced on the server.
- The **Admin role is locked** (always full control), so the organization can't lock itself out.
- You can't change your own role or deactivate yourself, and the **last administrator** can't be demoted, deactivated or stripped of the permission.
- A role can't be deleted while people hold it; built-in roles can't be deleted.
- Dashboard layouts are validated against permissions (the Admin layout needs the admin permission, etc.).
- Every access change — role created / updated / reset / deleted, person's role changed, deactivated, signed out — is audited with what was added or removed.

## Permissions
| Group | Permission | What it allows |
| --- | --- | --- |
| Leads | Open the Leads list | The Leads page (needs *See every lead* or *Work leads* to show anything) |
| | See every lead | Not just their own — includes unassigned and other people's leads *(sensitive)* |
| | Add and edit leads | Create leads and correct their details |
| | Work leads | Log calls and meetings, move stages, notes, follow-ups, WhatsApp and email |
| | Can be given leads | Appears in "assign to" lists; can be given a meeting or onboarding call |
| | Receives new leads | Included when the Lead Manager distributes the pool |
| | Assign leads | Change owners, bulk assign, distribute |
| | Import leads / Export leads | CSV / Excel in; Excel / CSV out *(export is sensitive)* |
| Calling | Use the call queue | The prioritised who-to-call-next list |
| Money | Record payments | Mark a lead Paid by recording the money received |
| | See all payments / Verify payments | The Payments page; confirm money is in the account *(sensitive)* |
| Team | Manage the team | Archive/restore leads, bulk stage changes, void payments, edit templates, set targets, view other people's dashboards |
| | See reports / See the team page | Funnel, performance, revenue *(sensitive)*; people, numbers, targets |
| Administration | Administer the system | Users, roles, settings, audit log *(sensitive)* |

## What people see
- **Menu**: only the pages their permissions allow. Pages they can't open bounce back to their dashboard.
- **Leads they can see**: *See every lead* → all. Otherwise *Work leads* → their own, plus leads where they were given the meeting or onboarding call. Payment permissions only → just leads that have a payment (read-only).
- **Dashboard**: the layout their role is set to — Admin overview, Team overview, Lead pool, My day, My schedule or Collections (see below). Admins and managers can open anyone's dashboard with **View as** (read-only). Managers can't view administrators.

| Layout | Shows |
| --- | --- |
| Admin overview | System health, people & access health, data-quality alerts, recent access changes and activity |
| Team overview | Targets with pace, needs-attention list, scoreboard, pipeline, stuck leads, top earners, sources |
| Lead pool | Unassigned pool + one-click fair distribution, who has what waiting, aging, source quality, imports |
| My day | Queue, today's schedule, targets and pace, pipeline, who owes payment |
| My schedule | Meetings and onboarding calls today, results to log, onboarded this month, waiting for payment |
| Collections | Payments to verify (one-click), aging, collected vs verified, who is still to pay |

## Default roles (what a fresh install ships with)
Admin — everything except frontline calling. Sales Manager — team results, payments, reports, reassigning. Lead Manager — import, assign, export; never works leads or sees money. Sales Rep — call queue, work leads, record payments, receives new leads. Onboarding Specialist — works leads and takes meetings/onboarding calls, records payments. Finance — see and verify payments only.

## Getting started
The first administrator is created with `npm run admin:create` (see README). From then on, add people and shape roles in **Users & access**. Demo logins after `npm run db:seed` (password `password123`): `admin@`, `manager@`, `leadmgr@`, `sam@`, `jordan@`, `onboarding@`, `finance@` — all `@crm.test`.
