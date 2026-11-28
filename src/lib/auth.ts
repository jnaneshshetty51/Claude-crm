import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { SESSION_COOKIE, verifySession } from "./session";

export type Role = "ADMIN" | "MANAGER" | "REP";
export type SessionUser = { id: string; name: string; email: string; role: Role };

export const getUser = cache(async (): Promise<SessionUser | null> => {
  const jar = await cookies();
  const uid = await verifySession(jar.get(SESSION_COOKIE)?.value);
  if (!uid) return null;
  const u = await db.user.findUnique({ where: { id: uid } });
  if (!u || !u.active) return null;
  return { id: u.id, name: u.name, email: u.email, role: u.role as Role };
});

export async function requireUser(): Promise<SessionUser> {
  const u = await getUser();
  if (!u) redirect("/login");
  return u;
}

export async function requireManager(): Promise<SessionUser> {
  const u = await requireUser();
  if (u.role === "REP") redirect("/sales");
  return u;
}

export const isManager = (u: SessionUser) => u.role !== "REP";
