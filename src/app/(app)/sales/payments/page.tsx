import Link from "next/link";
import type { Metadata } from "next";
import { requireCap, userCan } from "@/lib/auth";
import { PageHead } from "@/modules/sales/ui";
import { paymentsReport } from "@/modules/sales/payments";
import { rangeFor } from "@/modules/sales/reports";
import { paymentModeLabel } from "@/modules/sales/constants";
import { daysInStage } from "@/modules/sales/logic";
import { money, shortDate } from "@/lib/format";
import { VerifyButton } from "@/modules/sales/VerifyButton";

export const metadata: Metadata = { title: "Payments" };
export const dynamic = "force-dynamic";
const RANGES = [["today", "Today"], ["7", "7 days"], ["30", "30 days"], ["90", "90 days"]] as const;

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const user = await requireCap("seePayments");
  const canVerify = userCan(user, "verifyPayments");
  const r = rangeFor((await searchParams).range ?? "30");
  const p = await paymentsReport(r.from, r.to);
  return (
    <div className="page">
      <PageHead title="Payments" sub="Money received, and who’s still to pay.">
        <nav className="segmented" aria-label="Date range">{RANGES.map(([k, l]) => <Link key={k} href={`/sales/payments?range=${k}`} aria-current={r.key === k}>{l}</Link>)}</nav>
        <a className="btn" href={`/sales/payments/export?range=${r.key}`}>Export CSV</a>
      </PageHead>

      <section className="grid-kpi">
        <div className="card kpi"><div className="label">Collected</div><div className="value num">{money(p.total)}</div><span className="delta faint">{p.count} payment{p.count === 1 ? "" : "s"}</span></div>
        <div className="card kpi"><div className="label">Verified</div><div className="value num">{money(p.verified)}</div><span className="delta faint">{p.total ? `${Math.round((p.verified / p.total) * 100)}% of collected` : "—"}</span></div>
        <div className="card kpi"><div className="label">Awaiting verification</div><div className="value num">{p.queue.length}</div><span className="delta faint">{money(p.pendingAmount)} to confirm</span></div>
        <div className="card kpi"><div className="label">Awaiting payment</div><div className="value num">{p.awaiting.length}</div><span className="delta faint">leads onboarded, not yet paid</span></div>
      </section>

      {p.queue.length > 0 && (
        <section className="card" style={{ overflow: "hidden", marginBottom: 16 }} aria-label="Needs verification">
          <div className="card-pad" style={{ paddingBottom: 0, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <div className="card-title" style={{ marginBottom: 0 }}>Needs verification <span className="faint">{p.queue.length} · {money(p.pendingAmount)}</span></div>
            {canVerify && <VerifyButton ids={p.queue.map((x) => x.id)} label={`Verify all ${p.queue.length}`} primary />}
          </div>
          <div className="table-wrap"><table>
            <thead><tr><th>Lead</th><th>Amount</th><th className="hide-sm">Mode</th><th>Reference</th><th>Paid</th><th className="hide-sm">Recorded by</th><th aria-label="Verify" /></tr></thead>
            <tbody>{p.queue.map((x) => (
              <tr key={x.id}>
                <td><Link className="link primary" href={`/sales/leads/${x.lead.id}`}>{x.lead.name}</Link><div className="secondary">{x.lead.owner?.name ?? ""}</div></td>
                <td className="num"><b>{money(x.amount)}</b></td><td className="hide-sm muted">{paymentModeLabel(x.mode)}</td>
                <td className="muted">{x.reference ?? <span className="overdue">none</span>}</td><td className="muted">{shortDate(x.paidAt)}</td>
                <td className="hide-sm muted">{x.recordedBy?.name ?? "—"}</td>
                <td style={{ textAlign: "right" }}>{canVerify && <VerifyButton ids={[x.id]} />}</td>
              </tr>))}</tbody></table></div>
        </section>
      )}

      <div className="grid-2 cols-15">
        <section className="card" style={{ overflow: "hidden" }} aria-label="Payments received">
          <div className="card-pad" style={{ paddingBottom: 0 }}><div className="card-title">Received</div></div>
          <div className="table-wrap"><table>
            <thead><tr><th>Lead</th><th>Amount</th><th className="hide-sm">Mode</th><th className="hide-sm">Reference</th><th>Date</th><th>Status</th></tr></thead>
            <tbody>
              {p.rows.length === 0 && <tr><td colSpan={6}><div className="empty">No payments in this period</div></td></tr>}
              {p.rows.map((x) => (
                <tr key={x.id} style={{ opacity: x.voidedAt ? 0.45 : 1 }}>
                  <td><Link className="link primary" href={`/sales/leads/${x.lead.id}`}>{x.lead.name}</Link><div className="secondary">{x.lead.company ?? ""}</div></td>
                  <td className="num" style={{ textDecoration: x.voidedAt ? "line-through" : "none" }}><b>{money(x.amount)}</b></td>
                  <td className="hide-sm muted">{paymentModeLabel(x.mode)}</td><td className="hide-sm muted">{x.reference ?? "—"}</td>
                  <td className="muted">{shortDate(x.paidAt)}</td><td>{x.voidedAt ? <span className="badge">Voided</span> : x.verifiedAt ? <span className="badge up" title={x.verifiedBy ? `Verified by ${x.verifiedBy.name}` : undefined}>Verified</span> : <span className="badge">Pending</span>}</td>
                </tr>
              ))}
            </tbody></table></div>
        </section>

        <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <section className="card card-pad" aria-label="By mode">
            <div className="card-title">By payment mode</div>
            {p.byMode.length === 0 ? <p className="muted">—</p> : p.byMode.sort((a, b) => (b._sum.amount ?? 0) - (a._sum.amount ?? 0)).map((m) => (
              <div key={m.mode} className="list-row"><span className="grow">{paymentModeLabel(m.mode)}</span><span className="muted">{m._count}</span><b className="num">{money(m._sum.amount ?? 0)}</b></div>
            ))}
          </section>
          <section className="card card-pad" aria-label="Awaiting payment">
            <div className="card-title">Awaiting payment</div>
            {p.awaiting.length === 0 ? <p className="muted">Nobody is waiting to pay.</p> : p.awaiting.map((l) => (
              <Link key={l.id} href={`/sales/leads/${l.id}`} className="list-row">
                <span className="grow"><b style={{ fontWeight: 500 }}>{l.name}</b><div className="muted" style={{ fontSize: 12 }}>{l.owner?.name ?? "Unassigned"}</div></span>
                <span className="num muted" style={{ textAlign: "right" }}>{l.value ? money(l.value) : "—"}<div className={daysInStage(l.stageChangedAt) >= 5 ? "overdue" : "faint"} style={{ fontSize: 12 }}>{daysInStage(l.stageChangedAt)}d waiting</div></span>
              </Link>
            ))}
          </section>
        </div>
      </div>
    </div>
  );
}
