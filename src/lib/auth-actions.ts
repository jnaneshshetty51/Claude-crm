"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { db } from "./db";
import { SESSION_COOKIE, sessionCookieOptions, signSession } from "./session";

// Simple in-memory throttle. Swap for Redis/Upstash when running multiple instances.
const attempts = new Map<string, { n: number; reset: number }>();
const MAX = 8, WINDOW = 10 * 60_000;

function throttled(key: string) {
  const now = Date.now();
  const a = attempts.get(key);
  if (!a || a.reset < now) { attempts.set(key, { n: 1, reset: now + WINDOW }); return false; }
  a.n++;
  return a.n > MAX;
}

// Pre-hashed dummy so unknown emails cost the same time as wrong passwords.
const DUMMY = bcrypt.hashSync("not-a-real-password", 10);

export async function login(_: unknown, fd: FormData): Promise<{ error: string; email: string } | undefined> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password.", email };
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (throttled(`${ip}|${email}`)) return { error: "Too many attempts. Try again in a few minutes.", email };

  const user = await db.user.findUnique({ where: { email } });
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY);
  if (!user || !user.active || !ok) return { error: "Incorrect email or password.", email };

  attempts.delete(`${ip}|${email}`);
  (await cookies()).set(SESSION_COOKIE, await signSession(user.id), sessionCookieOptions);
  redirect("/sales");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
