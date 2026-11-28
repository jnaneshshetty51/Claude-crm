"use client";
import { useFormAction } from "@/lib/use-form-action";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { Icon } from "@/components/Icon";
import { paymentModeLabel, stageMeta } from "./constants";
import { recordPayment, voidPayment } from "./actions";
import { StageFields } from "./StageFields";
import { VerifyButton } from "./VerifyButton";
import { daysInStage } from "./logic";
import { dateTime, money, shortDate } from "@/lib/format";

export type ProcessPayment = { id: string; amount: number; mode: string; reference: string | null; paidAt: string; by: string | null; voidedAt: string | null; voidReason: string | null; verifiedAt: string | null; verifiedBy: string | null };
export type ProcessLead = { id: string; name: string; value: number; stage: string; stageChangedAt: string; meetingAt: string | null; onboardingAt: string | null; lostReason: string | null; meetingWith?: string | null; onboardingWith?: string | null };

function nextStep(l: ProcessLead, now: number): { text: string; tone?: "warn" | "good" } {
  const past = (d: string | null) => !!d && new Date(d).getTime() < now;
  switch (l.stage) {
    case "NEW": return { text: "Make the first call." };
    case "CONTACTED": return { text: "Qualify them: are they interested, and a fit? If so, book a meeting." };
    case "QUALIFIED": return { text: "Book a meeting — use the Meeting tab below." };
    case "MEETING": return l.meetingAt && past(l.meetingAt) ? { text: `The meeting was on ${dateTime(l.meetingAt)}. Log how it went.`, tone: "warn" } : { text: `Meeting on ${l.meetingAt ? dateTime(l.meetingAt) : "—"}.` };
    case "ONBOARDING": return l.onboardingAt && past(l.onboardingAt) ? { text: `The onboarding call was on ${dateTime(l.onboardingAt)}. Log how it went.`, tone: "warn" } : { text: `Onboarding call on ${l.onboardingAt ? dateTime(l.onboardingAt) : "—"}.` };
    case "PAYMENT": return { text: "Onboarded — waiting for payment. Record it the moment it arrives.", tone: "warn" };
    case "WON": return { text: "Paid. This lead is now a customer.", tone: "good" };
    default: return { text: l.lostReason ? `Lost: ${l.lostReason}.` : "Lost." };
  }
}

