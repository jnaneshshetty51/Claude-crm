import "server-only";
import { randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { db } from "./db";
import { SESSION_ABSOLUTE_MS, SESSION_COOKIE, sessionCookieOptions, signSession, verifySession } from "./session";

/**
 * The client address, but only when we are behind a proxy we control (TRUST_PROXY=1). Then it's the LAST
 * entry of X-Forwarded-For — the one our own proxy appended; earlier entries are attacker-controlled.
 */
export function clientIp(h: Headers): string | null {
  if (process.env.TRUST_PROXY !== "1") return null;
  const xff = h.get("x-forwarded-for")?.split(",").map((x) => x.trim()).filter(Boolean);
  return xff?.length ? xff[xff.length - 1] : h.get("x-real-ip");
}

/** Creates a Session row and sets the cookie. */
export async function startSession(user: { id: string; tokenVersion: number }) {
  const h = await headers();
  const id = randomBytes(24).toString("hex");
  await db.session.create({
    data: { id, userId: user.id, expiresAt: new Date(Date.now() + SESSION_ABSOLUTE_MS), ip: clientIp(h), userAgent: h.get("user-agent")?.slice(0, 200) ?? null },
  });
  (await cookies()).set(SESSION_COOKIE, await signSession(user.id, user.tokenVersion, id), sessionCookieOptions);
  // housekeeping: forget sessions that ended more than a month ago
  void db.session.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 30 * 86_400_000) } } }).catch(() => null);
}

/** Ends the current browser's session for real (the cookie alone is no longer enough to get back in). */
export async function endCurrentSession() {
  const jar = await cookies();
  const s = await verifySession(jar.get(SESSION_COOKIE)?.value);
  if (s) await db.session.updateMany({ where: { id: s.sid, revokedAt: null }, data: { revokedAt: new Date() } });
  jar.delete(SESSION_COOKIE);
}

/** Ends every session a person has (optionally keeping one). */
export async function revokeAllSessions(userId: string, exceptSid?: string) {
  await db.session.updateMany({ where: { userId, revokedAt: null, ...(exceptSid ? { id: { not: exceptSid } } : {}) }, data: { revokedAt: new Date() } });
}

// ---------------------------------------------------------------------------------------------- throttling
const WINDOW_MS = 15 * 60_000;
export const LIMITS = { email: 8, ip: 40, password: 6 } as const;

/** True when any of the keys has had too many failures recently. Stored in the database, so it can't be reset by restarting or by spoofing headers. */
export async function throttled(keys: { key: string; max: number }[]) {
  const since = new Date(Date.now() - WINDOW_MS);
  for (const k of keys) if ((await db.loginAttempt.count({ where: { key: k.key, success: false, at: { gte: since } } })) >= k.max) return true;
  return false;
}
export async function recordAttempt(keys: string[], success: boolean) {
  await db.loginAttempt.createMany({ data: keys.map((key) => ({ key, success })) });
  if (Math.random() < 0.02) void db.loginAttempt.deleteMany({ where: { at: { lt: new Date(Date.now() - 86_400_000) } } }).catch(() => null);
}
