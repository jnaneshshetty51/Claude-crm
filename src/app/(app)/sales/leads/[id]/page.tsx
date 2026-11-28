import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requireUser, isManager, userCan } from "@/lib/auth";
import { leadDetail, listUsers } from "@/modules/sales/queries";
import { outcomeMeta, sessionOutcomeLabel, sourceLabel, stageMeta } from "@/modules/sales/constants";
import { dateTime, money, relTime } from "@/lib/format";
import { Avatar, StageBadge } from "@/modules/sales/ui";
import { ActionPanel, DncToggle, LeadMenu, StageStepper, TaskCheck } from "@/modules/sales/LeadPanels";
import { ContactActions } from "@/modules/sales/ContactActions";
import { ProcessCard } from "@/modules/sales/ProcessCard";
import { Icon } from "@/components/Icon";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const l = await db.lead.findUnique({ where: { id }, select: { name: true } });
  return { title: l?.name ?? "Lead" };
}

function describe(a: { type: string; outcome: string | null; body: string | null; durationMin: number | null; meta: unknown }) {
  if (a.type === "CALL") {
    const o = outcomeMeta(a.outcome);
    return { icon: "phone", cls: "call", title: `Call · ${o?.label ?? "Logged"}`, sub: a.durationMin ? `${a.durationMin} min` : "", body: a.body };
  }
  if (a.type === "STAGE_CHANGE") {
    const [move, reason] = (a.body ?? "").split("|");
    const [from, to] = move.split("→");
    return { icon: "swap", cls: "", title: `Moved ${stageMeta(from).label} → ${stageMeta(to).label}`, sub: "", body: reason ? `Reason: ${reason}` : null };
  }
  if (a.type === "NOTE") return { icon: "note", cls: "", title: "Note", sub: "", body: a.body };
  if (a.type === "MEETING") {
    const kind = (a.meta as { kind?: string } | null)?.kind === "ONBOARDING" ? "Onboarding call" : "Meeting";
    if (a.outcome === "SCHEDULED") return { icon: "clock", cls: "call", title: `${kind} scheduled`, sub: "", body: null };
    return { icon: "users", cls: "call", title: `${kind} · ${sessionOutcomeLabel((a.meta as { kind?: string } | null)?.kind ?? "MEETING", a.outcome)}`, sub: "", body: a.body };
  }
  if (a.type === "EMAIL") return { icon: "mail", cls: "call", title: a.outcome === "IN" ? "Email received" : "Email sent", sub: (a.meta as { subject?: string } | null)?.subject ?? "", body: a.body };
  if (a.type === "WHATSAPP") return { icon: "chat", cls: "call", title: a.outcome === "IN" ? "WhatsApp received" : "WhatsApp sent", sub: (a.meta as { via?: string } | null)?.via === "click" ? "opened in WhatsApp Web" : "", body: a.body };
  return { icon: "spark", cls: "", title: a.body ?? "Lead created", sub: "", body: null };
}

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const [lead, users] = await Promise.all([leadDetail(user, id), listUsers()]);
  if (!lead) notFound();
  const now = new Date();
  const closed = lead.stage === "WON" || lead.stage === "LOST";
  const canWork = userCan(user, "workLeads"), canEdit = userCan(user, "editLeads"), canAssign = userCan(user, "assignLeads");
  const panel = { id: lead.id, name: lead.name, value: lead.value, stage: lead.stage, meetingAt: lead.meetingAt?.toISOString() ?? null, onboardingAt: lead.onboardingAt?.toISOString() ?? null };
  const open = lead.tasks.filter((t) => !t.doneAt);
  const done = lead.tasks.filter((t) => t.doneAt).slice(0, 3);

  return (
    <div className="page">
      <Link href="/sales/leads" className="link" style={{ display: "inline-flex", alignItems: "center", gap: 2, marginBottom: 14 }}><Icon name="chevL" size={15} /> Leads</Link>
      {lead.archivedAt && <div className="form-error" style={{ marginBottom: 14 }}>This lead is archived and hidden from lists. Restore it to work on it again.</div>}
      <header className="page-head" style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
          <Avatar name={lead.name} large />
          <div>
            <h1>{lead.name}</h1>
            <p>{[lead.company, lead.city, sourceLabel(lead.source)].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        <div className="head-actions">
          {!lead.archivedAt && canWork && <ContactActions compact lead={{ id: lead.id, name: lead.name, company: lead.company, city: lead.city, phone: lead.phone, email: lead.email, doNotContact: lead.doNotContact }} />}
          {canEdit && <LeadMenu lead={lead} users={users} canManage={isManager(user)} canAssign={canAssign} />}
        </div>
      </header>

      <div className="card card-pad" style={{ marginBottom: 16 }}>
        {canWork ? <StageStepper lead={panel} /> : <div style={{ display: "flex", gap: 10, alignItems: "center" }}><span className="muted">Stage</span><StageBadge stage={lead.stage} />{!canEdit && <span className="faint" style={{ fontSize: 12 }}>View only</span>}</div>}
        {lead.stage === "LOST" && lead.lostReason && <p className="muted" style={{ marginTop: 12 }}>Lost: {lead.lostReason}</p>}
      </div>

      <div className="detail">
        <aside style={{ display: "grid", gap: 16 }}>
          <section className="card card-pad" aria-label="Details">
            <div className="card-title">Details</div>
            <div className="kv">
              <div><span>Stage</span><StageBadge stage={lead.stage} /></div>
              <div><span>Deal value</span><b className="num">{lead.value ? money(lead.value) : "—"}</b></div>
              <div><span>Phone</span>{lead.phone ? <a className="link" href={`tel:${lead.phone}`}>{lead.phone}</a> : "—"}</div>
              <div><span>Email</span>{lead.email ? <a className="link" href={`mailto:${lead.email}`}>{lead.email}</a> : "—"}</div>
              <div><span>Owner</span><span style={{ display: "inline-flex", gap: 8, alignItems: "center", color: "var(--text)", fontSize: 14 }}><Avatar name={lead.owner?.name} />{lead.owner?.name ?? "Unassigned"}</span></div>
              <div><span>Priority</span>{lead.priority[0] + lead.priority.slice(1).toLowerCase()}</div>
              <div><span>Last contact</span>{lead.lastContactAt ? relTime(lead.lastContactAt, now) : "Never"}</div>
              <div><span>Call attempts</span>{lead.callAttempts}</div>
              <div><span>Contact preference</span>{lead.doNotContact ? <b className="overdue">Do not contact</b> : "OK to contact"} {!lead.archivedAt && canWork && <DncToggle id={lead.id} value={lead.doNotContact} />}</div>
              {lead.batch && <div><span>Import batch</span><Link className="link" href={`/sales/leads?batch=${lead.batch.id}`}>{lead.batch.name}</Link></div>}
              <div><span>Added</span>{dateTime(lead.createdAt)}</div>
              {lead.notes && <div><span>Notes</span><p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{lead.notes}</p></div>}
            </div>
          </section>

          {lead.extra && Object.keys(lead.extra as object).length > 0 && (
            <section className="card card-pad" aria-label="Imported details">
              <div className="card-title">From the import</div>
              <div className="kv">{Object.entries(lead.extra as Record<string, string>).map(([k, v]) => <div key={k}><span>{k}</span>{String(v)}</div>)}</div>
            </section>
          )}

          <section className="card card-pad" aria-label="Follow-ups">
            <div className="card-title">Follow-ups</div>
            {open.length === 0 && done.length === 0 && <p className="muted">None scheduled.</p>}
            {[...open, ...done].map((t) => (
              <div key={t.id} className="task-row">
                <TaskCheck id={t.id} done={!!t.doneAt} label={t.title} />
                <div className="grow">
                  <div className={t.doneAt ? "done-text" : ""}>{t.title}</div>
                  <div className={`num ${!t.doneAt && t.dueAt < now ? "overdue" : "muted"}`} style={{ fontSize: 12 }}>{!t.doneAt && t.dueAt < now ? "Overdue · " : ""}{dateTime(t.dueAt)}</div>
                </div>
              </div>
            ))}
          </section>
        </aside>

        <div style={{ display: "grid", gap: 16, minWidth: 0 }}>
          {!lead.archivedAt && (
            <ProcessCard canVoid={isManager(user)} canPay={userCan(user, "recordPayments")} canVerify={userCan(user, "verifyPayments")}
              lead={{ id: lead.id, name: lead.name, value: lead.value, stage: lead.stage, stageChangedAt: lead.stageChangedAt.toISOString(), meetingAt: panel.meetingAt, onboardingAt: panel.onboardingAt, lostReason: lead.lostReason,
                meetingWith: lead.tasks.find((t) => t.kind === "MEETING" && !t.doneAt)?.assignee?.name ?? null, onboardingWith: lead.tasks.find((t) => t.kind === "ONBOARDING" && !t.doneAt)?.assignee?.name ?? null }}
              payments={lead.payments.map((p) => ({ id: p.id, amount: p.amount, mode: p.mode, reference: p.reference, paidAt: p.paidAt.toISOString(), by: p.recordedBy?.name ?? null, voidedAt: p.voidedAt?.toISOString() ?? null, voidReason: p.voidReason, verifiedAt: p.verifiedAt?.toISOString() ?? null, verifiedBy: p.verifiedBy?.name ?? null }))} />
          )}
          {!lead.archivedAt && canWork && <ActionPanel lead={panel} closed={closed} />}
          <section className="card card-pad" aria-label="Activity">
            <div className="card-title">Activity</div>
            <div className="timeline">
              {lead.activities.map((a) => {
                const d = describe(a);
                return (
                  <div key={a.id} className="tl-item">
                    <span className={`tl-icon ${d.cls}`}><Icon name={d.icon} size={15} /></span>
                    <div className="tl-body">
                      <div className="h">{d.title}{d.sub && <span className="muted"> · {d.sub}</span>}</div>
                      <div className="m">{a.user?.name ?? "System"} · {relTime(a.createdAt, now)}</div>
                      {d.body && <p>{d.body}</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
