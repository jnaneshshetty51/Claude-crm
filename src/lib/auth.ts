import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { SESSION_COOKIE, verifySession } from "./session";

import { can, type Capability, type Role } from "./permissions";
export type { Role };
export type SessionUser = { id: string; name: string; email: string; role: Role; phone: string | null; mustChangePassword: boolean };

export const getUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const s = await verifySession(jar.get(SESSION_COOKIE)?.value);
  if (!s) return null;
  const u = await db.user.findUnique({ where: { id: s.uid } });
  if (!u || !u.active || u.tokenVersion !== s.tv) return null;
  return { id: u.id, name: u.name, email: u.email, role: u.role as Role, phone: u.phone, mustChangePassword: u.mustChangePassword };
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
  if (!can(u.role, cap)) redirect("/sales");
  return u;
}

export const requireManager = () => requireCap("manage");

export async function requireAdmin(): Promise<SessionUser> {
  const u = await requireUser();
  if (u.role !== "ADMIN") redirect("/sales");
  return u;
}

/** Admin or Sales Manager. (Lead Manager, Finance etc. have their own, narrower capabilities.) */
export const isManager = (u: Pick<SessionUser, "role">) => can(u.role, "manage");
export const userCan = (u: Pick<SessionUser, "role">, cap: Capability) => can(u.role, cap);

export const PASSWORD_MIN = 10;
export function passwordProblem(pw: string): string | null {
  if (pw.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters`;
  if (!/[a-zA-Z]/.test(pw) || !/\d/.test(pw)) return "Include both letters and numbers";
  if (/^(password|12345678|qwerty)/i.test(pw)) return "That password is too easy to guess";
  return null;
}
