"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { verifyPayments } from "./finance-actions";

export function VerifyButton({ ids, label = "Verify", primary }: { ids: string[]; label?: string; primary?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
      {err && <span className="overdue" role="alert" style={{ fontSize: 12 }}>{err}</span>}
      <button className={`btn btn-sm${primary ? " btn-primary" : ""}`} disabled={pending || !ids.length} onClick={() => start(async () => { const r = await verifyPayments(ids); setErr(r.ok ? null : r.error); router.refresh(); })}>{pending ? "Verifying…" : label}</button>
    </span>
  );
}
