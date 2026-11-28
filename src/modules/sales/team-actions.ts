"use server";

import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getSettings } from "@/lib/settings";
import { normalizePhone } from "@/lib/phone";
import { passwordProblem, requireUser } from "@/lib/auth";
import { ROLE_KEYS } from "@/lib/permissions";
import { fail, type Result } from "./server";

async function requireAdmin() {
  const u = await requireUser();
  return u.role === "ADMIN" ? u : null;
}

const newUser = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().max(128),
  role: z.enum(ROLE_KEYS as [string, ...string[]]),
  phone: z.string().trim().max(30).optional(),
});

export async function createUser(_: unknown, fd: FormData): Promise<Result> {
  const admin = await requireAdmin();
  if (!admin) return fail("Only admins can add people");
  const p = newUser.safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0].message);
  const problem = passwordProblem(p.data.password);
  if (problem) return fail(problem);
  if (await db.user.findUnique({ where: { email: p.data.email } })) return fail("That email is already in use");
  const org = await getSettings();
  const phone = p.data.phone ? normalizePhone(p.data.phone, org.defaultCountryCode) : null;
  if (p.data.phone && !phone) return fail("That phone number doesn’t look right");
  const u = await db.user.create({
    data: { name: p.data.name, email: p.data.email, role: p.data.role, phone, mustChangePassword: true, passwordHash: await bcrypt.hash(p.data.password, 11) },
  });
  await audit(admin, "user.created", "user", u.id, { email: u.email, role: u.role });
  revalidatePath("/sales/team");
  return { ok: true };
}

export async function updateUser(id: string, patch: { role?: string; active?: boolean }): Promise<Result> {
  const admin = await requireAdmin();
  if (!admin) return fail("Only admins can change roles");
  if (id === admin.id) return fail("You can’t change your own role or access");
  const data: { role?: string; active?: boolean; tokenVersion?: { increment: number } } = {};
  if (patch.role && (ROLE_KEYS as string[]).includes(patch.role)) data.role = patch.role;
  if (typeof patch.active === "boolean") { data.active = patch.active; if (!patch.active) data.tokenVersion = { increment: 1 }; }
  await db.user.update({ where: { id }, data });
  await audit(admin, "user.updated", "user", id, patch);
  revalidatePath("/sales/team");
  return { ok: true };
}

/** Sets a temporary password, forces a change at next sign-in and signs the person out everywhere. */
export async function resetPassword(id: string, temp: string): Promise<Result> {
  const admin = await requireAdmin();
  if (!admin) return fail("Only admins can reset passwords");
  const problem = passwordProblem(temp);
  if (problem) return fail(problem);
  await db.user.update({ where: { id }, data: { passwordHash: await bcrypt.hash(temp, 11), mustChangePassword: true, tokenVersion: { increment: 1 } } });
  await audit(admin, "user.password_reset", "user", id);
  return { ok: true };
}

export async function setUserPhone(id: string, phone: string): Promise<Result> {
  const admin = await requireAdmin();
  if (!admin) return fail("Only admins can edit numbers");
  const org = await getSettings();
  const n = phone.trim() ? normalizePhone(phone, org.defaultCountryCode) : null;
  if (phone.trim() && !n) return fail("That phone number doesn’t look right");
  await db.user.update({ where: { id }, data: { phone: n } });
  await audit(admin, "user.phone_set", "user", id, { phone: n });
  revalidatePath("/sales/team");
  return { ok: true };
}
