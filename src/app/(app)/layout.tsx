import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { Shell } from "@/components/Shell";
import { OrgProvider } from "@/components/OrgProvider";
import { db } from "@/lib/db";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const [org, unread] = await Promise.all([getSettings(), db.notification.count({ where: { userId: user.id, readAt: null } })]);
  return (
    <OrgProvider value={{ sources: org.sources, lostReasons: org.lostReasons, defaultCountryCode: org.defaultCountryCode, hasSmtp: !!process.env.SMTP_HOST, noAnswerRetryHours: org.noAnswerRetryHours, maxCallAttempts: org.maxCallAttempts }}>
      <Shell user={{ name: user.name, role: user.role }} orgName={org.orgName} unread={unread}>{children}</Shell>
    </OrgProvider>
  );
}
