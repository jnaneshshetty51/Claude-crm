"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getSettings } from "@/lib/settings";
import { normalizePhone } from "@/lib/phone";
import { passwordProblem, requireUser, type SessionUser } from "@/lib/auth";
import { getRoleMap } from "@/lib/roles";
import { revokeAllSessions } from "@/lib/sessions";
import { CAPABILITY_KEYS, defaultRole, roleProblem, type Capability, type DashboardKey } from "@/lib/permissions";
import { fail, type Result } from "./server";

/** Every action here is admin-only. Returns the admin, or null. */
async function admin(): Promise<SessionUser | null> {
  const u = await requireUser();
  return u.caps.includes("admin") ? u : null;
}
const NOT_ADMIN = "Only administrators can change people and access.";
const done = () => { revalidatePath("/", "layout"); };

/** Active people whose role grants "admin", optionally ignoring one person and/or pretending a role has different capabilities. */
async function activeAdmins(opts: { exclude?: string; roleOverride?: { key: string; caps: string[] } } = {}) {
  const roles = await getRoleMap();
  const holds = (role: string) => (opts.roleOverride?.key === role ? opts.roleOverride.caps : roles.get(role)?.capabilities ?? []).includes("admin" as never);
  const users = await db.user.findMany({ where: { active: true, ...(opts.exclude ? { id: { not: opts.exclude } } : {}) }, select: { role: true } });
  return users.filter((u) => holds(u.role)).length;
}

// ============================================================================================== USERS
const base = {
  name: z.string().trim().min(1, "Name is required").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
  phone: z.string().trim().max(30).optional(),
  role: z.string().min(1, "Choose a role"),
};

async function cleanPhone(raw?: string): Promise<{ phone: string | null } | { error: string }> {
  if (!raw) return { phone: null };
  const p = normalizePhone(raw, (await getSettings()).defaultCountryCode);
  return p ? { phone: p } : { error: "That phone number doesn’t look right" };
}

export async function createUser(_: unknown, fd: FormData): Promise<Result> {
  const me = await admin();
  if (!me) return fail(NOT_ADMIN);
  const p = z.object({ ...base, password: z.string().max(128) }).safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0].message);
  const roles = await getRoleMap();
  if (!roles.has(p.data.role)) return fail("That role doesn’t exist");
  const problem = passwordProblem(p.data.password, { name: p.data.name, email: p.data.email });
  if (problem) return fail(problem);
  if (await db.user.findUnique({ where: { email: p.data.email } })) return fail("That email is already in use");
  const ph = await cleanPhone(p.data.phone);
  if ("error" in ph) return fail(ph.error);
  const u = await db.user.create({ data: { name: p.data.name, email: p.data.email, role: p.data.role, phone: ph.phone, mustChangePassword: true, passwordHash: await bcrypt.hash(p.data.password, 11) } });
  await audit(me, "user.created", "user", u.id, { email: u.email, role: p.data.role });
  done();
  return { ok: true };
}

/** Edit name, email, number and role. Guards: you can't change your own role, and the last administrator can't lose access. */
export async function updateUser(_: unknown, fd: FormData): Promise<Result> {
  const me = await admin();
  if (!me) return fail(NOT_ADMIN);
  const id = String(fd.get("id") ?? "");
  const p = z.object(base).safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0].message);
  const target = await db.user.findUnique({ where: { id } });
  if (!target) return fail("Person not found");
  const roles = await getRoleMap();
  const newRole = roles.get(p.data.role);
  if (!newRole) return fail("That role doesn’t exist");
  const roleChanged = p.data.role !== target.role;
  if (roleChanged && id === me.id) return fail("You can’t change your own role. Ask another administrator.");
  if (roleChanged && target.active && roles.get(target.role)?.capabilities.includes("admin" as never) && !newRole.capabilities.includes("admin")) {
    if ((await activeAdmins({ exclude: id })) === 0) return fail("This is the only administrator. Make someone else an administrator first.");
  }
  const other = await db.user.findFirst({ where: { email: p.data.email, id: { not: id } }, select: { id: true } });
  if (other) return fail("That email is already in use");
  const ph = await cleanPhone(p.data.phone);
  if ("error" in ph) return fail(ph.error);
  await db.user.update({ where: { id }, data: { name: p.data.name, email: p.data.email, phone: ph.phone, role: p.data.role } });
  if (roleChanged) await audit(me, "access.role_changed", "user", id, { name: target.name, from: target.role, to: p.data.role });
  else await audit(me, "user.updated", "user", id);
  done();
  return { ok: true };
}

export async function setUserActive(id: string, active: boolean): Promise<Result> {
  const me = await admin();
  if (!me) return fail(NOT_ADMIN);
  if (id === me.id) return fail("You can’t deactivate yourself.");
  const target = await db.user.findUnique({ where: { id } });
  if (!target) return fail("Person not found");
  if (!active && target.active && (await getRoleMap()).get(target.role)?.capabilities.includes("admin" as never) && (await activeAdmins({ exclude: id })) === 0) {
    return fail("This is the only administrator. Make someone else an administrator first.");
  }
  await db.user.update({ where: { id }, data: { active, ...(active ? {} : { tokenVersion: { increment: 1 } }) } });
  if (!active) await revokeAllSessions(id);
  await audit(me, active ? "access.reactivated" : "access.deactivated", "user", id, { name: target.name });
  done();
  return { ok: true };
}

/** Ends every signed-in session for a person (they must sign in again). */
export async function signOutEverywhere(id: string): Promise<Result> {
  const me = await admin();
  if (!me) return fail(NOT_ADMIN);
  if (id === me.id) return fail("To end your own sessions, change your password from My account.");
  await db.user.update({ where: { id }, data: { tokenVersion: { increment: 1 } } });
  await revokeAllSessions(id);
  await audit(me, "access.signed_out", "user", id);
  done();
  return { ok: true };
}

