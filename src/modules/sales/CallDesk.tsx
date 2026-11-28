"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { useOrg } from "@/components/OrgProvider";
import { CALL_OUTCOMES, STAGES, outcomeMeta, sourceLabel, stageMeta } from "./constants";
import { suggestStage } from "./logic";
import { logCall } from "./actions";
import { addDays, toInputValue } from "@/lib/tz";
import { compactMoney, relTime, shortDate } from "@/lib/format";
import { ContactActions } from "./ContactActions";

export type QueueItem = {
  reason: "DUE" | "NEW" | "RETRY";
  lead: {
    id: string; name: string; company: string | null; city: string | null; phone: string | null; email: string | null; source: string; stage: string;
    priority: string; value: number; callAttempts: number; notes: string | null; doNotContact: boolean; nextFollowUpAt: string | null; lastContactAt: string | null;
    activities: { id: string; type: string; outcome: string | null; body: string | null; createdAt: string; user: string | null }[];
  };
};

const REASON = { DUE: { label: "Follow-up due", tone: "overdue" }, NEW: { label: "New lead", tone: "up" }, RETRY: { label: "Retry", tone: "muted" } } as const;
const PRESETS = [{ label: "Tomorrow 10:00", days: 1 }, { label: "In 2 days", days: 2 }, { label: "Next week", days: 7 }] as const;
const at10 = (days: number) => toInputValue(new Date(addDays(new Date(), days).getTime() + 10 * 3_600_000));

