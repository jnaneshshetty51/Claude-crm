import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser, isManager } from "@/lib/auth";
import { listLeads, listUsers, PAGE_SIZE, VIEWS } from "@/modules/sales/queries";
import { sourceLabel } from "@/modules/sales/constants";
import { money, relTime, shortDate } from "@/lib/format";
import { Avatar, PageHead, StageBadge } from "@/modules/sales/ui";
import { NewLeadButton } from "@/modules/sales/NewLeadButton";
import { LeadFilters } from "@/modules/sales/LeadFilters";
import { Icon } from "@/components/Icon";

export const metadata: Metadata = { title: "Leads" };
export const dynamic = "force-dynamic";

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const page = Math.max(1, parseInt(sp.page ?? "1") || 1);
  const [{ items, total, pages }, users] = await Promise.all([
    listLeads(user, { q: sp.q, stage: sp.stage, source: sp.source, owner: sp.owner, view: sp.view, batch: sp.batch, page }),
    listUsers(),
  ]);
  const now = new Date();
  const href = (p: number) => {
    const q = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]);
    q.set("page", String(p));
    return `/sales/leads?${q}`;
  };
  const filtered = !!(sp.q || sp.stage || sp.source || sp.owner || sp.view || sp.batch);
  const viewHref = (v: string) => { const q = new URLSearchParams(Object.entries(sp).filter(([k, x]) => x && k !== "page" && k !== "view") as [string, string][]); if (v) q.set("view", v); return `/sales/leads?${q}`; };

  return (
    <div className="page">
      <PageHead title="Leads" sub={`${total.toLocaleString()} ${filtered ? "matching" : "total"}`}>
        {isManager(user) && <>
          <a className="btn" href={`/sales/export?${new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "page") as [string, string][])}&format=xlsx`} download>Export</a>
          <Link className="btn" href="/sales/import"><Icon name="upload" size={15} /> Import</Link></>}
        <NewLeadButton users={users} canAssign={isManager(user)} meId={user.id} />
      </PageHead>
      <div className="card" style={{ overflow: "hidden" }}>
        <div className="toolbar" style={{ paddingBottom: 0, borderBottom: 0 }}>
          <nav className="segmented" aria-label="Saved views" style={{ overflowX: "auto", maxWidth: "100%" }}>
            {[...VIEWS, ...(isManager(user) ? [{ key: "archived", label: "Archived" }] : [])].map((v) => <Link key={v.key} href={viewHref(v.key)} aria-current={(sp.view ?? "") === v.key}>{v.label}</Link>)}
          </nav>
        </div>
        <Suspense><LeadFilters users={users} canFilterOwner={isManager(user)} /></Suspense>
        {items.length === 0 ? (
          <div className="empty">
            <b>{filtered ? "No leads match your filters" : "No leads yet"}</b>
            {filtered ? "Try clearing a filter or searching for something else." : "Add your first lead or import a CSV to get started."}
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Lead</th><th>Stage</th><th className="hide-sm">Source</th><th>Value</th><th className="hide-sm">Owner</th><th>Next follow-up</th></tr></thead>
              <tbody>
                {items.map((l) => {
                  const overdue = l.nextFollowUpAt && l.nextFollowUpAt < now && l.stage !== "WON" && l.stage !== "LOST";
                  return (
                    <tr key={l.id} className="rel">
                      <td>
                        <Link href={`/sales/leads/${l.id}`} className="row-link primary">{l.name}</Link>
                        <div className="secondary">{l.company ?? l.email ?? l.phone ?? "—"}</div>
                      </td>
                      <td><StageBadge stage={l.stage} /></td>
                      <td className="hide-sm muted">{sourceLabel(l.source)}</td>
                      <td className="num">{l.value ? money(l.value) : <span className="faint">—</span>}</td>
                      <td className="hide-sm"><span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><Avatar name={l.owner?.name} />{l.owner?.name.split(" ")[0] ?? <span className="faint">Unassigned</span>}</span></td>
                      <td className={overdue ? "overdue" : "muted"}>
                        {l.nextFollowUpAt ? <>{overdue ? "Overdue · " : ""}{shortDate(l.nextFollowUpAt)}</> : <span className="faint">{l.lastContactAt ? `Last contact ${relTime(l.lastContactAt, now)}` : "Not contacted"}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && (
          <nav className="pager" aria-label="Pagination">
            <span>Page {page} of {pages} · showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)}</span>
            <span style={{ display: "flex", gap: 8 }}>
              {page > 1 && <Link className="btn btn-sm" href={href(page - 1)}><Icon name="chevL" size={14} /> Previous</Link>}
              {page < pages && <Link className="btn btn-sm" href={href(page + 1)}>Next <Icon name="chevR" size={14} /></Link>}
            </span>
          </nav>
        )}
      </div>
    </div>
  );
}
