import { requireUser } from "@/lib/auth";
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
    db.user.findMany({ where: { active: true, role: { in: ["ADMIN", "MANAGER", "REP", "ONBOARDING"] } }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true } }),
  ]);
  return (
    <OrgProvider value={{ sources: org.sources, lostReasons: org.lostReasons, defaultCountryCode: org.defaultCountryCode, hasSmtp: !!process.env.SMTP_HOST, noAnswerRetryHours: org.noAnswerRetryHours, maxCallAttempts: org.maxCallAttempts, people }}>
      <MessagingProvider value={{ templates: templates as never, me: { name: user.name, email: user.email, phone: user.phone }, orgName: org.orgName, waStatus: wa?.status ?? "DISCONNECTED" }}>
        <Shell user={{ name: user.name, role: user.role }} orgName={org.orgName} unread={unread}>{children}</Shell>
      </MessagingProvider>
    </OrgProvider>
  );
}
