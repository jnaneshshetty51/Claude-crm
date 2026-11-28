"use server";

import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import type { Result } from "./actions";

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

async function requireAdmin() {
  const u = await requireUser();
  return u.role === "ADMIN" ? u : null;
}

const newUser = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  role: z.enum(["ADMIN", "MANAGER", "REP"]),
});

export async function createUser(_: unknown, fd: FormData): Promise<Result> {
  if (!(await requireAdmin())) return fail("Only admins can add people");
  const p = newUser.safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0].message);
  if (await db.user.findUnique({ where: { email: p.data.email } })) return fail("That email is already in use");
  await db.user.create({ data: { name: p.data.name, email: p.data.email, role: p.data.role, passwordHash: await bcrypt.hash(p.data.password, 10) } });
  revalidatePath("/sales/team");
  return { ok: true };
}

export async function updateUser(id: string, patch: { role?: string; active?: boolean }): Promise<Result> {
  const admin = await requireAdmin();
  if (!admin) return fail("Only admins can change roles");
  if (id === admin.id) return fail("You can't change your own role or access");
  const data: { role?: string; active?: boolean } = {};
  if (patch.role && ["ADMIN", "MANAGER", "REP"].includes(patch.role)) data.role = patch.role;
  if (typeof patch.active === "boolean") data.active = patch.active;
  await db.user.update({ where: { id }, data });
  revalidatePath("/sales/team");
  return { ok: true };
}
