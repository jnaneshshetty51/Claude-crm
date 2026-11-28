"use client";
import { useOrg } from "@/components/OrgProvider";
import { PAYMENT_MODES, stageMeta } from "./constants";
import { needsOf } from "./logic";
import { addDays, toInputValue } from "@/lib/tz";
import { currencySymbol } from "@/lib/format";
import { roleLabel } from "@/lib/permissions";

/** "Who takes it?" — defaults to the lead's owner. */
export function AssigneeSelect({ label = "Who takes it?" }: { label?: string }) {
  const org = useOrg();
  if (org.people.length < 2) return null;
  return (
    <label className="field"><span>{label}</span>
      <select className="select" name="assigneeId" defaultValue=""><option value="">Same as lead owner</option>{org.people.map((p) => <option key={p.id} value={p.id}>{p.name} · {roleLabel(p.role)}</option>)}</select></label>
  );
}

const at = (days: number, hour: number) => toInputValue(new Date(addDays(new Date(), days).getTime() + hour * 3_600_000));

/**
 * The extra details a stage needs, as uncontrolled named inputs so they work inside any <form>
 * (meetingAt, onboardingAt, lostReason, pay_amount / pay_mode / pay_reference / pay_paidAt / pay_note).
 */
export function StageFields({ stage, expectedValue = 0, current }: { stage: string; expectedValue?: number; current?: { meetingAt?: string | null; onboardingAt?: string | null } }) {
  const org = useOrg();
  const needs = needsOf(stage);
  if (!needs.length) return null;
  return (
    <div className="stage-fields" role="group" aria-label={`Details for ${stageMeta(stage).label}`}>
      {needs.includes("meetingAt") && (
        <label className="field"><span>Meeting date &amp; time *</span>
          <input className="input" type="datetime-local" name="meetingAt" required defaultValue={current?.meetingAt ? toInputValue(new Date(current.meetingAt)) : at(1, 11)} /></label>
      )}
      {(needs.includes("meetingAt") || needs.includes("onboardingAt")) && <AssigneeSelect />}
      {needs.includes("onboardingAt") && (
        <label className="field"><span>Onboarding call date &amp; time *</span>
          <input className="input" type="datetime-local" name="onboardingAt" required defaultValue={current?.onboardingAt ? toInputValue(new Date(current.onboardingAt)) : at(2, 11)} /></label>
      )}
      {needs.includes("lostReason") && (
        <label className="field"><span>Why was this lead lost? *</span>
          <select className="select" name="lostReason" required defaultValue=""><option value="" disabled>Choose a reason</option>{org.lostReasons.map((r) => <option key={r}>{r}</option>)}</select></label>
      )}
      {needs.includes("payment") && (
        <div className="form-grid">
          <label className="field"><span>Amount received ({currencySymbol}) *</span><input className="input" type="number" name="pay_amount" required min={1} step={1} inputMode="numeric" defaultValue={expectedValue || ""} /></label>
          <label className="field"><span>Paid via *</span>
            <select className="select" name="pay_mode" required defaultValue="UPI">{PAYMENT_MODES.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</select></label>
          <label className="field"><span>Reference / UTR</span><input className="input" name="pay_reference" maxLength={100} placeholder="Transaction or cheque number" autoComplete="off" /></label>
          <label className="field"><span>Paid on</span><input className="input" type="datetime-local" name="pay_paidAt" defaultValue={toInputValue(new Date())} /></label>
          <label className="field full"><span>Note</span><input className="input" name="pay_note" maxLength={500} /></label>
        </div>
      )}
    </div>
  );
}
