import Link from "next/link";
import { paceLabel } from "./pace";

type State = "none" | "done" | "on" | "slightly" | "behind";

export function Kpi({ label, value, sub, href, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; href?: string; tone?: "good" | "warn" | "bad" }) {
  const body = (<><div className="label">{label}</div><div className={`value num ${tone === "bad" ? "down" : tone === "good" ? "up" : ""}`}>{value}</div>{sub && <span className="delta faint">{sub}</span>}</>);
  return href ? <Link href={href} className="card kpi kpi-link">{body}</Link> : <div className="card kpi">{body}</div>;
}

export function Progress({ pct, state, label }: { pct: number; state: State; label?: string }) {
  return (
    <div className="progress" role="img" aria-label={label ?? `${pct}%`}>
      <span className="progress-fill" data-state={state} style={{ width: `${Math.min(100, pct)}%` }} />
    </div>
  );
}

/** A labelled progress row: "Calls today · 42 / 60 · On pace". */
export function Goal({ label, actual, target, fmt = (n: number) => String(n), pct, state, note }: { label: string; actual: number; target: number; fmt?: (n: number) => string; pct: number; state: State; note?: string }) {
  return (
    <div className="goal">
      <div className="goal-head"><span>{label}</span><span className="num"><b>{fmt(actual)}</b>{target ? <span className="faint"> / {fmt(target)}</span> : null}</span></div>
      <Progress pct={pct} state={state} label={`${label}: ${pct}%`} />
      <div className="goal-foot"><span className={`pace ${state}`}>{paceLabel[state]}</span>{note && <span className="faint">{note}</span>}</div>
    </div>
  );
}

export function Panel({ title, aside, href, hrefLabel = "See all", children, style }: { title: string; aside?: React.ReactNode; href?: string; hrefLabel?: string; children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <section className="card card-pad" aria-label={title} style={style}>
      <div className="card-title"><span>{title}</span>{href ? <Link href={href}>{hrefLabel}</Link> : aside ? <span className="faint">{aside}</span> : null}</div>
      {children}
    </section>
  );
}

export const Quiet = ({ children }: { children: React.ReactNode }) => <p className="muted" style={{ padding: "10px 0" }}>{children}</p>;

/** A line in an attention list: red dot when something needs doing, green tick when all clear. */
export function Alert({ n, text, href, good }: { n: number; text: string; href?: string; good?: string }) {
  const clear = n === 0;
  const inner = (<><span className="dot" style={{ "--c": clear ? "var(--green)" : "var(--red)" } as React.CSSProperties} /><span className="grow">{clear ? good ?? "All clear" : <><b>{n}</b> {text}</>}</span></>);
  return href && !clear ? <Link href={href} className="list-row">{inner}</Link> : <div className="list-row">{inner}</div>;
}
