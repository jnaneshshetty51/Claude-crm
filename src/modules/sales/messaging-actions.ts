"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { emailConfigured, sendMail } from "@/lib/email";
import { waDigits } from "@/lib/phone";
import { requireUser, isManager, userCan } from "@/lib/auth";
import { NOT_ALLOWED, fail, loadLead, refresh, type Result } from "./server";

const DAILY_CAP = Number(process.env.WA_DAILY_CAP || 200);
const EMAIL_DAILY_CAP = Number(process.env.EMAIL_DAILY_CAP || 300);

async function sendableLead(leadId: string) {
  const user = await requireUser();
  if (!userCan(user, "workLeads")) return { user, lead: null, error: NOT_ALLOWED };
  const lead = await loadLead(user, leadId);
  if (!lead) return { user, lead: null, error: "Lead not found" as const };
  if (lead.doNotContact) return { user, lead, error: "This lead has opted out of contact." as const };
  return { user, lead, error: null };
}

const emailSchema = z.object({ leadId: z.string().min(1), subject: z.string().trim().min(1, "Add a subject").max(200), body: z.string().trim().min(1, "Write a message").max(10_000) });

/** Sends through the org SMTP mailbox (Reply-To = the rep) and records it on the lead. */
export async function sendEmail(_: unknown, fd: FormData): Promise<Result> {
  const p = emailSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0].message);
  const { user, lead, error } = await sendableLead(p.data.leadId);
  if (error || !lead) return fail(error ?? "Lead not found");
  if (!lead.email) return fail("This lead has no email address");
  const sentToday = await db.activity.count({ where: { userId: user.id, type: "EMAIL", outcome: "OUT", createdAt: { gte: new Date(Date.now() - 24 * 3_600_000) } } });
  if (sentToday >= EMAIL_DAILY_CAP) return fail(`Daily email limit reached (${EMAIL_DAILY_CAP}). This protects your sending reputation.`);
  if (!emailConfigured()) return fail("Email sending isn’t set up yet. Use “Open in mail app”, or ask an admin to configure SMTP.");
  try {
    const sent = await sendMail({ to: lead.email, subject: p.data.subject, text: p.data.body, replyTo: user.email, fromName: user.name });
    await db.$transaction([
      db.activity.create({ data: { leadId: lead.id, userId: user.id, type: "EMAIL", outcome: "OUT", body: p.data.body, meta: { subject: p.data.subject, status: "SENT", via: "smtp", messageId: sent.messageId } } }),
      db.lead.update({ where: { id: lead.id }, data: { lastContactAt: new Date() } }),
    ]);
  } catch (e) {
    console.error("[email] send failed", e);
    await db.activity.create({ data: { leadId: lead.id, userId: user.id, type: "EMAIL", outcome: "OUT", body: p.data.body, meta: { subject: p.data.subject, status: "FAILED", via: "smtp" } } });
    refresh();
    return fail("The email couldn’t be sent. Check the address and try again.");
  }
  refresh();
  return { ok: true };
}

/** For "open in my mail app" / "open in WhatsApp Web": we can't confirm delivery, so the record says so. */
export async function logOutreach(leadId: string, channel: "EMAIL" | "WHATSAPP", body: string, subject?: string): Promise<Result> {
  const { user, lead, error } = await sendableLead(leadId);
  if (error || !lead) return fail(error ?? "Lead not found");
  await db.$transaction([
    db.activity.create({ data: { leadId, userId: user.id, type: channel, outcome: "OUT", body: body.slice(0, 4000), meta: { via: channel === "EMAIL" ? "mailto" : "click", status: "OPENED", ...(subject ? { subject } : {}) } } }),
    db.lead.update({ where: { id: leadId }, data: { lastContactAt: new Date() } }),
  ]);
  refresh();
  return { ok: true };
}

