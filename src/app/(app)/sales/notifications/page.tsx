import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHead } from "@/modules/sales/ui";
import { NotificationList } from "@/modules/sales/NotificationList";

export const metadata: Metadata = { title: "Notifications" };
export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const u = await requireUser();
  const rows = await db.notification.findMany({ where: { userId: u.id }, orderBy: { createdAt: "desc" }, take: 60 });
  return (
    <div className="page" style={{ maxWidth: 760 }}>
      <PageHead title="Notifications" />
      <NotificationList items={rows.map((n) => ({ id: n.id, title: n.title, body: n.body, href: n.href, read: !!n.readAt, createdAt: n.createdAt.toISOString() }))} />
    </div>
  );
}
