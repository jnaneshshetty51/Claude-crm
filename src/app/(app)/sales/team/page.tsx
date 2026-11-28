import type { Metadata } from "next";
import Link from "next/link";
import { requireCap, userCan } from "@/lib/auth";
import { getRoleMap } from "@/lib/roles";
import { db } from "@/lib/db";
import { OPEN_STAGES } from "@/modules/sales/constants";
import { Avatar, PageHead } from "@/modules/sales/ui";
import { Icon } from "@/components/Icon";
import { money } from "@/lib/format";
import { TargetButton } from "@/modules/sales/TargetButton";
import { teamTargets } from "@/modules/sales/targets";

export const metadata: Metadata = { title: "Team" };
export const dynamic = "force-dynamic";

export default async function TeamPage() {
  const me = await requireCap("seeTeam");
  const targets = await teamTargets();
  const [users, open, won] = await Promise.all([
    db.user.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }] }),
    db.lead.groupBy({ by: ["ownerId"], where: { archivedAt: null, stage: { in: OPEN_STAGES } }, _count: true, _sum: { value: true } }),
    db.$queryRaw<{ ownerId: string; n: bigint; s: bigint }[]>`SELECT l."ownerId", COUNT(DISTINCT p."leadId") AS n, SUM(p.amount) AS s FROM "Payment" p JOIN "Lead" l ON l.id = p."leadId" WHERE p."voidedAt" IS NULL AND l."archivedAt" IS NULL GROUP BY l."ownerId"`,
  ]);
  const roles = await getRoleMap();
  const canTarget = userCan(me, "manage");
  const frontline = (role: string) => { const c = roles.get(role)?.capabilities ?? []; return c.includes("ownLeads") && !c.includes("manage"); };
  return (
    <div className="page">
      <PageHead title="Team" sub="How each person is doing, and this month’s targets">{userCan(me, "admin") && <Link className="btn" href="/sales/access"><Icon name="shield" size={15} /> Users &amp; access</Link>}</PageHead>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Person</th><th>Role</th><th>Number</th><th>Open leads</th><th>Pipeline</th><th>Paid (all time)</th><th>Month target</th></tr></thead>
          <tbody>
            {users.map((u) => {
              const o = open.find((x) => x.ownerId === u.id), w = won.find((x) => x.ownerId === u.id);
              return (
                <tr key={u.id} style={{ opacity: u.active ? 1 : 0.5 }}>
                  <td><span style={{ display: "inline-flex", gap: 12, alignItems: "center" }}><Avatar name={u.name} /><span><span className="primary">{u.name}</span><div className="secondary">{u.email}</div></span></span></td>
                  <td>{roles.get(u.role)?.name ?? u.role}{!u.active && <span className="faint"> · inactive</span>}</td>
                  <td className="muted num">{u.phone ?? "—"}</td>
                  <td className="num">{o?._count ?? 0}</td>
                  <td className="num">{money(o?._sum.value ?? 0)}</td>
                  <td className="num">{Number(w?.n ?? 0)} · {money(Number(w?.s ?? 0))}</td>
                  <td className="muted" style={{ fontSize: 13 }}>{frontline(u.role) ? (<span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>{(() => { const t = targets.get(u.id); return t && (t.callsPerDay || t.meetings || t.revenue) ? `${t.callsPerDay}/day · ${t.meetings} mtgs · ${money(t.revenue)}` : <span className="faint">not set</span>; })()}{canTarget && <TargetButton userId={u.id} name={u.name} current={targets.get(u.id) ?? { callsPerDay: 0, meetings: 0, revenue: 0 }} />}</span>) : <span className="faint">—</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
