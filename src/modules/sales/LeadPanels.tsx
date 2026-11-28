"use client";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { Icon } from "@/components/Icon";
import { STAGES, CALL_OUTCOMES, PRIORITIES } from "./constants";
import { useOrg } from "@/components/OrgProvider";
import { currencySymbol } from "@/lib/format";
import { suggestStage } from "./logic";
import { addNote, changeStage, createTask, archiveLead, restoreLead, logCall, toggleTask, updateLead } from "./actions";
import { tomorrowAt } from "@/lib/tz";
import { setDoNotContact } from "./messaging-actions";

const tomorrow9 = () => tomorrowAt(9);

export function StageStepper({ id, stage }: { id: string; stage: string }) {
  const router = useRouter();
  const org = useOrg();
  const [pending, start] = useTransition();
  const [lost, setLost] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  function go(s: string, reason?: string) {
    setErr(null);
    start(async () => { const r = await changeStage(id, s, reason); if (!r.ok) setErr(r.error); else router.refresh(); });
  }
  return (
    <>
      <div className="stepper" role="group" aria-label="Lead stage" style={{ opacity: pending ? 0.6 : 1 }}>
        {STAGES.map((s) => (
          <button key={s.key} className="step" style={{ "--c": s.color } as React.CSSProperties} aria-current={s.key === stage} aria-pressed={s.key === stage}
            onClick={() => (s.key === "LOST" ? setLost(true) : go(s.key))}>{s.label}</button>
        ))}
      </div>
      {err && <div className="form-error" role="alert" style={{ marginTop: 10 }}>{err}</div>}
      <Modal open={lost} onClose={() => setLost(false)} title="Mark as lost">
        <form action={(fd) => { setLost(false); go("LOST", String(fd.get("reason"))); }}>
          <label className="field"><span>Why was this lead lost?</span>
            <select className="select" name="reason" required defaultValue="">
              <option value="" disabled>Choose a reason</option>{org.lostReasons.map((r) => <option key={r}>{r}</option>)}</select></label>
          <div className="modal-foot"><button type="button" className="btn" onClick={() => setLost(false)}>Cancel</button><button className="btn btn-primary">Mark lost</button></div>
        </form>
      </Modal>
    </>
  );
}

type Tab = "call" | "note" | "task";
export function ActionPanel({ leadId, stage, closed }: { leadId: string; stage: string; closed: boolean }) {
  const [tab, setTab] = useState<Tab>("call");
  return (
    <section className="card card-pad" aria-label="Log activity">
      <div className="tabs segmented" role="tablist" style={{ display: "flex", marginBottom: 16 }}>
        {([["call", "Log call"], ["note", "Add note"], ["task", "Schedule follow-up"]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} aria-pressed={tab === k} style={{ flex: 1 }} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === "call" && <CallForm leadId={leadId} stage={stage} closed={closed} />}
      {tab === "note" && <NoteForm leadId={leadId} />}
      {tab === "task" && (closed ? <p className="muted">This lead is closed. Reopen it to schedule follow-ups.</p> : <TaskForm leadId={leadId} />)}
    </section>
  );
}

function useResetOnOk<T extends { ok: boolean } | undefined>(state: T) {
  const router = useRouter();
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok) { ref.current?.reset(); router.refresh(); } }, [state, router]);
  return ref;
}

