import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getUser, userCan } from "@/lib/auth";
import { rangeFor } from "@/modules/sales/reports";
import { paymentModeLabel } from "@/modules/sales/constants";
import { toCsv } from "@/lib/spreadsheet";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = await getUser();
  if (!u || u.mustChangePassword || !userCan(u, "seePayments")) return new Response("Forbidden", { status: 403 });
  const r = rangeFor(new URL(req.url).searchParams.get("range") ?? "30");
  const rows = await db.payment.findMany({ where: { paidAt: { gte: r.from, lt: r.to } }, orderBy: { paidAt: "asc" }, include: { lead: { select: { name: true, company: true, phone: true, owner: { select: { name: true } } } }, recordedBy: { select: { name: true } }, verifiedBy: { select: { name: true } } } });
  await audit(u, "payments.exported", "payment", undefined, { count: rows.length });
  const csv = toCsv([
    ["Paid on", "Lead", "Company", "Phone", "Amount", "Mode", "Reference", "Rep", "Recorded by", "Status", "Verified by", "Void reason"],
    ...rows.map((x) => [x.paidAt.toISOString().slice(0, 10), x.lead.name, x.lead.company, x.lead.phone, x.amount, paymentModeLabel(x.mode), x.reference, x.lead.owner?.name, x.recordedBy?.name, x.voidedAt ? "VOIDED" : x.verifiedAt ? "VERIFIED" : "PENDING", x.verifiedBy?.name, x.voidReason]),
  ]);
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="payments-${r.key}d.csv"` } });
}
