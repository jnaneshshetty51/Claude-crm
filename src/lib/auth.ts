import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { SESSION_COOKIE, SESSION_IDLE_MS, verifySession } from "./session";

import type { Capability, DashboardKey } from "./permissions";
import { getRoleMap } from "./roles";

/** `role` is the role's key; `caps` is what that role allows right now (read fresh from the database on every request). */
export type SessionUser = {
  id: string; name: string; email: string; role: string; roleName: string; dashboard: DashboardKey; caps: Capability[];
  phone: string | null; mustChangePassword: boolean;
};

type UserRow = { id: string; name: string; email: string; role: string; phone: string | null; mustChangePassword: boolean };
export async function sessionUserFromRow(u: UserRow): Promise<SessionUser> {
  const r = (await getRoleMap()).get(u.role);
  return { id: u.id, name: u.name, email: u.email, role: u.role, roleName: r?.name ?? u.role, dashboard: r?.dashboard ?? "REP", caps: r?.capabilities ?? [], phone: u.phone, mustChangePassword: u.mustChangePassword };
}

export const getUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const s = await verifySession(jar.get(SESSION_COOKIE)?.value);
  if (!s) return null;
  const row = await db.session.findUnique({ where: { id: s.sid }, include: { user: true } });
  const now = Date.now();
  if (!row || row.revokedAt || row.userId !== s.uid || row.expiresAt.getTime() < now) return null;
  if (now - row.lastSeenAt.getTime() > SESSION_IDLE_MS) return null; // idle too long
  const u = row.user;
  if (!u.active || u.tokenVersion !== s.tv) return null;
  if (now - row.lastSeenAt.getTime() > 5 * 60_000) await db.session.update({ where: { id: row.id }, data: { lastSeenAt: new Date() } }).catch(() => null);
  return sessionUserFromRow(u);
});

/** Any signed-in user, even one who still has to change a temporary password. */
export async function requireSignedIn(): Promise<SessionUser> {
  const u = await getUser();
  if (!u) redirect("/login");
  return u;
}

export async function requireUser(): Promise<SessionUser> {
  const u = await requireSignedIn();
  if (u.mustChangePassword) redirect("/change-password");
  return u;
}

/** Signed in AND allowed to use this capability; otherwise bounced to their dashboard. */
export async function requireCap(cap: Capability): Promise<SessionUser> {
  const u = await requireUser();
  if (!u.caps.includes(cap)) redirect("/sales");
  return u;
}

export const requireManager = () => requireCap("manage");

export const requireAdmin = () => requireCap("admin");

/** Admin or Sales Manager. (Lead Manager, Finance etc. have their own, narrower capabilities.) */
export const isManager = (u: Pick<SessionUser, "caps">) => u.caps.includes("manage");
export const userCan = (u: Pick<SessionUser, "caps">, cap: Capability) => u.caps.includes(cap);

export { PASSWORD_MIN, passwordProblem } from "./password";