/** Sets a temporary password, forces a change at next sign-in and signs the person out everywhere. */
export async function resetPassword(id: string, temp: string): Promise<Result> {
  const me = await admin();
  if (!me) return fail(NOT_ADMIN);
  const target = await db.user.findUnique({ where: { id }, select: { name: true, email: true } });
  if (!target) return fail("Person not found");
  const problem = passwordProblem(temp, target);
  if (problem) return fail(problem);
  await db.user.update({ where: { id }, data: { passwordHash: await bcrypt.hash(temp, 11), mustChangePassword: true, tokenVersion: { increment: 1 } } });
  await revokeAllSessions(id);
  await audit(me, "user.password_reset", "user", id);
  return { ok: true };
}

// ============================================================================================== ROLES
const roleSchema = z.object({
  key: z.string().optional(),
  name: z.string().trim().max(60),
  description: z.string().trim().max(300).default(""),
  dashboard: z.string(),
});

const diff = (before: readonly string[], after: readonly string[]) => ({ added: after.filter((c) => !before.includes(c)), removed: before.filter((c) => !after.includes(c)) });

/** Creates a custom role, or edits an existing one. The Admin role is locked. */
export async function saveRole(_: unknown, fd: FormData): Promise<Result<{ key: string }>> {
  const me = await admin();
  if (!me) return fail(NOT_ADMIN);
  const p = roleSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return fail("Check the role details");
  const caps = [...new Set(fd.getAll("cap").map(String))].filter((c): c is Capability => (CAPABILITY_KEYS as string[]).includes(c));
  const problem = roleProblem({ name: p.data.name, dashboard: p.data.dashboard, capabilities: caps });
  if (problem) return fail(problem);

  const roles = await getRoleMap();
  const existing = p.data.key ? roles.get(p.data.key) : null;
  if (p.data.key && !existing) return fail("That role no longer exists");
  if (existing?.key === "ADMIN") return fail("The Admin role is locked so the organization can never lock itself out.");
  if ([...roles.values()].some((r) => r.key !== existing?.key && r.name.toLowerCase() === p.data.name.toLowerCase())) return fail("Another role already has that name");

  if (existing) {
    // don't let an edit strip "admin" from the role that is the last source of administrators
    if (existing.capabilities.includes("admin" as never) && !caps.includes("admin") && (await activeAdmins({ roleOverride: { key: existing.key, caps } })) === 0) {
      return fail("That would leave nobody with administrator access.");
    }
    await db.role.update({ where: { key: existing.key }, data: { name: p.data.name, description: p.data.description, dashboard: p.data.dashboard, capabilities: caps } });
    await audit(me, "access.role_updated", "role", existing.key, { name: p.data.name, ...diff(existing.capabilities, caps), dashboard: p.data.dashboard });
    done();
    return { ok: true, key: existing.key };
  }
  const key = `R_${randomBytes(4).toString("hex").toUpperCase()}`;
  await db.role.create({ data: { key, name: p.data.name, description: p.data.description, dashboard: p.data.dashboard as DashboardKey, capabilities: caps, isSystem: false } });
  await audit(me, "access.role_created", "role", key, { name: p.data.name, capabilities: caps });
  done();
  return { ok: true, key };
}

export async function duplicateRole(key: string): Promise<Result<{ key: string }>> {
  const me = await admin();
  if (!me) return fail(NOT_ADMIN);
  const roles = await getRoleMap();
  const src = roles.get(key);
  if (!src) return fail("Role not found");
  let name = `${src.name} (copy)`;
  for (let i = 2; [...roles.values()].some((r) => r.name.toLowerCase() === name.toLowerCase()); i++) name = `${src.name} (copy ${i})`;
  // a copy of Admin keeps full dashboard/caps; the admin can trim it. It's a custom role so it can be edited or deleted.
  const nk = `R_${randomBytes(4).toString("hex").toUpperCase()}`;
  await db.role.create({ data: { key: nk, name, description: src.description, dashboard: src.dashboard, capabilities: src.capabilities, isSystem: false } });
  await audit(me, "access.role_created", "role", nk, { name, copiedFrom: src.name });
  done();
  return { ok: true, key: nk };
}

export async function deleteRole(key: string): Promise<Result> {
  const me = await admin();
  if (!me) return fail(NOT_ADMIN);
  const role = (await getRoleMap()).get(key);
  if (!role) return fail("Role not found");
  if (role.isSystem) return fail("Built-in roles can’t be deleted. You can edit what they allow, or just don’t assign them.");
  const members = await db.user.count({ where: { role: key } });
  if (members > 0) return fail(`${members} ${members === 1 ? "person has" : "people have"} this role. Move them to another role first.`);
  await db.role.delete({ where: { key } });
  await audit(me, "access.role_deleted", "role", key, { name: role.name });
  done();
  return { ok: true };
}

/** Puts a built-in role back to the permissions it shipped with. */
export async function resetRole(key: string): Promise<Result> {
  const me = await admin();
  if (!me) return fail(NOT_ADMIN);
  const def = defaultRole(key);
  if (!def || key === "ADMIN") return fail("Only built-in roles other than Admin can be reset.");
  const before = (await getRoleMap()).get(key);
  await db.role.update({ where: { key }, data: { name: def.name, description: def.description, dashboard: def.dashboard, capabilities: def.capabilities } });
  await audit(me, "access.role_reset", "role", key, { ...diff(before?.capabilities ?? [], def.capabilities) });
  done();
  return { ok: true };
}
