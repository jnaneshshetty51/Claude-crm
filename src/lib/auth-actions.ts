"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { db } from "./db";
import { audit } from "./audit";
import { passwordProblem, requireSignedIn } from "./auth";
import { SESSION_COOKIE, sessionCookieOptions, signSession } from "./session";

// In-memory throttle (fine for a single app instance; use Redis if you ever scale out).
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
  if (!user || !user.active || !ok) {
    await audit(user ? { id: user.id, name: user.name } : null, "auth.login_failed", "user", user?.id, { email, ip });
    return { error: "Incorrect email or password.", email };
  }

  attempts.delete(`${ip}|${email}`);
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  (await cookies()).set(SESSION_COOKIE, await signSession(user.id, user.tokenVersion), sessionCookieOptions);
  redirect(user.mustChangePassword ? "/change-password" : "/sales");
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}

/** Used both for voluntary changes and the forced change after an admin reset. */
export async function changePassword(_: unknown, fd: FormData): Promise<{ error: string } | { ok: true } | undefined> {
  const me = await requireSignedIn();
  const current = String(fd.get("current") ?? "");
  const next = String(fd.get("next") ?? "");
  const confirm = String(fd.get("confirm") ?? "");
  const u = await db.user.findUnique({ where: { id: me.id } });
  if (!u || !(await bcrypt.compare(current, u.passwordHash))) return { error: "Your current password is incorrect." };
  if (next !== confirm) return { error: "The new passwords don’t match." };
  const problem = passwordProblem(next);
  if (problem) return { error: problem };
  if (await bcrypt.compare(next, u.passwordHash)) return { error: "Choose a password you haven’t used just now." };
  const updated = await db.user.update({
    where: { id: u.id },
    data: { passwordHash: await bcrypt.hash(next, 11), mustChangePassword: false, tokenVersion: { increment: 1 } },
  });
  await audit({ id: u.id, name: u.name }, "auth.password_changed", "user", u.id);
  // every other device is signed out; keep this one signed in
  (await cookies()).set(SESSION_COOKIE, await signSession(updated.id, updated.tokenVersion), sessionCookieOptions);
  redirect("/sales");
}
