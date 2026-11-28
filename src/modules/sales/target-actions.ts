"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireUser, isManager } from "@/lib/auth";
import { monthKey } from "@/lib/tz";
import { fail, type Result } from "./server";

const schema = z.object({
  userId: z.string().min(1),
  callsPerDay: z.coerce.number().int().min(0).max(1000),
  meetings: z.coerce.number().int().min(0).max(1000),
  revenue: z.coerce.number().int().min(0).max(1_000_000_000),
});

/** Sets this month's targets for a person. */
export async function saveTarget(_: unknown, fd: FormData): Promise<Result> {
  const me = await requireUser();
  if (!isManager(me)) return fail("Only managers can set targets");
  const p = schema.safeParse(Object.fromEntries(fd));
  if (!p.success) return fail("Targets must be whole numbers");
  const { userId, ...vals } = p.data;
  const month = monthKey();
  await db.target.upsert({ where: { userId_month: { userId, month } }, update: vals, create: { userId, month, ...vals } });
  await audit(me, "target.set", "user", userId, { month, ...vals });
  revalidatePath("/sales", "layout");
  return { ok: true };
}
