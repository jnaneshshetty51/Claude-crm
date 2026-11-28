import Link from "next/link";
import type { Metadata } from "next";
import { requireManager } from "@/lib/auth";
import { PageHead, Avatar } from "@/modules/sales/ui";
import { batchReport, dailyCalls, funnelReport, rangeFor, repReport, sourceReport } from "@/modules/sales/reports";
import { sourceLabel } from "@/modules/sales/constants";
import { compactMoney, money, shortDate } from "@/lib/format";

export const metadata: Metadata = { title: "Reports" };
export const dynamic = "force-dynamic";

const RANGES = [["today", "Today"], ["7", "7 days"], ["30", "30 days"], ["90", "90 days"]] as const;

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  await requireManager();
  const { range } = await searchParams;
  const r = rangeFor(range ?? "30");
  const [reps, sources, batches, daily, funnel] = await Promise.all([repReport(r.from, r.to), sourceReport(r.from, r.to), batchReport(), dailyCalls(r.from, r.to), funnelReport(r.from, r.to)]);
  const maxDay = Math.max(1, ...daily.map((d) => d.calls));
  const totals = reps.reduce((a, x) => ({ calls: a.calls + x.calls, connected: a.connected + x.connected, talk: a.talk + x.talkMin, paid: a.paid + x.won, value: a.value + x.wonValue, meetings: a.meetings + x.meetings }), { calls: 0, connected: 0, talk: 0, paid: 0, value: 0, meetings: 0 });

  return (
    <div className="page">
      <PageHead title="Reports" sub="How the team and your lead sources are performing.">
        <nav className="segmented" aria-label="Date range">{RANGES.map(([k, l]) => <Link key={k} href={`/sales/reports?range=${k}`} aria-current={r.key === k}>{l}</Link>)}</nav>
        <a className="btn" href={`/sales/reports/export?range=${r.key}`}>Export CSV</a>
      </PageHead>

      <section className="grid-kpi" aria-label="Totals">
        <div className="card kpi"><div className="label">Calls</div><div className="value num">{totals.calls}</div><span className="delta faint">{totals.calls ? `${Math.round((totals.connected / totals.calls) * 100)}% connected` : "—"}</span></div>
        <div className="card kpi"><div className="label">Meetings booked</div><div className="value num">{totals.meetings}</div><span className="delta faint">{totals.calls ? `${(totals.meetings / Math.max(1, totals.connected) * 100).toFixed(0)}% of conversations` : "—"}</span></div>
        <div className="card kpi"><div className="label">Customers paid</div><div className="value num">{totals.paid}</div><span className="delta faint">{funnel.avgDaysToPay !== null ? `~${Math.round(funnel.avgDaysToPay)} days from lead to payment` : "no payments yet"}</span></div>
        <div className="card kpi"><div className="label">Revenue collected</div><div className="value num">{compactMoney(totals.value)}</div><span className="delta faint">{money(totals.value)}</span></div>
      </section>

      <section className="card card-pad" style={{ marginBottom: 16 }} aria-label="Conversion funnel">
        <div className="card-title"><span>Conversion funnel</span><span className="faint">{funnel.total} leads collected in this period · how far they got</span></div>
        {funnel.total === 0 ? <p className="muted">No leads were collected in this period.</p> : funnel.steps.map((s, i) => (
          <div key={s.key} className="funnel-row">
            <span>{s.label}</span>
            <span className="bar-track" role="img" aria-label={`${s.count} leads, ${s.ofTotal}% of collected`}><span className="bar-fill" style={{ width: `${Math.max(1, s.ofTotal)}%`, "--c": s.color } as React.CSSProperties} /></span>
            <span className="num"><b>{s.count}</b> <span className="faint">{s.ofTotal}%</span></span>
            <span className="num faint" title="Of those who reached the previous step">{i > 0 ? `${s.fromPrev}% of previous` : ""}</span>
          </div>
        ))}
        {funnel.total > 0 && <p className="faint" style={{ fontSize: 12, marginTop: 10 }}>{funnel.lost} of these leads were lost along the way. A lead counts at every step it reached, even if it was lost later.</p>}
      </section>

      <section className="card card-pad" style={{ marginBottom: 16 }} aria-label="Calls per day">
        <div className="card-title"><span>Calls per day</span><span className="faint">connected in blue</span></div>
        {daily.length === 0 ? <p className="muted">No calls in this period.</p> : (
          <div className="daychart" role="img" aria-label={`Daily call volume, peak ${maxDay}`}>
            {daily.map((d) => (
              <div key={d.day} className="daycol" title={`${d.day}: ${d.calls} calls, ${d.connected} connected`}>
                <div className="daybar" style={{ height: `${Math.max(3, (d.calls / maxDay) * 100)}%` }}><i style={{ height: `${d.calls ? (d.connected / d.calls) * 100 : 0}%` }} /></div>
                <span>{shortDate(d.day + "T12:00:00Z")}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card" style={{ marginBottom: 16, overflow: "hidden" }} aria-label="Rep performance">
        <div className="card-pad" style={{ paddingBottom: 0 }}><div className="card-title">Rep performance</div></div>
        <div className="table-wrap"><table>
          <thead><tr><th>Rep</th><th>Leads received</th><th>Calls</th><th>Connected</th><th>Meetings booked</th><th className="hide-sm">Talk time</th><th className="hide-sm">Leads worked</th><th className="hide-sm">WhatsApp</th><th className="hide-sm">Emails</th><th>Paid</th></tr></thead>
          <tbody>
            {reps.length === 0 && <tr><td colSpan={10}><div className="empty">No activity in this period</div></td></tr>}
            {reps.map((x) => (
              <tr key={x.id}>
                <td><span style={{ display: "inline-flex", gap: 10, alignItems: "center" }}><Avatar name={x.name} /><span className="primary">{x.name}</span></span></td>
                <td className="num">{x.received}</td><td className="num"><b>{x.calls}</b></td>
                <td className="num">{x.connected}{x.connectRate !== null && <span className="faint"> · {x.connectRate}%</span>}</td>
                <td className="num">{x.meetings}</td>
                <td className="num hide-sm">{Math.floor(x.talkMin / 60)}h {x.talkMin % 60}m</td>
                <td className="num hide-sm">{x.leadsWorked}</td><td className="num hide-sm">{x.whatsapp}</td><td className="num hide-sm">{x.emails}</td>
                <td className="num">{x.won}{x.wonValue ? <span className="faint"> · {money(x.wonValue)}</span> : null}</td>
              </tr>
            ))}
          </tbody></table></div>
      </section>

      <div className="grid-2" style={{ gridTemplateColumns: "1.4fr 1fr" }}>
        <section className="card" style={{ overflow: "hidden" }} aria-label="Lead sources">
          <div className="card-pad" style={{ paddingBottom: 0 }}><div className="card-title"><span>Lead sources</span><span className="faint">leads collected in period</span></div></div>
          <div className="table-wrap"><table>
            <thead><tr><th>Source</th><th>Leads</th><th>Qualified</th><th>Meeting</th><th>Paid</th><th>Revenue</th></tr></thead>
            <tbody>
              {sources.length === 0 && <tr><td colSpan={6}><div className="empty">No new leads in this period</div></td></tr>}
              {sources.map((s) => (
                <tr key={s.source}><td className="primary">{sourceLabel(s.source)}</td><td className="num">{s.total}</td><td className="num">{s.qualifiedPct}%</td><td className="num">{s.meetingPct}%</td>
                  <td className="num">{s.paid}<span className="faint"> · {s.paidPct}%</span></td><td className="num">{s.revenue ? money(s.revenue) : <span className="faint">—</span>}</td></tr>
              ))}
            </tbody></table></div>
        </section>

        <section className="card" style={{ overflow: "hidden" }} aria-label="Import batches">
          <div className="card-pad" style={{ paddingBottom: 0 }}><div className="card-title"><span>Recent import batches</span></div></div>
          <div className="table-wrap"><table>
            <thead><tr><th>Batch</th><th>Leads</th><th>Worked</th><th>Paid</th></tr></thead>
            <tbody>
              {batches.length === 0 && <tr><td colSpan={4}><div className="empty">No imports yet</div></td></tr>}
              {batches.map((b) => (
                <tr key={b.id}><td><Link className="link primary" href={`/sales/leads?batch=${b.id}`}>{b.name}</Link><div className="secondary">{shortDate(b.createdAt)}</div></td>
                  <td className="num">{b.total}</td><td className="num">{b.contactedPct}%</td><td className="num">{b.won}<span className="faint"> · {b.winPct}%</span></td></tr>
              ))}
            </tbody></table></div>
        </section>
      </div>
    </div>
  );
}
