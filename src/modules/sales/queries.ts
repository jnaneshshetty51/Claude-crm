import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { isManager, type SessionUser } from "@/lib/auth";
import { addDays, startOfDay } from "@/lib/tz";
import { OPEN_STAGES, STAGES } from "./constants";

/** Every lead query goes through this: reps see only their own leads, archived leads are hidden. */
export const leadScope = (u: SessionUser): Prisma.LeadWhereInput => ({ archivedAt: null, ...(isManager(u) ? {} : { ownerId: u.id }) });

export const PAGE_SIZE = 25;

export type LeadFilters = { q?: string; stage?: string; source?: string; owner?: string; view?: string; batch?: string; page?: number };

export const VIEWS = [
  { key: "", label: "All" },
  { key: "untouched", label: "Untouched" },
  { key: "overdue", label: "Overdue" },
  { key: "stale", label: "No contact 7d" },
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
  else if (f.owner && isManager(u)) where.ownerId = f.owner;
  const now = new Date();
  if (f.view === "overdue") and.push({ nextFollowUpAt: { lt: now }, stage: { in: OPEN_STAGES } });
  if (f.view === "untouched") and.push({ stage: "NEW", lastContactAt: null });
  if (f.view === "stale") and.push({ stage: { in: OPEN_STAGES }, OR: [{ lastContactAt: null }, { lastContactAt: { lt: new Date(now.getTime() - 7 * 86_400_000) } }] });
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
  if (owner && isManager(u)) where.ownerId = owner;
  const since = new Date(Date.now() - 30 * 86_400_000);
  return db.lead.findMany({
    where: { ...where, OR: [{ stage: { in: OPEN_STAGES } }, { closedAt: { gte: since } }] },
    orderBy: [{ priority: "asc" }, { updatedAt: "desc" }],
    take: 600,
    include: { owner: { select: { id: true, name: true } } },
  });
}

export async function leadDetail(u: SessionUser, id: string) {
  const lead = await db.lead.findFirst({
    where: { id, ...(isManager(u) ? {} : { ownerId: u.id, archivedAt: null }) },
    include: {
      owner: { select: { id: true, name: true } },
      batch: { select: { id: true, name: true } },
      activities: { orderBy: { createdAt: "desc" }, take: 150, include: { user: { select: { name: true } } } },
      tasks: { orderBy: [{ doneAt: "asc" }, { dueAt: "asc" }] },
    },
  });
  return lead;
}

export function listUsers() {
  return db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true } });
}

export async function followUps(u: SessionUser) {
  const mine: Prisma.TaskWhereInput = isManager(u) ? { lead: { archivedAt: null } } : { lead: { ownerId: u.id, archivedAt: null } };
  const include = { lead: { select: { id: true, name: true, company: true, phone: true, stage: true } }, assignee: { select: { name: true } } } as const;
  const [open, doneRecent] = await Promise.all([
    db.task.findMany({ where: { doneAt: null, ...mine }, orderBy: { dueAt: "asc" }, take: 400, include }),
    db.task.findMany({ where: { doneAt: { gte: addDays(new Date(), -2) }, ...mine }, orderBy: { doneAt: "desc" }, take: 20, include }),
  ]);
  return { open, doneRecent };
}

