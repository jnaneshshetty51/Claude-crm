/**
 * WhatsApp worker — keeps each rep's linked-device session alive, sends queued messages (politely paced),
 * and records replies from *known leads only* on the lead's timeline.
 *
 * It talks to the web app only through the database (WaSession / WaOutbox / Activity), so the app can be
 * restarted or scaled independently. Run exactly one instance.
 */
import { PrismaClient } from "@prisma/client";
import { BaileysTransport, FakeTransport, hasCreds, wipeCreds, type Transport } from "./transport";

const db = new PrismaClient();
const FAKE = process.env.WHATSAPP_FAKE === "1";
const MIN_GAP = Number(process.env.WA_MIN_GAP_MS || 8_000), MAX_GAP = Number(process.env.WA_MAX_GAP_MS || 20_000);
const log = (...a: unknown[]) => console.log(new Date().toISOString(), "[wa]", ...a);

type Live = { t: Transport; connected: boolean; nextSendAt: number; busy: boolean };
const live = new Map<string, Live>();
const starting = new Set<string>();

const rand = (a: number, b: number) => a + Math.floor(Math.random() * (b - a));
const digits = (s?: string | null) => (s ?? "").replace(/\D/g, "");
const setSession = (userId: string, data: Record<string, unknown>) => db.waSession.update({ where: { userId }, data }).catch(() => null);

async function startSession(userId: string) {
  if (live.has(userId) || starting.has(userId)) return;
  starting.add(userId);
  try {
    const user = await db.user.findUnique({ where: { id: userId }, select: { phone: true, active: true, name: true } });
    if (!user?.active) { await setSession(userId, { status: "DISCONNECTED", wantLink: false }); return; }
    const entry: Live = { t: null as unknown as Transport, connected: false, nextSendAt: 0, busy: false };
    const handlers = {
      onQr: (qr: string) => { void setSession(userId, { status: "PAIRING", qr, error: null }); },
      onOpen: async (phone: string) => {
        const assigned = digits(user.phone);
        if (assigned && phone && !phone.endsWith(assigned.slice(-10))) {
          log(`user ${userId}: paired number ${phone} does not match assigned ${assigned}`);
          await entry.t.logout();
          live.delete(userId);
          await setSession(userId, { status: "ERROR", qr: null, wantLink: false, phone: null, error: `That WhatsApp number (+${phone}) isn’t the one assigned to you (+${assigned}). Scan with your own phone.` });
          return;
        }
        entry.connected = true;
        log(`user ${userId} connected as +${phone}`);
        await setSession(userId, { status: "CONNECTED", qr: null, wantLink: false, phone: phone ? `+${phone}` : null, error: null });
      },
      onClose: async ({ loggedOut, reason }: { loggedOut: boolean; reason: string }) => {
        log(`user ${userId} closed: ${reason}`);
        live.delete(userId);
        await setSession(userId, { status: loggedOut ? "DISCONNECTED" : "ERROR", qr: null, wantLink: false, error: loggedOut ? null : reason });
      },
      onMessage: (m: { id: string; from: string; text: string }) => { void handleInbound(userId, m).catch((e) => log("inbound failed", e)); },
    };
    entry.t = FAKE ? new FakeTransport(userId, digits(user.phone) || null, handlers) : new BaileysTransport(userId, handlers);
    live.set(userId, entry);
    await entry.t.start();
  } catch (e) {
    log(`start failed for ${userId}`, e);
    live.delete(userId);
    await setSession(userId, { status: "ERROR", error: "Couldn’t start WhatsApp. Try linking again.", wantLink: false });
  } finally { starting.delete(userId); }
}

