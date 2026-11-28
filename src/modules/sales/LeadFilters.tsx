"use client";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { STAGES, SOURCES } from "./constants";

export function LeadFilters({ users, canFilterOwner }: { users: { id: string; name: string }[]; canFilterOwner: boolean }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [, start] = useTransition();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const first = useRef(true);

  function push(next: Record<string, string>) {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(next)) v ? p.set(k, v) : p.delete(k);
    p.delete("page");
    start(() => router.replace(`${path}?${p}`));
  }

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const t = setTimeout(() => push({ q }), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const sel = (name: string, label: string, opts: { key: string; label: string }[]) => (
    <select className="select" style={{ width: "auto", height: 36 }} aria-label={label} value={sp.get(name) ?? ""} onChange={(e) => push({ [name]: e.target.value })}>
      <option value="">{label}</option>
      {opts.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
    </select>
  );

  return (
    <div className="toolbar">
      <label className="search"><Icon name="search" size={16} /><span className="sr-only">Search leads</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, company, email, phone" /></label>
      {sel("stage", "All stages", [{ key: "OPEN", label: "Open leads" }, ...STAGES.map((s) => ({ key: s.key, label: s.label }))])}
      {sel("source", "All sources", [...SOURCES])}
      {canFilterOwner && sel("owner", "All owners", [{ key: "none", label: "Unassigned" }, ...users.map((u) => ({ key: u.id, label: u.name }))])}
      {sp.get("view") === "overdue" && <button className="btn btn-sm" onClick={() => push({ view: "" })}>Overdue only ✕</button>}
    </div>
  );
}
