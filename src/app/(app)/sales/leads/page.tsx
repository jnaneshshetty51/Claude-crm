import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { requireCap, isManager, userCan } from "@/lib/auth";
import { listLeads, listUsers, PAGE_SIZE, VIEWS } from "@/modules/sales/queries";
import { sourceLabel } from "@/modules/sales/constants";
import { money, relTime, shortDate } from "@/lib/format";
import { Avatar, PageHead, StageBadge } from "@/modules/sales/ui";
import { NewLeadButton } from "@/modules/sales/NewLeadButton";
import { LeadFilters } from "@/modules/sales/LeadFilters";
import { LeadsTable } from "@/modules/sales/LeadsTable";
import { Icon } from "@/components/Icon";

export const metadata: Metadata = { title: "Leads" };
export const dynamic = "force-dynamic";

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireCap("viewLeads");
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
        {(userCan(user, "exportLeads") || userCan(user, "importLeads")) && <>
          {userCan(user, "exportLeads") && <a className="btn" href={`/sales/export?${new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "page") as [string, string][])}&format=xlsx`} download>Export</a>}
          {userCan(user, "importLeads") && <Link className="btn" href="/sales/import"><Icon name="upload" size={15} /> Import</Link>}</>}
        <NewLeadButton users={users} canAssign={userCan(user, "assignLeads")} meId={user.id} />
      </PageHead>
      <div className="card" style={{ overflow: "hidden" }}>
        <div className="toolbar" style={{ paddingBottom: 0, borderBottom: 0 }}>
          <nav className="segmented" aria-label="Saved views" style={{ overflowX: "auto", maxWidth: "100%" }}>
            {[...VIEWS, ...(userCan(user, "seeAllLeads") ? [{ key: "unassigned", label: "Unassigned" }] : []), ...(isManager(user) ? [{ key: "archived", label: "Archived" }] : [])].map((v) => <Link key={v.key} href={viewHref(v.key)} aria-current={(sp.view ?? "") === v.key}>{v.label}</Link>)}
          </nav>
        </div>
        <Suspense><LeadFilters users={users} canFilterOwner={userCan(user, "seeAllLeads")} /></Suspense>
          <LeadsTable
            empty={<div className="empty">
            <b>{filtered ? "No leads match your filters" : "No leads yet"}</b>
            {filtered ? "Try clearing a filter or searching for something else." : "Add your first lead or import a CSV to get started."}
          </div>}
            canAssign={userCan(user, "assignLeads")} canManage={isManager(user)} total={total} users={users}
            filters={{ q: sp.q, stage: sp.stage, source: sp.source, owner: sp.owner, view: sp.view, batch: sp.batch }}
            rows={items.map((l) => ({
              id: l.id, name: l.name, sub: l.company ?? l.email ?? l.phone ?? "—", stage: l.stage, source: l.source, value: l.value, owner: l.owner?.name ?? null,
              nextFollowUpAt: l.nextFollowUpAt?.toISOString() ?? null, lastContactAt: l.lastContactAt?.toISOString() ?? null, archived: !!l.archivedAt,
            }))}
          />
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
