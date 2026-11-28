import Link from "next/link";
import type { Metadata } from "next";
import { requireCap } from "@/lib/auth";
import { rolesWith } from "@/lib/roles";
import { db } from "@/lib/db";
import { PageHead } from "@/modules/sales/ui";
import { ImportWizard } from "@/modules/sales/ImportWizard";
import { UndoBatch } from "@/modules/sales/BatchActions";
import { dateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Import leads" };
export const dynamic = "force-dynamic";

export default async function ImportPage() {
  await requireCap("importLeads");
  const [owners, receivers] = await Promise.all([rolesWith("ownLeads"), rolesWith("receiveLeads")]);
  const [people, batches] = await Promise.all([
    db.user.findMany({ where: { active: true, role: { in: owners } }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true } }),
    db.importBatch.findMany({ orderBy: { createdAt: "desc" }, take: 15, include: { uploadedBy: { select: { name: true } } } }),
  ]);
  const reps = people.map((p) => ({ ...p, receives: receivers.includes(p.role) }));
  return (
    <div className="page" style={{ maxWidth: 980 }}>
      <PageHead title="Import leads" sub="Bring in leads from a CSV or Excel file and hand them out to your team." />
      <ImportWizard reps={reps} />
      {batches.length > 0 && (
        <section className="card" style={{ marginTop: 28, overflow: "hidden" }} aria-label="Recent imports">
          <div className="card-pad" style={{ paddingBottom: 0 }}><div className="card-title">Recent imports</div></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Batch</th><th>When</th><th>Added</th><th className="hide-sm">Skipped</th><th className="hide-sm">Invalid</th><th aria-label="Actions" /></tr></thead>
              <tbody>
                {batches.map((b) => (
                  <tr key={b.id} style={{ opacity: b.undoneAt ? 0.5 : 1 }}>
                    <td><Link className="link primary" href={`/sales/leads?batch=${b.id}`}>{b.name}</Link><div className="secondary">{b.source}{b.filename ? ` · ${b.filename}` : ""}</div></td>
                    <td className="muted">{dateTime(b.createdAt)}<div className="secondary">{b.uploadedBy?.name}</div></td>
                    <td className="num">{b.created}{b.updated ? <span className="faint"> +{b.updated} upd</span> : null}</td>
                    <td className="num hide-sm">{b.skipped}</td><td className="num hide-sm">{b.failed}</td>
                    <td style={{ textAlign: "right" }}>{b.undoneAt ? <span className="faint">Undone</span> : <UndoBatch id={b.id} name={b.name} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
