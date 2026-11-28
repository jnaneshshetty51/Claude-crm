import "server-only";
import { cache } from "react";
import { db } from "./db";
import { isCapability, isDashboard, type Capability, type DashboardKey, type RoleDef } from "./permissions";

/** All roles, loaded once per request. Roles are few (tens at most), so this is cheap. */
export const getRoleMap = cache(async (): Promise<Map<string, RoleDef>> => {
  const rows = await db.role.findMany({ orderBy: [{ isSystem: "desc" }, { name: "asc" }] });
  return new Map(rows.map((r) => [r.key, {
    key: r.key, name: r.name, description: r.description, isSystem: r.isSystem,
    dashboard: (isDashboard(r.dashboard) ? r.dashboard : "REP") as DashboardKey,
    capabilities: r.capabilities.filter(isCapability) as Capability[],
  }]));
});

export async function getRole(key: string) {
  return (await getRoleMap()).get(key) ?? null;
}

/** Keys of every role that holds `cap` — used to find "people who can be given leads", "who receives new leads", etc. */
export async function rolesWith(cap: Capability): Promise<string[]> {
  return [...(await getRoleMap()).values()].filter((r) => r.capabilities.includes(cap)).map((r) => r.key);
}

/** Roles that hold `cap` but not `except`. */
export async function rolesWithout(cap: Capability, except: Capability): Promise<string[]> {
  return [...(await getRoleMap()).values()].filter((r) => r.capabilities.includes(cap) && !r.capabilities.includes(except)).map((r) => r.key);
}

export async function roleNames(): Promise<Record<string, string>> {
  return Object.fromEntries([...(await getRoleMap()).values()].map((r) => [r.key, r.name]));
}
