import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { isManager, userCan, type SessionUser } from "@/lib/auth";
import { canSeeLead } from "./server";
import { rolesWith } from "@/lib/roles";
import { addDays, startOfDay } from "@/lib/tz";
import { CONNECTED_OUTCOMES, OPEN_STAGES, STAGES } from "./constants";
import { paymentScope } from "./payments";
import type { OrgSettings } from "@/lib/settings";

/** Every lead query goes through this: reps see only their own leads, archived leads are hidden. */
export const leadScope = (u: SessionUser): Prisma.LeadWhereInput => {
  if (userCan(u, "seeAllLeads")) return { archivedAt: null };
  // people who work leads: their own, plus leads where they were given a meeting / onboarding call
  if (userCan(u, "workLeads")) return { archivedAt: null, OR: [{ ownerId: u.id }, { tasks: { some: { assigneeId: u.id, kind: { in: ["MEETING", "ONBOARDING"] } } } }] };
  // payment people: only the leads that have a payment (read-only context for verifying it)
  if (userCan(u, "seePayments") || userCan(u, "verifyPayments")) return { archivedAt: null, payments: { some: { voidedAt: null } } };
  return { archivedAt: null, id: "__no_access__" };
};

/** Follow-ups, meetings and onboarding calls this person is responsible for (managers: everyone's). */
export const taskScope = (u: SessionUser): Prisma.TaskWhereInput =>
  isManager(u) ? { lead: { archivedAt: null } } : { lead: { archivedAt: null }, OR: [{ assigneeId: u.id }, { lead: { ownerId: u.id } }] };

export const PAGE_SIZE = 25;
const PRIORITY_RANK: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

export type LeadFilters = { q?: string; stage?: string; source?: string; owner?: string; view?: string; batch?: string; page?: number };

export const VIEWS = [
  { key: "", label: "All" },
  { key: "untouched", label: "Untouched" },
  { key: "overdue", label: "Overdue" },
  { key: "stale", label: "No contact 7d" },
  { key: "stuck", label: "Stuck 7d+" },
  { key: "hot", label: "High priority" },
] as const;

export function leadWhere(u: SessionUser, f: LeadFilters): Prisma.LeadWhereInput {
  const where: Prisma.LeadWhereInput = { ...leadScope(u) };
  const and: Prisma.LeadWhereInput[] = [];
  if (f.q) {
    const q = f.q.trim();
    and.push({ OR: [
      { name: { contains: q, mode: "insensitive" } }, { company: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } }, { phone: { contains: q.replace(/[\s()-]/g, "") } }, { city: { contains: q, mode: "insensitive" } },
    ] });
  }
  if (f.stage === "OPEN") where.stage = { in: OPEN_STAGES };
  else if (f.stage) where.stage = f.stage;
  if (f.source) where.source = f.source;
  if (f.batch) where.batchId = f.batch;
  if (f.owner === "none") where.ownerId = null;
  else if (f.owner && userCan(u, "seeAllLeads")) where.ownerId = f.owner;
  const now = new Date();
  if (f.view === "overdue") and.push({ nextFollowUpAt: { lt: now }, stage: { in: OPEN_STAGES } });
  if (f.view === "untouched") and.push({ stage: "NEW", lastContactAt: null });
  if (f.view === "stale") and.push({ stage: { in: OPEN_STAGES }, OR: [{ lastContactAt: null }, { lastContactAt: { lt: new Date(now.getTime() - 7 * 86_400_000) } }] });
  if (f.view === "unassigned" && userCan(u, "seeAllLeads")) where.ownerId = null;
  if (f.view === "stuck") and.push({ stage: { in: ["QUALIFIED", "MEETING", "ONBOARDING", "PAYMENT"] }, stageChangedAt: { lt: new Date(now.getTime() - 7 * 86_400_000) } });
  if (f.view === "hot") and.push({ priority: "HIGH", stage: { in: OPEN_STAGES } });
  if (f.view === "archived" && isManager(u)) where.archivedAt = { not: null };
  if (and.length) where.AND = and;
  return where;
}

export async function listLeads(u: SessionUser, f: LeadFilters) {
  const where = leadWhere(u, f);
  const page = Math.max(1, f.page ?? 1);
  const [items, total] = await Promise.all([
    db.lead.findMany({
      where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE,
      include: { owner: { select: { id: true, name: true } } },
    }),
    db.lead.count({ where }),
  ]);
  return { items, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export async function pipelineLeads(u: SessionUser, owner?: string) {
  const where: Prisma.LeadWhereInput = { ...leadScope(u) };
  if (owner && userCan(u, "seeAllLeads")) where.ownerId = owner;
  const since = new Date(Date.now() - 30 * 86_400_000);
  const leads = await db.lead.findMany({
    where: { ...where, OR: [{ stage: { in: OPEN_STAGES } }, { closedAt: { gte: since } }] },
    orderBy: { updatedAt: "desc" },
    take: 600,
    include: { owner: { select: { id: true, name: true } } },
  });
  return leads.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]); // stable: recent first within a priority
}

