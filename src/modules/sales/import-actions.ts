"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { getSettings } from "@/lib/settings";
import { requireUser, userCan } from "@/lib/auth";
import { parseSpreadsheet, SpreadsheetError } from "@/lib/spreadsheet";
import { buildLeads, isFieldKey, roundRobin, suggestMapping, type FieldKey } from "./importing";
import { fail, type Result } from "./server";

export type ImportPreview = { headers: string[]; sample: string[][]; total: number; mapping: FieldKey[]; sheet?: string; filename: string };
export type ImportSummary = {
  total: number; toCreate: number; toUpdate: number; skippedExisting: number; fileDuplicates: number; invalid: number;
  errors: { row: number; message: string }[]; assignment: { name: string; count: number }[]; unassigned: number; batchId?: string;
};

async function requireImporter() {
  const u = await requireUser();
  return userCan(u, "importLeads") ? u : null;
}

async function readFile(fd: FormData) {
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) throw new SpreadsheetError("Choose a CSV or Excel file.");
  return { parsed: await parseSpreadsheet(Buffer.from(await file.arrayBuffer()), file.name), filename: file.name };
}

export async function previewImport(_: unknown, fd: FormData): Promise<Result<{ preview: ImportPreview }>> {
  if (!(await requireImporter())) return fail("Only managers can import leads");
  try {
    const { parsed, filename } = await readFile(fd);
    return { ok: true, preview: { headers: parsed.headers, sample: parsed.rows.slice(0, 6), total: parsed.rows.length, mapping: suggestMapping(parsed.headers), sheet: parsed.sheet, filename } };
  } catch (e) {
    if (e instanceof SpreadsheetError) return fail(e.message);
    console.error("[import] preview failed", e);
    return fail("Couldn’t read that file.");
  }
}

