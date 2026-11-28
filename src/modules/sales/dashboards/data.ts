import "server-only";
import { db } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import { addDays, monthRange, startOfDay } from "@/lib/tz";
import { getSettings } from "@/lib/settings";
import { OPEN_STAGES } from "../constants";
import { callQueue, leadScope, taskScope } from "../queries";
import { paymentScope } from "../payments";
import { progressFor, teamTargets, type TargetValues } from "../targets";
import { ageBuckets } from "./pace";
import { batchReport, sourceReport } from "../reports";
import { getRoleMap, rolesWith, rolesWithout } from "@/lib/roles";

const SESSIONS = ["MEETING", "ONBOARDING"];
const daysSince = (d: Date, now = new Date()) => (now.getTime() - d.getTime()) / 86_400_000;
const taskInclude = { lead: { select: { id: true, name: true, company: true, phone: true } }, assignee: { select: { name: true } } } as const;

// ------------------------------------------------------------------------------------------ Sales rep
export async function repData(u: SessionUser) {
  const org = await getSettings();
  const now = new Date(), sod = startOfDay(), eod = addDays(now, 1);
  const tScope = taskScope(u);
  const [q, prog, today, overdue, pastSessions, pipeline, awaiting, verified] = await Promise.all([
    callQueue(u, org),
    progressFor(u.id),
    db.task.findMany({ where: { ...tScope, doneAt: null, dueAt: { gte: sod, lt: eod } }, orderBy: { dueAt: "asc" }, take: 10, include: taskInclude }),
    db.task.count({ where: { ...tScope, doneAt: null, kind: "FOLLOW_UP", dueAt: { lt: sod } } }),
    db.task.count({ where: { ...tScope, doneAt: null, kind: { in: SESSIONS }, dueAt: { lt: now } } }),
    db.lead.groupBy({ by: ["stage"], where: { ...leadScope(u), stage: { in: OPEN_STAGES } }, _count: true, _sum: { value: true } }),
    db.lead.findMany({ where: { ...leadScope(u), ownerId: u.id, stage: "PAYMENT" }, orderBy: { stageChangedAt: "asc" }, take: 6, select: { id: true, name: true, value: true, stageChangedAt: true } }),
    db.payment.findMany({ where: { ...paymentScope(u), verifiedAt: { not: null } }, orderBy: { verifiedAt: "desc" }, take: 4, include: { lead: { select: { id: true, name: true } } } }),
  ]);
  return { q, prog, today, overdue, pastSessions, pipeline, awaiting, verified };
}

// ----------------------------------------------------------------------------- Onboarding specialist
export async function onboardingData(u: SessionUser) {
  const now = new Date(), sod = startOfDay(), eod = addDays(now, 1), soon = addDays(now, 4);
  const { start, end } = monthRange();
  const mine = { doneAt: null, assigneeId: u.id, kind: { in: SESSIONS } } as const;
  const [today, unlogged, upcoming, doneMonth, awaiting, recent] = await Promise.all([
    db.task.findMany({ where: { ...mine, dueAt: { gte: sod, lt: eod } }, orderBy: { dueAt: "asc" }, include: taskInclude }),
    db.task.findMany({ where: { ...mine, dueAt: { lt: now } }, orderBy: { dueAt: "asc" }, take: 8, include: taskInclude }),
    db.task.findMany({ where: { ...mine, dueAt: { gte: eod, lt: soon } }, orderBy: { dueAt: "asc" }, take: 8, include: taskInclude }),
    db.activity.groupBy({ by: ["outcome"], where: { userId: u.id, type: "MEETING", createdAt: { gte: start, lt: end }, outcome: { not: "SCHEDULED" } }, _count: true }),
    db.lead.findMany({ where: { archivedAt: null, stage: "PAYMENT", tasks: { some: { assigneeId: u.id, kind: "ONBOARDING" } } }, orderBy: { stageChangedAt: "asc" }, take: 8, select: { id: true, name: true, value: true, stageChangedAt: true, owner: { select: { name: true } } } }),
    db.task.findMany({ where: { assigneeId: u.id, kind: { in: SESSIONS }, doneAt: { not: null } }, orderBy: { doneAt: "desc" }, take: 5, include: taskInclude }),
  ]);
  const n = (o: string[]) => doneMonth.filter((d) => d.outcome && o.includes(d.outcome)).reduce((s, d) => s + d._count, 0);
  return { today, unlogged, upcoming, awaiting, recent, meetingsHeld: n(["HELD_PROCEED", "HELD_THINKING"]), onboarded: n(["DONE"]), noShows: n(["NO_SHOW"]), proceeded: n(["HELD_PROCEED"]) };
}