/** Only messages from numbers that match a lead are stored — the rep's personal chats are never read into the CRM. */
async function handleInbound(userId: string, m: { id: string; from: string; text: string }) {
  const tail = m.from.slice(-10);
  const candidates = await db.lead.findMany({ where: { phone: { endsWith: tail }, archivedAt: null }, select: { id: true, name: true, ownerId: true, phone: true } });
  const lead = candidates.find((l) => l.ownerId === userId) ?? candidates[0];
  if (!lead) return;
  const dup = await db.activity.findFirst({ where: { leadId: lead.id, type: "WHATSAPP", meta: { path: ["waId"], equals: m.id } }, select: { id: true } });
  if (dup) return;
  const optOut = /^\s*(stop|unsubscribe|opt[\s-]?out|do not contact)\s*[.!]*\s*$/i.test(m.text);
  await db.$transaction([
    db.activity.create({ data: { leadId: lead.id, userId, type: "WHATSAPP", outcome: "IN", body: m.text.slice(0, 4000), meta: { via: "linked", waId: m.id } } }),
    db.lead.update({ where: { id: lead.id }, data: { lastContactAt: new Date(), ...(optOut ? { doNotContact: true } : {}) } }),
    ...(optOut ? [db.activity.create({ data: { leadId: lead.id, type: "NOTE", body: "Replied STOP on WhatsApp — marked do-not-contact automatically." } })] : []),
  ]);
  const notifyId = lead.ownerId ?? userId;
  await db.notification.create({ data: { userId: notifyId, type: "WHATSAPP", title: `WhatsApp from ${lead.name}`, body: m.text.slice(0, 120), href: `/sales/leads/${lead.id}` } });
  log(`inbound for lead ${lead.id}${optOut ? " (opt-out)" : ""}`);
}

async function drainOutbox() {
  for (const [userId, s] of live) {
    if (!s.connected || s.busy || Date.now() < s.nextSendAt) continue;
    const job = await db.waOutbox.findFirst({ where: { userId, status: "PENDING" }, orderBy: { createdAt: "asc" }, include: { lead: { select: { id: true, doNotContact: true, archivedAt: true } } } });
    if (!job) continue;
    s.busy = true;
    try {
      if (job.lead.doNotContact || job.lead.archivedAt) {
        await db.waOutbox.update({ where: { id: job.id }, data: { status: "FAILED", error: "This lead can’t be contacted." } });
      } else {
        const id = await s.t.sendText(job.to, job.body);
        await db.$transaction([
          db.waOutbox.update({ where: { id: job.id }, data: { status: "SENT", sentAt: new Date() } }),
          db.activity.create({ data: { leadId: job.leadId, userId, type: "WHATSAPP", outcome: "OUT", body: job.body, meta: { via: "linked", status: "SENT", waId: id } } }),
          db.lead.update({ where: { id: job.leadId }, data: { lastContactAt: new Date() } }),
        ]);
      }
    } catch (e) {
      await db.waOutbox.update({ where: { id: job.id }, data: { status: "FAILED", error: String((e as Error).message ?? e).slice(0, 200) } });
    } finally {
      s.busy = false;
      s.nextSendAt = Date.now() + rand(MIN_GAP, MAX_GAP); // human-like pacing; protects the rep's number
    }
  }
}

async function tick() {
  const rows = await db.waSession.findMany();
  for (const r of rows) {
    if (r.wantLogout) {
      const s = live.get(r.userId);
      if (s) { await s.t.logout().catch(() => null); await s.t.stop().catch(() => null); live.delete(r.userId); }
      else if (hasCreds(r.userId)) wipeCreds(r.userId);
      await setSession(r.userId, { status: "DISCONNECTED", qr: null, phone: null, wantLogout: false, wantLink: false, error: null });
      continue;
    }
    if (!live.has(r.userId) && (r.wantLink || (r.status === "CONNECTED" && hasCreds(r.userId)))) await startSession(r.userId);
    // a session the app thinks is connected but whose credentials vanished
    if (!live.has(r.userId) && r.status === "CONNECTED" && !hasCreds(r.userId)) await setSession(r.userId, { status: "DISCONNECTED", phone: null });
  }
  await drainOutbox();
}

let lastBeat = 0;
async function main() {
  log(`worker starting (${FAKE ? "FAKE transport" : "Baileys"}), gap ${MIN_GAP}-${MAX_GAP}ms`);
  for (;;) {
    try {
      if (Date.now() - lastBeat > 10_000) {
        lastBeat = Date.now();
        await db.setting.upsert({ where: { key: "wa_worker" }, update: { value: { at: new Date().toISOString(), mode: FAKE ? "fake" : "baileys", sessions: live.size } }, create: { key: "wa_worker", value: { at: new Date().toISOString(), mode: FAKE ? "fake" : "baileys", sessions: live.size } } });
      }
      await tick();
    } catch (e) { log("tick error", e); }
    await new Promise((r) => setTimeout(r, 2_000));
  }
}

process.on("SIGTERM", async () => { for (const s of live.values()) await s.t.stop().catch(() => null); await db.$disconnect(); process.exit(0); });
void main();
