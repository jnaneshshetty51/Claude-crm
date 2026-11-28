import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { ORG_TZ, addDays, startOfDay } from "@/lib/tz";
import { CONNECTED_OUTCOMES, OPEN_STAGES, PIPELINE, STAGES } from "./constants";

export const CONNECTED = CONNECTED_OUTCOMES;

export function rangeFor(key: string) {
  const days = key === "today" ? 1 : key === "7" ? 7 : key === "90" ? 90 : 30;
  const to = addDays(new Date(), 1);
  const from = key === "today" ? startOfDay() : addDays(new Date(), -(days - 1));
  return { days, from, to, key: ["today", "7", "30", "90"].includes(key) ? key : "30" };
}

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

export async function repReport(from: Date, to: Date) {
  const where = { createdAt: { gte: from, lt: to }, userId: { not: null } };
  const [acts, worked, paid, assigned, users] = await Promise.all([
    db.activity.groupBy({ by: ["userId", "type", "outcome"], where: { ...where, type: { in: ["CALL", "WHATSAPP", "EMAIL", "MEETING"] } }, _count: true, _sum: { durationMin: true } }),
    db.$queryRaw<{ userId: string; n: bigint }[]>`SELECT "userId", COUNT(DISTINCT "leadId") AS n FROM "Activity" WHERE type = 'CALL' AND "createdAt" >= ${from} AND "createdAt" < ${to} AND "userId" IS NOT NULL GROUP BY "userId"`,
    // revenue is attributed to the lead's owner, by when the money arrived
    db.$queryRaw<{ ownerId: string; n: bigint; s: bigint }[]>`SELECT l."ownerId", COUNT(DISTINCT p."leadId") AS n, SUM(p.amount) AS s FROM "Payment" p JOIN "Lead" l ON l.id = p."leadId" WHERE p."voidedAt" IS NULL AND p."paidAt" >= ${from} AND p."paidAt" < ${to} AND l."ownerId" IS NOT NULL GROUP BY l."ownerId"`,
    db.lead.groupBy({ by: ["ownerId"], where: { archivedAt: null, assignedAt: { gte: from, lt: to }, ownerId: { not: null } }, _count: true }),
    db.user.findMany({ where: { active: true }, select: { id: true, name: true, role: true }, orderBy: { name: "asc" } }),
  ]);
  return users.map((u) => {
    const mine = acts.filter((a) => a.userId === u.id);
    const calls = mine.filter((a) => a.type === "CALL");
    const nCalls = calls.reduce((s, a) => s + a._count, 0);
    const connected = calls.filter((a) => a.outcome && CONNECTED.includes(a.outcome)).reduce((s, a) => s + a._count, 0);
    const p = paid.find((x) => x.ownerId === u.id);
    return {
      id: u.id, name: u.name, role: u.role, calls: nCalls, connected,
      connectRate: nCalls ? Math.round((connected / nCalls) * 100) : null,
      meetings: mine.filter((a) => a.type === "MEETING" && a.outcome === "SCHEDULED").reduce((s, a) => s + a._count, 0),
      talkMin: calls.reduce((s, a) => s + (a._sum.durationMin ?? 0), 0),
      leadsWorked: Number(worked.find((x) => x.userId === u.id)?.n ?? 0),
      whatsapp: mine.filter((a) => a.type === "WHATSAPP" && a.outcome === "OUT").reduce((s, a) => s + a._count, 0),
      emails: mine.filter((a) => a.type === "EMAIL" && a.outcome === "OUT").reduce((s, a) => s + a._count, 0),
      received: assigned.find((x) => x.ownerId === u.id)?._count ?? 0,
      won: Number(p?.n ?? 0), wonValue: Number(p?.s ?? 0),
    };
  }).filter((r) => r.calls || r.whatsapp || r.emails || r.won || r.received || r.meetings);
}

/**
 * Cohort funnel: of the leads CREATED in the period, how many ever reached each step of the process.
 * Uses "furthest stage reached", so a lead that went to Onboarding and was then lost still counts for Onboarding.
 */