// ------------------------------------------------------------------------------------- Sales manager
export type ScoreRow = { id: string; name: string; role: string; roleName: string; callsToday: number; connectedToday: number; meetings: number; revenue: number; waiting: number; open: number; overdue: number; target: TargetValues };

export async function teamScoreboard(): Promise<ScoreRow[]> {
  const sod = startOfDay(), now = new Date();
  const { start, end } = monthRange();
  const roleKeys = await rolesWithout("ownLeads", "manage"); // the frontline: people who hold leads but aren't managers
  const roleMap = await getRoleMap();
  const [users, calls, meetings, revenue, waiting, open, overdue, targets] = await Promise.all([
    db.user.findMany({ where: { active: true, role: { in: roleKeys } }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true } }),
    db.activity.groupBy({ by: ["userId", "outcome"], where: { type: "CALL", createdAt: { gte: sod }, userId: { not: null } }, _count: true }),
    db.activity.groupBy({ by: ["userId"], where: { type: "MEETING", outcome: "SCHEDULED", createdAt: { gte: start, lt: end }, userId: { not: null } }, _count: true }),
    db.$queryRaw<{ ownerId: string; s: bigint }[]>`SELECT l."ownerId", SUM(p.amount) AS s FROM "Payment" p JOIN "Lead" l ON l.id = p."leadId" WHERE p."voidedAt" IS NULL AND p."paidAt" >= ${start} AND p."paidAt" < ${end} AND l."ownerId" IS NOT NULL GROUP BY l."ownerId"`,
    db.lead.groupBy({ by: ["ownerId"], where: { archivedAt: null, stage: "NEW", lastContactAt: null, ownerId: { not: null } }, _count: true }),
    db.lead.groupBy({ by: ["ownerId"], where: { archivedAt: null, stage: { in: OPEN_STAGES }, ownerId: { not: null } }, _count: true }),
    db.lead.groupBy({ by: ["ownerId"], where: { archivedAt: null, stage: { in: OPEN_STAGES }, nextFollowUpAt: { lt: now }, ownerId: { not: null } }, _count: true }),
    teamTargets(),
  ]);
  const CONN = ["CONNECTED", "INTERESTED", "CALLBACK", "NOT_INTERESTED", "MEETING_SET"];
  return users.map((u) => ({
    id: u.id, name: u.name, role: u.role, roleName: roleMap.get(u.role)?.name ?? u.role,
    callsToday: calls.filter((c) => c.userId === u.id).reduce((s, c) => s + c._count, 0),
    connectedToday: calls.filter((c) => c.userId === u.id && c.outcome && CONN.includes(c.outcome)).reduce((s, c) => s + c._count, 0),
    meetings: meetings.find((m) => m.userId === u.id)?._count ?? 0,
    revenue: Number(revenue.find((r) => r.ownerId === u.id)?.s ?? 0),
    waiting: waiting.find((w) => w.ownerId === u.id)?._count ?? 0,
    open: open.find((w) => w.ownerId === u.id)?._count ?? 0,
    overdue: overdue.find((w) => w.ownerId === u.id)?._count ?? 0,
    target: targets.get(u.id) ?? { callsPerDay: 0, meetings: 0, revenue: 0 },
  }));
}

export async function managerAttention() {
  const now = new Date();
  const [unassigned, stuck, unverified, unlogged, stuckList] = await Promise.all([
    db.lead.count({ where: { archivedAt: null, ownerId: null, stage: { in: OPEN_STAGES } } }),
    db.lead.count({ where: { archivedAt: null, stage: { in: ["QUALIFIED", "MEETING", "ONBOARDING", "PAYMENT"] }, stageChangedAt: { lt: addDays(now, -7) } } }),
    db.payment.count({ where: { voidedAt: null, verifiedAt: null, lead: { archivedAt: null } } }),
    db.task.count({ where: { doneAt: null, kind: { in: SESSIONS }, dueAt: { lt: now }, lead: { archivedAt: null } } }),
    db.lead.findMany({ where: { archivedAt: null, stage: { in: ["QUALIFIED", "MEETING", "ONBOARDING", "PAYMENT"] }, stageChangedAt: { lt: addDays(now, -7) } }, orderBy: { stageChangedAt: "asc" }, take: 6, select: { id: true, name: true, stage: true, value: true, stageChangedAt: true, owner: { select: { name: true } } } }),
  ]);
  return { unassigned, stuck, unverified, unlogged, stuckList };
}

