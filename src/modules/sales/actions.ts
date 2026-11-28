"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser, isManager, type SessionUser } from "@/lib/auth";
import { STAGE_KEYS, SOURCES, PRIORITIES, CALL_OUTCOMES } from "./constants";
import { normalizePhone, parseCsv, rowsToLeads } from "./logic";

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

const str = (max: number) => z.string().trim().max(max);
const optStr = (max: number) => str(max).optional().transform((v) => (v ? v : undefined));

function refresh() {
  revalidatePath("/sales", "layout");
}

/** Loads a lead the user is allowed to touch (reps: only their own). */
async function loadLead(user: SessionUser, id: string) {
  const lead = await db.lead.findUnique({ where: { id } });
  if (!lead) return null;
  if (!isManager(user) && lead.ownerId !== user.id) return null;
  return lead;
}

const leadSchema = z.object({
  name: str(120).min(1, "Name is required"),
  company: optStr(120),
  email: optStr(160).refine((v) => !v || /^\S+@\S+\.\S+$/.test(v), "Enter a valid email"),
  phone: optStr(40),
  source: z.enum(SOURCES.map((s) => s.key) as [string, ...string[]]).default("OTHER"),
  value: z.coerce.number().int().min(0).max(1_000_000_000).default(0),
  priority: z.enum(PRIORITIES.map((p) => p.key) as [string, ...string[]]).default("MEDIUM"),
  notes: optStr(2000),
  ownerId: optStr(40),
});

async function findDuplicate(email?: string, phone?: string, excludeId?: string) {
  const or: object[] = [];
  if (email) or.push({ email: email.toLowerCase() });
  const p = normalizePhone(phone);
  if (p) or.push({ phone: p });
  if (!or.length) return null;
  return db.lead.findFirst({ where: { OR: or, ...(excludeId ? { id: { not: excludeId } } : {}) }, select: { id: true, name: true } });
}

export async function createLead(_: unknown, fd: FormData): Promise<Result<{ id: string }>> {
  const user = await requireUser();
  const parsed = leadSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const d = parsed.data;
  if (fd.get("allowDuplicate") !== "1") {
    const dup = await findDuplicate(d.email, d.phone);
    if (dup) return fail(`Looks like a duplicate of “${dup.name}”. Submit again to add it anyway.`);
  }
  const ownerId = isManager(user) ? d.ownerId || user.id : user.id;
  const lead = await db.lead.create({
    data: {
      ...d, email: d.email?.toLowerCase(), phone: normalizePhone(d.phone) ?? d.phone, ownerId,
      activities: { create: { type: "CREATED", userId: user.id, body: `Lead added from ${d.source.toLowerCase().replace(/_/g, " ")}` } },
    },
  });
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
  const ownerId = isManager(user) ? d.ownerId ?? null : lead.ownerId;
  await db.lead.update({
    where: { id },
    data: { ...d, email: d.email?.toLowerCase() ?? null, company: d.company ?? null, phone: d.phone ?? null, notes: d.notes ?? null, ownerId },
  });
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
        lostReason: stage === "LOST" ? lostReason!.trim() : null,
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
    followUp = new Date(d.followUpAt);
    if (isNaN(followUp.getTime())) return fail("Invalid follow-up date");
  }
  const newStage = d.stage && d.stage !== lead.stage ? d.stage : null;
  if (newStage === "LOST" && !d.lostReason) return fail("Choose a reason for losing this lead");
  const closed = newStage === "WON" || newStage === "LOST";
  if (followUp && (closed || lead.stage === "WON" || lead.stage === "LOST")) followUp = undefined;

  const ops = [
    db.activity.create({ data: { leadId: lead.id, userId: user.id, type: "CALL", outcome: d.outcome, durationMin: d.durationMin, body: d.notes } }),
    db.lead.update({
      where: { id: lead.id },
      data: {
        lastContactAt: new Date(),
        ...(newStage ? { stage: newStage, closedAt: closed ? new Date() : null, lostReason: newStage === "LOST" ? d.lostReason : null } : {}),
        ...(closed ? { nextFollowUpAt: null } : followUp ? { nextFollowUpAt: followUp } : {}),
      },
    }),
    ...(newStage ? [db.activity.create({ data: { leadId: lead.id, userId: user.id, type: "STAGE_CHANGE", body: `${lead.stage}→${newStage}${newStage === "LOST" ? `|${d.lostReason}` : ""}` } })] : []),
    ...(followUp ? [db.task.create({ data: { leadId: lead.id, assigneeId: lead.ownerId ?? user.id, title: d.followUpTitle || "Follow up", dueAt: followUp } })] : []),
    ...(closed ? [db.task.updateMany({ where: { leadId: lead.id, doneAt: null }, data: { doneAt: new Date() } })] : []),
  ];
  await db.$transaction(ops);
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
  const due = new Date(String(fd.get("dueAt") ?? ""));
  if (isNaN(due.getTime())) return fail("Pick a date and time");
  const lead = await loadLead(user, leadId);
  if (!lead) return fail("Lead not found");
  if (lead.stage === "WON" || lead.stage === "LOST") return fail("This lead is closed");
  await db.task.create({ data: { leadId, title, dueAt: due, assigneeId: lead.ownerId ?? user.id } });
  await syncNextFollowUp(leadId);
  refresh();
  return { ok: true };
}

