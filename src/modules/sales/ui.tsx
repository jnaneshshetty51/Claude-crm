import { stageMeta } from "./constants";
import { initials } from "@/lib/format";

export function StageBadge({ stage }: { stage: string }) {
  const s = stageMeta(stage);
  return <span className="badge"><span className="dot" style={{ "--c": s.color } as React.CSSProperties} />{s.label}</span>;
}

export function Avatar({ name, large }: { name?: string | null; large?: boolean }) {
  return <span className={`avatar${large ? " lg" : ""}`} title={name ?? "Unassigned"}>{name ? initials(name) : "—"}</span>;
}

export function Delta({ now, prev }: { now: number; prev: number }) {
  if (!prev && !now) return <span className="delta faint">No change</span>;
  if (!prev) return <span className="delta up">New this period</span>;
  const p = Math.round(((now - prev) / prev) * 100);
  if (p === 0) return <span className="delta faint">Same as previous</span>;
  return <span className={`delta ${p > 0 ? "up" : "down"}`}>{p > 0 ? "↑" : "↓"} {Math.abs(p)}% vs previous</span>;
}

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <header className="page-head">
      <div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
      {children && <div className="head-actions">{children}</div>}
    </header>
  );
}
