import { db } from "@/lib/db";
import { getUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Follow-ups that came due in the last 2 hours for the signed-in user. Polled by the app shell. */
export async function GET() {
  const u = await getUser();
  if (!u || u.mustChangePassword) return Response.json([], { status: 401 });
  const now = new Date();
  const tasks = await db.task.findMany({
    where: { doneAt: null, dueAt: { lte: now, gte: new Date(now.getTime() - 2 * 3_600_000) }, lead: { ownerId: u.id, archivedAt: null } },
    orderBy: { dueAt: "asc" }, take: 5, select: { id: true, title: true, dueAt: true, lead: { select: { id: true, name: true } } },
  });
  return Response.json(tasks.map((t) => ({ id: t.id, title: t.title, leadId: t.lead.id, leadName: t.lead.name })));
}
