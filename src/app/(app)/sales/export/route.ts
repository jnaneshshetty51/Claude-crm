import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getUser, userCan } from "@/lib/auth";
import { leadWhere } from "@/modules/sales/queries";
import { sourceLabel, stageMeta } from "@/modules/sales/constants";
import { toCsv, toXlsx } from "@/lib/spreadsheet";

export const dynamic = "force-dynamic";
const MAX = 20_000;

/** Exports the leads matching the current Leads filters. Managers only (it is a bulk data download). */
export async function GET(req: Request) {
  const u = await getUser();
  if (!u || u.mustChangePassword || !userCan(u, "exportLeads")) return new Response("Forbidden", { status: 403 });
  const sp = new URL(req.url).searchParams;
  const format = sp.get("format") === "xlsx" ? "xlsx" : "csv";
  const where = leadWhere(u, { q: sp.get("q") ?? undefined, stage: sp.get("stage") ?? undefined, source: sp.get("source") ?? undefined, owner: sp.get("owner") ?? undefined, view: sp.get("view") ?? undefined, batch: sp.get("batch") ?? undefined });
  const leads = await db.lead.findMany({ where, orderBy: { createdAt: "desc" }, take: MAX, include: { owner: { select: { name: true } }, batch: { select: { name: true } } } });

  const header = ["Name", "Company", "Phone", "Email", "City", "Source", "Stage", "Value", "Priority", "Owner", "Batch", "Call attempts", "Last contact", "Next follow-up", "Lost reason", "Notes", "Created"];
  const iso = (d: Date | null) => (d ? d.toISOString().replace("T", " ").slice(0, 16) + " UTC" : "");
  const rows = leads.map((l) => [l.name, l.company, l.phone, l.email, l.city, sourceLabel(l.source), stageMeta(l.stage).label, l.value, l.priority, l.owner?.name, l.batch?.name, l.callAttempts, iso(l.lastContactAt), iso(l.nextFollowUpAt), l.lostReason, l.notes, iso(l.createdAt)]);
  await audit(u, "leads.exported", "lead", undefined, { count: leads.length, format });

  const stamp = new Date().toISOString().slice(0, 10);
  if (format === "xlsx") {
    const buf = await toXlsx("Leads", [header, ...rows]);
    return new Response(new Uint8Array(buf), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="leads-${stamp}.xlsx"` } });
  }
  return new Response(toCsv([header, ...rows]), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="leads-${stamp}.csv"` } });
}
