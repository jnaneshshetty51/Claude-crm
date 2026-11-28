"use client";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { Icon } from "@/components/Icon";
import { createUser, updateUser, resetPassword, setUserPhone } from "./team-actions";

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
            <label className="field"><span>Work / WhatsApp number</span><input className="input" type="tel" name="phone" placeholder="+91 98765 43210" /></label>
            <label className="field"><span>Role</span><select className="select" name="role" defaultValue="REP"><option value="REP">Sales rep</option><option value="MANAGER">Manager</option><option value="ADMIN">Admin</option></select></label>
            <label className="field full"><span>Temporary password</span><input className="input" type="text" name="password" minLength={10} required autoComplete="off" />
              <small className="faint">They’ll be asked to choose their own at first sign-in. 10+ characters, letters and numbers.</small></label>
          </div>
          {state && !state.ok && <div className="form-error" role="alert" style={{ marginTop: 14 }}>{state.error}</div>}
          <div className="modal-foot"><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary" disabled={pending}>{pending ? "Adding…" : "Add"}</button></div>
        </form>
      </Modal>
    </>
  );
}

export function RoleControls({ id, name, role, active, phone, isMe }: { id: string; name: string; role: string; active: boolean; phone: string | null; isMe: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [open, setOpen] = useState<null | "reset" | "phone">(null);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, okText?: string) =>
    start(async () => { const r = await fn(); setMsg(r.ok ? (okText ? { ok: true, text: okText } : null) : { ok: false, text: r.error ?? "Failed" }); if (r.ok) setOpen(null); router.refresh(); });

  return (
    <span style={{ display: "inline-flex", gap: 8, alignItems: "center", opacity: pending ? 0.6 : 1, flexWrap: "wrap", justifyContent: "flex-end" }}>
      {!isMe && (
        <select className="select" style={{ width: "auto", height: 30, fontSize: 13 }} aria-label={`Role for ${name}`} value={role} onChange={(e) => run(() => updateUser(id, { role: e.target.value }))}>
          <option value="REP">Sales rep</option><option value="MANAGER">Manager</option><option value="ADMIN">Admin</option>
        </select>
      )}
      <button className="btn btn-sm" onClick={() => setOpen("phone")}>Number</button>
      {!isMe && <button className="btn btn-sm" onClick={() => setOpen("reset")}>Reset password</button>}
      {!isMe && <button className={`btn btn-sm${active ? " btn-danger" : ""}`} onClick={() => run(() => updateUser(id, { active: !active }))}>{active ? "Deactivate" : "Reactivate"}</button>}
      {isMe && <span className="faint">You</span>}
      {msg && <span className={msg.ok ? "form-ok" : "overdue"} role="status">{msg.text}</span>}
      <Modal open={open === "reset"} onClose={() => setOpen(null)} title={`Reset password for ${name}`}>
        <form action={(fd) => run(() => resetPassword(id, String(fd.get("temp") ?? "")), "Password reset")}>
          <label className="field"><span>Temporary password</span><input className="input" name="temp" minLength={10} required autoComplete="off" /></label>
          <p className="muted" style={{ marginTop: 10, fontSize: 13 }}>They’re signed out everywhere and must choose a new password at next sign-in. Share the temporary one with them directly.</p>
          <div className="modal-foot"><button type="button" className="btn" onClick={() => setOpen(null)}>Cancel</button><button className="btn btn-primary">Reset</button></div>
        </form>
      </Modal>
      <Modal open={open === "phone"} onClose={() => setOpen(null)} title={`Work number for ${name}`}>
        <form action={(fd) => run(() => setUserPhone(id, String(fd.get("phone") ?? "")), "Saved")}>
          <label className="field"><span>Phone / WhatsApp number</span><input className="input" name="phone" type="tel" defaultValue={phone ?? ""} placeholder="+91 98765 43210" /></label>
          <div className="modal-foot"><button type="button" className="btn" onClick={() => setOpen(null)}>Cancel</button><button className="btn btn-primary">Save</button></div>
        </form>
      </Modal>
    </span>
  );
}
