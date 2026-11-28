"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { undoBatch } from "./import-actions";

export function UndoBatch({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
      {msg && <span className="muted" role="status" style={{ fontSize: 12 }}>{msg}</span>}
      <button className="btn btn-sm btn-danger" disabled={pending} onClick={() => {
        if (!confirm(`Undo “${name}”?\n\nLeads nobody has worked yet are removed. Leads that already have calls or notes are archived instead.`)) return;
        start(async () => { const r = await undoBatch(id); setMsg(r.ok ? `${r.deleted} removed, ${r.archived} archived` : r.error); router.refresh(); });
      }}>Undo</button>
    </span>
  );
}
