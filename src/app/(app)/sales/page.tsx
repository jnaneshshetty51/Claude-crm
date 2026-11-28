import Link from "next/link";
import type { Metadata } from "next";
import { requireUser, isManager, type SessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { roleLabel, type Role } from "@/lib/permissions";
import { listUsers } from "@/modules/sales/queries";
import { ViewAs } from "@/modules/sales/ViewAs";
import { AdminDashboard, FinanceDashboard, LeadOpsDashboard, ManagerDashboard, OnboardingDashboard, RepDashboard } from "@/modules/sales/dashboards/RoleDashboards";

export const metadata: Metadata = { title: "Overview" };
export const dynamic = "force-dynamic";

/**
 * Everyone lands here and sees the dashboard for their role. Admins and managers can also open
 * anyone's dashboard with ?as=<person> (read-only) to see exactly what that person sees.
 */
export default async function SalesHome({ searchParams }: { searchParams: Promise<{ as?: string }> }) {
  const viewer = await requireUser();
  const sp = await searchParams;

  let subject: SessionUser = viewer;
  let viewingAs = false;
  let others: { id: string; name: string; role: string }[] = [];
  if (isManager(viewer)) {
    others = (await db.user.findMany({ where: { active: true, id: { not: viewer.id }, ...(viewer.role === "ADMIN" ? {} : { role: { not: "ADMIN" } }) }, orderBy: [{ role: "asc" }, { name: "asc" }], select: { id: true, name: true, role: true } }))
      .map((p) => ({ ...p, role: roleLabel(p.role) }));
    if (sp.as && sp.as !== viewer.id) {
      const t = await db.user.findFirst({ where: { id: sp.as, active: true, ...(viewer.role === "ADMIN" ? {} : { role: { not: "ADMIN" } }) } });
      if (t) { subject = { id: t.id, name: t.name, email: t.email, role: t.role as Role, phone: t.phone, mustChangePassword: false }; viewingAs = true; }
    }
  }
  const users = await listUsers();

  return (
    <div className="page">
      {isManager(viewer) && (
        <div className={viewingAs ? "viewing" : ""} style={viewingAs ? undefined : { display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
          {viewingAs && <span><b>Viewing {subject.name}’s dashboard</b> <span className="muted">· {roleLabel(subject.role)} · read-only</span></span>}
          <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
            {viewingAs && <Link className="btn btn-sm" href="/sales">Back to mine</Link>}
            <ViewAs people={others} current={viewingAs ? subject.id : undefined} />
          </span>
        </div>
      )}
      {subject.role === "ADMIN" && <AdminDashboard u={subject} />}
      {subject.role === "MANAGER" && <ManagerDashboard u={subject} users={users} range={30} onViewAs={isManager(viewer)} />}
      {subject.role === "LEAD_OPS" && <LeadOpsDashboard u={subject} />}
      {subject.role === "REP" && <RepDashboard u={subject} users={users} readOnly={viewingAs} />}
      {subject.role === "ONBOARDING" && <OnboardingDashboard u={subject} />}
      {subject.role === "FINANCE" && <FinanceDashboard u={subject} />}
    </div>
  );
}