export async function leadDetail(u: SessionUser, id: string) {
  const lead = await db.lead.findUnique({
    where: { id },
    include: {
      owner: { select: { id: true, name: true } },
      batch: { select: { id: true, name: true } },
      activities: { orderBy: { createdAt: "desc" }, take: 150, include: { user: { select: { name: true } } } },
      tasks: { orderBy: [{ doneAt: "asc" }, { dueAt: "asc" }], include: { assignee: { select: { id: true, name: true } } } },
      payments: { orderBy: { paidAt: "desc" }, include: { recordedBy: { select: { name: true } }, verifiedBy: { select: { name: true } } } },
    },
  });
  if (!lead || !(await canSeeLead(u, lead))) return null;
  if (lead.archivedAt && !isManager(u)) return null;
  return lead;
}

/** People who can own leads / take meetings (the "assign to" lists). */
export async function listUsers() {
  return db.user.findMany({ where: { active: true, role: { in: await rolesWith("ownLeads") } }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true } });
}

export async function followUps(u: SessionUser) {
  const mine = taskScope(u);
  const include = { lead: { select: { id: true, name: true, company: true, phone: true, stage: true } }, assignee: { select: { name: true } } } as const;
  const [open, doneRecent] = await Promise.all([
    db.task.findMany({ where: { doneAt: null, ...mine }, orderBy: { dueAt: "asc" }, take: 400, include }),
    db.task.findMany({ where: { doneAt: { gte: addDays(new Date(), -2) }, ...mine }, orderBy: { doneAt: "desc" }, take: 20, include }),
  ]);
  return { open, doneRecent };
}

export async function dashboard(u: SessionUser, range: 7 | 30 | 90) {
  const scope = leadScope(u);
  const tScope = taskScope(u);
  const since = new Date(Date.now() - range * 86_400_000);
  const prevSince = new Date(since.getTime() - range * 86_400_000);
  const actScope: Prisma.ActivityWhereInput = isManager(u) ? {} : { userId: u.id };
  const now = new Date();
  const sod = startOfDay();
  const dayEnd = addDays(now, 1);

  const [newLeads, prevNewLeads, won, prevWon, lost, openAgg, byStage, calls, connected, dueToday, overdue, bySource, recent, leaderboard, untouched, paidLeads, meetingsToday, awaiting] = await Promise.all([
    db.lead.count({ where: { ...scope, createdAt: { gte: since } } }),
    db.lead.count({ where: { ...scope, createdAt: { gte: prevSince, lt: since } } }),
    db.payment.aggregate({ where: { ...paymentScope(u), paidAt: { gte: since } }, _count: true, _sum: { amount: true } }),
    db.payment.aggregate({ where: { ...paymentScope(u), paidAt: { gte: prevSince, lt: since } }, _count: true, _sum: { amount: true } }),
    db.lead.count({ where: { ...scope, stage: "LOST", closedAt: { gte: since } } }),
    db.lead.aggregate({ where: { ...scope, stage: { in: OPEN_STAGES } }, _count: true, _sum: { value: true } }),
    db.lead.groupBy({ by: ["stage"], where: scope, _count: true, _sum: { value: true } }),
    db.activity.count({ where: { ...actScope, type: "CALL", createdAt: { gte: since } } }),
    db.activity.count({ where: { ...actScope, type: "CALL", outcome: { in: CONNECTED_OUTCOMES }, createdAt: { gte: since } } }),
    db.task.findMany({
      where: { doneAt: null, dueAt: { gte: sod, lt: dayEnd }, ...tScope },
      orderBy: { dueAt: "asc" }, take: 8, include: { lead: { select: { id: true, name: true, company: true } } },
    }),
    db.task.count({ where: { doneAt: null, dueAt: { lt: sod }, ...tScope } }),
    db.lead.groupBy({ by: ["source"], where: { ...scope, createdAt: { gte: since } }, _count: true }),
    db.activity.findMany({
      where: { lead: scope, type: { in: ["CALL", "STAGE_CHANGE", "NOTE", "EMAIL", "WHATSAPP"] } }, orderBy: { createdAt: "desc" }, take: 8,
      include: { lead: { select: { id: true, name: true } }, user: { select: { name: true } } },
    }),
    isManager(u)
      ? db.$queryRaw<{ ownerId: string; n: bigint; s: bigint }[]>`SELECT l."ownerId", COUNT(DISTINCT p."leadId") AS n, SUM(p.amount) AS s FROM "Payment" p JOIN "Lead" l ON l.id = p."leadId" WHERE p."voidedAt" IS NULL AND l."archivedAt" IS NULL AND l."ownerId" IS NOT NULL AND p."paidAt" >= ${since} GROUP BY l."ownerId" ORDER BY s DESC LIMIT 5`
      : Promise.resolve([]),
    db.lead.count({ where: { ...scope, stage: "NEW", lastContactAt: null } }),
    db.lead.count({ where: { ...scope, stage: "WON", closedAt: { gte: since } } }),
    db.task.count({ where: { ...tScope, doneAt: null, kind: { in: ["MEETING", "ONBOARDING"] }, dueAt: { gte: sod, lt: dayEnd } } }),
    db.lead.aggregate({ where: { ...scope, stage: "PAYMENT" }, _count: true, _sum: { value: true } }),
  ]);

  const names = leaderboard.length
    ? await db.user.findMany({ where: { id: { in: leaderboard.map((l) => l.ownerId) } }, select: { id: true, name: true } })
    : [];
  const decided = paidLeads + lost;
  const stageMap = Object.fromEntries(byStage.map((s) => [s.stage, { count: s._count, value: s._sum.value ?? 0 }]));
  const funnel = STAGES.filter((s) => s.open || s.key === "WON").map((s) => ({ ...s, count: stageMap[s.key]?.count ?? 0, value: stageMap[s.key]?.value ?? 0 }));

  return {
    now, untouched,
    newLeads, prevNewLeads,
    wonCount: paidLeads, wonValue: won._sum.amount ?? 0, prevWonValue: prevWon._sum.amount ?? 0,
    winRate: decided ? Math.round((paidLeads / decided) * 100) : null,
    meetingsToday, awaitingCount: awaiting._count, awaitingValue: awaiting._sum.value ?? 0,
    pipelineValue: openAgg._sum.value ?? 0, openCount: openAgg._count,
    calls, connected, connectRate: calls ? Math.round((connected / calls) * 100) : null,
    dueToday, overdue, funnel,
    bySource: bySource.map((s) => ({ source: s.source, count: s._count })).sort((a, b) => b.count - a.count),
    recent,
    leaderboard: leaderboard.map((l) => ({ name: names.find((n) => n.id === l.ownerId)?.name ?? "—", count: Number(l.n), value: Number(l.s) })),
  };
}