function CallForm({ leadId, stage, closed }: { leadId: string; stage: string; closed: boolean }) {
  const org = useOrg();
  const [state, action, pending] = useActionState(logCall, undefined);
  const ref = useResetOnOk(state);
  const [outcome, setOutcome] = useState("");
  const [target, setTarget] = useState(stage);
  const [touched, setTouched] = useState(false);
  const [follow, setFollow] = useState(false);
  useEffect(() => { if (state?.ok) { setOutcome(""); setTouched(false); setFollow(false); } }, [state]);
  useEffect(() => { if (!touched) setTarget(outcome ? suggestStage(stage, outcome) : stage); }, [outcome, stage, touched]);
  return (
    <form action={action} ref={ref}>
      <input type="hidden" name="leadId" value={leadId} />
      <div className="form-grid">
        <label className="field"><span>Outcome *</span>
          <select className="select" name="outcome" required value={outcome} onChange={(e) => setOutcome(e.target.value)}>
            <option value="" disabled>What happened?</option>
            {CALL_OUTCOMES.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}</select></label>
        <label className="field"><span>Duration (min)</span><input className="input" type="number" name="durationMin" min={0} max={600} placeholder="0" inputMode="numeric" /></label>
        <label className="field full"><span>Notes</span><textarea className="textarea" name="notes" maxLength={2000} placeholder="What was discussed? Any objections or next steps?" /></label>
        <label className="field"><span>Move to stage</span>
          <select className="select" name="stage" value={target} onChange={(e) => { setTarget(e.target.value); setTouched(true); }}>
            {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></label>
        {target === "LOST" && stage !== "LOST" ? (
          <label className="field"><span>Lost reason *</span>
            <select className="select" name="lostReason" required defaultValue=""><option value="" disabled>Choose…</option>{org.lostReasons.map((r) => <option key={r}>{r}</option>)}</select></label>
        ) : <div />}
        {!closed && target !== "WON" && target !== "LOST" && (
          <div className="full">
            <label style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer" }}>
              <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Schedule a follow-up
            </label>
            {follow && (
              <div className="form-grid" style={{ marginTop: 12 }}>
                <label className="field"><span>When</span><input className="input" type="datetime-local" name="followUpAt" defaultValue={tomorrow9()} required /></label>
                <label className="field"><span>Reminder</span><input className="input" name="followUpTitle" defaultValue="Follow up" maxLength={160} /></label>
              </div>
            )}
          </div>
        )}
      </div>
      {state && !state.ok && <div className="form-error" role="alert" style={{ marginTop: 12 }}>{state.error}</div>}
      <div className="modal-foot"><button className="btn btn-primary" disabled={pending || !outcome}><Icon name="phone" size={15} /> {pending ? "Saving…" : "Save call"}</button></div>
    </form>
  );
}

function NoteForm({ leadId }: { leadId: string }) {
  const [state, action, pending] = useActionState(addNote, undefined);
  const ref = useResetOnOk(state);
  return (
    <form action={action} ref={ref}>
      <input type="hidden" name="leadId" value={leadId} />
      <label className="field"><span className="sr-only">Note</span><textarea className="textarea" name="body" required maxLength={4000} placeholder="Write a note…" /></label>
      {state && !state.ok && <div className="form-error" role="alert" style={{ marginTop: 12 }}>{state.error}</div>}
      <div className="modal-foot"><button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : "Save note"}</button></div>
    </form>
  );
}

function TaskForm({ leadId }: { leadId: string }) {
  const [state, action, pending] = useActionState(createTask, undefined);
  const ref = useResetOnOk(state);
  return (
    <form action={action} ref={ref}>
      <input type="hidden" name="leadId" value={leadId} />
      <div className="form-grid">
        <label className="field"><span>What</span><input className="input" name="title" defaultValue="Follow up" maxLength={160} required /></label>
        <label className="field"><span>When</span><input className="input" type="datetime-local" name="dueAt" defaultValue={tomorrow9()} required /></label>
      </div>
      {state && !state.ok && <div className="form-error" role="alert" style={{ marginTop: 12 }}>{state.error}</div>}
      <div className="modal-foot"><button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : "Schedule"}</button></div>
    </form>
  );
}

