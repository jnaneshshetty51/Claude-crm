import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";

type Actor = { id: string; name: string } | null;

/** Append-only record of sensitive actions. Never throws — auditing must not break the action itself. */
export async function audit(actor: Actor, action: string, entity?: string, entityId?: string, detail?: Prisma.InputJsonValue) {
  try {
    await db.auditLog.create({ data: { userId: actor?.id, userName: actor?.name, action, entity, entityId, detail } });
  } catch (e) {
    console.error("[audit] failed", action, e);
  }
}
