import Link from "next/link";
import type { Metadata } from "next";
import { requireCap, isManager, userCan } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHead } from "@/modules/sales/ui";
import { taskScope } from "@/modules/sales/queries";
import { addDays, startOfDay } from "@/lib/tz";
import { dateTime, timeOnly, shortDate } from "@/lib/format";
import { Icon } from "@/components/Icon";

export const metadata: Metadata = { title: "Meetings" };
export const dynamic = "force-dynamic";

/** Everything booked with leads — meetings and onboarding calls — in the order they happen. */
export default async function MeetingsPage() {
  const user = await requireCap("workLeads");
  const tasks = await db.task.findMany({
    where: { kind: { in: ["MEETING", "ONBOARDING"] }, doneAt: null, ...taskScope(user) },
    orderBy: { dueAt: "asc" }, take: 300,
    include: { assignee: { select: { name: true } }, lead: { select: { id: true, name: true, company: true, phone: true, owner: { select: { name: true } } } } },
  });
  const now = new Date(), sod = startOfDay(), tomorrow = addDays(sod, 1), dayAfter = addDays(sod, 2), week = addDays(sod, 8);
  const groups = [
    { title: "Happened — log the result", tone: "overdue", items: tasks.filter((t) => t.dueAt < now) },
    { title: "Today", items: tasks.filter((t) => t.dueAt >= now && t.dueAt < tomorrow) },
    { title: "Tomorrow", items: tasks.filter((t) => t.dueAt >= tomorrow && t.dueAt < dayAfter) },
    { title: "Next 7 days", items: tasks.filter((t) => t.dueAt >= dayAfter && t.dueAt < week) },
    { title: "Later", items: tasks.filter((t) => t.dueAt >= week) },
  ];
  return (
    <div className="page" style={{ maxWidth: 860 }}>
      <PageHead title="Meetings" sub={tasks.length ? `${tasks.length} booked` : "Nothing booked yet"} />
      {tasks.length === 0 && <div className="card empty"><b>No meetings or onboarding calls booked</b>Book one from a lead after a good qualifying call.</div>}
      <div style={{ display: "grid", gap: 16 }}>
        {groups.filter((g) => g.items.length).map((g) => (
          <section key={g.title} className="card card-pad" aria-label={g.title}>
            <div className="card-title"><span className={g.tone}>{g.title}</span><span className="faint">{g.items.length}</span></div>
            {g.items.map((t) => (
              <Link key={t.id} href={`/sales/leads/${t.lead.id}`} className="list-row">
                <span className="tl-icon call"><Icon name={t.kind === "MEETING" ? "users" : "check"} size={15} /></span>
                <span className="grow"><b style={{ fontWeight: 500 }}>{t.lead.name}</b> <span className="muted">· {t.kind === "MEETING" ? "Meeting" : "Onboarding call"}</span>
                  <div className="muted ellip" style={{ fontSize: 12 }}>{[t.lead.company, t.assignee ? `with ${t.assignee.name}` : null, t.assignee?.name !== t.lead.owner?.name && t.lead.owner ? `lead: ${t.lead.owner.name}` : null].filter(Boolean).join(" · ")}</div></span>
                <span className="num muted" style={{ textAlign: "right", fontSize: 13 }}>{g.title === "Today" ? timeOnly(t.dueAt) : g.tone ? dateTime(t.dueAt) : `${shortDate(t.dueAt)} · ${timeOnly(t.dueAt)}`}</span>
              </Link>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
