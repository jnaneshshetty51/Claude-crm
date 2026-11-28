import { requireUser } from "@/lib/auth";
import { getRoleMap, rolesWith } from "@/lib/roles";
import { getSettings } from "@/lib/settings";
import { Shell } from "@/components/Shell";
import { OrgProvider } from "@/components/OrgProvider";
import { MessagingProvider } from "@/components/MessagingProvider";
import { db } from "@/lib/db";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const [org, unread, templates, wa, people] = await Promise.all([
    getSettings(),
    db.notification.count({ where: { userId: user.id, readAt: null } }),
    db.messageTemplate.findMany({ where: { active: true }, orderBy: [{ channel: "asc" }, { name: "asc" }], select: { id: true, channel: true, name: true, subject: true, body: true } }),
    db.waSession.findUnique({ where: { userId: user.id }, select: { status: true } }),
    rolesWith("ownLeads").then((keys) => db.user.findMany({ where: { active: true, role: { in: keys } }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true } })),
  ]);
  const roleMap = await getRoleMap();
  const roleNames = Object.fromEntries([...roleMap.values()].map((r) => [r.key, r.name]));
  return (
    <OrgProvider value={{ sources: org.sources, lostReasons: org.lostReasons, defaultCountryCode: org.defaultCountryCode, hasSmtp: !!process.env.SMTP_HOST, noAnswerRetryHours: org.noAnswerRetryHours, maxCallAttempts: org.maxCallAttempts, people: people.map((p) => ({ ...p, roleName: roleNames[p.role] ?? p.role })), roleNames }}>
      <MessagingProvider value={{ templates: templates as never, me: { name: user.name, email: user.email, phone: user.phone }, orgName: org.orgName, waStatus: wa?.status ?? "DISCONNECTED" }}>
        <Shell user={{ name: user.name, roleName: user.roleName, caps: user.caps }} orgName={org.orgName} unread={unread}>{children}</Shell>
      </MessagingProvider>
    </OrgProvider>
  );
}
