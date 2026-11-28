import { getUser, userCan } from "@/lib/auth";
import { toCsv } from "@/lib/spreadsheet";

export async function GET() {
  const u = await getUser();
  if (!u || !userCan(u, "importLeads")) return new Response("Forbidden", { status: 403 });
  const csv = toCsv([
    ["Name", "Phone", "Email", "Company", "City", "Source", "Deal value", "Notes"],
    ["Asha Rao", "+91 98765 43210", "asha@example.com", "Rao Traders", "Pune", "Justdial", 50000, "Wants a demo next week"],
    ["Vikram Shah", "9123456780", "", "Shah & Sons", "Mumbai", "IndiaMART", "", ""],
  ]);
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="leads-sample.csv"' } });
}
