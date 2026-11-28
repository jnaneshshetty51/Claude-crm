import "server-only";
import { db } from "./db";

export async function notify(userId: string, n: { type: string; title: string; body?: string; href?: string }) {
  try {
    await db.notification.create({ data: { userId, ...n } });
  } catch (e) {
    console.error("[notify] failed", e);
  }
}
