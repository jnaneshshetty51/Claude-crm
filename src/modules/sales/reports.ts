import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { ORG_TZ, addDays, startOfDay } from "@/lib/tz";
import { OPEN_STAGES } from "./constants";

export const CONNECTED = ["CONNECTED", "INTERESTED", "CALLBACK", "NOT_INTERESTED"];

export function rangeFor(key: string) {
  const days = key === "today" ? 1 : key === "7" ? 7 : key === "90" ? 90 : 30;
  const to = addDays(new Date(), 1);
  const from = key === "today" ? startOfDay() : addDays(new Date(), -(days - 1));
  return { days, from, to, key: ["today", "7", "30", "90"].includes(key) ? key : "30" };
}

export async function repReport(from: Date, to: Date) {
  const where = { createdAt: { gte: from, lt: to }, userId: { not: null } };
  const [acts, worked, won, assigned, users] = await Promise.all([
    db.activity.groupBy({ by: ["userId", "type", "outcome"], where: { ...where, type: { in: ["CALL", "WHATSAPP", "EMAIL"] } }, _count: true, _sum: { durationMin: true } }),
    db.$queryRaw<{ userId: string; n: bigint }[]>`SELECT "userId", COUNT(DISTINCT "leadId") AS n FROM "Activity" WHERE type = 'CALL' AND "createdAt" >= ${from} AND "createdAt" < ${to} AND "userId" IS NOT NULL GROUP BY "userId"`,
    db.lead.groupBy({ by: ["ownerId"], where: { archivedAt: null, stage: "WON", closedAt: { gte: from, lt: to }, ownerId: { not: null } }, _count: true, _sum: { value: true } }),
    db.lead.groupBy({ by: ["ownerId"], where: { archivedAt: null, assignedAt: { gte: from, lt: to }, ownerId: { not: null } }, _count: true }),
    db.user.findMany({ where: { active: true }, select: { id: true, name: true, role: true }, orderBy: { name: "asc" } }),
  ]);
  return users.map((u) => {
    const mine = acts.filter((a) => a.userId === u.id);
    const calls = mine.filter((a) => a.type === "CALL");
    const nCalls = calls.reduce((s, a) => s + a._count, 0);
    const connected = calls.filter((a) => a.outcome && CONNECTED.includes(a.outcome)).reduce((s, a) => s + a._count, 0);
    const interested = calls.filter((a) => a.outcome === "INTERESTED").reduce((s, a) => s + a._count, 0);
    const w = won.find((x) => x.ownerId === u.id);
    return {
      id: u.id, name: u.name, role: u.role, calls: nCalls, connected, interested,
      connectRate: nCalls ? Math.round((connected / nCalls) * 100) : null,
      talkMin: calls.reduce((s, a) => s + (a._sum.durationMin ?? 0), 0),
      leadsWorked: Number(worked.find((x) => x.userId === u.id)?.n ?? 0),
      whatsapp: mine.filter((a) => a.type === "WHATSAPP" && a.outcome === "OUT").reduce((s, a) => s + a._count, 0),
      emails: mine.filter((a) => a.type === "EMAIL" && a.outcome === "OUT").reduce((s, a) => s + a._count, 0),
      received: assigned.find((x) => x.ownerId === u.id)?._count ?? 0,
      won: w?._count ?? 0, wonValue: w?._sum.value ?? 0,
    };
  }).filter((r) => r.calls || r.whatsapp || r.emails || r.won || r.received);
}

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

/** How leads created in the period progressed, by source. "Contacted" = anything past New. */
export async function sourceReport(from: Date, to: Date) {
  const rows = await db.lead.groupBy({ by: ["source", "stage"], where: { archivedAt: null, createdAt: { gte: from, lt: to } }, _count: true, _sum: { value: true } });
  const map = new Map<string, { source: string; total: number; contacted: number; qualified: number; won: number; lost: number; wonValue: number }>();
  for (const r of rows) {
    const e = map.get(r.source) ?? { source: r.source, total: 0, contacted: 0, qualified: 0, won: 0, lost: 0, wonValue: 0 };
    e.total += r._count;
    if (r.stage !== "NEW") e.contacted += r._count;
    if (["QUALIFIED", "PROPOSAL", "NEGOTIATION", "WON"].includes(r.stage)) e.qualified += r._count;
    if (r.stage === "WON") { e.won += r._count; e.wonValue += r._sum.value ?? 0; }
    if (r.stage === "LOST") e.lost += r._count;
    map.set(r.source, e);
  }
  return [...map.values()].map((e) => ({ ...e, contactedPct: pct(e.contacted, e.total), qualifiedPct: pct(e.qualified, e.total), winPct: pct(e.won, e.total) })).sort((a, b) => b.total - a.total);
}

export async function batchReport() {
  const batches = await db.importBatch.findMany({ where: { undoneAt: null }, orderBy: { createdAt: "desc" }, take: 8, select: { id: true, name: true, createdAt: true, created: true } });
  if (!batches.length) return [];
  const rows = await db.lead.groupBy({ by: ["batchId", "stage"], where: { batchId: { in: batches.map((b) => b.id) }, archivedAt: null }, _count: true });
  return batches.map((b) => {
    const mine = rows.filter((r) => r.batchId === b.id);
    const total = mine.reduce((s, r) => s + r._count, 0);
    const contacted = mine.filter((r) => r.stage !== "NEW").reduce((s, r) => s + r._count, 0);
    const won = mine.filter((r) => r.stage === "WON").reduce((s, r) => s + r._count, 0);
    const open = mine.filter((r) => (OPEN_STAGES as readonly string[]).includes(r.stage)).reduce((s, r) => s + r._count, 0);
    return { id: b.id, name: b.name, createdAt: b.createdAt, total, contactedPct: pct(contacted, total), won, open, winPct: pct(won, total) };
  });
}

export async function dailyCalls(from: Date, to: Date) {
  const rows = await db.$queryRaw<{ d: string; n: bigint; c: bigint }[]>(Prisma.sql`
    SELECT to_char(("createdAt" AT TIME ZONE ${ORG_TZ})::date, 'YYYY-MM-DD') AS d, COUNT(*) AS n,
           COUNT(*) FILTER (WHERE outcome IN ('CONNECTED','INTERESTED','CALLBACK','NOT_INTERESTED')) AS c
    FROM "Activity" WHERE type = 'CALL' AND "createdAt" >= ${from} AND "createdAt" < ${to} GROUP BY 1 ORDER BY 1`);
  return rows.map((r) => ({ day: r.d, calls: Number(r.n), connected: Number(r.c) }));
}
