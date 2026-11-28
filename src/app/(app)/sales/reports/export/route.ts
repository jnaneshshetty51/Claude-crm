import { getUser, isManager } from "@/lib/auth";
import { rangeFor, repReport } from "@/modules/sales/reports";
import { toCsv } from "@/lib/spreadsheet";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = await getUser();
  if (!u || u.mustChangePassword || !isManager(u)) return new Response("Forbidden", { status: 403 });
  const r = rangeFor(new URL(req.url).searchParams.get("range") ?? "30");
  const reps = await repReport(r.from, r.to);
  const csv = toCsv([
    ["Rep", "Leads received", "Calls", "Connected", "Connect rate %", "Interested", "Talk time (min)", "Leads worked", "WhatsApp sent", "Emails sent", "Won", "Won value"],
    ...reps.map((x) => [x.name, x.received, x.calls, x.connected, x.connectRate, x.interested, x.talkMin, x.leadsWorked, x.whatsapp, x.emails, x.won, x.wonValue]),
  ]);
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="rep-report-${r.key}d.csv"` } });
}
