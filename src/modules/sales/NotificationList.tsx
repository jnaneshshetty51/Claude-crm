"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { markAllRead, markRead } from "./notification-actions";
import { relTime } from "@/lib/format";

export type N = { id: string; title: string; body: string | null; href: string | null; read: boolean; createdAt: string };

export function NotificationList({ items }: { items: N[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [perm, setPerm] = useState<string>("unsupported");
  useEffect(() => { if (typeof Notification !== "undefined") setPerm(Notification.permission); }, []);
  const unread = items.filter((i) => !i.read).length;
  return (
    <>
      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        <button className="btn btn-sm" disabled={!unread || pending} onClick={() => start(async () => { await markAllRead(); router.refresh(); })}>Mark all as read</button>
        {perm === "default" && <button className="btn btn-sm" onClick={async () => setPerm(await Notification.requestPermission())}>Enable desktop alerts for follow-ups</button>}
        {perm === "granted" && <span className="faint" style={{ alignSelf: "center", fontSize: 12 }}>Desktop alerts on</span>}
      </div>
      <div className="card card-pad">
        {items.length === 0 && <p className="muted" style={{ padding: "24px 0", textAlign: "center" }}>Nothing yet. You’ll see new lead assignments here.</p>}
        {items.map((n) => (
          <div key={n.id} className="list-row" style={{ cursor: n.href ? "pointer" : "default" }}
            onClick={() => start(async () => { if (!n.read) await markRead(n.id); if (n.href) router.push(n.href); else router.refresh(); })}>
            <span className="dot" style={{ "--c": n.read ? "transparent" : "var(--accent)" } as React.CSSProperties} />
            <span className="grow"><b style={{ fontWeight: n.read ? 400 : 600 }}>{n.title}</b>{n.body && <span className="muted"> · {n.body}</span>}</span>
            <span className="faint" style={{ fontSize: 12 }} suppressHydrationWarning>{relTime(n.createdAt)}</span>
          </div>
        ))}
      </div>
    </>
  );
}