export async function runImport(_: unknown, fd: FormData): Promise<Result<{ summary: ImportSummary; committed: boolean }>> {
  const user = await requireImporter();
  if (!user) return fail("Only managers can import leads");
  const dryRun = fd.get("dryRun") === "1";

  let parsed, filename;
  try { ({ parsed, filename } = await readFile(fd)); } catch (e) { return fail(e instanceof SpreadsheetError ? e.message : "Couldn’t read that file."); }

  let mapping: FieldKey[];
  try {
    const raw = JSON.parse(String(fd.get("mapping") ?? "[]"));
    if (!Array.isArray(raw) || raw.length !== parsed.headers.length || !raw.every((k) => typeof k === "string" && isFieldKey(k))) throw 0;
    mapping = raw as FieldKey[];
  } catch { return fail("Column mapping is invalid. Go back and check it."); }
  const core = mapping.filter((f) => f !== "extra" && f !== "ignore");
  if (new Set(core).size !== core.length) return fail("Each field can be used for only one column.");
  if (!mapping.includes("phone") && !mapping.includes("email")) return fail("Map at least a Phone or an Email column.");

  const org = await getSettings();
  const source = String(fd.get("source") ?? "").trim().slice(0, 60) || "Other";
  const batchName = String(fd.get("batchName") ?? "").trim().slice(0, 100) || `${filename.replace(/\.[^.]+$/, "")} · ${new Date().toISOString().slice(0, 10)}`;
  const policy = fd.get("duplicates") === "update" ? "update" : "skip";
  const strategy = (["SINGLE", "ROUND_ROBIN", "UNASSIGNED"].includes(String(fd.get("strategy"))) ? String(fd.get("strategy")) : "UNASSIGNED") as "SINGLE" | "ROUND_ROBIN" | "UNASSIGNED";
  const pickedIds = fd.getAll("repIds").map(String).filter(Boolean);

  const users = await db.user.findMany({ where: { active: true }, select: { id: true, name: true, email: true } });
  const picked = users.filter((u) => pickedIds.includes(u.id));
  if (strategy === "SINGLE" && picked.length !== 1) return fail("Choose who the leads go to.");
  if (strategy === "ROUND_ROBIN" && picked.length < 2) return fail("Pick at least two people to split the leads between.");

  const { leads, errors, duplicates } = buildLeads(parsed.headers, parsed.rows, mapping, { defaultCc: org.defaultCountryCode, defaultSource: source, keepExtra: fd.get("keepExtra") !== "0" });

  // match against everything already in the CRM (archived included)
  const phones = [...new Set(leads.map((l) => l.phone).filter(Boolean))] as string[];
  const emails = [...new Set(leads.map((l) => l.email).filter(Boolean))] as string[];
  const existing = phones.length || emails.length
    ? await db.lead.findMany({ where: { OR: [{ phone: { in: phones } }, { email: { in: emails } }] }, select: { id: true, phone: true, email: true, company: true, city: true, notes: true, extra: true } })
    : [];
  const byPhone = new Map(existing.filter((e) => e.phone).map((e) => [e.phone!, e]));
  const byEmail = new Map(existing.filter((e) => e.email).map((e) => [e.email!, e]));
  const match = (l: { phone?: string; email?: string }) => (l.phone && byPhone.get(l.phone)) || (l.email && byEmail.get(l.email)) || null;

  const fresh = leads.filter((l) => !match(l));
  const dupes = leads.filter((l) => match(l));

  // owners: an explicit owner column wins, otherwise the chosen strategy
  const findOwner = (ref?: string) => {
    if (!ref) return undefined;
    const r = ref.toLowerCase();
    return users.find((u) => u.email.toLowerCase() === r || u.name.toLowerCase() === r)?.id;
  };
  const rr = strategy === "ROUND_ROBIN" ? roundRobin(fresh.length, picked) : [];
  let rrIdx = 0;
  const ownerOf = fresh.map((l) => {
    const explicit = findOwner(l.ownerRef);
    if (explicit) return explicit;
    if (strategy === "SINGLE") return picked[0].id;
    if (strategy === "ROUND_ROBIN") return rr[rrIdx++];
    return null;
  });
  const tally = new Map<string, number>();
  ownerOf.forEach((o) => o && tally.set(o, (tally.get(o) ?? 0) + 1));

  const summary: ImportSummary = {
    total: parsed.rows.length, toCreate: fresh.length, toUpdate: policy === "update" ? dupes.length : 0,
    skippedExisting: policy === "skip" ? dupes.length : 0, fileDuplicates: duplicates.length, invalid: errors.length,
    errors: errors.slice(0, 200),
    assignment: [...tally].map(([id, count]) => ({ name: users.find((u) => u.id === id)?.name ?? "—", count })).sort((a, b) => b.count - a.count),
    unassigned: ownerOf.filter((o) => !o).length,
  };
  if (dryRun) return { ok: true, committed: false, summary };
  if (fresh.length === 0 && summary.toUpdate === 0) return fail("Nothing to import — every row was invalid or already in the CRM.");

  const now = new Date();
  const batch = await db.$transaction(async (tx) => {
    const b = await tx.importBatch.create({
      data: {
        name: batchName, source, filename, uploadedById: user.id, totalRows: parsed.rows.length, strategy,
        created: fresh.length, updated: summary.toUpdate, skipped: summary.skippedExisting + duplicates.length, failed: errors.length,
        errors: [...errors, ...duplicates].slice(0, 500) as unknown as Prisma.InputJsonValue,
      },
    });
    for (let i = 0; i < fresh.length; i += 500) {
      const chunk = fresh.slice(i, i + 500);
      const made = await tx.lead.createManyAndReturn({
        select: { id: true },
        data: chunk.map((l, j) => ({
          name: l.name, company: l.company, email: l.email, phone: l.phone, city: l.city, source: l.source, value: l.value,
          priority: l.priority, notes: l.notes, extra: l.extra as Prisma.InputJsonValue | undefined, batchId: b.id,
          ownerId: ownerOf[i + j], assignedAt: ownerOf[i + j] ? now : null,
        })),
      });
      await tx.activity.createMany({ data: made.map((m) => ({ leadId: m.id, userId: user.id, type: "CREATED", body: `Imported · ${batchName}` })) });
    }
    if (policy === "update") {
      for (const l of dupes) {
        const e = match(l)!;
        const fill: Prisma.LeadUpdateInput = {};
        if (!e.company && l.company) fill.company = l.company;
        if (!e.city && l.city) fill.city = l.city;
        if (!e.notes && l.notes) fill.notes = l.notes;
        if (l.extra) fill.extra = { ...((e.extra as object) ?? {}), ...l.extra } as Prisma.InputJsonValue;
        await tx.lead.update({ where: { id: e.id }, data: fill });
        await tx.activity.create({ data: { leadId: e.id, userId: user.id, type: "NOTE", body: `Seen again in import “${batchName}” — missing details were filled in.` } });
      }
    }
    return b;
  }, { timeout: 120_000, maxWait: 10_000 });

  for (const [id, count] of tally) {
    if (id !== user.id) await notify(id, { type: "ASSIGNED", title: `${count} new lead${count === 1 ? "" : "s"} assigned to you`, body: batchName, href: `/sales/leads?batch=${batch.id}` });
  }
  await audit(user, "import.completed", "import", batch.id, { name: batchName, created: fresh.length, updated: summary.toUpdate, skipped: summary.skippedExisting, invalid: errors.length });
  revalidatePath("/sales", "layout");
  return { ok: true, committed: true, summary: { ...summary, batchId: batch.id } };
}

/** Removes the leads a batch created. Leads that have already been worked are archived instead of deleted. */
export async function undoBatch(id: string): Promise<Result<{ deleted: number; archived: number }>> {
  const user = await requireImporter();
  if (!user) return fail("Only managers can undo imports");
  const batch = await db.importBatch.findUnique({ where: { id } });
  if (!batch) return fail("Import not found");
  if (batch.undoneAt) return fail("This import was already undone");
  const leads = await db.lead.findMany({
    where: { batchId: id }, select: { id: true, callAttempts: true, stage: true, _count: { select: { activities: { where: { type: { not: "CREATED" } } } } } },
  });
  const worked = leads.filter((l) => l.callAttempts > 0 || l.stage !== "NEW" || l._count.activities > 0).map((l) => l.id);
  const untouched = leads.filter((l) => !worked.includes(l.id)).map((l) => l.id);
  await db.$transaction([
    db.lead.deleteMany({ where: { id: { in: untouched } } }),
    db.lead.updateMany({ where: { id: { in: worked } }, data: { archivedAt: new Date() } }),
    db.importBatch.update({ where: { id }, data: { undoneAt: new Date() } }),
  ]);
  await audit(user, "import.undone", "import", id, { deleted: untouched.length, archived: worked.length });
  revalidatePath("/sales", "layout");
  return { ok: true, deleted: untouched.length, archived: worked.length };
}