/** Queues a message for the rep's linked WhatsApp session (the worker sends it, politely paced). */
export async function queueWhatsApp(leadId: string, body: string): Promise<Result<{ id: string }>> {
  const text = body.trim().slice(0, 4000);
  if (!text) return fail("Write a message");
  const { user, lead, error } = await sendableLead(leadId);
  if (error || !lead) return fail(error ?? "Lead not found");
  if (!lead.phone) return fail("This lead has no phone number");
  const session = await db.waSession.findUnique({ where: { userId: user.id } });
  if (session?.status !== "CONNECTED") return fail("Your WhatsApp isn’t linked. Link it from the WhatsApp page, or open WhatsApp Web instead.");
  const sentToday = await db.waOutbox.count({ where: { userId: user.id, status: "SENT", createdAt: { gte: new Date(Date.now() - 24 * 3_600_000) } } });
  if (sentToday >= DAILY_CAP) return fail(`Daily WhatsApp limit reached (${DAILY_CAP}). This protects your number from being flagged.`);
  const pending = await db.waOutbox.count({ where: { userId: user.id, status: "PENDING" } });
  if (pending >= 20) return fail("You have several messages still sending. Wait a moment and try again.");
  const row = await db.waOutbox.create({ data: { userId: user.id, leadId, to: waDigits(lead.phone), body: text } });
  return { ok: true, id: row.id };
}

export async function setDoNotContact(leadId: string, value: boolean): Promise<Result> {
  const user = await requireUser();
  if (!userCan(user, "workLeads")) return fail(NOT_ALLOWED);
  const lead = await loadLead(user, leadId);
  if (!lead) return fail("Lead not found");
  await db.lead.update({ where: { id: leadId }, data: { doNotContact: value } });
  await db.activity.create({ data: { leadId, userId: user.id, type: "NOTE", body: value ? "Marked as do-not-contact." : "Do-not-contact removed." } });
  await audit(user, value ? "lead.do_not_contact" : "lead.contact_allowed", "lead", leadId);
  refresh();
  return { ok: true };
}

// ---------- WhatsApp linking ----------
export async function requestWhatsAppLink(): Promise<Result> {
  const user = await requireUser();
  if (!userCan(user, "workLeads")) return fail(NOT_ALLOWED);
  await db.waSession.upsert({ where: { userId: user.id }, update: { wantLink: true, wantLogout: false, error: null, qr: null, status: "PAIRING" }, create: { userId: user.id, wantLink: true, status: "PAIRING" } });
  revalidatePath("/sales/whatsapp");
  return { ok: true };
}

export async function requestWhatsAppUnlink(): Promise<Result> {
  const user = await requireUser();
  if (!userCan(user, "workLeads")) return fail(NOT_ALLOWED);
  await db.waSession.updateMany({ where: { userId: user.id }, data: { wantLink: false, wantLogout: true } });
  await audit(user, "whatsapp.unlink_requested", "user", user.id);
  revalidatePath("/sales/whatsapp");
  return { ok: true };
}

// ---------- Templates ----------
const tplSchema = z.object({
  id: z.string().optional(),
  channel: z.enum(["EMAIL", "WHATSAPP"]),
  name: z.string().trim().min(1, "Give the template a name").max(80),
  subject: z.string().trim().max(200).optional(),
  body: z.string().trim().min(1, "Write the message").max(4000),
});

export async function saveTemplate(_: unknown, fd: FormData): Promise<Result> {
  const user = await requireUser();
  if (!isManager(user)) return fail("Only managers can edit templates");
  const p = tplSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0].message);
  const { id, ...data } = p.data;
  if (data.channel === "EMAIL" && !data.subject) return fail("Email templates need a subject");
  if (id) await db.messageTemplate.update({ where: { id }, data });
  else await db.messageTemplate.create({ data });
  await audit(user, id ? "template.updated" : "template.created", "template", id, { name: data.name });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteTemplate(id: string): Promise<Result> {
  const user = await requireUser();
  if (!isManager(user)) return fail("Only managers can edit templates");
  await db.messageTemplate.update({ where: { id }, data: { active: false } });
  await audit(user, "template.deleted", "template", id);
  revalidatePath("/", "layout");
  return { ok: true };
}
