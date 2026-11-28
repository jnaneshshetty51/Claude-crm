"use client";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { STAGES } from "./constants";
import { changeStage } from "./actions";
import { compactMoney, shortDate } from "@/lib/format";
import { StageDialog, stageNeedsDialog } from "./StageDialog";
import { daysInStage } from "./logic";
import { Avatar } from "./ui";

export type BoardLead = {
  id: string; name: string; company: string | null; stage: string; value: number; priority: string;
  owner: string | null; nextFollowUpAt: string | null; stageChangedAt: string; meetingAt: string | null; onboardingAt: string | null;
};

export function Board({ initial }: { initial: BoardLead[] }) {
  const router = useRouter();
  const [leads, setLeads] = useState(initial);
  const [dragId, setDragId] = useState<string | null>(null);
  const dragRef = useRef<string | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ id: string; stage: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const [prevInitial, setPrevInitial] = useState(initial);
  if (initial !== prevInitial) { setPrevInitial(initial); setLeads(initial); }

  function move(id: string, stage: string) {
    const before = leads;
    setLeads((ls) => ls.map((l) => (l.id === id ? { ...l, stage } : l)));
    setError(null);
    start(async () => {
      const r = await changeStage(id, stage);
      if (!r.ok) { setLeads(before); setError(r.error); } else router.refresh();
    });
  }

  function drop(stage: string) {
    const id = dragRef.current;
    dragRef.current = null; setDragId(null); setOver(null);
    if (!id) return;
    const lead = leads.find((l) => l.id === id);
    if (!lead || lead.stage === stage) return;
    if (stageNeedsDialog(stage)) setDialog({ id, stage }); else move(id, stage);
  }

  const now = Date.now();
  return (
    <>
      {error && <div className="form-error" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      <div className="board" ref={boardRef}
        onDragOver={(e) => { // scroll the board while a card is dragged near its left/right edge
          const el = boardRef.current; if (!el || !dragRef.current) return;
          const r = el.getBoundingClientRect();
          if (e.clientX > r.right - 90) el.scrollLeft += 22; else if (e.clientX < r.left + 90) el.scrollLeft -= 22;
        }}>
        {STAGES.map((s) => {
          const col = leads.filter((l) => l.stage === s.key);
          const sum = col.reduce((a, l) => a + l.value, 0);
          return (
            <section
              key={s.key}
              className={`col${over === s.key ? " over" : ""}`}
              aria-label={`${s.label}, ${col.length} leads`}
              onDragOver={(e) => { e.preventDefault(); setOver(s.key); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
              onDrop={(e) => { e.preventDefault(); drop(s.key); }}
            >
              <div className="col-head">
                <span className="dot" style={{ "--c": s.color } as React.CSSProperties} />{s.label}
                <span className="count num">{col.length}</span><span className="sum num">{sum ? compactMoney(sum) : ""}</span>
              </div>
              {col.map((l) => {
                const overdue = l.nextFollowUpAt && new Date(l.nextFollowUpAt).getTime() < now && s.open;
                return (
                  <Link
                    key={l.id} href={`/sales/leads/${l.id}`} draggable
                    className={`lead-card${dragId === l.id ? " dragging" : ""}`}
                    onDragStart={(e) => { dragRef.current = l.id; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", l.id); setTimeout(() => setDragId(l.id), 0); }}
                    onDragEnd={() => { dragRef.current = null; setDragId(null); setOver(null); }}
                  >
                    <div className="t ellip">{l.name}</div>
                    <div className="muted ellip" style={{ fontSize: 13 }}>{l.company ?? "—"}</div>
                    <div className="meta">
                      <span className="num"><b style={{ color: "var(--text)" }}>{l.value ? compactMoney(l.value) : "—"}</b>{l.priority === "HIGH" && <span className="tag-high"> ● High</span>}</span>
                      <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        {s.open && daysInStage(l.stageChangedAt) >= 7 && l.stage !== "NEW" && <span className="stuck" title="Days in this stage">{daysInStage(l.stageChangedAt)}d</span>}
                        {(l.stage === "MEETING" && l.meetingAt) || (l.stage === "ONBOARDING" && l.onboardingAt) ? <span className="muted">{shortDate((l.stage === "MEETING" ? l.meetingAt : l.onboardingAt)!)}</span> : l.nextFollowUpAt && <span className={overdue ? "overdue" : ""}>{shortDate(l.nextFollowUpAt)}</span>}
                        <Avatar name={l.owner} />
                      </span>
                    </div>
                  </Link>
                );
              })}
              {col.length === 0 && <p className="faint" style={{ textAlign: "center", padding: "24px 0", fontSize: 13 }}>Drop leads here</p>}
            </section>
          );
        })}
      </div>
      <StageDialog lead={(() => { const l = leads.find((x) => x.id === dialog?.id); return l ? { id: l.id, name: l.name, value: l.value, meetingAt: l.meetingAt, onboardingAt: l.onboardingAt } : { id: "", name: "", value: 0 }; })()} stage={dialog?.stage ?? null} onClose={() => setDialog(null)} onDone={() => { setDialog(null); router.refresh(); }} />
    </>
  );
}
