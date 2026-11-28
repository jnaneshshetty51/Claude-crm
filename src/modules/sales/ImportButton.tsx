"use client";
import { useActionState, useState } from "react";
import { Modal } from "@/components/Modal";
import { Icon } from "@/components/Icon";
import { importLeads } from "./actions";

export function ImportButton() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(importLeads, undefined);
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}><Icon name="upload" size={15} /> Import</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Import leads">
        <form action={action}>
          <p className="muted" style={{ marginBottom: 14 }}>
            Upload a CSV with a header row. Recognised columns: <b>name</b> (required), company, email, phone, source, value, notes.
            Leads matching an existing email or phone are skipped.
          </p>
          <label className="field"><span>CSV file</span><input className="input" style={{ paddingTop: 8 }} type="file" name="file" accept=".csv,text/csv" required /></label>
          {state && !state.ok && <div className="form-error" role="alert" style={{ marginTop: 14 }}>{state.error}</div>}
          {state?.ok && (
            <div role="status" style={{ marginTop: 14 }}>
              <p className="form-ok">Imported {state.created} lead{state.created === 1 ? "" : "s"}{state.skipped ? ` · ${state.skipped} duplicate${state.skipped === 1 ? "" : "s"} skipped` : ""}.</p>
              {state.errors.length > 0 && <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>{state.errors.slice(0, 5).join(" · ")}{state.errors.length > 5 ? ` · +${state.errors.length - 5} more` : ""}</p>}
            </div>
          )}
          <div className="modal-foot">
            <button type="button" className="btn" onClick={() => setOpen(false)}>{state?.ok ? "Done" : "Cancel"}</button>
            <button className="btn btn-primary" disabled={pending}>{pending ? "Importing…" : "Import"}</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
