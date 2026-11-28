"use client";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { Icon } from "@/components/Icon";
import { createUser, updateUser } from "./team-actions";

export function AddPerson() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(createUser, undefined);
  useEffect(() => { if (state?.ok) setOpen(false); }, [state]);
  return (
    <>
      <button className="btn btn-primary" onClick={() => setOpen(true)}><Icon name="plus" size={15} /> Add person</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Add person">
        <form action={action}>
          <div className="form-grid">
            <label className="field full"><span>Full name</span><input className="input" name="name" required autoFocus /></label>
            <label className="field full"><span>Email</span><input className="input" type="email" name="email" required /></label>
            <label className="field"><span>Temporary password</span><input className="input" type="password" name="password" minLength={8} required autoComplete="new-password" /></label>
            <label className="field"><span>Role</span><select className="select" name="role" defaultValue="REP"><option value="REP">Sales rep</option><option value="MANAGER">Manager</option><option value="ADMIN">Admin</option></select></label>
          </div>
          {state && !state.ok && <div className="form-error" role="alert" style={{ marginTop: 14 }}>{state.error}</div>}
          <div className="modal-foot"><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary" disabled={pending}>{pending ? "Adding…" : "Add"}</button></div>
        </form>
      </Modal>
    </>
  );
}

export function RoleControls({ id, role, active, isMe }: { id: string; role: string; active: boolean; isMe: boolean }) {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (p: { role?: string; active?: boolean }) => start(async () => { const r = await updateUser(id, p); setErr(r.ok ? null : r.error); router.refresh(); });
  if (isMe) return <span className="faint">You</span>;
  return (
    <span style={{ display: "inline-flex", gap: 8, alignItems: "center", opacity: pending ? 0.6 : 1 }}>
      <select className="select" style={{ width: "auto", height: 30, fontSize: 13 }} aria-label="Role" value={role} onChange={(e) => run({ role: e.target.value })}>
        <option value="REP">Sales rep</option><option value="MANAGER">Manager</option><option value="ADMIN">Admin</option>
      </select>
      <button className={`btn btn-sm${active ? " btn-danger" : ""}`} onClick={() => run({ active: !active })}>{active ? "Deactivate" : "Reactivate"}</button>
      {err && <span className="overdue" role="alert">{err}</span>}
    </span>
  );
}
