import Link from "next/link";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHead } from "@/modules/sales/ui";
import { dateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Audit log" };
export const dynamic = "force-dynamic";
const SIZE = 50;

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ page?: string; q?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const page = Math.max(1, parseInt(sp.page ?? "1") || 1);
  const where = sp.q ? { OR: [{ action: { contains: sp.q, mode: "insensitive" as const } }, { userName: { contains: sp.q, mode: "insensitive" as const } }] } : {};
  const [rows, total] = await Promise.all([
    db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * SIZE, take: SIZE }),
    db.auditLog.count({ where }),
  ]);
  const pages = Math.max(1, Math.ceil(total / SIZE));
  return (
    <div className="page">
      <PageHead title="Audit log" sub="Who did what, and when. Entries can’t be edited.">
        <form className="search" role="search"><input name="q" defaultValue={sp.q} placeholder="Filter by action or person" aria-label="Filter audit log" /></form>
      </PageHead>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Details</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="muted num" style={{ whiteSpace: "nowrap" }}>{dateTime(r.createdAt)}</td>
                <td>{r.userName ?? "—"}</td>
                <td><span className="badge">{r.action}</span></td>
                <td className="muted ellip" style={{ maxWidth: 420 }}>
                  {r.entity === "lead" && r.entityId ? <Link className="link" href={`/sales/leads/${r.entityId}`}>lead</Link> : r.entity ?? ""}
                  {r.detail ? <> · <code style={{ fontSize: 12 }}>{JSON.stringify(r.detail)}</code></> : null}
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={4}><div className="empty">No entries yet</div></td></tr>}
          </tbody>
        </table>
        {pages > 1 && (
          <nav className="pager" aria-label="Pagination"><span>Page {page} of {pages}</span>
            <span style={{ display: "flex", gap: 8 }}>
              {page > 1 && <Link className="btn btn-sm" href={`?page=${page - 1}${sp.q ? `&q=${sp.q}` : ""}`}>Previous</Link>}
              {page < pages && <Link className="btn btn-sm" href={`?page=${page + 1}${sp.q ? `&q=${sp.q}` : ""}`}>Next</Link>}
            </span></nav>
        )}
      </div>
    </div>
  );
}
