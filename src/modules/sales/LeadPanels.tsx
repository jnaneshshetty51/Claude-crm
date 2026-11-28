"use client";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { Icon } from "@/components/Icon";
import { STAGES, CALL_OUTCOMES, PRIORITIES, SESSION_KINDS, SESSION_OUTCOMES, stageMeta, type SessionKind } from "./constants";
import { useOrg } from "@/components/OrgProvider";
import { currencySymbol, dateTime } from "@/lib/format";
import { suggestStage } from "./logic";
import { addNote, changeStage, createTask, archiveLead, restoreLead, logCall, logSession, scheduleSession, toggleTask, updateLead } from "./actions";
import { StageDialog, stageNeedsDialog } from "./StageDialog";
import { AssigneeSelect, StageFields } from "./StageFields";
import { tomorrowAt } from "@/lib/tz";
import { setDoNotContact } from "./messaging-actions";

const tomorrow9 = () => tomorrowAt(9);

export type PanelLead = { id: string; name: string; value: number; stage: string; meetingAt: string | null; onboardingAt: string | null };

export function StageStepper({ lead }: { lead: PanelLead }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [dialog, setDialog] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  function go(s: string) {
    if (s === lead.stage) return;
    setErr(null);
    if (stageNeedsDialog(s)) { setDialog(s); return; }
    start(async () => { const r = await changeStage(lead.id, s); if (!r.ok) setErr(r.error); else router.refresh(); });
  }
  return (
    <>
      <div className="stepper" role="group" aria-label="Lead stage" style={{ opacity: pending ? 0.6 : 1 }}>
        {STAGES.map((s) => (
          <button key={s.key} className="step" title={s.hint} style={{ "--c": s.color } as React.CSSProperties} aria-current={s.key === lead.stage} aria-pressed={s.key === lead.stage}
            onClick={() => go(s.key)}>{s.label}</button>
        ))}
      </div>
      {err && <div className="form-error" role="alert" style={{ marginTop: 10 }}>{err}</div>}
      <StageDialog lead={lead} stage={dialog} onClose={() => setDialog(null)} onDone={() => { setDialog(null); router.refresh(); }} />
    </>
  );
}

type Tab = "call" | "meeting" | "note" | "task";
export function ActionPanel({ lead, closed }: { lead: PanelLead; closed: boolean }) {
  const [tab, setTab] = useState<Tab>("call");
  return (
    <section className="card card-pad" aria-label="Log activity">
      <div className="tabs segmented" role="tablist" style={{ display: "flex", marginBottom: 16, overflowX: "auto" }}>
        {([["call", "Log call"], ["meeting", "Meeting / onboarding"], ["note", "Add note"], ["task", "Follow-up"]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} aria-pressed={tab === k} style={{ flex: 1, whiteSpace: "nowrap" }} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === "call" && <CallForm leadId={lead.id} stage={lead.stage} closed={closed} value={lead.value} />}
      {tab === "meeting" && (closed ? <p className="muted">This lead is closed.</p> : <SessionForm lead={lead} />)}
      {tab === "note" && <NoteForm leadId={lead.id} />}
      {tab === "task" && (closed ? <p className="muted">This lead is closed. Reopen it to schedule follow-ups.</p> : <TaskForm leadId={lead.id} />)}
    </section>
  );
}

function useResetOnOk<T extends { ok: boolean } | undefined>(state: T) {
  const router = useRouter();
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok) { ref.current?.reset(); router.refresh(); } }, [state, router]);
  return ref;
}

function CallForm({ leadId, stage, closed, value }: { leadId: string; stage: string; closed: boolean; value: number }) {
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
        <label className="field full"><span>Move to stage</span>
          <select className="select" name="stage" value={target} onChange={(e) => { setTarget(e.target.value); setTouched(true); }}>
            {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label} — {s.hint}</option>)}</select></label>
        {target !== stage && stageNeedsDialog(target) && <div className="full"><StageFields key={target} stage={target} expectedValue={value} /></div>}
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

