import "server-only";
import { revalidatePath } from "next/cache";
import type { Lead, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { notify } from "@/lib/notify";
import { rolesWith } from "@/lib/roles";
import { addDays, zonedToUtc } from "@/lib/tz";
import { isManager, userCan, type SessionUser } from "@/lib/auth";
import { PAYMENT_MODES, stageMeta } from "./constants";
import { furthest, isClosed, isStage, missingForStage } from "./logic";

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
export const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

export function refresh() {
  revalidatePath("/sales", "layout");
}

export const NOT_ALLOWED = "Your role can’t do this.";

/**
 * Can this person open this lead?
 *  - "See every lead": all of them.
 *  - "Work leads": leads they own, or where they've been given the meeting / onboarding call.
 *  - Payment permissions only: just the leads that have a payment (read-only).
 */
export async function canSeeLead(user: SessionUser, lead: { id: string; ownerId: string | null }) {
  if (userCan(user, "seeAllLeads")) return true;
  if (userCan(user, "workLeads")) {
    if (lead.ownerId === user.id) return true;
    return !!(await db.task.findFirst({ where: { leadId: lead.id, assigneeId: user.id, kind: { in: ["MEETING", "ONBOARDING"] } }, select: { id: true } }));
  }
  if (userCan(user, "seePayments") || userCan(user, "verifyPayments")) return !!(await db.payment.findFirst({ where: { leadId: lead.id, voidedAt: null }, select: { id: true } }));
  return false;
}

/** Loads a lead the user is allowed to open (archived leads only for managers). Mutating actions also check their capability. */
export async function loadLead(user: SessionUser, id: string, opts: { allowArchived?: boolean } = {}) {
  const lead = await db.lead.findUnique({ where: { id } });
  if (!lead) return null;
  if (!(await canSeeLead(user, lead))) return null;
  if (lead.archivedAt && !(opts.allowArchived && isManager(user))) return null;
  return lead;
}

/** Next open follow-up (calls/reminders only — meetings and onboarding calls have their own date on the lead). */
export async function syncNextFollowUp(leadId: string) {
  const next = await db.task.findFirst({ where: { leadId, doneAt: null, kind: "FOLLOW_UP" }, orderBy: { dueAt: "asc" } });
  await db.lead.update({ where: { id: leadId }, data: { nextFollowUpAt: next?.dueAt ?? null } });
}

// ------------------------------------------------------------------ stage changes
export type RawPayment = { amount?: unknown; mode?: unknown; reference?: unknown; paidAt?: unknown; note?: unknown };
export type RawDetails = { lostReason?: string; meetingAt?: string; onboardingAt?: string; payment?: RawPayment; assigneeId?: string };

/** Only active people who can work leads may be given a meeting / onboarding call. */
export async function validAssignee(id?: string) {
  if (!id) return undefined;
  const u = await db.user.findFirst({ where: { id, active: true, role: { in: await rolesWith("ownLeads") } }, select: { id: true } });
  return u?.id;
}

export type ParsedPayment = { amount: number; mode: string; reference: string | null; paidAt: Date; note: string | null };

export function parsePayment(p: RawPayment | undefined): ParsedPayment | string | null {
  if (!p) return null;
  const amount = Math.round(Number(p.amount));
  if (!(amount > 0) || amount > 1_000_000_000) return "Enter the amount received";
  const mode = String(p.mode ?? "");
  if (!PAYMENT_MODES.some((m) => m.key === mode)) return "Choose how they paid";
  const paidAt = p.paidAt ? zonedToUtc(String(p.paidAt)) : new Date();
  if (!paidAt) return "Enter a valid payment date";
  if (paidAt.getTime() > Date.now() + 36 * 3_600_000) return "The payment date can’t be in the future";
  return { amount, mode, reference: String(p.reference ?? "").trim().slice(0, 100) || null, paidAt, note: String(p.note ?? "").trim().slice(0, 500) || null };
}

/**
 * Builds the database operations for moving a lead to `stage`, after checking the stage's requirements
 * (meeting time, onboarding time, payment, lost reason). Returns an error string, or ops to run in a transaction.
 */
export function buildStageChange(user: SessionUser, lead: Lead, stage: string, raw: RawDetails = {}, extraOps: Prisma.PrismaPromise<unknown>[] = []):
  { error: string } | { ops: Prisma.PrismaPromise<unknown>[]; after: () => Promise<void> } {
  if (!isStage(stage)) return { error: "Invalid stage" };
  const now = new Date();
  const meetingAt = raw.meetingAt ? zonedToUtc(raw.meetingAt) : null;
  const onboardingAt = raw.onboardingAt ? zonedToUtc(raw.onboardingAt) : null;
  if (raw.meetingAt && !meetingAt) return { error: "Enter a valid meeting date and time" };
  if (raw.onboardingAt && !onboardingAt) return { error: "Enter a valid onboarding date and time" };
  const pay = stage === "WON" ? parsePayment(raw.payment) : null;
  if (typeof pay === "string") return { error: pay };

  // a time already on the lead satisfies the requirement (e.g. meeting was scheduled earlier)
  const missing = missingForStage(stage, { lostReason: raw.lostReason, meetingAt: meetingAt ?? lead.meetingAt, onboardingAt: onboardingAt ?? lead.onboardingAt, payment: pay });
  if (missing.length) {
    const msg = { meetingAt: "Choose the meeting date and time", onboardingAt: "Choose the onboarding call date and time", payment: "Record the payment received", lostReason: "Choose a reason for losing this lead" }[missing[0]];
    return { error: msg };
  }

  const closed = isClosed(stage);
  const ops: Prisma.PrismaPromise<unknown>[] = [
    db.lead.update({
      where: { id: lead.id },
      data: {
        stage, stageChangedAt: lead.stage === stage ? undefined : now, furthestStage: furthest(lead.furthestStage, stage),
        closedAt: closed ? now : null, lostReason: stage === "LOST" ? raw.lostReason!.trim().slice(0, 120) : null,
        ...(meetingAt ? { meetingAt } : {}), ...(onboardingAt ? { onboardingAt } : {}),
        ...(closed ? { nextFollowUpAt: null } : {}),
      },
    }),
  ];
  if (lead.stage !== stage) {
    ops.push(db.activity.create({ data: { leadId: lead.id, userId: user.id, type: "STAGE_CHANGE", body: `${lead.stage}→${stage}${stage === "LOST" ? `|${raw.lostReason}` : ""}` } }));
  }
  const assignee = raw.assigneeId ?? lead.ownerId ?? user.id;
  const session = (kind: "MEETING" | "ONBOARDING", at: Date, title: string) => {
    ops.push(db.task.updateMany({ where: { leadId: lead.id, kind, doneAt: null }, data: { doneAt: now } }));
    ops.push(db.task.create({ data: { leadId: lead.id, assigneeId: assignee, kind, title, dueAt: at } }));
    ops.push(db.activity.create({ data: { leadId: lead.id, userId: user.id, type: "MEETING", outcome: "SCHEDULED", body: `${title} — ${at.toISOString()}`, meta: { kind, at: at.toISOString() } } }));
  };
  if (meetingAt) session("MEETING", meetingAt, `Meeting with ${lead.name}`);
  if (onboardingAt) session("ONBOARDING", onboardingAt, `Onboarding call with ${lead.name}`);
  if (stage === "PAYMENT" && lead.stage !== "PAYMENT") {
    const due = new Date(addDays(now, 2).getTime() + 10 * 3_600_000);
    ops.push(db.task.create({ data: { leadId: lead.id, assigneeId: assignee, kind: "FOLLOW_UP", title: "Check payment status", dueAt: due } }));
  }
  if (closed) ops.push(db.task.updateMany({ where: { leadId: lead.id, doneAt: null }, data: { doneAt: now } }));
  if (pay && typeof pay === "object") {
    ops.push(db.payment.create({ data: { leadId: lead.id, recordedById: user.id, ...pay } }));
    ops.push(db.activity.create({ data: { leadId: lead.id, userId: user.id, type: "NOTE", body: `Payment of ₹${pay.amount.toLocaleString("en-IN")} received (${pay.mode.toLowerCase().replace("_", " ")}${pay.reference ? `, ref ${pay.reference}` : ""}).` } }));
  }
  ops.push(...extraOps);

  return {
    ops,
    after: async () => {
      await syncNextFollowUp(lead.id);
      if ((meetingAt || onboardingAt) && assignee !== user.id) {
        await notify(assignee, { type: "SESSION", title: `${onboardingAt ? "Onboarding call" : "Meeting"} assigned to you`, body: `${lead.name} · ${(onboardingAt ?? meetingAt)!.toISOString()}`, href: `/sales/leads/${lead.id}` });
      }
      if (pay && typeof pay === "object") {
        const managers = await db.user.findMany({ where: { active: true, role: { in: await rolesWith("manage") }, id: { not: user.id } }, select: { id: true } });
        await Promise.all(managers.map((m) => notify(m.id, { type: "PAID", title: `${lead.name} paid ₹${pay.amount.toLocaleString("en-IN")}`, body: `Recorded by ${user.name}`, href: `/sales/leads/${lead.id}` })));
      }
    },
  };
}

export const stageLabel = (s: string) => stageMeta(s).label;
