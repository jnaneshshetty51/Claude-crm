import type { Metadata } from "next";
import { requireManager } from "@/lib/auth";
import { db } from "@/lib/db";
import { OPEN_STAGES } from "@/modules/sales/constants";
import { Avatar, PageHead } from "@/modules/sales/ui";
import { AddPerson, RoleControls } from "@/modules/sales/TeamPanel";
import { money } from "@/lib/format";

export const metadata: Metadata = { title: "Team" };
export const dynamic = "force-dynamic";

export default async function TeamPage() {
  const me = await requireManager();
  const [users, open, won] = await Promise.all([
    db.user.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }] }),
    db.lead.groupBy({ by: ["ownerId"], where: { archivedAt: null, stage: { in: OPEN_STAGES } }, _count: true, _sum: { value: true } }),
    db.$queryRaw<{ ownerId: string; n: bigint; s: bigint }[]>`SELECT l."ownerId", COUNT(DISTINCT p."leadId") AS n, SUM(p.amount) AS s FROM "Payment" p JOIN "Lead" l ON l.id = p."leadId" WHERE p."voidedAt" IS NULL AND l."archivedAt" IS NULL GROUP BY l."ownerId"`,
  ]);
  const isAdmin = me.role === "ADMIN";
  return (
    <div className="page">
      <PageHead title="Team" sub="People with access to the Sales module">{isAdmin && <AddPerson />}</PageHead>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Person</th><th>Role</th><th>Number</th><th>Open leads</th><th>Pipeline</th><th>Paid (all time)</th>{isAdmin && <th aria-label="Manage" />}</tr></thead>
          <tbody>
            {users.map((u) => {
              const o = open.find((x) => x.ownerId === u.id), w = won.find((x) => x.ownerId === u.id);
              return (
                <tr key={u.id} style={{ opacity: u.active ? 1 : 0.5 }}>
                  <td><span style={{ display: "inline-flex", gap: 12, alignItems: "center" }}><Avatar name={u.name} /><span><span className="primary">{u.name}</span><div className="secondary">{u.email}</div></span></span></td>
                  <td>{u.role[0] + u.role.slice(1).toLowerCase()}{!u.active && <span className="faint"> · inactive</span>}</td>
                  <td className="muted num">{u.phone ?? "—"}</td>
                  <td className="num">{o?._count ?? 0}</td>
                  <td className="num">{money(o?._sum.value ?? 0)}</td>
                  <td className="num">{Number(w?.n ?? 0)} · {money(Number(w?.s ?? 0))}</td>
                  {isAdmin && <td style={{ textAlign: "right" }}><RoleControls id={u.id} name={u.name} role={u.role} active={u.active} phone={u.phone} isMe={u.id === me.id} /></td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
