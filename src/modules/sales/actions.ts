"use server";

import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { getSettings } from "@/lib/settings";
import { normalizePhone } from "@/lib/phone";
import { zonedToUtc } from "@/lib/tz";
import { requireUser, isManager, userCan } from "@/lib/auth";
import { STAGE_KEYS, PRIORITIES, CALL_OUTCOMES, PIPELINE, SESSION_KINDS, SESSION_OUTCOMES, type SessionKind } from "./constants";
import { NOT_ALLOWED, buildStageChange, validAssignee, fail, loadLead, parsePayment, refresh, syncNextFollowUp, type RawDetails, type RawPayment, type Result } from "./server";
import { isClosed } from "./logic";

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
  if (!userCan(user, "editLeads")) return fail(NOT_ALLOWED);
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
  const ownerId = userCan(user, "assignLeads") ? d.ownerId || (userCan(user, "ownLeads") ? user.id : null) : user.id;
  if (ownerId && ownerId !== user.id && !(await validAssignee(ownerId))) return fail("That person can’t be given leads.");
  const lead = await db.lead.create({
    data: {
      ...d, email: d.email?.toLowerCase(), phone, ownerId, assignedAt: new Date(),
      activities: { create: { type: "CREATED", userId: user.id, body: `Lead added · ${d.source}` } },
    },
  });
  if (ownerId && ownerId !== user.id) await notify(ownerId, { type: "ASSIGNED", title: "New lead assigned", body: lead.name, href: `/sales/leads/${lead.id}` });
  refresh();
  return { ok: true, id: lead.id };
}

