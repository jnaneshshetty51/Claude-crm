"use client";
import { useFormAction } from "@/lib/use-form-action";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { Icon } from "@/components/Icon";
import { Avatar } from "../ui";
import { createUser, resetPassword, setUserActive, signOutEverywhere, updateUser } from "../access-actions";
import { relTime } from "@/lib/format";

export type AccessUser = { id: string; name: string; email: string; phone: string | null; role: string; roleName: string; active: boolean; lastLoginAt: string | null; mustChange: boolean; isMe: boolean };
export type RoleOption = { key: string; name: string; description: string };

function RoleSelect({ roles, value }: { roles: RoleOption[]; value?: string }) {
  return (
    <select className="select" name="role" defaultValue={value ?? ""} required>
      {!value && <option value="" disabled>Choose a role</option>}
      {roles.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
    </select>
  );
}

export function AddPerson({ roles }: { roles: RoleOption[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useFormAction(createUser);
  const [role, setRole] = useState("");
  useEffect(() => { if (state?.ok) { setOpen(false); router.refresh(); } }, [state, router]);
  const picked = roles.find((r) => r.key === role);
  return (
    <>
      <button className="btn btn-primary" onClick={() => setOpen(true)}><Icon name="plus" size={15} /> Add person</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Add person">
        {open && (
          <form onSubmit={action}>
            <div className="form-grid">
              <label className="field full"><span>Full name</span><input className="input" name="name" required autoFocus /></label>
              <label className="field"><span>Email</span><input className="input" type="email" name="email" required /></label>
              <label className="field"><span>Work / WhatsApp number</span><input className="input" type="tel" name="phone" placeholder="98765 43210" /></label>
              <label className="field full"><span>Role</span>
                <select className="select" name="role" required value={role} onChange={(e) => setRole(e.target.value)}><option value="" disabled>Choose a role</option>{roles.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</select>
                {picked && <small className="faint">{picked.description}</small>}</label>
              <label className="field full"><span>Temporary password</span><input className="input" type="text" name="password" minLength={10} required autoComplete="off" />
                <small className="faint">They’ll choose their own at first sign-in. 10+ characters, letters and numbers. Share it with them directly.</small></label>
            </div>
            {state && !state.ok && <div className="form-error" role="alert" style={{ marginTop: 14 }}>{state.error}</div>}
            <div className="modal-foot"><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary" disabled={pending}>{pending ? "Adding…" : "Add person"}</button></div>
          </form>
        )}
      </Modal>
    </>
  );
}

function EditModal({ u, roles, onClose }: { u: AccessUser; roles: RoleOption[]; onClose: () => void }) {
  const router = useRouter();
  const [state, action, pending] = useFormAction(updateUser);
  useEffect(() => { if (state?.ok) { onClose(); router.refresh(); } }, [state, router, onClose]);
  return (
    <form onSubmit={action}>
      <input type="hidden" name="id" value={u.id} />
      <div className="form-grid">
        <label className="field full"><span>Full name</span><input className="input" name="name" defaultValue={u.name} required /></label>
        <label className="field"><span>Email</span><input className="input" type="email" name="email" defaultValue={u.email} required /></label>
        <label className="field"><span>Work / WhatsApp number</span><input className="input" type="tel" name="phone" defaultValue={u.phone ?? ""} /></label>
        <label className="field full"><span>Role</span>
          {u.isMe ? (<><input type="hidden" name="role" value={u.role} /><input className="input" value={u.roleName} disabled /><small className="faint">You can’t change your own role. Ask another administrator.</small></>) : <RoleSelect roles={roles} value={u.role} />}
        </label>
      </div>
      {state && !state.ok && <div className="form-error" role="alert" style={{ marginTop: 14 }}>{state.error}</div>}
      <div className="modal-foot"><button type="button" className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : "Save"}</button></div>
    </form>
  );
}

export function UsersTable({ users, roles }: { users: AccessUser[]; roles: RoleOption[] }) {
  const router = useRouter();
  const [edit, setEdit] = useState<AccessUser | null>(null);
  const [reset, setReset] = useState<AccessUser | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, ok: string) => start(async () => { const r = await fn(); setMsg(r.ok ? { ok: true, text: ok } : { ok: false, text: r.error ?? "Something went wrong" }); router.refresh(); });

  return (
    <>
      {msg && <div className={msg.ok ? "form-ok" : "form-error"} role="status" style={{ margin: "0 16px 12px" }}>{msg.text}</div>}
      <div className="table-wrap" style={{ opacity: pending ? 0.6 : 1 }}>
        <table>
          <thead><tr><th>Person</th><th>Role</th><th className="hide-sm">Number</th><th>Status</th><th className="hide-sm">Last sign-in</th><th aria-label="Actions" /></tr></thead>
          <tbody>
            {users.length === 0 && <tr><td colSpan={6}><div className="empty">Nobody matches.</div></td></tr>}
            {users.map((u) => (
              <tr key={u.id} style={{ opacity: u.active ? 1 : 0.55 }}>
                <td><span style={{ display: "inline-flex", gap: 12, alignItems: "center" }}><Avatar name={u.name} /><span><span className="primary">{u.name}</span>{u.isMe && <span className="faint"> · you</span>}<div className="secondary">{u.email}</div></span></span></td>
                <td><span className="role-pill">{u.roleName}</span></td>
                <td className="muted num hide-sm">{u.phone ?? "—"}</td>
                <td>{!u.active ? <span className="badge">Inactive</span> : !u.lastLoginAt ? <span className="badge" title="Hasn’t signed in yet">Invited</span> : u.mustChange ? <span className="badge" title="Using a temporary password">Temp password</span> : <span className="badge up">Active</span>}</td>
                <td className="muted hide-sm" suppressHydrationWarning>{u.lastLoginAt ? relTime(u.lastLoginAt) : "Never"}</td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  <button className="btn btn-sm" onClick={() => setEdit(u)}>Edit</button>{" "}
                  <button className="btn btn-sm" onClick={() => setReset(u)}>Reset password</button>
                  {!u.isMe && <>{" "}<button className="btn btn-sm" title="Ends all their signed-in sessions" onClick={() => { if (confirm(`Sign ${u.name} out of every device?`)) run(() => signOutEverywhere(u.id), `${u.name} was signed out everywhere.`); }}>Sign out</button>{" "}
                    <button className={`btn btn-sm${u.active ? " btn-danger" : ""}`} onClick={() => { if (!u.active || confirm(`Deactivate ${u.name}? They lose access immediately. Their leads stay where they are.`)) run(() => setUserActive(u.id, !u.active), u.active ? `${u.name} was deactivated.` : `${u.name} is active again.`); }}>{u.active ? "Deactivate" : "Reactivate"}</button></>}
                </td>
              </tr>))}
          </tbody>
        </table>
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit ? `Edit ${edit.name}` : ""}>{edit && <EditModal u={edit} roles={roles} onClose={() => setEdit(null)} />}</Modal>
      <Modal open={!!reset} onClose={() => setReset(null)} title={reset ? `Reset password for ${reset.name}` : ""}>
        {reset && (
          <form action={(fd) => { const u = reset; setReset(null); run(() => resetPassword(u.id, String(fd.get("temp") ?? "")), `Password reset for ${u.name}. They must choose a new one at next sign-in.`); }}>
            <label className="field"><span>Temporary password</span><input className="input" name="temp" minLength={10} required autoComplete="off" autoFocus /></label>
            <p className="muted" style={{ marginTop: 10, fontSize: 13 }}>They’re signed out everywhere and must choose a new password at next sign-in. Share the temporary one with them directly.</p>
            <div className="modal-foot"><button type="button" className="btn" onClick={() => setReset(null)}>Cancel</button><button className="btn btn-primary">Reset</button></div>
          </form>
        )}
      </Modal>
    </>
  );
}
