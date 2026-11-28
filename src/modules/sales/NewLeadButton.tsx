"use client";
import { useFormAction } from "@/lib/use-form-action";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { Icon } from "@/components/Icon";
import { createLead } from "./actions";
import { PRIORITIES } from "./constants";
import { useOrg } from "@/components/OrgProvider";
import { currencySymbol } from "@/lib/format";

export function NewLeadButton({ users, canAssign, meId }: { users: { id: string; name: string }[]; canAssign: boolean; meId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn btn-primary" onClick={() => setOpen(true)}><Icon name="plus" size={15} /> New lead</button>
      <Modal open={open} onClose={() => setOpen(false)} title="New lead">
        <LeadForm users={users} canAssign={canAssign} meId={meId} onDone={() => setOpen(false)} />
      </Modal>
    </>
  );
}

function LeadForm({ users, canAssign, meId, onDone }: { users: { id: string; name: string }[]; canAssign: boolean; meId: string; onDone: () => void }) {
  const router = useRouter();
  const org = useOrg();
  const [state, action, pending] = useFormAction(createLead);
  const dup = state && !state.ok && state.error.includes("duplicate");
  useEffect(() => {
    if (state?.ok) { onDone(); router.push(`/sales/leads/${state.id}`); }
  }, [state, onDone, router]);
  return (
    <form onSubmit={action}>
      <div className="form-grid">
        <label className="field full"><span>Name *</span><input className="input" name="name" required autoFocus maxLength={120} autoComplete="off" /></label>
        <label className="field"><span>Company</span><input className="input" name="company" maxLength={120} autoComplete="off" /></label>
        <label className="field"><span>Deal value ({currencySymbol})</span><input className="input" name="value" type="number" min={0} step={100} inputMode="numeric" defaultValue={0} /></label>
        <label className="field"><span>City</span><input className="input" name="city" maxLength={80} autoComplete="off" /></label>
        <label className="field"><span>Email</span><input className="input" name="email" type="email" autoComplete="off" /></label>
        <label className="field"><span>Phone</span><input className="input" name="phone" type="tel" autoComplete="off" /></label>
        <label className="field"><span>Source</span>
          <select className="select" name="source" defaultValue={org.sources[0]}>{org.sources.map((s) => <option key={s}>{s}</option>)}</select></label>
        <label className="field"><span>Priority</span>
          <select className="select" name="priority" defaultValue="MEDIUM">{PRIORITIES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></label>
        {canAssign && (
          <label className="field full"><span>Owner</span>
            <select className="select" name="ownerId" defaultValue={meId}>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
        )}
        <label className="field full"><span>Notes</span><textarea className="textarea" name="notes" maxLength={2000} /></label>
      </div>
      {dup && <input type="hidden" name="allowDuplicate" value="1" />}
      {state && !state.ok && <div className="form-error" role="alert" style={{ marginTop: 14 }}>{state.error}</div>}
      <div className="modal-foot">
        <button type="button" className="btn" onClick={onDone}>Cancel</button>
        <button className="btn btn-primary" disabled={pending}>{pending ? "Adding…" : dup ? "Add anyway" : "Add lead"}</button>
      </div>
    </form>
  );
}