/** Where the lead is in the process, what happens next, and the money received. */
export function ProcessCard({ lead, payments, canVoid, canPay: mayPay, canVerify = false }: { lead: ProcessLead; payments: ProcessPayment[]; canVoid: boolean; canPay: boolean; canVerify?: boolean }) {
  const router = useRouter();
  const [now] = useState(() => Date.now());
  const step = nextStep(lead, now);
  const live = payments.filter((p) => !p.voidedAt);
  const total = live.reduce((s, p) => s + p.amount, 0);
  const [payOpen, setPayOpen] = useState(false);
  const [voiding, setVoiding] = useState<ProcessPayment | null>(null);
  const [pay, payAction, payPending] = useFormAction(recordPayment);
  const [vErr, setVErr] = useState<string | null>(null);
  const [vPending, start] = useTransition();
  useEffect(() => { if (pay?.ok) { setPayOpen(false); router.refresh(); } }, [pay, router]);
  const canPay = mayPay && lead.stage !== "LOST" && lead.stage !== "NEW";
  const days = daysInStage(lead.stageChangedAt, new Date(now));

  return (
    <section className="card card-pad" aria-label="Process">
      <div className="card-title"><span>Where this stands</span><span className="faint">{stageMeta(lead.stage).label}{days > 0 && lead.stage !== "WON" && lead.stage !== "LOST" ? ` · ${days}d` : ""}</span></div>
      <p className={`next-step ${step.tone ?? ""}`}>{step.text}</p>

      <div className="milestones">
        <div><span>Meeting{lead.meetingWith ? ` · with ${lead.meetingWith}` : ""}</span>{lead.meetingAt ? dateTime(lead.meetingAt) : <i>Not booked</i>}</div>
        <div><span>Onboarding call{lead.onboardingWith ? ` · with ${lead.onboardingWith}` : ""}</span>{lead.onboardingAt ? dateTime(lead.onboardingAt) : <i>Not booked</i>}</div>
        <div><span>Expected</span>{lead.value ? money(lead.value) : <i>—</i>}</div>
        <div><span>Received</span><b className={total ? "up" : ""}>{money(total)}</b></div>
      </div>

      {payments.length > 0 && (
        <div style={{ marginTop: 14 }}>
          {payments.map((p) => (
            <div key={p.id} className="list-row" style={{ opacity: p.voidedAt ? 0.5 : 1 }}>
              <span className="tl-icon call"><Icon name="card" size={15} /></span>
              <span className="grow"><b style={{ fontWeight: 500, textDecoration: p.voidedAt ? "line-through" : "none" }}>{money(p.amount)}</b> <span className="muted">· {paymentModeLabel(p.mode)}{p.reference ? ` · ${p.reference}` : ""}</span>
                <div className="faint" style={{ fontSize: 12 }}>{shortDate(p.paidAt, true)}{p.by ? ` · ${p.by}` : ""}{p.voidedAt ? ` · voided: ${p.voidReason}` : ""}</div></span>
              {!p.voidedAt && (p.verifiedAt ? <span className="badge up" title={p.verifiedBy ? `Verified by ${p.verifiedBy}` : undefined}>Verified</span> : <>{<span className="badge">Awaiting verification</span>}{canVerify && <VerifyButton ids={[p.id]} />}</>)}
              {canVoid && !p.voidedAt && <button className="btn btn-sm btn-plain" onClick={() => { setVErr(null); setVoiding(p); }}>Void</button>}
            </div>
          ))}
        </div>
      )}

      {canPay && <div style={{ marginTop: 14 }}><button className={`btn ${lead.stage === "PAYMENT" ? "btn-primary" : ""}`} onClick={() => setPayOpen(true)}><Icon name="card" size={15} /> {lead.stage === "WON" ? "Add another payment" : "Record payment"}</button></div>}

      <Modal open={payOpen} onClose={() => setPayOpen(false)} title={lead.stage === "WON" ? "Add a payment" : "Record payment"}>
        {payOpen && (
          <form onSubmit={payAction}>
            <input type="hidden" name="leadId" value={lead.id} />
            <p className="muted" style={{ marginBottom: 14 }}>{lead.stage === "WON" ? "Another payment from " : "Mark "}{lead.name}{lead.stage === "WON" ? "." : " as paid — they become a customer."}</p>
            <StageFields stage="WON" expectedValue={Math.max(0, lead.value - total)} />
            {pay && !pay.ok && <div className="form-error" role="alert" style={{ marginTop: 14 }}>{pay.error}</div>}
            <div className="modal-foot"><button type="button" className="btn" onClick={() => setPayOpen(false)}>Cancel</button><button className="btn btn-primary" disabled={payPending}>{payPending ? "Saving…" : "Save payment"}</button></div>
          </form>
        )}
      </Modal>

      <Modal open={!!voiding} onClose={() => setVoiding(null)} title="Void this payment">
        {voiding && (
          <form action={(fd) => start(async () => { const r = await voidPayment(voiding.id, String(fd.get("reason") ?? "")); if (!r.ok) setVErr(r.error); else { setVoiding(null); router.refresh(); } })}>
            <p className="muted" style={{ marginBottom: 12 }}>{money(voiding.amount)} · {paymentModeLabel(voiding.mode)}. It stays in the history, marked as voided{live.length === 1 ? ", and the lead goes back to Payment" : ""}.</p>
            <label className="field"><span>Reason *</span><input className="input" name="reason" required maxLength={200} placeholder="e.g. Entered by mistake / cheque bounced" autoFocus /></label>
            {vErr && <div className="form-error" role="alert" style={{ marginTop: 12 }}>{vErr}</div>}
            <div className="modal-foot"><button type="button" className="btn" onClick={() => setVoiding(null)}>Cancel</button><button className="btn btn-danger" disabled={vPending}>{vPending ? "Voiding…" : "Void payment"}</button></div>
          </form>
        )}
      </Modal>
    </section>
  );
}
