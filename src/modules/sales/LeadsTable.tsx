"use client";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BULK_SAFE_STAGES, STAGES, sourceLabel } from "./constants";
import { bulkArchive, bulkAssign, bulkStage } from "./bulk-actions";
import { Avatar, StageBadge } from "./ui";
import { money, relTime, shortDate } from "@/lib/format";
import { useOrg } from "@/components/OrgProvider";
import type { LeadFilters } from "./queries";

export type LeadRow = {
  id: string; name: string; sub: string; stage: string; source: string; value: number; owner: string | null;
  nextFollowUpAt: string | null; lastContactAt: string | null; archived: boolean;
};

export function LeadsTable({ rows, total, filters, canAssign, canManage, users, empty }: { rows: LeadRow[]; total: number; filters: LeadFilters; canAssign: boolean; canManage: boolean; empty?: React.ReactNode; users: { id: string; name: string }[] }) {
  const router = useRouter();
  const org = useOrg();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [lostFor, setLostFor] = useState(false);
  const [pending, start] = useTransition();
  const now = Date.now();

  useEffect(() => { setSel(new Set()); setAllMatching(false); }, [rows]);

  const pageAll = rows.length > 0 && rows.every((r) => sel.has(r.id));
  const count = allMatching ? total : sel.size;
  const target = () => (allMatching ? { filters } : { ids: [...sel] });

  function run(fn: () => Promise<{ ok: boolean; error?: string; count?: number }>, label: string) {
    setMsg(null);
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? { ok: true, text: `${label}: ${r.count} lead${r.count === 1 ? "" : "s"}` } : { ok: false, text: r.error ?? "Something went wrong" });
      if (r.ok) { setSel(new Set()); setAllMatching(false); }
      router.refresh();
    });
  }

  return (
    <>
      {canAssign && (sel.size > 0 || allMatching) && (
        <div className="bulkbar" role="region" aria-label="Bulk actions">
          <b>{count.toLocaleString()} selected</b>
          {!allMatching && pageAll && total > rows.length && <button className="btn-plain btn btn-sm" onClick={() => setAllMatching(true)}>Select all {total.toLocaleString()} matching</button>}
          <select className="select" style={{ width: "auto", height: 32 }} aria-label="Assign to" value="" disabled={pending}
            onChange={(e) => { const v = e.target.value; if (v) run(() => bulkAssign(target(), v === "__none" ? "" : v), "Assigned"); }}>
            <option value="">Assign to…</option><option value="__none">Unassigned</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          {canManage && (<>
          <select className="select" style={{ width: "auto", height: 32 }} aria-label="Move to stage" value="" disabled={pending}
            onChange={(e) => { const v = e.target.value; if (v === "LOST") setLostFor(true); else if (v) run(() => bulkStage(target(), v), "Moved"); }}>
            <option value="">Move to stage…</option>{STAGES.filter((s) => BULK_SAFE_STAGES.includes(s.key)).map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
          <button className="btn btn-sm btn-danger" disabled={pending} onClick={() => { if (confirm(`Archive ${count.toLocaleString()} lead${count === 1 ? "" : "s"}? A manager can restore them later.`)) run(() => bulkArchive(target()), "Archived"); }}>Archive</button>
          </>)}
          <button className="btn btn-sm" onClick={() => { setSel(new Set()); setAllMatching(false); }}>Clear</button>
        </div>
      )}
      {lostFor && (
        <div className="bulkbar" role="dialog" aria-label="Lost reason">
          <form style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }} action={(fd) => { setLostFor(false); run(() => bulkStage(target(), "LOST", String(fd.get("reason"))), "Marked lost"); }}>
            <span>Mark {count.toLocaleString()} as lost — reason:</span>
            <select className="select" name="reason" required defaultValue="" style={{ width: "auto", height: 32 }}><option value="" disabled>Choose…</option>{org.lostReasons.map((r) => <option key={r}>{r}</option>)}</select>
            <button className="btn btn-sm btn-primary">Confirm</button><button type="button" className="btn btn-sm" onClick={() => setLostFor(false)}>Cancel</button>
          </form>
        </div>
      )}
      {msg && <div className={msg.ok ? "form-ok" : "form-error"} role="status" style={{ margin: "10px 16px 0" }}>{msg.text}</div>}
      {rows.length === 0 ? (empty ?? null) : (
      <div className="table-wrap">
        <table>
          <thead><tr>
            {canAssign && <th style={{ width: 36, paddingRight: 0 }}><input type="checkbox" aria-label="Select all on this page" checked={pageAll} onChange={(e) => setSel(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} /></th>}
            <th>Lead</th><th>Stage</th><th className="hide-sm">Source</th><th>Value</th><th className="hide-sm">Owner</th><th>Next follow-up</th>
          </tr></thead>
          <tbody>
            {rows.map((l) => {
              const overdue = l.nextFollowUpAt && new Date(l.nextFollowUpAt).getTime() < now && l.stage !== "WON" && l.stage !== "LOST";
              return (
                <tr key={l.id} className="rel" style={{ background: sel.has(l.id) ? "var(--accent-soft)" : undefined, opacity: l.archived ? 0.6 : 1 }}>
                  {canAssign && <td style={{ paddingRight: 0, position: "relative", zIndex: 1 }}><input type="checkbox" aria-label={`Select ${l.name}`} checked={sel.has(l.id) || allMatching} onChange={(e) => { setAllMatching(false); setSel((s) => { const n = new Set(s); e.target.checked ? n.add(l.id) : n.delete(l.id); return n; }); }} /></td>}
                  <td><Link href={`/sales/leads/${l.id}`} className="row-link primary">{l.name}</Link><div className="secondary">{l.sub}</div></td>
                  <td><StageBadge stage={l.stage} /></td>
                  <td className="hide-sm muted">{sourceLabel(l.source)}</td>
                  <td className="num">{l.value ? money(l.value) : <span className="faint">—</span>}</td>
                  <td className="hide-sm"><span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><Avatar name={l.owner} />{l.owner?.split(" ")[0] ?? <span className="faint">Unassigned</span>}</span></td>
                  <td className={overdue ? "overdue" : "muted"}>
                    {l.nextFollowUpAt ? <>{overdue ? "Overdue · " : ""}{shortDate(l.nextFollowUpAt)}</> : <span className="faint" suppressHydrationWarning>{l.lastContactAt ? `Last contact ${relTime(l.lastContactAt)}` : "Not contacted"}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      )}
    </>
  );
}
