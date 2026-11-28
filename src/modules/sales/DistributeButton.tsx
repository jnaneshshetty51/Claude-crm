"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { Icon } from "@/components/Icon";
import { distributeUnassigned, type DistributionPlan } from "./bulk-actions";

export function DistributeButton({ people, pool }: { people: { id: string; name: string; waiting: number }[]; pool: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [ids, setIds] = useState<string[]>(people.map((p) => p.id));
  const [plan, setPlan] = useState<DistributionPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!open || !ids.length) { setPlan(null); return; }
    let alive = true;
    distributeUnassigned(ids, false).then((r) => { if (!alive) return; if (r.ok) { setPlan(r.plan); setError(null); } else { setPlan(null); setError(r.error); } });
    return () => { alive = false; };
  }, [open, ids]);

  return (
    <>
      <button className="btn btn-primary" disabled={pool === 0} onClick={() => { setDone(null); setOpen(true); }}><Icon name="users" size={15} /> Distribute {pool > 0 ? pool : ""} lead{pool === 1 ? "" : "s"}</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Distribute unassigned leads">
        {open && (done ? (
          <div role="status"><p className="form-ok" style={{ marginBottom: 14 }}>{done}</p><div className="modal-foot"><button className="btn btn-primary" onClick={() => setOpen(false)}>Done</button></div></div>
        ) : (
          <>
            <p className="muted" style={{ marginBottom: 14 }}>Leads go to whoever has the fewest waiting for a first call, so everyone ends up with an equal share.</p>
            <div style={{ display: "grid", gap: 6, marginBottom: 14 }}>
              {people.map((p) => (
                <label key={p.id} className="badge" style={{ padding: "8px 12px", justifyContent: "space-between" }}>
                  <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={ids.includes(p.id)} onChange={(e) => setIds((c) => (e.target.checked ? [...c, p.id] : c.filter((x) => x !== p.id)))} />{p.name}</span>
                  <span className="faint num">{p.waiting} waiting{plan ? ` → ${p.waiting + (plan.assignment.find((a) => a.id === p.id)?.gets ?? 0)}` : ""}</span>
                </label>
              ))}
            </div>
            {plan && <p style={{ marginBottom: 8 }}><b>{plan.pool}</b> lead{plan.pool === 1 ? "" : "s"} will be assigned{plan.assignment.length ? `: ${plan.assignment.filter((a) => a.gets).map((a) => `${a.name.split(" ")[0]} ${a.gets}`).join(" · ")}` : ""}.</p>}
            {error && <div className="form-error" role="alert">{error}</div>}
            <div className="modal-foot">
              <button className="btn" onClick={() => setOpen(false)}>Cancel</button>
              <button className="btn btn-primary" disabled={pending || !plan || plan.pool === 0 || !ids.length}
                onClick={() => start(async () => { const r = await distributeUnassigned(ids, true); if (!r.ok) setError(r.error); else { setDone(`Assigned ${r.plan.pool} lead${r.plan.pool === 1 ? "" : "s"}. Everyone has been notified.`); router.refresh(); } })}>{pending ? "Assigning…" : "Assign leads"}</button>
            </div>
          </>
        ))}
      </Modal>
    </>
  );
}
