"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { requireUser, isManager } from "@/lib/auth";
import { BULK_SAFE_STAGES, PIPELINE, STAGE_KEYS } from "./constants";
import { leadWhere, type LeadFilters } from "./queries";
import { fail, refresh, type Result } from "./server";

const MAX_BULK = 5000;

type Target = { ids?: string[]; filters?: LeadFilters };

/** Resolve the leads a bulk action applies to: explicit ids, or "everything matching these filters". */
async function resolve(user: Awaited<ReturnType<typeof requireUser>>, t: Target) {
  if (t.ids?.length) {
    const rows = await db.lead.findMany({ where: { id: { in: t.ids.slice(0, MAX_BULK) }, ...leadWhere(user, {}) }, select: { id: true, ownerId: true, name: true, stage: true } });
    return rows;
  }
  if (t.filters) return db.lead.findMany({ where: leadWhere(user, { ...t.filters, page: undefined }), take: MAX_BULK, select: { id: true, ownerId: true, name: true, stage: true } });
  return [];
}

export async function bulkAssign(t: Target, ownerId: string): Promise<Result<{ count: number }>> {
  const user = await requireUser();
  if (!isManager(user)) return fail("Only managers can assign leads");
  const owner = ownerId ? await db.user.findFirst({ where: { id: ownerId, active: true } }) : null;
  if (ownerId && !owner) return fail("That person isn’t available");
  const leads = await resolve(user, t);
  if (!leads.length) return fail("No leads selected");
  const ids = leads.map((l) => l.id);
  await db.$transaction([
    db.lead.updateMany({ where: { id: { in: ids } }, data: { ownerId: owner?.id ?? null, assignedAt: new Date() } }),
    db.activity.createMany({ data: ids.map((id) => ({ leadId: id, userId: user.id, type: "ASSIGNED", body: owner ? `Assigned to ${owner.name}` : "Unassigned" })) }),
  ]);
  if (owner && owner.id !== user.id) await notify(owner.id, { type: "ASSIGNED", title: `${ids.length} lead${ids.length === 1 ? "" : "s"} assigned to you`, body: `by ${user.name}`, href: "/sales/call" });
  await audit(user, "lead.bulk_assigned", "lead", undefined, { count: ids.length, to: owner?.name ?? null });
  refresh();
  return { ok: true, count: ids.length };
}

const stageSchema = z.object({ stage: z.enum(STAGE_KEYS as [string, ...string[]]), lostReason: z.string().trim().max(120).optional() });

export async function bulkStage(t: Target, stage: string, lostReason?: string): Promise<Result<{ count: number }>> {
  const user = await requireUser();
  if (!isManager(user)) return fail("Only managers can change stages in bulk");
  const p = stageSchema.safeParse({ stage, lostReason });
  if (!p.success) return fail("Invalid stage");
  if (!BULK_SAFE_STAGES.includes(p.data.stage as never)) return fail("Meeting, onboarding and paid need dates or payment details — update those one lead at a time.");
  if (p.data.stage === "LOST" && !p.data.lostReason) return fail("Choose a reason for losing these leads");
  const leads = (await resolve(user, t)).filter(Boolean);
  if (!leads.length) return fail("No leads selected");
  const ids = leads.map((l) => l.id);
  const closed = stage === "WON" || stage === "LOST";
  await db.$transaction([
    db.lead.updateMany({ where: { id: { in: ids } }, data: { stage, stageChangedAt: new Date(), closedAt: closed ? new Date() : null, lostReason: stage === "LOST" ? p.data.lostReason : null, ...(closed ? { nextFollowUpAt: null } : {}) } }),
    ...(PIPELINE.includes(stage as never) ? [db.lead.updateMany({ where: { id: { in: ids }, furthestStage: { in: PIPELINE.slice(0, PIPELINE.indexOf(stage as never)) } }, data: { furthestStage: stage } })] : []),
    db.activity.createMany({ data: leads.filter((l) => l.stage !== stage).map((l) => ({ leadId: l.id, userId: user.id, type: "STAGE_CHANGE", body: `${l.stage}→${stage}${stage === "LOST" ? `|${p.data.lostReason}` : ""}` })) }),
    ...(closed ? [db.task.updateMany({ where: { leadId: { in: ids }, doneAt: null }, data: { doneAt: new Date() } })] : []),
  ]);
  await audit(user, "lead.bulk_stage", "lead", undefined, { count: ids.length, stage });
  refresh();
  return { ok: true, count: ids.length };
}

export async function bulkArchive(t: Target): Promise<Result<{ count: number }>> {
  const user = await requireUser();
  if (!isManager(user)) return fail("Only managers can archive leads");
  const leads = await resolve(user, t);
  if (!leads.length) return fail("No leads selected");
  await db.lead.updateMany({ where: { id: { in: leads.map((l) => l.id) } }, data: { archivedAt: new Date() } });
  await audit(user, "lead.bulk_archived", "lead", undefined, { count: leads.length });
  refresh();
  return { ok: true, count: leads.length };
}
