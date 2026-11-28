import { getUser, userCan } from "@/lib/auth";
import { rangeFor, repReport } from "@/modules/sales/reports";
import { toCsv } from "@/lib/spreadsheet";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const u = await getUser();
  if (!u || u.mustChangePassword || !userCan(u, "seeReports")) return new Response("Forbidden", { status: 403 });
  const r = rangeFor(new URL(req.url).searchParams.get("range") ?? "30");
  const reps = await repReport(r.from, r.to);
  const csv = toCsv([
    ["Rep", "Leads received", "Calls", "Connected", "Connect rate %", "Meetings booked", "Talk time (min)", "Leads worked", "WhatsApp sent", "Emails sent", "Customers paid", "Revenue collected"],
    ...reps.map((x) => [x.name, x.received, x.calls, x.connected, x.connectRate, x.meetings, x.talkMin, x.leadsWorked, x.whatsapp, x.emails, x.won, x.wonValue]),
  ]);
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="rep-report-${r.key}d.csv"` } });
}
