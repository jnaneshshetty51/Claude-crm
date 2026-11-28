import { db } from "@/lib/db";
import { getUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** The signed-in rep's linked-WhatsApp state (QR while pairing). Polled by the WhatsApp page and composer. */
export async function GET(req: Request) {
  const u = await getUser();
  if (!u || u.mustChangePassword) return Response.json({ error: "unauthorised" }, { status: 401 });
  const outboxId = new URL(req.url).searchParams.get("outbox");
  const [s, out] = await Promise.all([
    db.waSession.findUnique({ where: { userId: u.id } }),
    outboxId ? db.waOutbox.findFirst({ where: { id: outboxId, userId: u.id }, select: { status: true, error: true } }) : null,
  ]);
  return Response.json({ status: s?.status ?? "DISCONNECTED", qr: s?.status === "PAIRING" ? s.qr : null, phone: s?.phone ?? null, error: s?.error ?? null, outbox: out ?? null });
}