// ------------------------------------------------------------------------------------- Lead manager
export async function leadOpsData() {
  const now = new Date();
  const from = addDays(now, -29), to = addDays(now, 1);
  const { start } = monthRange();
  const [pool, reps, waiting, open, untouched, batchesMonth, noPhone, batches, sources, speed, poolTotal] = await Promise.all([
    db.lead.findMany({ where: { archivedAt: null, ownerId: null, stage: { in: OPEN_STAGES } }, orderBy: { createdAt: "asc" }, take: 6, select: { id: true, name: true, source: true, createdAt: true } }),
    db.user.findMany({ where: { active: true, role: { in: await rolesWith("receiveLeads") } }, orderBy: { name: "asc" }, select: { id: true, name: true, role: true } }), // the people leads are dealt to
    db.lead.groupBy({ by: ["ownerId"], where: { archivedAt: null, stage: "NEW", lastContactAt: null, ownerId: { not: null } }, _count: true }),
    db.lead.groupBy({ by: ["ownerId"], where: { archivedAt: null, stage: { in: OPEN_STAGES }, ownerId: { not: null } }, _count: true }),
    db.lead.findMany({ where: { archivedAt: null, stage: "NEW", lastContactAt: null, ownerId: { not: null } }, select: { ownerId: true, assignedAt: true, createdAt: true }, take: 5000 }),
    db.importBatch.aggregate({ where: { createdAt: { gte: start }, undoneAt: null }, _sum: { created: true, skipped: true, failed: true }, _count: true }),
    db.lead.count({ where: { archivedAt: null, stage: { in: OPEN_STAGES }, phone: null } }),
    batchReport(),
    sourceReport(from, to),
    db.$queryRaw<{ h: number | null }[]>`SELECT AVG(EXTRACT(EPOCH FROM (fc.first - l."assignedAt")) / 3600.0)::float AS h FROM "Lead" l JOIN (SELECT "leadId", MIN("createdAt") AS first FROM "Activity" WHERE type = 'CALL' GROUP BY "leadId") fc ON fc."leadId" = l.id WHERE l."assignedAt" IS NOT NULL AND fc.first >= ${addDays(now, -7)} AND fc.first >= l."assignedAt"`,
    db.lead.count({ where: { archivedAt: null, ownerId: null, stage: { in: OPEN_STAGES } } }),
  ]);
  const ageOf = (x: { assignedAt: Date | null; createdAt: Date }) => daysSince(x.assignedAt ?? x.createdAt, now);
  const balance = reps.map((r) => {
    const mine = untouched.filter((x) => x.ownerId === r.id);
    return { id: r.id, name: r.name, role: r.role, waiting: waiting.find((w) => w.ownerId === r.id)?._count ?? 0, open: open.find((w) => w.ownerId === r.id)?._count ?? 0, oldest: mine.length ? Math.max(...mine.map(ageOf)) : 0 };
  });
  return {
    pool, poolTotal, balance, untouchedTotal: untouched.length, aging: ageBuckets(untouched.map(ageOf)),
    importedMonth: batchesMonth._sum.created ?? 0, batchesMonth: batchesMonth._count, skippedMonth: batchesMonth._sum.skipped ?? 0, invalidMonth: batchesMonth._sum.failed ?? 0,
    noPhone, batches, sources, speedHours: speed[0]?.h ?? null, reps: reps.length,
  };
}

// ------------------------------------------------------------------------------------------ Finance
export async function financeData() {
  const now = new Date();
  const { start, end } = monthRange();
  const live = { voidedAt: null, lead: { archivedAt: null } } as const;
  const include = { lead: { select: { id: true, name: true, owner: { select: { name: true } } } }, recordedBy: { select: { name: true } }, verifiedBy: { select: { name: true } } } as const;
  const [queue, collected, verifiedMonth, awaiting, byMode, recent, voided] = await Promise.all([
    db.payment.findMany({ where: { ...live, verifiedAt: null }, orderBy: { paidAt: "asc" }, take: 200, include }),
    db.payment.aggregate({ where: { ...live, paidAt: { gte: start, lt: end } }, _sum: { amount: true }, _count: true }),
    db.payment.aggregate({ where: { ...live, verifiedAt: { gte: start, lt: end } }, _sum: { amount: true }, _count: true }),
    db.lead.findMany({ where: { archivedAt: null, stage: "PAYMENT" }, orderBy: { stageChangedAt: "asc" }, take: 200, select: { id: true, name: true, value: true, stageChangedAt: true, owner: { select: { name: true } } } }),
    db.payment.groupBy({ by: ["mode"], where: { ...live, paidAt: { gte: start, lt: end } }, _sum: { amount: true }, _count: true }),
    db.payment.findMany({ where: { ...live, verifiedAt: { not: null } }, orderBy: { verifiedAt: "desc" }, take: 5, include }),
    db.payment.aggregate({ where: { voidedAt: { gte: start, lt: end } }, _sum: { amount: true }, _count: true }),
  ]);
  return {
    queue, queueAmount: queue.reduce((s, p) => s + p.amount, 0), queueAging: ageBuckets(queue.map((p) => daysSince(p.paidAt, now))),
    collected: collected._sum.amount ?? 0, collectedCount: collected._count, verifiedMonth: verifiedMonth._sum.amount ?? 0, verifiedCount: verifiedMonth._count,
    awaiting: awaiting.slice(0, 6), awaitingCount: awaiting.length, awaitingValue: awaiting.reduce((s, l) => s + l.value, 0), awaitingAging: ageBuckets(awaiting.map((l) => daysSince(l.stageChangedAt, now))),
    byMode, recent, voidedCount: voided._count, voidedAmount: voided._sum.amount ?? 0,
  };
}

