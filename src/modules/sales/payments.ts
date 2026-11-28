import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import type { SessionUser } from "@/lib/auth";
import { userCan } from "@/lib/auth";

/** Payments visible to this user (reps: only on their own leads). Voided payments are excluded unless asked for. */
export const paymentScope = (u: SessionUser): Prisma.PaymentWhereInput => ({ voidedAt: null, lead: userCan(u, "seePayments") ? { archivedAt: null } : { archivedAt: null, ownerId: u.id } });

export async function revenue(u: SessionUser, from: Date, to: Date) {
  const r = await db.payment.aggregate({ where: { ...paymentScope(u), paidAt: { gte: from, lt: to } }, _sum: { amount: true }, _count: true });
  return { total: r._sum.amount ?? 0, count: r._count };
}

export async function paymentsReport(from: Date, to: Date) {
  const where: Prisma.PaymentWhereInput = { paidAt: { gte: from, lt: to } };
  const include = { lead: { select: { id: true, name: true, company: true, owner: { select: { name: true } } } }, recordedBy: { select: { name: true } }, verifiedBy: { select: { name: true } } } as const;
  const [rows, byMode, awaiting, queue] = await Promise.all([
    db.payment.findMany({ where, orderBy: { paidAt: "desc" }, take: 300, include }),
    db.payment.groupBy({ by: ["mode"], where: { ...where, voidedAt: null }, _sum: { amount: true }, _count: true }),
    db.lead.findMany({ where: { archivedAt: null, stage: "PAYMENT" }, orderBy: { stageChangedAt: "asc" }, take: 100, select: { id: true, name: true, company: true, value: true, stageChangedAt: true, owner: { select: { name: true } } } }),
    // everything not yet verified, regardless of the date range: Finance's to-do list
    db.payment.findMany({ where: { voidedAt: null, verifiedAt: null, lead: { archivedAt: null } }, orderBy: { paidAt: "asc" }, take: 200, include }),
  ]);
  const valid = rows.filter((r) => !r.voidedAt);
  return {
    rows, byMode, awaiting, queue, total: valid.reduce((s, r) => s + r.amount, 0), count: valid.length, receivable: awaiting.reduce((s, l) => s + l.value, 0),
    verified: valid.filter((r) => r.verifiedAt).reduce((s, r) => s + r.amount, 0), pendingAmount: queue.reduce((s, r) => s + r.amount, 0),
  };
}
