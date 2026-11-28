import Link from "next/link";
import type { Metadata } from "next";
import { requireUser, isManager, sessionUserFromRow, userCan, type SessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getRoleMap } from "@/lib/roles";
import { listUsers } from "@/modules/sales/queries";
import { ViewAs } from "@/modules/sales/ViewAs";
import { AdminDashboard, FinanceDashboard, LeadOpsDashboard, ManagerDashboard, OnboardingDashboard, RepDashboard } from "@/modules/sales/dashboards/RoleDashboards";

export const metadata: Metadata = { title: "Overview" };
export const dynamic = "force-dynamic";

/**
 * Everyone lands here and sees the dashboard layout their role is set to. Admins and managers can also open
 * anyone's dashboard with ?as=<person> (read-only) to see exactly what that person sees.
 */
export default async function SalesHome({ searchParams }: { searchParams: Promise<{ as?: string }> }) {
  const viewer = await requireUser();
  const sp = await searchParams;
  const roles = await getRoleMap();
  // managers can look at anyone except administrators (unless they are one)
  const viewable = (role: string) => userCan(viewer, "admin") || !roles.get(role)?.capabilities.includes("admin");

  let subject: SessionUser = viewer;
  let viewingAs = false;
  let others: { id: string; name: string; role: string }[] = [];
  if (isManager(viewer)) {
    const all = await db.user.findMany({ where: { active: true, id: { not: viewer.id } }, orderBy: [{ role: "asc" }, { name: "asc" }], select: { id: true, name: true, role: true } });
    others = all.filter((p) => viewable(p.role)).map((p) => ({ ...p, role: roles.get(p.role)?.name ?? p.role }));
    if (sp.as && sp.as !== viewer.id) {
      const t = await db.user.findFirst({ where: { id: sp.as, active: true } });
      if (t && viewable(t.role)) { subject = await sessionUserFromRow({ ...t, mustChangePassword: false }); viewingAs = true; await audit(viewer, "dashboard.viewed_as", "user", t.id, { name: t.name }); }
    }
  }
  const users = await listUsers();

  return (
    <div className="page">
      {isManager(viewer) && (
        <div className={viewingAs ? "viewing" : ""} style={viewingAs ? undefined : { display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
          {viewingAs && <span><b>Viewing {subject.name}’s dashboard</b> <span className="muted">· {subject.roleName} · read-only</span></span>}
          <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
            {viewingAs && <Link className="btn btn-sm" href="/sales">Back to mine</Link>}
            <ViewAs people={others} current={viewingAs ? subject.id : undefined} />
          </span>
        </div>
      )}
      {subject.dashboard === "ADMIN" && <AdminDashboard u={subject} />}
      {subject.dashboard === "MANAGER" && <ManagerDashboard u={subject} users={users} range={30} onViewAs={isManager(viewer)} />}
      {subject.dashboard === "LEAD_OPS" && <LeadOpsDashboard u={subject} />}
      {subject.dashboard === "REP" && <RepDashboard u={subject} users={users} readOnly={viewingAs} />}
      {subject.dashboard === "ONBOARDING" && <OnboardingDashboard u={subject} />}
      {subject.dashboard === "FINANCE" && <FinanceDashboard u={subject} />}
    </div>
  );
}
