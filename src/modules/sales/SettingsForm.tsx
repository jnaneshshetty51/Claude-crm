"use client";
import { useFormAction } from "@/lib/use-form-action";
import { useActionState } from "react";
import { saveSettings } from "./settings-actions";
import type { OrgSettings } from "@/lib/settings";

export function SettingsForm({ s }: { s: OrgSettings }) {
  const [state, action, pending] = useFormAction(saveSettings);
  return (
    <form onSubmit={action} className="card card-pad" style={{ display: "grid", gap: 18 }}>
      <div className="form-grid">
        <label className="field"><span>Organisation name</span><input className="input" name="orgName" defaultValue={s.orgName} required maxLength={60} /></label>
        <label className="field"><span>Default country code</span><input className="input" name="defaultCountryCode" defaultValue={s.defaultCountryCode} placeholder="91" inputMode="numeric" />
          <small className="faint">Applied to phone numbers written without one, so duplicates match and WhatsApp links work.</small></label>
        <label className="field"><span>Lead sources (one per line)</span><textarea className="textarea" name="sources" rows={8} defaultValue={s.sources.join("\n")} /></label>
        <label className="field"><span>Lost reasons (one per line)</span><textarea className="textarea" name="lostReasons" rows={8} defaultValue={s.lostReasons.join("\n")} /></label>
        <label className="field"><span>Retry “no answer” leads after (hours)</span><input className="input" type="number" name="noAnswerRetryHours" min={0} max={168} defaultValue={s.noAnswerRetryHours} />
          <small className="faint">When the call queue brings an unanswered lead back.</small></label>
        <label className="field"><span>Stop retrying after (attempts)</span><input className="input" type="number" name="maxCallAttempts" min={1} max={50} defaultValue={s.maxCallAttempts} />
          <small className="faint">Leads past this many calls leave the queue until a manager reviews them.</small></label>
      </div>
      {state && !state.ok && <div className="form-error" role="alert">{state.error}</div>}
      {state?.ok && <div className="form-ok" role="status">Saved.</div>}
      <div><button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : "Save settings"}</button></div>
    </form>
  );
}
