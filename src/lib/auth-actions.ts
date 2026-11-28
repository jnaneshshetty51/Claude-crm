"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { db } from "./db";
import { audit } from "./audit";
import { passwordProblem, requireSignedIn } from "./auth";
import { LIMITS, clientIp, endCurrentSession, recordAttempt, revokeAllSessions, startSession, throttled } from "./sessions";

const COST = 11;
// Hashed once at startup so an unknown email costs the same time as a wrong password (no account enumeration by timing).
const DUMMY = bcrypt.hashSync("not-a-real-password", COST);

export async function login(_: unknown, fd: FormData): Promise<{ error: string; email: string } | undefined> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase().slice(0, 200);
  const password = String(fd.get("password") ?? "").slice(0, 200);
  if (!email || !password) return { error: "Enter your email and password.", email };

  const ip = clientIp(await headers());
  const keys = [`e:${email}`, ...(ip ? [`i:${ip}`] : [])];
  if (await throttled([{ key: `e:${email}`, max: LIMITS.email }, ...(ip ? [{ key: `i:${ip}`, max: LIMITS.ip }] : [])])) {
    return { error: "Too many attempts. Wait 15 minutes and try again.", email };
  }

  const user = await db.user.findUnique({ where: { email } });
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY);
  if (!user || !user.active || !ok) {
    await recordAttempt(keys, false);
    await audit(user ? { id: user.id, name: user.name } : null, "auth.login_failed", "user", user?.id, { email, ip });
    return { error: "Incorrect email or password.", email };
  }

  await recordAttempt(keys, true);
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await startSession(user);
  redirect(user.mustChangePassword ? "/change-password" : "/sales");
}

export async function logout() {
  await endCurrentSession();
  redirect("/login");
}

/** Used both for voluntary changes and the forced change after an admin reset. */
export async function changePassword(_: unknown, fd: FormData): Promise<{ error: string } | { ok: true } | undefined> {
  const me = await requireSignedIn();
  const current = String(fd.get("current") ?? "").slice(0, 200);
  const next = String(fd.get("next") ?? "").slice(0, 200);
  const confirm = String(fd.get("confirm") ?? "").slice(0, 200);
  if (await throttled([{ key: `pw:${me.id}`, max: LIMITS.password }])) return { error: "Too many attempts. Wait 15 minutes and try again." };
  const u = await db.user.findUnique({ where: { id: me.id } });
  if (!u || !(await bcrypt.compare(current, u.passwordHash))) {
    await recordAttempt([`pw:${me.id}`], false);
    return { error: "Your current password is incorrect." };
  }
  if (next !== confirm) return { error: "The new passwords don’t match." };
  const problem = passwordProblem(next, { name: u.name, email: u.email });
  if (problem) return { error: problem };
  if (await bcrypt.compare(next, u.passwordHash)) return { error: "Choose a password you haven’t used just now." };
  const updated = await db.user.update({
    where: { id: u.id },
    data: { passwordHash: await bcrypt.hash(next, COST), mustChangePassword: false, tokenVersion: { increment: 1 } },
  });
  await revokeAllSessions(u.id); // every device, including this one…
  await audit({ id: u.id, name: u.name }, "auth.password_changed", "user", u.id);
  await startSession(updated); // …then keep this one signed in with a fresh session
  redirect("/sales");
}