// -------------------------------------------------------------------------------------------- Admin
export async function adminData() {
  const now = new Date();
  const { start, end } = monthRange();
  const [roles, failedLogins, beat, sessions, recentAudit, unassigned, noPhone, stuck, unverifiedOld, unloggedOld, revenue, pipeline, lastImport, usersNeverSignedIn, staleLogins, tempPw, customRoles, accessChanges, adminCount] = await Promise.all([
    db.user.groupBy({ by: ["role"], where: { active: true }, _count: true }),
    db.auditLog.count({ where: { action: "auth.login_failed", createdAt: { gte: addDays(now, -1) } } }),
    db.setting.findUnique({ where: { key: "wa_worker" } }),
    db.waSession.groupBy({ by: ["status"], _count: true }),
    db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 8 }),
    db.lead.count({ where: { archivedAt: null, ownerId: null, stage: { in: OPEN_STAGES } } }),
    db.lead.count({ where: { archivedAt: null, stage: { in: OPEN_STAGES }, phone: null } }),
    db.lead.count({ where: { archivedAt: null, stage: { in: ["QUALIFIED", "MEETING", "ONBOARDING", "PAYMENT"] }, stageChangedAt: { lt: addDays(now, -14) } } }),
    db.payment.count({ where: { voidedAt: null, verifiedAt: null, paidAt: { lt: addDays(now, -3) }, lead: { archivedAt: null } } }),
    db.task.count({ where: { doneAt: null, kind: { in: SESSIONS }, dueAt: { lt: addDays(now, -1) }, lead: { archivedAt: null } } }),
    db.payment.aggregate({ where: { voidedAt: null, paidAt: { gte: start, lt: end }, lead: { archivedAt: null } }, _sum: { amount: true }, _count: true }),
    db.lead.aggregate({ where: { archivedAt: null, stage: { in: OPEN_STAGES } }, _sum: { value: true }, _count: true }),
    db.importBatch.findFirst({ where: { undoneAt: null }, orderBy: { createdAt: "desc" }, select: { name: true, createdAt: true, created: true } }),
    db.user.count({ where: { active: true, lastLoginAt: null } }),
    db.user.count({ where: { active: true, lastLoginAt: { lt: addDays(now, -30) } } }),
    db.user.count({ where: { active: true, mustChangePassword: true, lastLoginAt: { not: null } } }),
    db.role.count({ where: { isSystem: false } }),
    db.auditLog.findMany({ where: { OR: [{ action: { startsWith: "access." } }, { action: { startsWith: "user." } }] }, orderBy: { createdAt: "desc" }, take: 6 }),
    rolesWith("admin").then((keys) => db.user.count({ where: { active: true, role: { in: keys } } })),
  ]);
  const at = (beat?.value as { at?: string; mode?: string } | undefined)?.at;
  const roleNames = Object.fromEntries([...(await getRoleMap()).values()].map((r) => [r.key, r.name]));
  return {
    roles, roleNames, failedLogins, workerOnline: !!at && now.getTime() - new Date(at).getTime() < 45_000, workerMode: (beat?.value as { mode?: string } | undefined)?.mode ?? null,
    sessions, smtp: !!process.env.SMTP_HOST, recentAudit, unassigned, noPhone, stuck, unverifiedOld, unloggedOld,
    revenue: revenue._sum.amount ?? 0, paidCount: revenue._count, pipelineValue: pipeline._sum.value ?? 0, openCount: pipeline._count, lastImport, usersNeverSignedIn, staleLogins, tempPw, customRoles, accessChanges, adminCount,
  };
}
