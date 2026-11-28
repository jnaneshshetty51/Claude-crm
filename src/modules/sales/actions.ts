"use server";

import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { getSettings } from "@/lib/settings";
import { normalizePhone } from "@/lib/phone";
import { zonedToUtc } from "@/lib/tz";
import { requireUser, isManager } from "@/lib/auth";
import { STAGE_KEYS, PRIORITIES, CALL_OUTCOMES } from "./constants";
import { fail, loadLead, refresh, syncNextFollowUp, type Result } from "./server";

const str = (max: number) => z.string().trim().max(max);
const optStr = (max: number) => str(max).optional().transform((v) => (v ? v : undefined));

const leadSchema = z.object({
  name: str(120).min(1, "Name is required"),
  company: optStr(120),
  email: optStr(160).refine((v) => !v || /^\S+@\S+\.\S+$/.test(v), "Enter a valid email"),
  phone: optStr(40),
  city: optStr(80),
  source: str(60).min(1).default("Other"),
  value: z.coerce.number().int().min(0).max(1_000_000_000).default(0),
  priority: z.enum(PRIORITIES.map((p) => p.key) as [string, ...string[]]).default("MEDIUM"),
  notes: optStr(2000),
  ownerId: optStr(40),
});

async function findDuplicate(email?: string, phone?: string | null, excludeId?: string) {
  const or: object[] = [];
  if (email) or.push({ email: email.toLowerCase() });
  if (phone) or.push({ phone });
  if (!or.length) return null;
  return db.lead.findFirst({ where: { OR: or, ...(excludeId ? { id: { not: excludeId } } : {}) }, select: { id: true, name: true } });
}

export async function createLead(_: unknown, fd: FormData): Promise<Result<{ id: string }>> {
  const user = await requireUser();
  const parsed = leadSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const d = parsed.data;
  const org = await getSettings();
  const phone = d.phone ? normalizePhone(d.phone, org.defaultCountryCode) : null;
  if (d.phone && !phone) return fail("That phone number doesn’t look right");
  if (fd.get("allowDuplicate") !== "1") {
    const dup = await findDuplicate(d.email, phone);
    if (dup) return fail(`Looks like a duplicate of “${dup.name}”. Submit again to add it anyway.`);
  }
  const ownerId = isManager(user) ? d.ownerId || user.id : user.id;
  const lead = await db.lead.create({
    data: {
      ...d, email: d.email?.toLowerCase(), phone, ownerId, assignedAt: new Date(),
      activities: { create: { type: "CREATED", userId: user.id, body: `Lead added · ${d.source}` } },
    },
  });
  if (ownerId !== user.id) await notify(ownerId, { type: "ASSIGNED", title: "New lead assigned", body: lead.name, href: `/sales/leads/${lead.id}` });
  refresh();
  return { ok: true, id: lead.id };
}

export async function updateLead(_: unknown, fd: FormData): Promise<Result> {
  const user = await requireUser();
  const id = String(fd.get("id") ?? "");
  const lead = await loadLead(user, id);
  if (!lead) return fail("Lead not found");
  const parsed = leadSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const d = parsed.data;
  const org = await getSettings();
  const phone = d.phone ? normalizePhone(d.phone, org.defaultCountryCode) : null;
  if (d.phone && !phone) return fail("That phone number doesn’t look right");
  const ownerId = isManager(user) ? d.ownerId ?? null : lead.ownerId;
  await db.lead.update({
    where: { id },
    data: {
      ...d, email: d.email?.toLowerCase() ?? null, company: d.company ?? null, phone, city: d.city ?? null, notes: d.notes ?? null, ownerId,
      ...(ownerId !== lead.ownerId ? { assignedAt: new Date() } : {}),
    },
  });
  if (ownerId !== lead.ownerId) {
    await audit(user, "lead.reassigned", "lead", id, { from: lead.ownerId, to: ownerId });
    if (ownerId && ownerId !== user.id) await notify(ownerId, { type: "ASSIGNED", title: "Lead assigned to you", body: lead.name, href: `/sales/leads/${id}` });
  }
  refresh();
  return { ok: true };
}

export async function changeStage(id: string, stage: string, lostReason?: string): Promise<Result> {
  const user = await requireUser();
  if (!STAGE_KEYS.includes(stage as never)) return fail("Invalid stage");
  const lead = await loadLead(user, id);
  if (!lead) return fail("Lead not found");
  if (lead.stage === stage) return { ok: true };
  if (stage === "LOST" && !lostReason?.trim()) return fail("Choose a reason for losing this lead");
  const closed = stage === "WON" || stage === "LOST";
  await db.$transaction([
    db.lead.update({
      where: { id },
      data: {
        stage, closedAt: closed ? new Date() : null,
        lostReason: stage === "LOST" ? lostReason!.trim().slice(0, 120) : null,
        ...(closed ? { nextFollowUpAt: null } : {}),
      },
    }),
    db.activity.create({
      data: { leadId: id, userId: user.id, type: "STAGE_CHANGE", body: `${lead.stage}→${stage}${stage === "LOST" ? `|${lostReason}` : ""}` },
    }),
    ...(closed ? [db.task.updateMany({ where: { leadId: id, doneAt: null }, data: { doneAt: new Date() } })] : []),
  ]);
  refresh();
  return { ok: true };
}

