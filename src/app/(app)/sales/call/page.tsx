import type { Metadata } from "next";
import { requireCap, userCan } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { callQueue } from "@/modules/sales/queries";
import { CallDesk, type QueueItem } from "@/modules/sales/CallDesk";
import { PageHead } from "@/modules/sales/ui";

export const metadata: Metadata = { title: "Call queue" };
export const dynamic = "force-dynamic";

export default async function CallPage() {
  const user = await requireCap("callQueue");
  const org = await getSettings();
  const q = await callQueue(user, org);
  const items: QueueItem[] = q.items.map(({ reason, lead: l }) => ({
    reason,
    lead: {
      id: l.id, name: l.name, company: l.company, city: l.city, phone: l.phone, email: l.email, source: l.source, stage: l.stage,
      priority: l.priority, value: l.value, callAttempts: l.callAttempts, notes: l.notes, doNotContact: l.doNotContact,
      nextFollowUpAt: l.nextFollowUpAt?.toISOString() ?? null, lastContactAt: l.lastContactAt?.toISOString() ?? null,
      activities: l.activities.map((a) => ({ id: a.id, type: a.type, outcome: a.outcome, body: a.body, createdAt: a.createdAt.toISOString(), user: a.user?.name ?? null })),
    },
  }));
  return (
    <div className="page" style={{ maxWidth: 1180 }}>
      <PageHead title="Call queue" sub="Due follow-ups first, then new leads, then retries. Work from the top." />
      <CallDesk items={items} stats={{ callsToday: q.callsToday, connectedToday: q.connectedToday, scheduled: q.scheduled }} />
    </div>
  );
}