/** Book a meeting / onboarding call, or record how one went. */
function SessionForm({ lead }: { lead: PanelLead }) {
  const router = useRouter();
  const defaultKind: SessionKind = lead.stage === "ONBOARDING" || lead.stage === "PAYMENT" ? "ONBOARDING" : "MEETING";
  const [kind, setKind] = useState<SessionKind>(defaultKind);
  const [mode, setMode] = useState<"schedule" | "log">(lead.stage === "MEETING" || lead.stage === "ONBOARDING" ? "log" : "schedule");
  const [outcome, setOutcome] = useState("");
  const [sched, schedAction, schedPending] = useActionState(scheduleSession, undefined);
  const [logged, logAction, logPending] = useActionState(logSession, undefined);
  useEffect(() => { if (sched?.ok || logged?.ok) { setOutcome(""); router.refresh(); } }, [sched, logged, router]);
  const outcomes = SESSION_OUTCOMES[kind];
  const o = outcomes.find((x) => x.key === outcome);
  const existing = kind === "MEETING" ? lead.meetingAt : lead.onboardingAt;

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <div className="segmented" role="group" aria-label="Type">
          {SESSION_KINDS.map((k) => <button key={k.key} aria-pressed={kind === k.key} onClick={() => { setKind(k.key); setOutcome(""); }}>{k.label}</button>)}
        </div>
        <div className="segmented" role="group" aria-label="Action">
          <button aria-pressed={mode === "schedule"} onClick={() => setMode("schedule")}>Schedule</button>
          <button aria-pressed={mode === "log"} onClick={() => setMode("log")}>Log how it went</button>
        </div>
      </div>
      {existing && <p className="muted" style={{ fontSize: 13 }}>{kind === "MEETING" ? "Meeting" : "Onboarding call"} on <b style={{ color: "var(--text)", fontWeight: 500 }}>{dateTime(existing)}</b></p>}

      {mode === "schedule" ? (
        <form action={schedAction} key={`s-${kind}`}>
          <input type="hidden" name="leadId" value={lead.id} /><input type="hidden" name="kind" value={kind} />
          <label className="field"><span>{existing ? "New date & time" : "Date & time"} *</span>
            <input className="input" type="datetime-local" name="at" required defaultValue={tomorrowAt(kind === "MEETING" ? 11 : 11)} /></label>
          <div style={{ marginTop: 12 }}><AssigneeSelect label={kind === "MEETING" ? "Who takes the meeting?" : "Who takes the onboarding call?"} /></div>
          <p className="faint" style={{ fontSize: 12, marginTop: 8 }}>You’ll get a reminder shortly before it starts{lead.stage === "NEW" || lead.stage === "CONTACTED" || lead.stage === "QUALIFIED" ? ", and the lead moves to " + (kind === "MEETING" ? "Meeting" : "Onboarding") : ""}.</p>
          {sched && !sched.ok && <div className="form-error" role="alert" style={{ marginTop: 12 }}>{sched.error}</div>}
          <div className="modal-foot"><button className="btn btn-primary" disabled={schedPending}>{schedPending ? "Saving…" : existing ? "Reschedule" : "Schedule"}</button></div>
        </form>
      ) : (
        <form action={logAction} key={`l-${kind}`}>
          <input type="hidden" name="leadId" value={lead.id} /><input type="hidden" name="kind" value={kind} />
          <div className="form-grid">
            <label className="field full"><span>How did it go? *</span>
              <select className="select" name="outcome" required value={outcome} onChange={(e) => setOutcome(e.target.value)}>
                <option value="" disabled>Choose…</option>{outcomes.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select></label>
            <label className="field full"><span>Notes</span><textarea className="textarea" name="notes" maxLength={2000} placeholder="What was agreed? Any concerns?" /></label>
            {o && (o.reschedule || o.suggest === "ONBOARDING") && (
              <label className="field full"><span>{o.reschedule ? "New date & time" : "Onboarding call date & time"} *</span>
                <input className="input" type="datetime-local" name="nextAt" required defaultValue={tomorrowAt(11)} /></label>
            )}
            {o && (o.reschedule || o.suggest === "ONBOARDING") && <div className="full"><AssigneeSelect label={o.suggest === "ONBOARDING" ? "Who takes the onboarding call?" : "Who takes it?"} /></div>}
            {o && !o.reschedule && !o.suggest && (
              <label className="field full"><span>Follow up on (optional)</span><input className="input" type="datetime-local" name="nextAt" defaultValue={tomorrowAt(10)} /></label>
            )}
            {o?.suggest === "LOST" && <div className="full"><StageFields stage="LOST" /></div>}
          </div>
          {o?.suggest && o.suggest !== "LOST" && <p className="faint" style={{ fontSize: 12, marginTop: 8 }}>The lead will move to <b>{stageMeta(o.suggest).label}</b>.</p>}
          {logged && !logged.ok && <div className="form-error" role="alert" style={{ marginTop: 12 }}>{logged.error}</div>}
          <div className="modal-foot"><button className="btn btn-primary" disabled={logPending || !outcome}>{logPending ? "Saving…" : "Save"}</button></div>
        </form>
      )}
    </div>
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
export function LeadMenu({ lead, users, canManage, canAssign }: { lead: EditLead; users: { id: string; name: string }[]; canManage: boolean; canAssign: boolean }) {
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
            {canAssign && (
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