export async function updateLead(_: unknown, fd: FormData): Promise<Result> {
  const user = await requireUser();
  if (!userCan(user, "editLeads")) return fail(NOT_ALLOWED);
  const id = String(fd.get("id") ?? "");
  const lead = await loadLead(user, id);
  if (!lead) return fail("Lead not found");
  const parsed = leadSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const d = parsed.data;
  const org = await getSettings();
  const phone = d.phone ? normalizePhone(d.phone, org.defaultCountryCode) : null;
  if (d.phone && !phone) return fail("That phone number doesn’t look right");
  const ownerId = userCan(user, "assignLeads") ? d.ownerId ?? null : lead.ownerId;
  if (ownerId && ownerId !== lead.ownerId && !(await validAssignee(ownerId))) return fail("That person can’t be given leads.");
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

/** Moves a lead to a stage. `details` carries what that stage needs (meeting time, onboarding time, payment, lost reason). */
export async function changeStage(id: string, stage: string, details?: RawDetails): Promise<Result> {
  const user = await requireUser();
  if (!userCan(user, "workLeads")) return fail(NOT_ALLOWED);
  if (stage === "WON" && !userCan(user, "recordPayments")) return fail("Your role can’t record payments, so it can’t mark a lead as Paid.");
  const lead = await loadLead(user, id);
  if (!lead) return fail("Lead not found");
  if (lead.stage === stage && !details?.meetingAt && !details?.onboardingAt) return { ok: true };
  const built = buildStageChange(user, lead, stage, details && { ...details, assigneeId: await validAssignee(details.assigneeId) });
  if ("error" in built) return fail(built.error);
  await db.$transaction(built.ops);
  await built.after();
  refresh();
  return { ok: true };
}

/** Reads stage details submitted by a form (field names: lostReason, meetingAt, onboardingAt, pay_*). */
function detailsFromForm(fd: FormData): RawDetails {
  const g = (k: string) => String(fd.get(k) ?? "").trim() || undefined;
  const payment: RawPayment | undefined = g("pay_amount") ? { amount: g("pay_amount"), mode: g("pay_mode"), reference: g("pay_reference"), paidAt: g("pay_paidAt"), note: g("pay_note") } : undefined;
  return { lostReason: g("lostReason"), meetingAt: g("meetingAt"), onboardingAt: g("onboardingAt"), payment, assigneeId: g("assigneeId") };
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
  if (!userCan(user, "workLeads")) return fail(NOT_ALLOWED);
  const parsed = callSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return fail("Choose a call outcome");
  const d = parsed.data;
  if (d.stage === "WON" && !userCan(user, "recordPayments")) return fail("Your role can’t record payments, so it can’t mark a lead as Paid.");
  const lead = await loadLead(user, d.leadId);
  if (!lead) return fail("Lead not found");

  let followUp: Date | undefined;
  if (d.followUpAt) {
    followUp = zonedToUtc(d.followUpAt) ?? undefined;
    if (!followUp) return fail("Invalid follow-up date");
  }
  const details = detailsFromForm(fd);
  details.assigneeId = await validAssignee(details.assigneeId);
  const target = d.stage ?? lead.stage;
  const stageMoves = target !== lead.stage || !!details.meetingAt || !!details.onboardingAt;
  if (isClosed(target) || isClosed(lead.stage)) followUp = undefined;

  const now = new Date();
  const callOps = [
    db.activity.create({ data: { leadId: lead.id, userId: user.id, type: "CALL", outcome: d.outcome, durationMin: d.durationMin, body: d.notes } }),
    db.lead.update({ where: { id: lead.id }, data: { lastContactAt: now, callAttempts: { increment: 1 }, lastCallOutcome: d.outcome } }),
    // acting on a lead completes the follow-ups that were due; the next one is recomputed below
    db.task.updateMany({ where: { leadId: lead.id, doneAt: null, kind: "FOLLOW_UP", dueAt: { lte: now } }, data: { doneAt: now } }),
    ...(followUp ? [db.task.create({ data: { leadId: lead.id, assigneeId: lead.ownerId ?? user.id, title: d.followUpTitle || "Follow up", dueAt: followUp } })] : []),
  ];
  let after: (() => Promise<void>) | undefined;
  let ops: Prisma.PrismaPromise<unknown>[] = callOps;
  if (stageMoves) {
    const built = buildStageChange(user, lead, target, details, callOps);
    if ("error" in built) return fail(built.error);
    ops = built.ops; after = built.after;
  }
  await db.$transaction(ops);
  await after?.();
  await syncNextFollowUp(lead.id);
  refresh();
  return { ok: true };
}

// ------------------------------------------------------------ meetings & onboarding calls
const sessionKind = (v: unknown): SessionKind | null => (SESSION_KINDS.some((k) => k.key === v) ? (v as SessionKind) : null);
const rankOf = (stage: string) => PIPELINE.indexOf(stage as never);

/** Books (or re-books) a meeting / onboarding call. Moves the lead up to that stage if it is earlier in the process. */
export async function scheduleSession(_: unknown, fd: FormData): Promise<Result> {
  const user = await requireUser();
  if (!userCan(user, "workLeads")) return fail(NOT_ALLOWED);
  const kind = sessionKind(fd.get("kind"));
  const at = String(fd.get("at") ?? "");
  if (!kind) return fail("Choose meeting or onboarding call");
  const lead = await loadLead(user, String(fd.get("leadId") ?? ""));
  if (!lead) return fail("Lead not found");
  if (isClosed(lead.stage)) return fail("This lead is closed");
  const kindStage = SESSION_KINDS.find((k) => k.key === kind)!.stage;
  const target = rankOf(lead.stage) < rankOf(kindStage) ? kindStage : lead.stage;
  const assigneeId = await validAssignee(String(fd.get("assigneeId") ?? "") || undefined);
  const built = buildStageChange(user, lead, target, kind === "MEETING" ? { meetingAt: at, assigneeId } : { onboardingAt: at, assigneeId });
  if ("error" in built) return fail(built.error);
  await db.$transaction(built.ops);
  await built.after();
  refresh();
  return { ok: true };
}

/** Records how a meeting / onboarding call went and moves the lead on accordingly. */
export async function logSession(_: unknown, fd: FormData): Promise<Result> {
  const user = await requireUser();
  if (!userCan(user, "workLeads")) return fail(NOT_ALLOWED);
  const kind = sessionKind(fd.get("kind"));
  if (!kind) return fail("Choose meeting or onboarding call");
  const lead = await loadLead(user, String(fd.get("leadId") ?? ""));
  if (!lead) return fail("Lead not found");
  if (isClosed(lead.stage)) return fail("This lead is closed");
  const outcome = SESSION_OUTCOMES[kind].find((o) => o.key === fd.get("outcome"));
  if (!outcome) return fail("Choose how it went");
  const notes = String(fd.get("notes") ?? "").trim().slice(0, 2000) || null;
  const nextAt = String(fd.get("nextAt") ?? "").trim();
  const details = detailsFromForm(fd);
  const assigneeId = await validAssignee(details.assigneeId);
  const now = new Date();
  const kindStage = SESSION_KINDS.find((k) => k.key === kind)!.stage;

  const logOps = [
    db.activity.create({ data: { leadId: lead.id, userId: user.id, type: "MEETING", outcome: outcome.key, body: notes, meta: { kind } } }),
    db.lead.update({ where: { id: lead.id }, data: { lastContactAt: now } }),
    db.task.updateMany({ where: { leadId: lead.id, kind, doneAt: null }, data: { doneAt: now } }),
  ];

  let target = lead.stage, raw: RawDetails = { lostReason: details.lostReason, assigneeId };
  if (outcome.reschedule) {
    if (!nextAt) return fail("Pick the new date and time");
    target = rankOf(lead.stage) < rankOf(kindStage) ? kindStage : lead.stage;
    raw = kind === "MEETING" ? { meetingAt: nextAt, assigneeId } : { onboardingAt: nextAt, assigneeId };
  } else if (outcome.suggest) {
    target = outcome.suggest;
    if (outcome.suggest === "ONBOARDING") { if (!nextAt) return fail("When is the onboarding call?"); raw = { onboardingAt: nextAt, assigneeId }; }
  }
  const followUpAt = !outcome.reschedule && !outcome.suggest && nextAt ? zonedToUtc(nextAt) : null;
  const extra = followUpAt ? [...logOps, db.task.create({ data: { leadId: lead.id, assigneeId: lead.ownerId ?? user.id, title: "Follow up", dueAt: followUpAt } })] : logOps;

  let ops: Prisma.PrismaPromise<unknown>[] = extra, after: (() => Promise<void>) | undefined;
  if (target !== lead.stage || raw.meetingAt || raw.onboardingAt) {
    const built = buildStageChange(user, lead, target, raw, extra);
    if ("error" in built) return fail(built.error);
    ops = built.ops; after = built.after;
  }
  await db.$transaction(ops);
  await after?.();
  await syncNextFollowUp(lead.id);
  refresh();
  return { ok: true };
}

// ------------------------------------------------------------------------- payments
/** Records money received. From any open stage this closes the deal as Paid; on a Paid lead it adds another instalment. */
export async function recordPayment(_: unknown, fd: FormData): Promise<Result> {
  const user = await requireUser();
  if (!userCan(user, "recordPayments")) return fail(NOT_ALLOWED);
  const lead = await loadLead(user, String(fd.get("leadId") ?? ""));
  if (!lead) return fail("Lead not found");
  if (lead.stage === "LOST") return fail("Reopen this lead before recording a payment");
  const details = detailsFromForm(fd);
  if (lead.stage !== "WON") {
    const built = buildStageChange(user, lead, "WON", details);
    if ("error" in built) return fail(built.error);
    await db.$transaction(built.ops);
    await built.after();
  } else {
    const pay = parsePayment(details.payment);
    if (typeof pay === "string" || !pay) return fail(typeof pay === "string" ? pay : "Record the payment received");
    await db.$transaction([
      db.payment.create({ data: { leadId: lead.id, recordedById: user.id, ...pay } }),
      db.activity.create({ data: { leadId: lead.id, userId: user.id, type: "NOTE", body: `Additional payment of ₹${pay.amount.toLocaleString("en-IN")} received.` } }),
    ]);
  }
  refresh();
  return { ok: true };
}

/** Managers can void a wrongly recorded payment (it stays in the history). If nothing valid remains, the lead goes back to Payment. */
export async function voidPayment(id: string, reason: string): Promise<Result> {
  const user = await requireUser();
  if (!isManager(user)) return fail("Only managers can void payments");
  if (!reason.trim()) return fail("Give a reason");
  const pay = await db.payment.findUnique({ where: { id }, include: { lead: true } });
  if (!pay || pay.voidedAt) return fail("Payment not found");
  await db.payment.update({ where: { id }, data: { voidedAt: new Date(), voidReason: reason.trim().slice(0, 200) } });
  const remaining = await db.payment.count({ where: { leadId: pay.leadId, voidedAt: null } });
  if (remaining === 0 && pay.lead.stage === "WON") {
    await db.$transaction([
      db.lead.update({ where: { id: pay.leadId }, data: { stage: "PAYMENT", furthestStage: "PAYMENT", stageChangedAt: new Date(), closedAt: null } }), // no longer counts as having paid
      db.activity.create({ data: { leadId: pay.leadId, userId: user.id, type: "STAGE_CHANGE", body: "WON→PAYMENT" } }),
    ]);
  }
  await db.activity.create({ data: { leadId: pay.leadId, userId: user.id, type: "NOTE", body: `Payment of ₹${pay.amount.toLocaleString("en-IN")} voided: ${reason.trim()}` } });
  await audit(user, "payment.voided", "payment", id, { amount: pay.amount, reason });
  refresh();
  return { ok: true };
}

export async function addNote(_: unknown, fd: FormData): Promise<Result> {
  const user = await requireUser();
  if (!userCan(user, "workLeads")) return fail(NOT_ALLOWED);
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
  if (!userCan(user, "workLeads")) return fail(NOT_ALLOWED);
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
  if (!userCan(user, "workLeads")) return fail(NOT_ALLOWED);
  const task = await db.task.findUnique({ where: { id }, include: { lead: true } });
  if (!task) return fail("Task not found");
  if (!isManager(user) && task.lead.ownerId !== user.id && task.assigneeId !== user.id) return fail("Not allowed");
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
