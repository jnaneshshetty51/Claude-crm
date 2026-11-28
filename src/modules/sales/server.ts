import "server-only";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { isManager, type SessionUser } from "@/lib/auth";

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
export const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

export function refresh() {
  revalidatePath("/sales", "layout");
}

/** Loads a lead the user is allowed to touch (reps: only their own; archived leads only for managers). */
export async function loadLead(user: SessionUser, id: string, opts: { allowArchived?: boolean } = {}) {
  const lead = await db.lead.findUnique({ where: { id } });
  if (!lead) return null;
  if (!isManager(user) && lead.ownerId !== user.id) return null;
  if (lead.archivedAt && !(opts.allowArchived && isManager(user))) return null;
  return lead;
}

export async function syncNextFollowUp(leadId: string) {
  const next = await db.task.findFirst({ where: { leadId, doneAt: null }, orderBy: { dueAt: "asc" } });
  await db.lead.update({ where: { id: leadId }, data: { nextFollowUpAt: next?.dueAt ?? null } });
}
