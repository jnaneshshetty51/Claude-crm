import { db } from "@/lib/db";
import { getUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Follow-ups that came due in the last 2 hours for the signed-in user. Polled by the app shell. */
export async function GET() {
  const u = await getUser();
  if (!u || u.mustChangePassword) return Response.json([], { status: 401 });
  const now = new Date();
  const soon = new Date(now.getTime() + 15 * 60_000); // meetings & onboarding calls remind 15 minutes ahead
  const tasks = await db.task.findMany({
    where: {
      doneAt: null, lead: { ownerId: u.id, archivedAt: null },
      OR: [
        { kind: "FOLLOW_UP", dueAt: { lte: now, gte: new Date(now.getTime() - 2 * 3_600_000) } },
        { kind: { in: ["MEETING", "ONBOARDING"] }, dueAt: { lte: soon, gte: new Date(now.getTime() - 2 * 3_600_000) } },
      ],
    },
    orderBy: { dueAt: "asc" }, take: 5, select: { id: true, title: true, kind: true, dueAt: true, lead: { select: { id: true, name: true } } },
  });
  return Response.json(tasks.map((t) => ({ id: t.id, title: t.title, kind: t.kind, dueAt: t.dueAt, leadId: t.lead.id, leadName: t.lead.name })));
}
