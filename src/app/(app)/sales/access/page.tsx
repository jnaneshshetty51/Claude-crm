import Link from "next/link";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { getRoleMap } from "@/lib/roles";
import { CAPABILITIES, SENSITIVE_CAPS } from "@/lib/permissions";
import { PageHead, Avatar } from "@/modules/sales/ui";
import { AddPerson, UsersTable, type AccessUser } from "@/modules/sales/access/UsersTable";
import { RoleEditor, RoleList, type RoleView } from "@/modules/sales/access/RoleEditor";
import { Alert, Panel } from "@/modules/sales/dashboards/widgets";

export const metadata: Metadata = { title: "Users & access" };
export const dynamic = "force-dynamic";

const TABS = [["users", "People"], ["roles", "Roles & permissions"], ["review", "Access review"]] as const;

export default async function AccessPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; role?: string; status?: string }> }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const tab = (TABS.some(([k]) => k === sp.tab) ? sp.tab : "users") as "users" | "roles" | "review";
  const [roleMap, rows] = await Promise.all([getRoleMap(), db.user.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }] })]);
  const roleList = [...roleMap.values()];
  const roleOptions = roleList.map((r) => ({ key: r.key, name: r.name, description: r.description }));
  const members = (key: string) => rows.filter((u) => u.role === key && u.active).map((u) => ({ id: u.id, name: u.name }));
  const roleViews: RoleView[] = roleList.map((r) => ({ key: r.key, name: r.name, description: r.description, dashboard: r.dashboard, caps: r.capabilities, isSystem: r.isSystem, members: members(r.key) }));
  const now = Date.now();

  return (
    <div className="page">
      <PageHead title="Users & access" sub="Decide who is in the CRM and exactly what each person can do.">
        {tab === "users" && <AddPerson roles={roleOptions} />}
      </PageHead>
      <nav className="segmented" aria-label="Sections" style={{ marginBottom: 18 }}>
        {TABS.map(([k, l]) => <Link key={k} href={`/sales/access?tab=${k}`} aria-current={tab === k}>{l}</Link>)}
      </nav>

      {tab === "users" && (() => {
        const q = (sp.q ?? "").toLowerCase();
        const list = rows.filter((u) => (!q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)) && (!sp.role || u.role === sp.role) && (!sp.status || (sp.status === "active" ? u.active : !u.active)));
        const users: AccessUser[] = list.map((u) => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, roleName: roleMap.get(u.role)?.name ?? u.role, active: u.active, lastLoginAt: u.lastLoginAt?.toISOString() ?? null, mustChange: u.mustChangePassword, isMe: u.id === me.id }));
        return (
          <div className="card" style={{ overflow: "hidden" }}>
            <form className="toolbar" role="search">
              <input type="hidden" name="tab" value="users" />
              <label className="search"><span className="sr-only">Search people</span><input name="q" defaultValue={sp.q} placeholder="Search name or email" /></label>
              <select className="select" name="role" defaultValue={sp.role ?? ""} style={{ width: "auto", height: 36 }} aria-label="Role"><option value="">All roles</option>{roleOptions.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</select>
              <select className="select" name="status" defaultValue={sp.status ?? ""} style={{ width: "auto", height: 36 }} aria-label="Status"><option value="">Active &amp; inactive</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
              <button className="btn">Filter</button>
              <span className="faint" style={{ marginLeft: "auto" }}>{list.length} of {rows.length}</span>
            </form>
            <UsersTable users={users} roles={roleOptions} />
          </div>
        );
      })()}

      {tab === "roles" && (() => {
        const selectedKey = sp.role === "new" ? "new" : roleViews.some((r) => r.key === sp.role) ? sp.role! : "MANAGER";
        const selected = selectedKey === "new" ? null : roleViews.find((r) => r.key === selectedKey) ?? null;
        return (
          <div className="access">
            <RoleList roles={roleViews} selected={selectedKey} />
            <RoleEditor role={selected} roles={roleViews} key={selectedKey} />
          </div>
        );
      })()}

      {tab === "review" && (() => {
        const active = rows.filter((u) => u.active);
        const withCap = (cap: string) => active.filter((u) => roleMap.get(u.role)?.capabilities.includes(cap as never));
        const admins = withCap("admin");
        const never = active.filter((u) => !u.lastLoginAt);
        const stale = active.filter((u) => u.lastLoginAt && now - u.lastLoginAt.getTime() > 30 * 86_400_000);
        const temp = active.filter((u) => u.lastLoginAt && u.mustChangePassword);
        const holders = [...new Set([...SENSITIVE_CAPS, "manage" as const])];
        return (
          <div style={{ display: "grid", gap: 16 }}>
            <div className="grid-eq">
              <Panel title="Access health">
                <Alert n={admins.length === 1 ? 1 : 0} text="administrator only — add a second so you can never be locked out." href="/sales/access?tab=users" good={`${admins.length} administrators`} />
                <Alert n={never.length} text={`${never.length === 1 ? "person has" : "people have"} never signed in`} href="/sales/access?tab=users" good="Everyone has signed in" />
                <Alert n={stale.length} text="haven’t signed in for 30+ days — still need access?" href="/sales/access?tab=users" good="Everyone has signed in recently" />
                <Alert n={temp.length} text="still on a temporary password" good="No temporary passwords left" />
              </Panel>
              <Panel title="Roles in use">
                {roleList.map((r) => (<Link key={r.key} href={`/sales/access?tab=roles&role=${r.key}`} className="list-row"><span className="grow">{r.name}{r.isSystem ? <span className="faint"> · built-in</span> : null}</span><b className="num">{members(r.key).length}</b></Link>))}
              </Panel>
            </div>

            <section className="card card-pad" aria-label="Who can">
              <div className="card-title"><span>Who can do the sensitive things</span><span className="faint">active people only</span></div>
              <div className="grid-eq" style={{ marginBottom: 0 }}>
                {holders.map((cap) => {
                  const def = CAPABILITIES.find((c) => c.key === cap)!; const who = withCap(cap);
                  return (
                    <div key={cap} style={{ padding: "10px 0" }}>
                      <div style={{ fontWeight: 600 }}>{def.label} <span className="faint num" style={{ fontWeight: 400 }}>· {who.length}</span></div>
                      <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>{def.desc}</div>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{who.length === 0 ? <span className="faint">Nobody</span> : who.map((u) => <span key={u.id} className="badge" style={{ gap: 6 }}><Avatar name={u.name} />{u.name.split(" ")[0]}<span className="faint">{roleMap.get(u.role)?.name}</span></span>)}</div>
                    </div>);
                })}
              </div>
            </section>

            <section className="card" style={{ overflow: "hidden" }} aria-label="Permission matrix">
              <div className="card-pad" style={{ paddingBottom: 0 }}><div className="card-title">Permission matrix <span className="faint">what each role allows</span></div></div>
              <div className="table-wrap"><table className="matrix">
                <thead><tr><th>Permission</th>{roleList.map((r) => <th key={r.key}><Link className="link" href={`/sales/access?tab=roles&role=${r.key}`}>{r.name}</Link></th>)}</tr></thead>
                <tbody>{CAPABILITIES.map((c) => (
                  <tr key={c.key}><td title={c.desc}>{c.label}{"sensitive" in c && c.sensitive ? <span className="faint"> ●</span> : null}</td>{roleList.map((r) => <td key={r.key} className={r.capabilities.includes(c.key) ? "yes" : "no"}>{r.capabilities.includes(c.key) ? "✓" : "–"}</td>)}</tr>))}
                </tbody></table></div>
              <p className="faint" style={{ padding: "10px 16px 14px", fontSize: 12 }}>● sensitive permission · <Link className="link" href="/sales/audit">Open the audit log</Link> to see every access change.</p>
            </section>
          </div>
        );
      })()}
    </div>
  );
}
