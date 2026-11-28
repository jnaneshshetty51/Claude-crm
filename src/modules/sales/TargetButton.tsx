"use client";
import { useFormAction } from "@/lib/use-form-action";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { saveTarget } from "./target-actions";
import { currencySymbol } from "@/lib/format";

export type TargetVals = { callsPerDay: number; meetings: number; revenue: number };

export function TargetButton({ userId, name, current }: { userId: string; name: string; current: TargetVals }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useFormAction(saveTarget);
  useEffect(() => { if (state?.ok) { setOpen(false); router.refresh(); } }, [state, router]);
  const set = current.callsPerDay || current.meetings || current.revenue;
  return (
    <>
      <button className="btn btn-sm" onClick={() => setOpen(true)}>{set ? "Edit" : "Set"}</button>
      <Modal open={open} onClose={() => setOpen(false)} title={`This month’s targets · ${name}`}>
        {open && (
          <form onSubmit={action}>
            <input type="hidden" name="userId" value={userId} />
            <div className="form-grid">
              <label className="field"><span>Calls per day</span><input className="input" type="number" name="callsPerDay" min={0} defaultValue={current.callsPerDay} inputMode="numeric" /></label>
              <label className="field"><span>Meetings booked (month)</span><input className="input" type="number" name="meetings" min={0} defaultValue={current.meetings} inputMode="numeric" /></label>
              <label className="field full"><span>Revenue collected ({currencySymbol}, month)</span><input className="input" type="number" name="revenue" min={0} step={1000} defaultValue={current.revenue} inputMode="numeric" /></label>
            </div>
            {state && !state.ok && <div className="form-error" role="alert" style={{ marginTop: 14 }}>{state.error}</div>}
            <div className="modal-foot"><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : "Save targets"}</button></div>
          </form>
        )}
      </Modal>
    </>
  );
}