export function TaskCheck({ id, done, label }: { id: string; done: boolean; label: string }) {
  const router = useRouter();
  const [opt, setOpt] = useState(done);
  const [, start] = useTransition();
  useEffect(() => setOpt(done), [done]);
  return (
    <button className="check" role="checkbox" aria-checked={opt} aria-label={`Mark “${label}” ${opt ? "not done" : "done"}`}
      onClick={() => { const n = !opt; setOpt(n); start(async () => { const r = await toggleTask(id, n); if (!r.ok) setOpt(!n); router.refresh(); }); }}>
      <Icon name="check" size={13} />
    </button>
  );
}

type EditLead = { id: string; name: string; company: string | null; email: string | null; phone: string | null; city: string | null; source: string; archivedAt?: Date | null; value: number; priority: string; notes: string | null; ownerId: string | null };
export function LeadMenu({ lead, users, canManage }: { lead: EditLead; users: { id: string; name: string }[]; canManage: boolean }) {
  const router = useRouter();
  const org = useOrg();
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(updateLead, undefined);
  const [, start] = useTransition();
  useEffect(() => { if (state?.ok) { setOpen(false); router.refresh(); } }, [state, router]);
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}>Edit</button>
      {canManage && (lead.archivedAt ? (
        <button className="btn" onClick={() => start(async () => { await restoreLead(lead.id); router.refresh(); })}>Restore</button>
      ) : (
        <button className="btn btn-danger" onClick={() => {
          if (confirm(`Archive ${lead.name}? It disappears from lists and the pipeline, and a manager can restore it later.`))
            start(async () => { await archiveLead(lead.id); router.push("/sales/leads"); });
        }} aria-label="Archive lead" title="Archive lead"><Icon name="trash" size={15} /></button>
      ))}
      <Modal open={open} onClose={() => setOpen(false)} title="Edit lead">
        <form action={action}>
          <input type="hidden" name="id" value={lead.id} />
          <div className="form-grid">
            <label className="field full"><span>Name *</span><input className="input" name="name" defaultValue={lead.name} required maxLength={120} /></label>
            <label className="field"><span>Company</span><input className="input" name="company" defaultValue={lead.company ?? ""} /></label>
            <label className="field"><span>Deal value ({currencySymbol})</span><input className="input" name="value" type="number" min={0} step={100} defaultValue={lead.value} /></label>
            <label className="field"><span>Email</span><input className="input" name="email" type="email" defaultValue={lead.email ?? ""} /></label>
            <label className="field"><span>Phone</span><input className="input" name="phone" type="tel" defaultValue={lead.phone ?? ""} /></label>
            <label className="field"><span>City</span><input className="input" name="city" defaultValue={lead.city ?? ""} /></label>
            <label className="field"><span>Source</span><select className="select" name="source" defaultValue={lead.source}>{[...new Set([lead.source, ...org.sources])].map((s) => <option key={s}>{s}</option>)}</select></label>
            <label className="field"><span>Priority</span><select className="select" name="priority" defaultValue={lead.priority}>{PRIORITIES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></label>
            {canManage && (
              <label className="field full"><span>Owner</span>
                <select className="select" name="ownerId" defaultValue={lead.ownerId ?? ""}><option value="">Unassigned</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
            )}
            <label className="field full"><span>Notes</span><textarea className="textarea" name="notes" defaultValue={lead.notes ?? ""} /></label>
          </div>
          {state && !state.ok && <div className="form-error" role="alert" style={{ marginTop: 14 }}>{state.error}</div>}
          <div className="modal-foot"><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : "Save"}</button></div>
        </form>
      </Modal>
    </>
  );
}

export function DncToggle({ id, value }: { id: string; value: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button className="btn btn-sm" disabled={pending} onClick={() => {
      const msg = value ? "Allow contacting this lead again?" : "Mark this lead as do-not-contact? Calling, WhatsApp and email from the CRM will be blocked.";
      if (confirm(msg)) start(async () => { await setDoNotContact(id, !value); router.refresh(); });
    }}>{value ? "Allow contact" : "Mark do-not-contact"}</button>
  );
}