export function CallDesk({ items, stats }: { items: QueueItem[]; stats: { callsToday: number; connectedToday: number; scheduled: number } }) {
  const router = useRouter();
  const org = useOrg();
  const [done, setDone] = useState<Set<string>>(new Set());
  const [skipped, setSkipped] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [outcome, setOutcome] = useState("");
  const [notes, setNotes] = useState("");
  const [stage, setStage] = useState("");
  const [lostReason, setLostReason] = useState("");
  const [follow, setFollow] = useState<string>(""); // datetime-local value, "" = none
  const [mins, setMins] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const callStart = useRef<number | null>(null);
  const notesRef = useRef<HTMLTextAreaElement>(null);

  const queue = useMemo(() => {
    const live = items.filter((i) => !done.has(i.lead.id));
    // skipped leads go to the back, in the order they were skipped
    return [...live.filter((i) => !skipped.includes(i.lead.id)), ...skipped.map((id) => live.find((i) => i.lead.id === id)).filter(Boolean) as QueueItem[]];
  }, [items, done, skipped]);
  const current = queue.find((i) => i.lead.id === activeId) ?? queue[0];
  const lead = current?.lead;

  const resetForm = useCallback(() => { setOutcome(""); setNotes(""); setStage(""); setLostReason(""); setFollow(""); setMins(""); setError(null); callStart.current = null; }, []);
  useEffect(() => { resetForm(); }, [lead?.id, resetForm]);

  function chooseOutcome(key: string) {
    if (!lead) return;
    setOutcome(key); setError(null);
    setStage(suggestStage(lead.stage, key));
    if (key === "CALLBACK") setFollow(at10(1));
    if (callStart.current && !mins) setMins(String(Math.max(1, Math.round((Date.now() - callStart.current) / 60_000))));
    setTimeout(() => notesRef.current?.focus(), 30);
  }

  function save() {
    if (!lead || !outcome || pending) return;
    if (stage === "LOST" && !lostReason) { setError("Choose a reason for losing this lead."); return; }
    const fd = new FormData();
    fd.set("leadId", lead.id); fd.set("outcome", outcome); fd.set("notes", notes); fd.set("stage", stage || lead.stage);
    if (mins) fd.set("durationMin", mins);
    if (stage === "LOST") fd.set("lostReason", lostReason);
    if (follow && stage !== "WON" && stage !== "LOST") { fd.set("followUpAt", follow); fd.set("followUpTitle", outcome === "CALLBACK" ? "Call back" : "Follow up"); }
    start(async () => {
      const r = await logCall(null, fd);
      if (!r.ok) { setError(r.error); return; }
      const next = queue.find((i) => i.lead.id !== lead.id);
      setDone((d) => new Set(d).add(lead.id)); setActiveId(next?.lead.id ?? null);
      setToast(next ? `Saved · next up: ${next.lead.name}` : "Saved · queue cleared 🎉");
      setTimeout(() => setToast(null), 2600);
      router.refresh();
    });
  }

  // keyboard: 1-8 pick an outcome, ⌘/Ctrl+Enter saves, S skips
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT";
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); save(); return; }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      const n = Number(e.key);
      if (n >= 1 && n <= CALL_OUTCOMES.length) { e.preventDefault(); chooseOutcome(CALL_OUTCOMES[n - 1].key); }
      if (e.key.toLowerCase() === "s" && lead) { e.preventDefault(); skip(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function skip() {
    if (!lead || queue.length < 2) return;
    setSkipped((s) => [...s.filter((x) => x !== lead.id), lead.id]);
    setActiveId(queue.find((i) => i.lead.id !== lead.id)!.lead.id);
  }

  const { callsToday, connectedToday, scheduled } = stats;
  const nowMs = Date.now();

  return (
    <div>
      <div className="grid-kpi" style={{ marginBottom: 16 }}>
        <div className="card kpi"><div className="label">In your queue</div><div className="value num">{queue.length}</div><span className="delta faint">{items.filter((i) => i.reason === "DUE").length} due · {items.filter((i) => i.reason === "NEW").length} new</span></div>
        <div className="card kpi"><div className="label">Calls today</div><div className="value num">{callsToday}</div><span className="delta faint">{callsToday ? `${Math.round((connectedToday / callsToday) * 100)}% connected` : "Let’s get started"}</span></div>
        <div className="card kpi"><div className="label">Connected</div><div className="value num">{connectedToday}</div><span className="delta faint">conversations today</span></div>
        <div className="card kpi"><div className="label">Scheduled later</div><div className="value num">{scheduled}</div><span className="delta faint"><Link className="link" href="/sales/follow-ups">see follow-ups</Link></span></div>
      </div>

      {!lead ? (
        <div className="card empty"><b>You’re all caught up</b>No leads need a call right now. New leads and due follow-ups will appear here automatically.
          <div style={{ marginTop: 16 }}><Link className="btn btn-primary" href="/sales/leads">Browse my leads</Link></div></div>
      ) : (
        <div className="desk">
          <aside className="card desk-list" aria-label="Call queue">
            <div className="card-title" style={{ padding: "16px 16px 0" }}><span>Up next</span><span className="faint">S to skip</span></div>
            <ul>
              {queue.slice(0, 60).map((q) => (
                <li key={q.lead.id}>
                  <button className="desk-item" aria-current={q.lead.id === lead.id} onClick={() => setActiveId(q.lead.id)}>
                    <span className="grow"><b className="ellip" style={{ display: "block", fontWeight: 500 }}>{q.lead.name}</b>
                      <span className="muted ellip" style={{ display: "block", fontSize: 12 }}>{q.lead.company ?? q.lead.city ?? sourceLabel(q.lead.source)}</span></span>
                    <span className={`desk-tag ${REASON[q.reason].tone}`}>{q.reason === "DUE" && q.lead.nextFollowUpAt ? relTime(q.lead.nextFollowUpAt) : REASON[q.reason].label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </aside>

          <section className="card card-pad desk-focus" aria-label={`Calling ${lead.name}`}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6, flexWrap: "wrap" }}>
                  <span className={`badge ${REASON[current.reason].tone}`}>{REASON[current.reason].label}</span>
                  <span className="badge"><span className="dot" style={{ "--c": stageMeta(lead.stage).color } as React.CSSProperties} />{stageMeta(lead.stage).label}</span>
                  {lead.priority === "HIGH" && <span className="badge tag-high">● High priority</span>}
                  {lead.callAttempts > 0 && <span className="badge">{lead.callAttempts} attempt{lead.callAttempts === 1 ? "" : "s"}</span>}
                </div>
                <h2 style={{ fontSize: 28, letterSpacing: "-0.03em", lineHeight: 1.15 }}>{lead.name}</h2>
                <p className="muted">{[lead.company, lead.city, sourceLabel(lead.source), lead.value ? compactMoney(lead.value) : null].filter(Boolean).join(" · ")}</p>
              </div>
              <Link className="btn btn-sm" href={`/sales/leads/${lead.id}`}>Open full record <Icon name="chevR" size={13} /></Link>
            </div>

            <ContactActions lead={lead} onCall={() => { callStart.current = Date.now(); }} />

            {lead.notes && <p className="desk-note"><b>Notes</b> {lead.notes}</p>}
            {lead.activities.length > 0 && (
              <div className="desk-recent">
                {lead.activities.map((a) => (
                  <div key={a.id}><span className="faint">{relTime(a.createdAt, new Date(nowMs))}</span>{" "}
                    <b style={{ fontWeight: 500 }}>{a.type === "CALL" ? `Call · ${outcomeMeta(a.outcome)?.label ?? ""}` : a.type === "STAGE_CHANGE" ? "Stage changed" : a.type === "NOTE" ? "Note" : a.type === "CREATED" ? "Added" : a.type.toLowerCase()}</b>
                    {a.body && a.type !== "STAGE_CHANGE" && <span className="muted"> — {a.body.slice(0, 120)}</span>}</div>
                ))}
              </div>
            )}

            <div className="card-title" style={{ marginTop: 22 }}><span>How did the call go?</span><span className="faint">press 1–{CALL_OUTCOMES.length}</span></div>
            <div className="outcomes" role="group" aria-label="Call outcome">
              {CALL_OUTCOMES.map((o, i) => (
                <button key={o.key} className="outcome" aria-pressed={outcome === o.key} data-connected={o.connected} onClick={() => chooseOutcome(o.key)}>
                  <kbd>{i + 1}</kbd>{o.label}
                </button>
              ))}
            </div>

            {outcome && (
              <div className="desk-form">
                <label className="field"><span>Notes</span><textarea ref={notesRef} className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What was discussed? Objections, requirements, next steps…" maxLength={2000} /></label>
                <div className="form-grid">
                  <label className="field"><span>Move to stage</span>
                    <select className="select" value={stage} onChange={(e) => setStage(e.target.value)}>{STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></label>
                  {stage === "LOST" && lead.stage !== "LOST" ? (
                    <label className="field"><span>Lost reason *</span>
                      <select className="select" value={lostReason} onChange={(e) => setLostReason(e.target.value)}><option value="">Choose…</option>{org.lostReasons.map((r) => <option key={r}>{r}</option>)}</select></label>
                  ) : (
                    <label className="field"><span>Call length (min)</span><input className="input" type="number" min={0} max={600} value={mins} onChange={(e) => setMins(e.target.value)} placeholder="0" /></label>
                  )}
                </div>
                {stage !== "WON" && stage !== "LOST" && (
                  <div>
                    <div className="field"><span>Follow up</span></div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                      <button type="button" className="chip" aria-pressed={!follow} onClick={() => setFollow("")}>None</button>
                      {PRESETS.map((p) => <button type="button" key={p.days} className="chip" aria-pressed={follow === at10(p.days)} onClick={() => setFollow(at10(p.days))}>{p.label}</button>)}
                      <input className="input" type="datetime-local" style={{ width: "auto", height: 32 }} value={follow} onChange={(e) => setFollow(e.target.value)} aria-label="Custom follow-up time" />
                    </div>
                    {!follow && outcomeMeta(outcome)?.connected && stage !== "LOST" && <p className="faint" style={{ fontSize: 12, marginTop: 6 }}>No follow-up set — this lead will leave your queue until you open it again.</p>}
                    {!follow && !outcomeMeta(outcome)?.connected && <p className="faint" style={{ fontSize: 12, marginTop: 6 }}>It’ll come back to your queue after {org.noAnswerRetryHours}h (up to {org.maxCallAttempts} attempts).</p>}
                  </div>
                )}
                {error && <div className="form-error" role="alert">{error}</div>}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span className="faint" style={{ fontSize: 12 }}>⌘/Ctrl + Enter to save</span>
                  <span style={{ display: "flex", gap: 8 }}>
                    <button className="btn" onClick={resetForm} disabled={pending}>Cancel</button>
                    <button className="btn btn-primary" onClick={save} disabled={pending}>{pending ? "Saving…" : "Save & next"}</button>
                  </span>
                </div>
              </div>
            )}
            {!outcome && queue.length > 1 && <div style={{ marginTop: 14 }}><button className="btn btn-sm" onClick={skip}>Skip for now</button></div>}
          </section>
        </div>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

export { shortDate };
