"use client";
import { useFormAction } from "@/lib/use-form-action";
import Link from "next/link";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { CAPABILITIES, CAP_GROUPS, DASHBOARDS, roleProblem, roleWarnings } from "@/lib/permissions";
import { deleteRole, duplicateRole, resetRole, saveRole } from "../access-actions";

export type RoleView = { key: string; name: string; description: string; dashboard: string; caps: string[]; isSystem: boolean; members: { id: string; name: string }[] };

export function RoleList({ roles, selected }: { roles: RoleView[]; selected: string }) {
  return (
    <nav aria-label="Roles" className="role-list">
      {roles.map((r) => (
        <Link key={r.key} href={`/sales/access?tab=roles&role=${r.key}`} className="role-item" aria-current={selected === r.key}>
          <span className="grow"><b className="ellip" style={{ display: "block", fontWeight: 500 }}>{r.name}</b>
            <span className="faint" style={{ fontSize: 12 }}>{r.members.length} {r.members.length === 1 ? "person" : "people"}{r.isSystem ? " · built-in" : ""}</span></span>
          {r.key === "ADMIN" && <Icon name="shield" size={14} />}
        </Link>
      ))}
      <Link href="/sales/access?tab=roles&role=new" className="role-item new" aria-current={selected === "new"}><Icon name="plus" size={15} /> New role</Link>
    </nav>
  );
}

export function RoleEditor({ role, roles }: { role: RoleView | null; roles: RoleView[] }) {
  const router = useRouter();
  const locked = role?.key === "ADMIN";
  const [name, setName] = useState(role?.name ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [dashboard, setDashboard] = useState(role?.dashboard ?? "REP");
  const [caps, setCaps] = useState<string[]>(role?.caps ?? []);
  const [state, action, pending] = useFormAction(saveRole);
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const problem = roleProblem({ name, dashboard, capabilities: caps });
  const warnings = roleWarnings(caps);
  const dirty = !role || name !== role.name || description !== role.description || dashboard !== role.dashboard || caps.slice().sort().join() !== role.caps.slice().sort().join();

  useEffect(() => { if (state?.ok && !role) router.push(`/sales/access?tab=roles&role=${state.key}`); else if (state?.ok) router.refresh(); }, [state, role, router]);
  const toggle = (k: string) => setCaps((c) => (c.includes(k) ? c.filter((x) => x !== k) : [...c, k]));
  const act = (fn: () => Promise<{ ok: boolean; error?: string; key?: string }>, after?: (k?: string) => void) => start(async () => { const r = await fn(); if (!r.ok) setMsg(r.error ?? "Failed"); else { setMsg(null); after?.(r.key); router.refresh(); } });

  return (
    <form onSubmit={action} className="card card-pad" style={{ display: "grid", gap: 20 }} key={role?.key ?? "new"}>
      {role && <input type="hidden" name="key" value={role.key} />}
      {!role && (
        <label className="field"><span>Start from</span>
          <select className="select" defaultValue="" onChange={(e) => { const r = roles.find((x) => x.key === e.target.value); if (r) { setCaps(r.caps); setDashboard(r.dashboard); setDescription(r.description); } }}>
            <option value="">Nothing — pick permissions myself</option>{roles.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</select></label>
      )}
      {locked && <div className="next-step"><Icon name="shield" size={14} /> The Admin role is locked. It always has full control, so the organization can never be locked out. Make a copy to experiment.</div>}
      <div className="form-grid">
        <label className="field"><span>Role name *</span><input className="input" name="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} disabled={locked} required placeholder="e.g. Team Lead" /></label>
        <label className="field"><span>Dashboard layout</span>
          <select className="select" name="dashboard" value={dashboard} onChange={(e) => setDashboard(e.target.value)} disabled={locked}>{DASHBOARDS.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}</select>
          <small className="faint">{DASHBOARDS.find((d) => d.key === dashboard)?.blurb}</small></label>
        <label className="field full"><span>Description</span><input className="input" name="description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} disabled={locked} placeholder="What is this role for?" /></label>
      </div>

      <div>
        <div className="card-title"><span>What this role can do</span><span className="faint">{caps.length} of {CAPABILITIES.length}</span></div>
        {CAP_GROUPS.map((g) => (
          <fieldset key={g} className="cap-group" disabled={locked}>
            <legend>{g}</legend>
            {CAPABILITIES.filter((c) => c.group === g).map((c) => (
              <label key={c.key} className="cap-row">
                <input type="checkbox" name="cap" value={c.key} checked={caps.includes(c.key)} onChange={() => toggle(c.key)} />
                <span><b>{c.label}</b>{"sensitive" in c && c.sensitive && <span className="badge" style={{ marginLeft: 8, padding: "0 7px", fontSize: 11 }}>sensitive</span>}<span className="muted" style={{ display: "block", fontSize: 13 }}>{c.desc}</span></span>
              </label>))}
          </fieldset>))}
      </div>

      {warnings.length > 0 && <div className="next-step warn" role="status">{warnings.map((w) => <div key={w}>• {w}</div>)}</div>}
      {(problem || (state && !state.ok) || msg) && <div className="form-error" role="alert">{problem ?? (state && !state.ok ? state.error : msg)}</div>}
      {state?.ok && !dirty && <div className="form-ok" role="status">Saved. Changes apply to everyone with this role straight away.</div>}

      {role && (
        <div>
          <div className="card-title"><span>People with this role</span><span className="faint">{role.members.length}</span></div>
          {role.members.length === 0 ? <p className="muted">Nobody yet.</p> : <p>{role.members.map((m) => m.name).join(", ")}</p>}
        </div>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {role && <button type="button" className="btn" disabled={busy} onClick={() => act(() => duplicateRole(role.key), (k) => router.push(`/sales/access?tab=roles&role=${k}`))}>Duplicate</button>}
          {role?.isSystem && !locked && <button type="button" className="btn" disabled={busy} onClick={() => { if (confirm(`Put “${role.name}” back to its built-in permissions?`)) act(() => resetRole(role.key)); }}>Reset to default</button>}
          {role && !role.isSystem && <button type="button" className="btn btn-danger" disabled={busy} title={role.members.length ? "Move its people to another role first" : undefined} onClick={() => { if (confirm(`Delete the role “${role.name}”?`)) act(() => deleteRole(role.key), () => router.push("/sales/access?tab=roles")); }}>Delete</button>}
        </span>
        {!locked && <button className="btn btn-primary" disabled={pending || !!problem || (!!role && !dirty)}>{pending ? "Saving…" : role ? "Save changes" : "Create role"}</button>}
      </div>
    </form>
  );
}