export type QueueReason = "DUE" | "NEW" | "RETRY";

/**
 * The rep's "who do I call next" list, in priority order:
 *  1. follow-ups that are due (or overdue)
 *  2. leads nobody has called yet — high priority first, then whoever has waited longest
 *  3. leads that didn't pick up, once the retry delay has passed (and attempts remain)
 * A lead that was reached but has no follow-up scheduled deliberately leaves the queue.
 */
export async function callQueue(u: SessionUser, org: OrgSettings) {
  const now = new Date();
  const mine: Prisma.LeadWhereInput = { archivedAt: null, ownerId: u.id, stage: { in: OPEN_STAGES } };
  const retryBefore = new Date(now.getTime() - org.noAnswerRetryHours * 3_600_000);
  const include = { activities: { orderBy: { createdAt: "desc" as const }, take: 3, include: { user: { select: { name: true } } } } };

  const [due, fresh, retry, callsToday, connectedToday, remaining] = await Promise.all([
    db.lead.findMany({ where: { ...mine, nextFollowUpAt: { lte: now } }, orderBy: { nextFollowUpAt: "asc" }, take: 60, include }),
    db.lead.findMany({ where: { ...mine, stage: "NEW", callAttempts: 0, nextFollowUpAt: null }, orderBy: [{ assignedAt: "asc" }, { createdAt: "asc" }], take: 150, include }),
    db.lead.findMany({
      where: { ...mine, nextFollowUpAt: null, callAttempts: { gt: 0, lt: org.maxCallAttempts }, lastCallOutcome: { in: ["NO_ANSWER", "VOICEMAIL", "BUSY"] }, lastContactAt: { lte: retryBefore } },
      orderBy: { lastContactAt: "asc" }, take: 80, include,
    }),
    db.activity.count({ where: { userId: u.id, type: "CALL", createdAt: { gte: startOfDay() } } }),
    db.activity.count({ where: { userId: u.id, type: "CALL", outcome: { in: CONNECTED_OUTCOMES }, createdAt: { gte: startOfDay() } } }),
    db.lead.count({ where: { ...mine, nextFollowUpAt: { gt: now } } }),
  ]);
  fresh.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]); // stable: oldest-waiting stays first
  const seen = new Set<string>();
  const items = ([["DUE", due], ["NEW", fresh], ["RETRY", retry]] as const).flatMap(([reason, list]) =>
    list.filter((l) => !seen.has(l.id) && !!seen.add(l.id)).map((l) => ({ reason: reason as QueueReason, lead: l })));
  return { items, callsToday, connectedToday, scheduled: remaining, counts: { due: due.length, fresh: fresh.length, retry: retry.length } };
}
