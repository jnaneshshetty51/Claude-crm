"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

type R = { id: string; title: string; kind: string; leadId: string; leadName: string };
const KEY = "crm_reminded";

/** Polls for follow-ups that just came due; shows an in-app toast and (if allowed) a desktop notification. */
export function ReminderWatcher() {
  const [toasts, setToasts] = useState<R[]>([]);
  const seen = useRef<Set<string>>(new Set());

  useEffect(() => {
    try { seen.current = new Set(JSON.parse(localStorage.getItem(KEY) ?? "[]")); } catch { /* private mode */ }
    let alive = true;
    async function poll() {
      try {
        const res = await fetch("/api/reminders", { cache: "no-store" });
        if (!res.ok || !alive) return;
        const list: R[] = await res.json();
        const fresh = list.filter((r) => !seen.current.has(r.id));
        if (!fresh.length) return;
        fresh.forEach((r) => seen.current.add(r.id));
        try { localStorage.setItem(KEY, JSON.stringify([...seen.current].slice(-200))); } catch { /* ignore */ }
        setToasts((t) => [...t, ...fresh].slice(-3));
        if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) {
          fresh.forEach((r) => new Notification(r.kind === "FOLLOW_UP" ? `Follow-up due: ${r.leadName}` : `${r.kind === "MEETING" ? "Meeting" : "Onboarding call"} soon: ${r.leadName}`, { body: r.title, tag: r.id }));
        }
      } catch { /* offline — try again next tick */ }
    }
    poll();
    const t = setInterval(poll, 60_000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  if (!toasts.length) return null;
  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((r) => (
        <div key={r.id} className="toast-card">
          <div><b>{r.kind === "FOLLOW_UP" ? "Follow-up due" : r.kind === "MEETING" ? "Meeting starting soon" : "Onboarding call starting soon"}</b><div className="muted ellip">{r.leadName} · {r.title}</div></div>
          <Link className="btn btn-sm btn-primary" href={`/sales/leads/${r.leadId}`} onClick={() => setToasts((t) => t.filter((x) => x.id !== r.id))}>Open</Link>
          <button className="btn btn-sm btn-icon" aria-label="Dismiss" onClick={() => setToasts((t) => t.filter((x) => x.id !== r.id))}>✕</button>
        </div>
      ))}
    </div>
  );
}
