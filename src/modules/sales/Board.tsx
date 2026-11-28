"use client";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { STAGES } from "./constants";
import { useOrg } from "@/components/OrgProvider";
import { changeStage } from "./actions";
import { compactMoney, shortDate } from "@/lib/format";
import { Modal } from "@/components/Modal";
import { Avatar } from "./ui";

export type BoardLead = {
  id: string; name: string; company: string | null; stage: string; value: number; priority: string;
  owner: string | null; nextFollowUpAt: string | null;
};

export function Board({ initial }: { initial: BoardLead[] }) {
  const router = useRouter();
  const org = useOrg();
  const [leads, setLeads] = useState(initial);
  const [dragId, setDragId] = useState<string | null>(null);
  const dragRef = useRef<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [lostFor, setLostFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const [prevInitial, setPrevInitial] = useState(initial);
  if (initial !== prevInitial) { setPrevInitial(initial); setLeads(initial); }

  function move(id: string, stage: string, lostReason?: string) {
    const before = leads;
    setLeads((ls) => ls.map((l) => (l.id === id ? { ...l, stage } : l)));
    setError(null);
    start(async () => {
      const r = await changeStage(id, stage, lostReason);
      if (!r.ok) { setLeads(before); setError(r.error); } else router.refresh();
    });
  }

  function drop(stage: string) {
    const id = dragRef.current;
    dragRef.current = null; setDragId(null); setOver(null);
    if (!id) return;
    const lead = leads.find((l) => l.id === id);
    if (!lead || lead.stage === stage) return;
    if (stage === "LOST") setLostFor(id); else move(id, stage);
  }

  const now = Date.now();
  return (
    <>
      {error && <div className="form-error" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      <div className="board">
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
                        {l.nextFollowUpAt && <span className={overdue ? "overdue" : ""}>{shortDate(l.nextFollowUpAt)}</span>}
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
      <Modal open={!!lostFor} onClose={() => setLostFor(null)} title="Mark as lost">
        <form action={(fd) => { const id = lostFor!; setLostFor(null); move(id, "LOST", String(fd.get("reason"))); }}>
          <label className="field"><span>Why was this lead lost?</span>
            <select className="select" name="reason" defaultValue="" required>
              <option value="" disabled>Choose a reason</option>
              {org.lostReasons.map((r) => <option key={r}>{r}</option>)}
            </select></label>
          <div className="modal-foot"><button type="button" className="btn" onClick={() => setLostFor(null)}>Cancel</button><button className="btn btn-primary">Mark lost</button></div>
        </form>
      </Modal>
    </>
  );
}
