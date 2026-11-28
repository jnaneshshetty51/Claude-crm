import { CALL_OUTCOMES, STAGE_KEYS, SOURCES } from "./constants";

/** Stage the UI should pre-select after a call with this outcome. Never moves a lead backwards. */
export function suggestStage(current: string, outcome: string): string {
  const o = CALL_OUTCOMES.find((x) => x.key === outcome);
  if (!o) return current;
  const ci = STAGE_KEYS.indexOf(current as never);
  const si = STAGE_KEYS.indexOf(o.suggest as never);
  if (current === "WON" || current === "LOST") return current;
  if (o.suggest === "LOST") return current; // losing a lead is always an explicit choice
  return si > ci ? o.suggest : current;
}

export function normalizePhone(p?: string | null) {
  if (!p) return null;
  const d = p.replace(/[^\d+]/g, "");
  return d.length >= 6 ? d : null;
}

/** Minimal RFC-4180 CSV parser (quotes, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

const HEADER_ALIASES: Record<string, string> = {
  name: "name", "full name": "name", fullname: "name", contact: "name",
  company: "company", organization: "company", organisation: "company",
  email: "email", "e-mail": "email", "email address": "email",
  phone: "phone", mobile: "phone", telephone: "phone", "phone number": "phone",
  source: "source", value: "value", "deal value": "value", amount: "value",
  notes: "notes", note: "notes",
};

export type ImportRow = { name: string; company?: string; email?: string; phone?: string; source: string; value: number; notes?: string };

export function rowsToLeads(rows: string[][]): { leads: ImportRow[]; errors: string[] } {
  const errors: string[] = [];
  if (rows.length < 2) return { leads: [], errors: ["File needs a header row and at least one lead."] };
  const header = rows[0].map((h) => HEADER_ALIASES[h.trim().toLowerCase()] ?? "");
  if (!header.includes("name")) return { leads: [], errors: ['Missing a "name" column.'] };
  const leads: ImportRow[] = [];
  rows.slice(1).forEach((r, i) => {
    const o: Record<string, string> = {};
    header.forEach((k, idx) => { if (k) o[k] = (r[idx] ?? "").trim(); });
    if (!o.name) { errors.push(`Row ${i + 2}: missing name`); return; }
    if (o.email && !/^\S+@\S+\.\S+$/.test(o.email)) { errors.push(`Row ${i + 2}: invalid email`); return; }
    const src = SOURCES.find((s) => s.key === o.source?.toUpperCase().replace(/[\s-]+/g, "_") || s.label.toLowerCase() === o.source?.toLowerCase());
    const value = Number((o.value ?? "").replace(/[^\d.]/g, "")) || 0;
    leads.push({
      name: o.name, company: o.company || undefined, email: o.email?.toLowerCase() || undefined,
      phone: o.phone || undefined, source: src?.key ?? "OTHER", value: Math.round(value), notes: o.notes || undefined,
    });
  });
  return { leads, errors };
}
