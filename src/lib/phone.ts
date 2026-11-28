/**
 * Normalises phone numbers so duplicates match regardless of spaces, dashes or leading zeros.
 * `defaultCc` is the org's default country code (digits, e.g. "91") for numbers written without one.
 *
 *   "+91 98765-43210" → "+919876543210"
 *   "098765 43210"    → "+919876543210"   (cc 91)
 *   "9876543210"      → "+919876543210"   (cc 91)
 *   "919876543210"    → "+919876543210"   (cc 91, already has the code)
 *   "9.876543210E9"   → "+919876543210"   (spreadsheet float damage)
 */
export function normalizePhone(raw?: string | null, defaultCc = ""): string | null {
  if (raw === null || raw === undefined) return null;
  let s = String(raw).trim();
  if (!s) return null;
  if (/^\d+(\.\d+)?e\+?\d+$/i.test(s)) s = Math.round(Number(s)).toString();
  s = s.replace(/^(\d+)\.0+$/, "$1");
  const intl = s.startsWith("+") || s.startsWith("00");
  let d = s.replace(/\D/g, "");
  if (s.startsWith("00")) d = d.slice(2);
  if (d.length < 6 || d.length > 15) return null;
  if (intl) return `+${d}`;
  const cc = defaultCc.replace(/\D/g, "");
  if (!cc) return d.length > 10 ? `+${d}` : d;
  d = d.replace(/^0+/, "");
  if (d.length > 10 && d.startsWith(cc)) return `+${d}`;
  if (d.length > 10) return `+${d}`;
  return `+${cc}${d}`;
}

/** Digits only, for wa.me links and WhatsApp JIDs. */
export const waDigits = (p?: string | null) => (p ? p.replace(/\D/g, "") : "");