export async function dashboard(u: SessionUser, range: 7 | 30 | 90) {
  const scope = leadScope(u);
  const taskScope: Prisma.TaskWhereInput = isManager(u) ? { lead: { archivedAt: null } } : { lead: { ownerId: u.id, archivedAt: null } };
  const since = new Date(Date.now() - range * 86_400_000);
  const prevSince = new Date(since.getTime() - range * 86_400_000);
  const actScope: Prisma.ActivityWhereInput = isManager(u) ? {} : { userId: u.id };
  const now = new Date();
  const sod = startOfDay();
  const dayEnd = addDays(now, 1);

  const [newLeads, prevNewLeads, won, prevWon, lost, openAgg, byStage, calls, connected, dueToday, overdue, bySource, recent, leaderboard, untouched] = await Promise.all([
    db.lead.count({ where: { ...scope, createdAt: { gte: since } } }),
    db.lead.count({ where: { ...scope, createdAt: { gte: prevSince, lt: since } } }),
    db.lead.aggregate({ where: { ...scope, stage: "WON", closedAt: { gte: since } }, _count: true, _sum: { value: true } }),
    db.lead.aggregate({ where: { ...scope, stage: "WON", closedAt: { gte: prevSince, lt: since } }, _count: true, _sum: { value: true } }),
    db.lead.count({ where: { ...scope, stage: "LOST", closedAt: { gte: since } } }),
    db.lead.aggregate({ where: { ...scope, stage: { in: OPEN_STAGES } }, _count: true, _sum: { value: true } }),
    db.lead.groupBy({ by: ["stage"], where: scope, _count: true, _sum: { value: true } }),
    db.activity.count({ where: { ...actScope, type: "CALL", createdAt: { gte: since } } }),
    db.activity.count({ where: { ...actScope, type: "CALL", outcome: { in: ["CONNECTED", "INTERESTED", "CALLBACK", "NOT_INTERESTED"] }, createdAt: { gte: since } } }),
    db.task.findMany({
      where: { doneAt: null, dueAt: { gte: sod, lt: dayEnd }, ...taskScope },
      orderBy: { dueAt: "asc" }, take: 8, include: { lead: { select: { id: true, name: true, company: true } } },
    }),
    db.task.count({ where: { doneAt: null, dueAt: { lt: sod }, ...taskScope } }),
    db.lead.groupBy({ by: ["source"], where: { ...scope, createdAt: { gte: since } }, _count: true }),
    db.activity.findMany({
      where: { lead: scope, type: { in: ["CALL", "STAGE_CHANGE", "NOTE", "EMAIL", "WHATSAPP"] } }, orderBy: { createdAt: "desc" }, take: 8,
      include: { lead: { select: { id: true, name: true } }, user: { select: { name: true } } },
    }),
    isManager(u)
      ? db.lead.groupBy({ by: ["ownerId"], where: { archivedAt: null, stage: "WON", closedAt: { gte: since }, ownerId: { not: null } }, _count: true, _sum: { value: true }, orderBy: { _sum: { value: "desc" } }, take: 5 })
      : Promise.resolve([]),
    db.lead.count({ where: { ...scope, stage: "NEW", lastContactAt: null } }),
  ]);

  const names = leaderboard.length
    ? await db.user.findMany({ where: { id: { in: leaderboard.map((l) => l.ownerId!) } }, select: { id: true, name: true } })
    : [];
  const decided = won._count + lost;
  const stageMap = Object.fromEntries(byStage.map((s) => [s.stage, { count: s._count, value: s._sum.value ?? 0 }]));
  const funnel = STAGES.filter((s) => s.open || s.key === "WON").map((s) => ({ ...s, count: stageMap[s.key]?.count ?? 0, value: stageMap[s.key]?.value ?? 0 }));

  return {
    now, untouched,
    newLeads, prevNewLeads,
    wonCount: won._count, wonValue: won._sum.value ?? 0, prevWonValue: prevWon._sum.value ?? 0,
    winRate: decided ? Math.round((won._count / decided) * 100) : null,
    pipelineValue: openAgg._sum.value ?? 0, openCount: openAgg._count,
    calls, connected, connectRate: calls ? Math.round((connected / calls) * 100) : null,
    dueToday, overdue, funnel,
    bySource: bySource.map((s) => ({ source: s.source, count: s._count })).sort((a, b) => b.count - a.count),
    recent,
    leaderboard: leaderboard.map((l) => ({ name: names.find((n) => n.id === l.ownerId)?.name ?? "—", count: l._count, value: l._sum.value ?? 0 })),
  };
}
