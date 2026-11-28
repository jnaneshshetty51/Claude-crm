import Link from "next/link";
import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { followUps } from "@/modules/sales/queries";
import { PageHead } from "@/modules/sales/ui";
import { TaskCheck } from "@/modules/sales/LeadPanels";
import { dateTime } from "@/lib/format";
import { Icon } from "@/components/Icon";

export const metadata: Metadata = { title: "Follow-ups" };
export const dynamic = "force-dynamic";

type T = Awaited<ReturnType<typeof followUps>>["open"][number];

export default async function FollowUpsPage() {
  const user = await requireUser();
  const { open, doneRecent } = await followUps(user);
  const sod = new Date(); sod.setHours(0, 0, 0, 0);
  const eod = new Date(sod.getTime() + 86_400_000);
  const week = new Date(sod.getTime() + 8 * 86_400_000);
  const groups: { title: string; tone?: string; items: T[] }[] = [
    { title: "Overdue", tone: "overdue", items: open.filter((t) => t.dueAt < sod) },
    { title: "Today", items: open.filter((t) => t.dueAt >= sod && t.dueAt < eod) },
    { title: "Next 7 days", items: open.filter((t) => t.dueAt >= eod && t.dueAt < week) },
    { title: "Later", items: open.filter((t) => t.dueAt >= week) },
  ];

  const row = (t: T, done = false) => (
    <div key={t.id} className="task-row">
      <TaskCheck id={t.id} done={done} label={`${t.title} with ${t.lead.name}`} />
      <Link href={`/sales/leads/${t.lead.id}`} className="grow">
        <div className={done ? "done-text" : ""} style={{ fontWeight: 500 }}>{t.lead.name} <span className="muted" style={{ fontWeight: 400 }}>· {t.title}</span></div>
        <div className="muted ellip" style={{ fontSize: 12 }}>{[t.lead.company, t.assignee?.name].filter(Boolean).join(" · ")}</div>
      </Link>
      <span className="num muted" style={{ fontSize: 13 }}>{dateTime(t.dueAt)}</span>
      {t.lead.phone && !done && <a className="btn btn-sm btn-icon" href={`tel:${t.lead.phone}`} aria-label={`Call ${t.lead.name}`}><Icon name="phone" size={14} /></a>}
    </div>
  );

  return (
    <div className="page" style={{ maxWidth: 860 }}>
      <PageHead title="Follow-ups" sub={open.length ? `${open.length} open` : "You’re all caught up"} />
      {open.length === 0 && <div className="card empty"><b>Nothing scheduled</b>Schedule follow-ups from a lead after you log a call.</div>}
      <div style={{ display: "grid", gap: 16 }}>
        {groups.filter((g) => g.items.length).map((g) => (
          <section key={g.title} className="card card-pad" aria-label={g.title}>
            <div className={`card-title ${g.tone ?? ""}`}><span className={g.tone}>{g.title}</span><span className="faint">{g.items.length}</span></div>
            {g.items.map((t) => row(t))}
          </section>
        ))}
        {doneRecent.length > 0 && (
          <section className="card card-pad" aria-label="Recently completed">
            <div className="card-title"><span>Completed recently</span></div>
            {doneRecent.map((t) => row(t, true))}
          </section>
        )}
      </div>
    </div>
  );
}
