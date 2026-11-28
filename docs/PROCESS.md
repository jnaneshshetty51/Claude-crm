# The sales process

```
New → Contacted → Qualified → Meeting → Onboarding → Payment → Paid        (Lost is possible at any point)
```

| Stage | Meaning | What the CRM asks for | Happens automatically |
| --- | --- | --- | --- |
| **New** | Collected, not called yet | — | Lead appears in the assigned rep's call queue |
| **Contacted** | Tried or spoken; not assessed yet | — | No-answer leads return to the queue after the retry delay |
| **Qualified** | Genuine interest and a fit, after a call | — | — |
| **Meeting** | Meeting booked or held | Meeting date & time | Meeting appears on **Meetings**; reminder 15 min before |
| **Onboarding** | They want to go ahead; onboarding call booked or held | Onboarding call date & time | Onboarding call on **Meetings**; reminder 15 min before |
| **Payment** | Onboarded, waiting for money | — | A "Check payment status" follow-up is created for 2 days later |
| **Paid** | Money received — a customer | Amount, mode (UPI / bank / card / cash / cheque), reference, date | Payment recorded; managers are notified; open tasks closed |
| **Lost** | Not going ahead | Reason | Open tasks closed |

## How a rep works a lead
1. **Call queue** → call → pick the outcome (1–9). *Meeting booked* asks for the time and moves the lead to Meeting.
2. After the meeting: lead page → **Meeting / onboarding → Log how it went** → *Held — wants to go ahead* (asks for the onboarding call time) / *needs time* / *no-show* / *rescheduled* / *not interested*.
3. After the onboarding call: *Done — awaiting payment* moves the lead to Payment.
4. When money arrives: **Record payment** (or drag the card to **Paid** on the board). The lead becomes Paid.

Leads can skip stages when the reality does (e.g. a warm referral straight to Meeting). They can also move back.

## Money
- **Revenue everywhere in the CRM is money actually received** (recorded payments), never the estimated deal value.
- A lead can have several payments (instalments). "Add another payment" on a Paid lead.
- Managers can **void** a wrongly recorded payment (reason required). It stays in the history; if it was the only payment the lead goes back to Payment.
- **Payments** page (managers): collected, by mode, who is still to pay and for how long, CSV export.

## Reports
- **Conversion funnel** — of the leads collected in the period, how many ever reached each step. A lead counts at every step it reached even if it was lost later, so the percentages are honest.
- Rep performance (calls, connect rate, meetings booked, paid), lead-source quality (qualified / meeting / paid % and revenue per source), batch performance, calls per day, average days from lead to payment.
- **Stuck 7d+** view on Leads: qualified-or-later leads that haven't moved for a week; cards on the board show days-in-stage after 7 days.
