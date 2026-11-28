import Link from "next/link";
import type { Metadata } from "next";
import { requireUser, isManager } from "@/lib/auth";
import { dashboard } from "@/modules/sales/queries";
import { sourceLabel } from "@/modules/sales/constants";
import { compactMoney, money, relTime, timeOnly } from "@/lib/format";
import { hourInTz } from "@/lib/tz";
import { Avatar, Delta, PageHead } from "@/modules/sales/ui";
import { Icon } from "@/components/Icon";
import { NewLeadButton } from "@/modules/sales/NewLeadButton";
import { listUsers } from "@/modules/sales/queries";

export const metadata: Metadata = { title: "Sales overview" };
export const dynamic = "force-dynamic";

export default async function SalesHome({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const range = ([7, 30, 90].includes(Number(sp.range)) ? Number(sp.range) : 30) as 7 | 30 | 90;
  const [d, users] = await Promise.all([dashboard(user, range), listUsers()]);
  const hour = hourInTz();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const maxStage = Math.max(1, ...d.funnel.map((f) => f.count));
  const maxSrc = Math.max(1, ...d.bySource.map((s) => s.count));

  return (
    <div className="page">
      <PageHead title={`${greet}, ${user.name.split(" ")[0]}`} sub={isManager(user) ? "Here’s how the whole team is doing." : "Here’s what’s on your plate."}>
        <nav className="segmented" aria-label="Date range">
          {[7, 30, 90].map((r) => (
            <Link key={r} href={`/sales?range=${r}`} aria-current={r === range}>{r}d</Link>
          ))}
        </nav>
        <NewLeadButton users={users} canAssign={isManager(user)} meId={user.id} />
      </PageHead>

      {d.untouched > 0 && (
        <Link href={isManager(user) ? "/sales/leads?view=untouched" : "/sales/call"} className="card card-pad" style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 16, background: "var(--accent-soft)", boxShadow: "none" }}>
          <span className="tl-icon call"><Icon name="phone" size={16} /></span>
          <span className="grow"><b>{d.untouched} lead{d.untouched === 1 ? "" : "s"} waiting for a first call</b><span className="muted"> — {isManager(user) ? "review untouched leads" : "start calling"}</span></span>
          <Icon name="chevR" size={16} />
        </Link>
      )}

      <section className="grid-kpi" aria-label="Key metrics">
        <div className="card kpi"><div className="label">New leads</div><div className="value num">{d.newLeads}</div><Delta now={d.newLeads} prev={d.prevNewLeads} /></div>
        <div className="card kpi"><div className="label">Open pipeline</div><div className="value num">{compactMoney(d.pipelineValue)}</div><span className="delta faint">{d.openCount} active · {d.awaitingCount} awaiting payment</span></div>
        <div className="card kpi"><div className="label">Revenue collected</div><div className="value num">{compactMoney(d.wonValue)}</div><Delta now={d.wonValue} prev={d.prevWonValue} /></div>
        <div className="card kpi"><div className="label">Calls made</div><div className="value num">{d.calls}</div>
          <span className="delta faint">{d.connectRate !== null ? `${d.connectRate}% connected` : "No calls yet"}{d.winRate !== null ? ` · ${d.winRate}% win rate` : ""}</span></div>
      </section>

      <div className="grid-2">
        <section className="card card-pad" aria-labelledby="funnel">
          <div className="card-title"><span id="funnel">Pipeline by stage</span><Link href="/sales/pipeline">Open board</Link></div>
          {d.funnel.map((f) => (
            <Link key={f.key} href={`/sales/leads?stage=${f.key}`} className="bar-row">
              <span>{f.label}</span>
              <span className="bar-track" role="img" aria-label={`${f.count} leads`}><span className="bar-fill" style={{ width: `${(f.count / maxStage) * 100}%`, "--c": f.color } as React.CSSProperties} /></span>
              <span className="num muted" style={{ textAlign: "right" }}>{f.count} · {compactMoney(f.value)}</span>
            </Link>
          ))}
        </section>

        <section className="card card-pad" aria-labelledby="today">
          <div className="card-title"><span id="today">Today</span><Link href="/sales/follow-ups">Follow-ups</Link></div>
          {d.overdue > 0 && (
            <Link href="/sales/follow-ups" className="form-error" style={{ display: "block", marginBottom: 12 }}>
              {d.overdue} overdue follow-up{d.overdue > 1 ? "s" : ""} need attention
            </Link>
          )}
          {d.dueToday.length === 0 ? (
            <p className="muted" style={{ padding: "16px 0" }}>Nothing due today. Nice.</p>
          ) : d.dueToday.map((t) => (
            <Link key={t.id} href={`/sales/leads/${t.lead.id}`} className="list-row">
              <span className="tl-icon call"><Icon name="clock" size={15} /></span>
              <span className="grow"><b className="ellip" style={{ display: "block", fontWeight: 500 }}>{t.lead.name}</b><span className="muted ellip" style={{ display: "block", fontSize: 12 }}>{t.kind === "MEETING" ? "Meeting · " : t.kind === "ONBOARDING" ? "Onboarding · " : ""}{t.title}</span></span>
              <span className="muted num">{timeOnly(t.dueAt)}</span>
            </Link>
          ))}
        </section>
      </div>

      <div className={isManager(user) ? "grid-3" : "grid-2"} style={{ marginBottom: 0 }}>
        <section className="card card-pad" aria-labelledby="src">
          <div className="card-title"><span id="src">Lead sources</span><span className="faint">last {range}d</span></div>
          {d.bySource.length === 0 ? <p className="muted">No new leads in this period.</p> : d.bySource.slice(0, 6).map((s) => (
            <div key={s.source} className="bar-row" style={{ gridTemplateColumns: "96px 1fr 28px" }}>
              <span className="ellip">{sourceLabel(s.source)}</span>
              <span className="bar-track"><span className="bar-fill" style={{ width: `${(s.count / maxSrc) * 100}%` }} /></span>
              <span className="num muted" style={{ textAlign: "right" }}>{s.count}</span>
            </div>
          ))}
        </section>

        <section className="card card-pad" aria-labelledby="act">
          <div className="card-title"><span id="act">Recent activity</span></div>
          {d.recent.length === 0 ? <p className="muted">No activity yet.</p> : d.recent.map((a) => (
            <Link key={a.id} href={`/sales/leads/${a.lead.id}`} className="list-row">
              <Avatar name={a.user?.name} />
              <span className="grow ellip"><b style={{ fontWeight: 500 }}>{a.lead.name}</b>{" "}
                <span className="muted">{{ CALL: "call logged", NOTE: "note added", EMAIL: "email sent", WHATSAPP: "WhatsApp" }[a.type] ?? "stage updated"}</span></span>
              <span className="faint" style={{ fontSize: 12 }}>{relTime(a.createdAt, d.now)}</span>
            </Link>
          ))}
        </section>

        {isManager(user) && (
          <section className="card card-pad" aria-labelledby="lb">
            <div className="card-title"><span id="lb">Top earners</span><span className="faint">last {range}d</span></div>
            {d.leaderboard.length === 0 ? <p className="muted">No payments yet in this period.</p> : d.leaderboard.map((l, i) => (
              <div key={l.name} className="list-row">
                <span className="faint num" style={{ width: 16 }}>{i + 1}</span>
                <Avatar name={l.name} />
                <span className="grow ellip">{l.name}<span className="muted"> · {l.count} paid</span></span>
                <b className="num">{money(l.value)}</b>
              </div>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
