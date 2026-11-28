"use client";
import { useState, useTransition } from "react";
import { Modal } from "@/components/Modal";
import { stageMeta } from "./constants";
import { changeStage } from "./actions";
import { StageFields } from "./StageFields";
import { needsOf } from "./logic";
import type { RawDetails } from "./server";

export type StageLead = { id: string; name: string; value: number; meetingAt?: string | null; onboardingAt?: string | null };

/** Moves a lead to `stage`, asking for whatever that stage requires first. */
export function StageDialog({ lead, stage, onClose, onDone }: { lead: StageLead; stage: string | null; onClose: () => void; onDone: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const meta = stage ? stageMeta(stage) : null;

  function submit(fd: FormData) {
    if (!stage) return;
    setError(null);
    const g = (k: string) => String(fd.get(k) ?? "").trim() || undefined;
    const details: RawDetails = {
      lostReason: g("lostReason"), meetingAt: g("meetingAt"), onboardingAt: g("onboardingAt"), assigneeId: g("assigneeId"),
      payment: g("pay_amount") ? { amount: g("pay_amount"), mode: g("pay_mode"), reference: g("pay_reference"), paidAt: g("pay_paidAt"), note: g("pay_note") } : undefined,
    };
    start(async () => {
      const r = await changeStage(lead.id, stage, details);
      if (!r.ok) { setError(r.error); return; }
      onDone();
    });
  }

  const title = stage === "WON" ? "Record payment" : stage === "LOST" ? "Mark as lost" : `Move to ${meta?.label}`;
  return (
    <Modal open={!!stage} onClose={onClose} title={title}>
      {stage && (
        <form action={submit}>
          <p className="muted" style={{ marginBottom: 14 }}>{lead.name} · {meta?.hint}</p>
          <StageFields stage={stage} expectedValue={lead.value} current={{ meetingAt: lead.meetingAt, onboardingAt: lead.onboardingAt }} />
          {error && <div className="form-error" role="alert" style={{ marginTop: 14 }}>{error}</div>}
          <div className="modal-foot">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : stage === "WON" ? "Mark as paid" : stage === "LOST" ? "Mark lost" : "Move"}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

/** True when moving to `stage` needs extra details (so a dialog must be shown). */
export const stageNeedsDialog = (stage: string) => needsOf(stage).length > 0;