async function syncNextFollowUp(leadId: string) {
  const next = await db.task.findFirst({ where: { leadId, doneAt: null }, orderBy: { dueAt: "asc" } });
  await db.lead.update({ where: { id: leadId }, data: { nextFollowUpAt: next?.dueAt ?? null } });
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

export async function deleteLead(id: string): Promise<Result> {
  const user = await requireUser();
  if (!isManager(user)) return fail("Only managers can delete leads");
  await db.lead.delete({ where: { id } }).catch(() => null);
  refresh();
  return { ok: true };
}

export async function assignLead(id: string, ownerId: string): Promise<Result> {
  const user = await requireUser();
  if (!isManager(user)) return fail("Only managers can reassign leads");
  await db.lead.update({ where: { id }, data: { ownerId: ownerId || null } });
  refresh();
  return { ok: true };
}

export async function importLeads(_: unknown, fd: FormData): Promise<Result<{ created: number; skipped: number; errors: string[] }>> {
  const user = await requireUser();
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("Choose a CSV file");
  if (file.size > 2_000_000) return fail("File is too large (2 MB max)");
  const { leads, errors } = rowsToLeads(parseCsv(await file.text()));
  if (!leads.length) return fail(errors[0] ?? "No valid rows found");
  if (leads.length > 2000) return fail("Import up to 2,000 leads at a time");

  const emails = leads.map((l) => l.email).filter(Boolean) as string[];
  const phones = leads.map((l) => normalizePhone(l.phone)).filter(Boolean) as string[];
  const existing = await db.lead.findMany({
    where: { OR: [{ email: { in: emails } }, { phone: { in: phones } }] },
    select: { email: true, phone: true },
  });
  const seenE = new Set(existing.map((e) => e.email).filter(Boolean));
  const seenP = new Set(existing.map((e) => e.phone).filter(Boolean));
  let skipped = 0, created = 0;
  const ownerId = user.id;
  for (const l of leads) {
    const p = normalizePhone(l.phone);
    if ((l.email && seenE.has(l.email)) || (p && seenP.has(p))) { skipped++; continue; }
    if (l.email) seenE.add(l.email);
    if (p) seenP.add(p);
    await db.lead.create({
      data: { ...l, phone: p ?? l.phone, ownerId, activities: { create: { type: "CREATED", userId: user.id, body: "Imported from CSV" } } },
    });
    created++;
  }
  refresh();
  return { ok: true, created, skipped, errors };
}
