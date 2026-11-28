import "server-only";
import { db } from "@/lib/db";
import { monthKey, monthRange } from "@/lib/tz";

export type TargetValues = { callsPerDay: number; meetings: number; revenue: number };
export const EMPTY_TARGET: TargetValues = { callsPerDay: 0, meetings: 0, revenue: 0 };

export async function targetFor(userId: string, month = monthKey()): Promise<TargetValues> {
  const t = await db.target.findUnique({ where: { userId_month: { userId, month } } });
  return t ? { callsPerDay: t.callsPerDay, meetings: t.meetings, revenue: t.revenue } : EMPTY_TARGET;
}

export async function teamTargets(month = monthKey()) {
  const rows = await db.target.findMany({ where: { month } });
  return new Map(rows.map((r) => [r.userId, { callsPerDay: r.callsPerDay, meetings: r.meetings, revenue: r.revenue } as TargetValues]));
}

/** Month-to-date progress for one person against their targets. */
export async function progressFor(userId: string) {
  const { start, end, days, elapsed } = monthRange();
  const [target, meetings, revenue, callsToday] = await Promise.all([
    targetFor(userId),
    db.activity.count({ where: { userId, type: "MEETING", outcome: "SCHEDULED", createdAt: { gte: start, lt: end } } }),
    db.$queryRaw<{ s: bigint | null }[]>`SELECT SUM(p.amount) AS s FROM "Payment" p JOIN "Lead" l ON l.id = p."leadId" WHERE p."voidedAt" IS NULL AND l."ownerId" = ${userId} AND p."paidAt" >= ${start} AND p."paidAt" < ${end}`,
    db.activity.count({ where: { userId, type: "CALL", createdAt: { gte: monthRange().start } } }), // month calls (for pace)
  ]);
  return { target, meetings, revenue: Number(revenue[0]?.s ?? 0), monthCalls: callsToday, days, elapsed };
}
