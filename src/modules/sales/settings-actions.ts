"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { fail, type Result } from "./server";

const list = (label: string) =>
  z.string().transform((s) => [...new Set(s.split("\n").map((x) => x.trim()).filter(Boolean))])
    .refine((a) => a.length >= 1 && a.length <= 40, `${label}: add between 1 and 40 items`)
    .refine((a) => a.every((x) => x.length <= 60), `${label}: each item must be 60 characters or fewer`);

const schema = z.object({
  orgName: z.string().trim().min(1).max(60),
  sources: list("Lead sources"),
  lostReasons: list("Lost reasons"),
  defaultCountryCode: z.string().trim().regex(/^\+?\d{0,4}$/, "Country code should be digits, e.g. 91").transform((s) => s.replace("+", "")),
  noAnswerRetryHours: z.coerce.number().int().min(0).max(168),
  maxCallAttempts: z.coerce.number().int().min(1).max(50),
});

export async function saveSettings(_: unknown, fd: FormData): Promise<Result> {
  const u = await requireUser();
  if (!u.caps.includes("admin")) return fail("Only admins can change settings");
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0].message);
  await db.setting.upsert({ where: { key: "org" }, update: { value: p.data }, create: { key: "org", value: p.data } });
  await audit(u, "settings.updated", "setting", "org");
  revalidatePath("/", "layout");
  return { ok: true };
}
