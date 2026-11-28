import { ORG_TZ } from "./tz";

const CURRENCY = process.env.NEXT_PUBLIC_CURRENCY || "USD";
const LOCALE = CURRENCY === "INR" ? "en-IN" : "en-US";
const cur = new Intl.NumberFormat(LOCALE, { style: "currency", currency: CURRENCY, maximumFractionDigits: 0 });
export const money = (n: number) => cur.format(n);

export const compactMoney = (n: number) => {
  const sym = cur.formatToParts(0).find((p) => p.type === "currency")?.value ?? "$";
  if (CURRENCY === "INR") {
    if (n >= 1e7) return `${sym}${(n / 1e7).toFixed(1)}Cr`;
    if (n >= 1e5) return `${sym}${(n / 1e5).toFixed(n >= 1e6 ? 0 : 1)}L`;
    if (n >= 1e3) return `${sym}${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k`;
    return `${sym}${n}`;
  }
  return n >= 1e6 ? `${sym}${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${sym}${Math.round(n / 1e3)}k` : n >= 1e3 ? `${sym}${(n / 1e3).toFixed(1)}k` : `${sym}${n}`;
};
export const currencySymbol = cur.formatToParts(0).find((p) => p.type === "currency")?.value ?? "$";

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
}

const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
export function relTime(d: Date | string, now = new Date()) {
  const t = new Date(d).getTime();
  const diff = t - now.getTime();
  const abs = Math.abs(diff);
  const m = 60_000, h = 60 * m, day = 24 * h;
  if (abs < m) return "just now";
  if (abs < h) return rtf.format(Math.round(diff / m), "minute");
  if (abs < day) return rtf.format(Math.round(diff / h), "hour");
  if (abs < 30 * day) return rtf.format(Math.round(diff / day), "day");
  return shortDate(d, true);
}

export const shortDate = (d: Date | string, year = false) =>
  new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}), timeZone: ORG_TZ });
export const timeOnly = (d: Date | string) =>
  new Date(d).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: ORG_TZ });
export const dateTime = (d: Date | string) =>
  new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: ORG_TZ });
