"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { requireUser, userCan } from "@/lib/auth";
import { fail, type Result } from "./server";

/** Finance confirms the money is actually in the account. Already-verified and voided payments are skipped. */
export async function verifyPayments(ids: string[]): Promise<Result<{ count: number }>> {
  const user = await requireUser();
  if (!userCan(user, "verifyPayments")) return fail("Your role can’t verify payments");
  const pending = await db.payment.findMany({ where: { id: { in: ids.slice(0, 500) }, voidedAt: null, verifiedAt: null }, include: { lead: { select: { id: true, name: true, ownerId: true } } } });
  if (!pending.length) return fail("Nothing to verify");
  await db.payment.updateMany({ where: { id: { in: pending.map((p) => p.id) } }, data: { verifiedAt: new Date(), verifiedById: user.id } });
  await audit(user, "payment.verified", "payment", undefined, { count: pending.length, total: pending.reduce((s, p) => s + p.amount, 0) });
  await Promise.all(pending.filter((p) => p.lead.ownerId && p.lead.ownerId !== user.id).map((p) =>
    notify(p.lead.ownerId!, { type: "VERIFIED", title: `Payment verified: ${p.lead.name}`, body: `₹${p.amount.toLocaleString("en-IN")} confirmed by ${user.name}`, href: `/sales/leads/${p.lead.id}` })));
  revalidatePath("/sales", "layout");
  return { ok: true, count: pending.length };
}