const callSchema = z.object({
  leadId: z.string().min(1),
  outcome: z.enum(CALL_OUTCOMES.map((o) => o.key) as [string, ...string[]]),
  durationMin: z.coerce.number().int().min(0).max(600).optional().catch(undefined),
  notes: optStr(2000),
  stage: z.enum(STAGE_KEYS as [string, ...string[]]).optional().catch(undefined),
  lostReason: optStr(120),
  followUpAt: optStr(40),
  followUpTitle: optStr(160),
});

export async function logCall(_: unknown, fd: FormData): Promise<Result> {
  const user = await requireUser();
  const parsed = callSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return fail("Choose a call outcome");
  const d = parsed.data;
  const lead = await loadLead(user, d.leadId);
  if (!lead) return fail("Lead not found");

  let followUp: Date | undefined;
  if (d.followUpAt) {
    followUp = zonedToUtc(d.followUpAt) ?? undefined;
    if (!followUp) return fail("Invalid follow-up date");
  }
  const newStage = d.stage && d.stage !== lead.stage ? d.stage : null;
  if (newStage === "LOST" && !d.lostReason) return fail("Choose a reason for losing this lead");
  const closed = newStage === "WON" || newStage === "LOST";
  if (followUp && (closed || lead.stage === "WON" || lead.stage === "LOST")) followUp = undefined;

  const now = new Date();
  const ops = [
    db.activity.create({ data: { leadId: lead.id, userId: user.id, type: "CALL", outcome: d.outcome, durationMin: d.durationMin, body: d.notes } }),
    db.lead.update({
      where: { id: lead.id },
      data: {
        lastContactAt: now, callAttempts: { increment: 1 }, lastCallOutcome: d.outcome,
        ...(newStage ? { stage: newStage, closedAt: closed ? now : null, lostReason: newStage === "LOST" ? d.lostReason : null } : {}),
      },
    }),
    // acting on a lead completes the follow-ups that were due; the next one is recomputed below
    db.task.updateMany({ where: { leadId: lead.id, doneAt: null, dueAt: { lte: now } }, data: { doneAt: now } }),
    ...(newStage ? [db.activity.create({ data: { leadId: lead.id, userId: user.id, type: "STAGE_CHANGE", body: `${lead.stage}→${newStage}${newStage === "LOST" ? `|${d.lostReason}` : ""}` } })] : []),
    ...(followUp ? [db.task.create({ data: { leadId: lead.id, assigneeId: lead.ownerId ?? user.id, title: d.followUpTitle || "Follow up", dueAt: followUp } })] : []),
    ...(closed ? [db.task.updateMany({ where: { leadId: lead.id, doneAt: null }, data: { doneAt: now } })] : []),
  ];
  await db.$transaction(ops);
  await syncNextFollowUp(lead.id);
  refresh();
  return { ok: true };
}

export async function addNote(_: unknown, fd: FormData): Promise<Result> {
  const user = await requireUser();
  const leadId = String(fd.get("leadId") ?? "");
  const body = String(fd.get("body") ?? "").trim().slice(0, 4000);
  if (!body) return fail("Write something first");
  const lead = await loadLead(user, leadId);
  if (!lead) return fail("Lead not found");
  await db.activity.create({ data: { leadId, userId: user.id, type: "NOTE", body } });
  refresh();
  return { ok: true };
}

export async function createTask(_: unknown, fd: FormData): Promise<Result> {
  const user = await requireUser();
  const leadId = String(fd.get("leadId") ?? "");
  const title = String(fd.get("title") ?? "").trim().slice(0, 160) || "Follow up";
  const due = zonedToUtc(String(fd.get("dueAt") ?? ""));
  if (!due) return fail("Pick a date and time");
  const lead = await loadLead(user, leadId);
  if (!lead) return fail("Lead not found");
  if (lead.stage === "WON" || lead.stage === "LOST") return fail("This lead is closed");
  await db.task.create({ data: { leadId, title, dueAt: due, assigneeId: lead.ownerId ?? user.id } });
  await syncNextFollowUp(leadId);
  refresh();
  return { ok: true };
}

export async function toggleTask(id: string, done: boolean): Promise<Result> {
  const user = await requireUser();
  const task = await db.task.findUnique({ where: { id }, include: { lead: true } });
  if (!task) return fail("Task not found");
  if (!isManager(user) && task.lead.ownerId !== user.id) return fail("Not allowed");
  await db.task.update({ where: { id }, data: { doneAt: done ? new Date() : null } });
  await syncNextFollowUp(task.leadId);
  refresh();
  return { ok: true };
}

/** Leads are never hard-deleted from the UI: archiving hides them everywhere and can be undone. */
export async function archiveLead(id: string): Promise<Result> {
  const user = await requireUser();
  if (!isManager(user)) return fail("Only managers can archive leads");
  const lead = await loadLead(user, id);
  if (!lead) return fail("Lead not found");
  await db.lead.update({ where: { id }, data: { archivedAt: new Date() } });
  await audit(user, "lead.archived", "lead", id, { name: lead.name });
  refresh();
  return { ok: true };
}

export async function restoreLead(id: string): Promise<Result> {
  const user = await requireUser();
  if (!isManager(user)) return fail("Only managers can restore leads");
  await db.lead.update({ where: { id }, data: { archivedAt: null } });
  await audit(user, "lead.restored", "lead", id);
  refresh();
  return { ok: true };
}