export async function funnelReport(from: Date, to: Date) {
  const rows = await db.lead.groupBy({ by: ["furthestStage"], where: { archivedAt: null, createdAt: { gte: from, lt: to } }, _count: true });
  const total = rows.reduce((s, r) => s + r._count, 0);
  const reached = PIPELINE.map((_, i) => rows.filter((r) => PIPELINE.indexOf(r.furthestStage as never) >= i).reduce((s, r) => s + r._count, 0));
  const steps = PIPELINE.map((key, i) => {
    const meta = STAGES.find((s) => s.key === key)!;
    return { key, label: i === 0 ? "Leads collected" : meta.key === "WON" ? "Paid" : meta.label, color: meta.color, count: reached[i], ofTotal: pct(reached[i], total), fromPrev: i === 0 ? 100 : pct(reached[i], reached[i - 1]) };
  });
  const days = await db.$queryRaw<{ d: number | null }[]>`
    SELECT AVG(EXTRACT(EPOCH FROM (p.first_paid - l."createdAt")) / 86400.0)::float AS d
    FROM (SELECT "leadId", MIN("paidAt") AS first_paid FROM "Payment" WHERE "voidedAt" IS NULL GROUP BY "leadId") p
    JOIN "Lead" l ON l.id = p."leadId" WHERE l."createdAt" >= ${from} AND l."createdAt" < ${to} AND l."archivedAt" IS NULL`;
  const lost = rows.length ? await db.lead.count({ where: { archivedAt: null, createdAt: { gte: from, lt: to }, stage: "LOST" } }) : 0;
  return { total, steps, lost, avgDaysToPay: days[0]?.d ?? null };
}

/** Per source, for leads created in the period: how far they got, and the money they brought in. */
export async function sourceReport(from: Date, to: Date) {
  const [rows, money] = await Promise.all([
    db.lead.groupBy({ by: ["source", "furthestStage"], where: { archivedAt: null, createdAt: { gte: from, lt: to } }, _count: true }),
    db.$queryRaw<{ source: string; s: bigint }[]>`SELECT l.source, SUM(p.amount) AS s FROM "Payment" p JOIN "Lead" l ON l.id = p."leadId" WHERE p."voidedAt" IS NULL AND l."archivedAt" IS NULL AND l."createdAt" >= ${from} AND l."createdAt" < ${to} GROUP BY l.source`,
  ]);
  const at = (stage: string) => PIPELINE.indexOf(stage as never);
  const map = new Map<string, { source: string; total: number; contacted: number; qualified: number; meeting: number; paid: number; revenue: number }>();
  for (const r of rows) {
    const e = map.get(r.source) ?? { source: r.source, total: 0, contacted: 0, qualified: 0, meeting: 0, paid: 0, revenue: 0 };
    const f = at(r.furthestStage);
    e.total += r._count;
    if (f >= at("CONTACTED")) e.contacted += r._count;
    if (f >= at("QUALIFIED")) e.qualified += r._count;
    if (f >= at("MEETING")) e.meeting += r._count;
    if (f >= at("WON")) e.paid += r._count;
    map.set(r.source, e);
  }
  for (const m of money) { const e = map.get(m.source); if (e) e.revenue = Number(m.s); }
  return [...map.values()].map((e) => ({ ...e, contactedPct: pct(e.contacted, e.total), qualifiedPct: pct(e.qualified, e.total), meetingPct: pct(e.meeting, e.total), paidPct: pct(e.paid, e.total) })).sort((a, b) => b.total - a.total);
}

export async function batchReport() {
  const batches = await db.importBatch.findMany({ where: { undoneAt: null }, orderBy: { createdAt: "desc" }, take: 8, select: { id: true, name: true, createdAt: true, created: true } });
  if (!batches.length) return [];
  const rows = await db.lead.groupBy({ by: ["batchId", "stage", "furthestStage"], where: { batchId: { in: batches.map((b) => b.id) }, archivedAt: null }, _count: true });
  return batches.map((b) => {
    const mine = rows.filter((r) => r.batchId === b.id);
    const total = mine.reduce((s, r) => s + r._count, 0);
    const contacted = mine.filter((r) => r.furthestStage !== "NEW").reduce((s, r) => s + r._count, 0);
    const paid = mine.filter((r) => r.stage === "WON").reduce((s, r) => s + r._count, 0);
    const open = mine.filter((r) => (OPEN_STAGES as readonly string[]).includes(r.stage)).reduce((s, r) => s + r._count, 0);
    return { id: b.id, name: b.name, createdAt: b.createdAt, total, contactedPct: pct(contacted, total), won: paid, open, winPct: pct(paid, total) };
  });
}

export async function dailyCalls(from: Date, to: Date) {
  const rows = await db.$queryRaw<{ d: string; n: bigint; c: bigint }[]>(Prisma.sql`
    SELECT to_char(("createdAt" AT TIME ZONE ${ORG_TZ})::date, 'YYYY-MM-DD') AS d, COUNT(*) AS n,
           COUNT(*) FILTER (WHERE outcome = ANY(${CONNECTED_OUTCOMES})) AS c
    FROM "Activity" WHERE type = 'CALL' AND "createdAt" >= ${from} AND "createdAt" < ${to} GROUP BY 1 ORDER BY 1`);
  return rows.map((r) => ({ day: r.d, calls: Number(r.n), connected: Number(r.c) }));
}
