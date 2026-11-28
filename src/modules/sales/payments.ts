import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import { isManager } from "@/lib/auth";

/** Payments visible to this user (reps: only on their own leads). Voided payments are excluded unless asked for. */
export const paymentScope = (u: SessionUser): Prisma.PaymentWhereInput => ({ voidedAt: null, lead: isManager(u) ? { archivedAt: null } : { archivedAt: null, ownerId: u.id } });

export async function revenue(u: SessionUser, from: Date, to: Date) {
  const r = await db.payment.aggregate({ where: { ...paymentScope(u), paidAt: { gte: from, lt: to } }, _sum: { amount: true }, _count: true });
  return { total: r._sum.amount ?? 0, count: r._count };
}

export async function paymentsReport(from: Date, to: Date) {
  const where: Prisma.PaymentWhereInput = { paidAt: { gte: from, lt: to } };
  const [rows, byMode, awaiting] = await Promise.all([
    db.payment.findMany({ where, orderBy: { paidAt: "desc" }, take: 300, include: { lead: { select: { id: true, name: true, company: true, owner: { select: { name: true } } } }, recordedBy: { select: { name: true } } } }),
    db.payment.groupBy({ by: ["mode"], where: { ...where, voidedAt: null }, _sum: { amount: true }, _count: true }),
    db.lead.findMany({ where: { archivedAt: null, stage: "PAYMENT" }, orderBy: { stageChangedAt: "asc" }, take: 100, select: { id: true, name: true, company: true, value: true, stageChangedAt: true, owner: { select: { name: true } } } }),
  ]);
  const valid = rows.filter((r) => !r.voidedAt);
  return { rows, byMode, awaiting, total: valid.reduce((s, r) => s + r.amount, 0), count: valid.length, receivable: awaiting.reduce((s, l) => s + l.value, 0) };
}
