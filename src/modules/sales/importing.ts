import { normalizePhone } from "@/lib/phone";

/** Fields a spreadsheet column can be mapped to. "extra" keeps the column as additional detail; "ignore" drops it. */
export const FIELDS = [
  { key: "name", label: "Name" },
  { key: "first_name", label: "First name" },
  { key: "last_name", label: "Last name" },
  { key: "company", label: "Company" },
  { key: "phone", label: "Phone" },
  { key: "phone2", label: "Alternate phone" },
  { key: "email", label: "Email" },
  { key: "city", label: "City" },
  { key: "source", label: "Source" },
  { key: "value", label: "Deal value" },
  { key: "priority", label: "Priority" },
  { key: "notes", label: "Notes" },
  { key: "owner", label: "Assigned rep (email or name)" },
  { key: "extra", label: "Keep as extra detail" },
  { key: "ignore", label: "Ignore" },
] as const;
export type FieldKey = (typeof FIELDS)[number]["key"];
const FIELD_KEYS = new Set<string>(FIELDS.map((f) => f.key));
export const isFieldKey = (k: string): k is FieldKey => FIELD_KEYS.has(k);

const ALIASES: Record<Exclude<FieldKey, "extra" | "ignore">, string[]> = {
  name: ["name", "full name", "fullname", "contact", "contact name", "customer name", "lead name", "client name", "person"],
  first_name: ["first name", "firstname", "first", "given name", "fname"],
  last_name: ["last name", "lastname", "last", "surname", "family name", "lname"],
  company: ["company", "company name", "organization", "organisation", "business", "firm", "employer", "account"],
  phone: ["phone", "phone number", "mobile", "mobile number", "mobile no", "contact number", "contact no", "telephone", "tel", "cell", "whatsapp", "whatsapp number", "phone no", "number"],
  phone2: ["phone 2", "alternate phone", "alt phone", "secondary phone", "alternate number", "alt number", "mobile 2", "phone2", "other phone"],
  email: ["email", "e-mail", "email address", "mail", "email id", "emailid"],
  city: ["city", "location", "town", "place"],
  source: ["source", "lead source", "channel", "origin", "campaign"],
  value: ["value", "deal value", "amount", "budget", "worth", "deal size", "revenue"],
  priority: ["priority", "temperature", "rating", "hot/cold"],
  notes: ["notes", "note", "remarks", "remark", "comments", "comment", "description", "requirement"],
  owner: ["owner", "assigned to", "assignee", "sales rep", "rep", "agent", "assigned rep", "caller"],
};

const norm = (s: string) => s.toLowerCase().replace(/[_\-./]+/g, " ").replace(/\s+/g, " ").trim();

/** Guess a field for each header; each core field is used at most once, the rest become "extra". */
export function suggestMapping(headers: string[]): FieldKey[] {
  const used = new Set<string>();
  return headers.map((h) => {
    const n = norm(h);
    for (const [field, names] of Object.entries(ALIASES)) {
      if (!used.has(field) && names.some((x) => norm(x) === n)) { used.add(field); return field as FieldKey; }
    }
    return "extra";
  });
}

export type BuildOptions = { defaultCc: string; defaultSource: string; keepExtra: boolean };
export type BuiltLead = {
  row: number; name: string; company?: string; email?: string; phone?: string; city?: string; source: string;
  value: number; priority: "LOW" | "MEDIUM" | "HIGH"; notes?: string; ownerRef?: string; extra?: Record<string, string>;
};
export type RowIssue = { row: number; message: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function priorityOf(v: string): BuiltLead["priority"] {
  const s = v.toLowerCase();
  if (/(high|hot|urgent|a\+?)$/.test(s) || s === "1") return "HIGH";
  if (/(low|cold|c)$/.test(s) || s === "3") return "LOW";
  return "MEDIUM";
}

/** Turns raw spreadsheet rows into validated leads. Row numbers are spreadsheet rows (header = row 1). */
export function buildLeads(headers: string[], rows: string[][], mapping: FieldKey[], opts: BuildOptions) {
  const leads: BuiltLead[] = [];
  const errors: RowIssue[] = [];
  const duplicates: RowIssue[] = [];
  const seenPhone = new Set<string>(), seenEmail = new Set<string>();
  const col = (f: FieldKey) => mapping.indexOf(f);

  rows.forEach((r, i) => {
    const row = i + 2;
    const get = (f: FieldKey) => { const c = col(f); return c >= 0 ? (r[c] ?? "").trim() : ""; };
    if (r.every((x) => !x.trim())) return;

    const full = get("name") || [get("first_name"), get("last_name")].filter(Boolean).join(" ");
    const rawEmail = get("email").toLowerCase();
    const email = rawEmail && EMAIL.test(rawEmail) ? rawEmail : undefined;
    const phone = normalizePhone(get("phone"), opts.defaultCc) ?? normalizePhone(get("phone2"), opts.defaultCc) ?? undefined;
    const company = get("company") || undefined;

    if (!phone && !email) {
      errors.push({ row, message: get("phone") || rawEmail ? "No valid phone or email" : "Missing phone and email" });
      return;
    }
    const name = (full || company || phone || email || "").slice(0, 120);
    if (!name) { errors.push({ row, message: "Missing name" }); return; }

    if ((phone && seenPhone.has(phone)) || (email && seenEmail.has(email))) { duplicates.push({ row, message: "Duplicate within the file" }); return; }
    if (phone) seenPhone.add(phone);
    if (email) seenEmail.add(email);

    const value = Math.round(Number(get("value").replace(/[^\d.]/g, "")) || 0);
    const extra: Record<string, string> = Object.create(null);
    const alt = get("phone2");
    if (alt && normalizePhone(alt, opts.defaultCc) !== phone) extra["Alternate phone"] = alt;
    if (opts.keepExtra) mapping.forEach((f, c) => { const h = headers[c]; if (f === "extra" && (r[c] ?? "").trim() && !["__proto__", "constructor", "prototype"].includes(h)) extra[h.slice(0, 80)] = r[c].trim().slice(0, 500); });

    leads.push({
      row, name, company: company?.slice(0, 120), email, phone, city: get("city").slice(0, 80) || undefined,
      source: (get("source") || opts.defaultSource || "Other").slice(0, 60),
      value, priority: priorityOf(get("priority")), notes: get("notes").slice(0, 2000) || undefined,
      ownerRef: get("owner") || undefined, extra: Object.keys(extra).length ? extra : undefined,
    });
  });
  return { leads, errors, duplicates };
}

/** Deal leads out to reps in turn (round-robin). Deterministic so it can be tested. */
export function roundRobin<T extends { id: string }>(count: number, reps: T[], startAt = 0): string[] {
  if (!reps.length) return [];
  return Array.from({ length: count }, (_, i) => reps[(startAt + i) % reps.length].id);
}
