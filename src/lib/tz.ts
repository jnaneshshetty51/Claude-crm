/**
 * Organisation-wide timezone helpers. One fixed timezone (NEXT_PUBLIC_ORG_TIMEZONE) is used on both
 * server and client, so server-rendered and hydrated output always match and "today" means the same
 * thing for everyone in the org.
 */
export const ORG_TZ = process.env.NEXT_PUBLIC_ORG_TIMEZONE || "UTC";

function parts(d: Date, tz = ORG_TZ) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  const o: Record<string, number> = {};
  for (const p of f.formatToParts(d)) if (p.type !== "literal") o[p.type] = Number(p.value);
  return o as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

/** Offset (ms) of `tz` from UTC at instant `d`. */
function offset(d: Date, tz: string) {
  const p = parts(d, tz);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(d.getTime() / 1000) * 1000;
}

/** "2026-11-29T09:30" interpreted in the org timezone → UTC Date. Returns null when invalid. */
export function zonedToUtc(local: string, tz = ORG_TZ): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(local);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let t = guess - offset(new Date(guess), tz);
  t = guess - offset(new Date(t), tz); // second pass handles DST edges
  const out = new Date(t);
  return isNaN(out.getTime()) ? null : out;
}

/** Value for <input type="datetime-local"> showing `d` in the org timezone. */
export function toInputValue(d: Date, tz = ORG_TZ) {
  const p = parts(d, tz), z = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${z(p.month)}-${z(p.day)}T${z(p.hour)}:${z(p.minute)}`;
}

export function startOfDay(d = new Date(), tz = ORG_TZ): Date {
  const p = parts(d, tz);
  return zonedToUtc(`${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}T00:00`, tz)!;
}

export const addDays = (d: Date, n: number, tz = ORG_TZ) => startOfDay(new Date(startOfDay(d, tz).getTime() + (n * 24 + 12) * 3_600_000), tz);

export function tomorrowAt(hour: number, tz = ORG_TZ) {
  const t = addDays(new Date(), 1, tz);
  return toInputValue(new Date(t.getTime() + hour * 3_600_000), tz);
}

export const hourInTz = (d = new Date(), tz = ORG_TZ) => parts(d, tz).hour;

/** "2026-11" for the month containing `d` in the org timezone. */
export function monthKey(d = new Date(), tz = ORG_TZ) {
  const p = parts(d, tz);
  return `${p.year}-${String(p.month).padStart(2, "0")}`;
}

/** [start, end) of the org-timezone month containing `d`. */
export function monthRange(d = new Date(), tz = ORG_TZ): { start: Date; end: Date; days: number; elapsed: number } {
  const p = parts(d, tz);
  const next = p.month === 12 ? { y: p.year + 1, m: 1 } : { y: p.year, m: p.month + 1 };
  const start = zonedToUtc(`${p.year}-${String(p.month).padStart(2, "0")}-01T00:00`, tz)!;
  const end = zonedToUtc(`${next.y}-${String(next.m).padStart(2, "0")}-01T00:00`, tz)!;
  return { start, end, days: Math.round((end.getTime() - start.getTime()) / 86_400_000), elapsed: p.day };
}
