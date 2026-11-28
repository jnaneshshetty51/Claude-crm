/**
 * A "transport" is one rep's linked WhatsApp session. Two implementations:
 *  - BaileysTransport: the real thing — WhatsApp "Linked devices" (same mechanism as WhatsApp Web).
 *  - FakeTransport:    deterministic stand-in for development/tests (WHATSAPP_FAKE=1); no network.
 */
import path from "node:path";
import fs from "node:fs";

export type Inbound = { id: string; from: string; text: string };
export type Handlers = {
  onQr(qr: string): void;
  onOpen(phoneDigits: string): void;
  onClose(info: { loggedOut: boolean; reason: string }): void;
  onMessage(m: Inbound): void;
};

export interface Transport {
  start(): Promise<void>;
  sendText(toDigits: string, text: string): Promise<string>;
  logout(): Promise<void>;
  stop(): Promise<void>;
}

export const AUTH_DIR = process.env.WA_AUTH_DIR || path.resolve(process.cwd(), ".wa-auth");
export const wipeCreds = (userId: string) => fs.rmSync(path.join(AUTH_DIR, userId), { recursive: true, force: true });
export const hasCreds = (userId: string) => fs.existsSync(path.join(AUTH_DIR, userId, "creds.json"));

// ------------------------------------------------------------------ fake
export class FakeTransport implements Transport {
  private timers: NodeJS.Timeout[] = [];
  constructor(private userId: string, private phoneHint: string | null, private h: Handlers) {}
  async start() {
    const pairMs = Number(process.env.WA_FAKE_PAIR_MS || 4000);
    if (hasCreds(this.userId)) { this.timers.push(setTimeout(() => this.h.onOpen(this.phoneHint || "919000000000"), 300)); return; }
    this.timers.push(setTimeout(() => this.h.onQr(`FAKE-QR-${this.userId}-${Date.now()}`), 400));
    this.timers.push(setTimeout(() => {
      fs.mkdirSync(path.join(AUTH_DIR, this.userId), { recursive: true });
      fs.writeFileSync(path.join(AUTH_DIR, this.userId, "creds.json"), "{}");
      this.h.onOpen(this.phoneHint || "919000000000");
    }, pairMs));
  }
  async sendText(to: string, text: string) {
    const id = `fake-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    if (process.env.WA_FAKE_ECHO === "1") this.timers.push(setTimeout(() => this.h.onMessage({ id: `in-${id}`, from: to, text: /stop/i.test(text) ? "STOP" : "Thanks! Can you tell me more?" }), 800));
    return id;
  }
  async logout() { fs.rmSync(path.join(AUTH_DIR, this.userId), { recursive: true, force: true }); }
  async stop() { this.timers.forEach(clearTimeout); }
}

// --------------------------------------------------------------- baileys
/* eslint-disable @typescript-eslint/no-explicit-any */
export class BaileysTransport implements Transport {
  private sock: any = null;
  private stopped = false;
  private retry = 0;
  constructor(private userId: string, private h: Handlers) {}

  async start() {
    const baileys: any = await import("@whiskeysockets/baileys");
    const makeWASocket = baileys.default ?? baileys.makeWASocket;
    const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers } = baileys;
    const pino = (await import("pino")).default;
    const dir = path.join(AUTH_DIR, this.userId);
    fs.mkdirSync(dir, { recursive: true });
    const { state, saveCreds } = await useMultiFileAuthState(dir);
    const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));

    const sock = makeWASocket({
      version, auth: state, browser: Browsers.macOS("Atlas CRM"), logger: pino({ level: process.env.WA_LOG_LEVEL || "warn" }),
      printQRInTerminal: false, syncFullHistory: false, markOnlineOnConnect: false, generateHighQualityLinkPreview: false,
    });
    this.sock = sock;
    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", (u: any) => {
      if (u.qr) this.h.onQr(u.qr);
      if (u.connection === "open") {
        this.retry = 0;
        this.h.onOpen(String(sock.user?.id ?? "").split(":")[0].split("@")[0]);
      }
      if (u.connection === "close") {
        const code = (u.lastDisconnect?.error as any)?.output?.statusCode;
        const loggedOut = code === DisconnectReason.loggedOut;
        if (this.stopped) return;
        if (loggedOut) { fs.rmSync(dir, { recursive: true, force: true }); this.h.onClose({ loggedOut: true, reason: "Logged out from the phone" }); return; }
        // restartRequired (515) is normal right after scanning the QR; anything else: back off and reconnect
        const delay = code === DisconnectReason.restartRequired ? 500 : Math.min(60_000, 2_000 * 2 ** this.retry++);
        setTimeout(() => { if (!this.stopped) this.start().catch((e) => this.h.onClose({ loggedOut: false, reason: String(e?.message ?? e) })); }, delay);
      }
    });

    sock.ev.on("messages.upsert", ({ messages, type }: any) => {
      if (type !== "notify") return;
      for (const m of messages) {
        const jid: string = m.key?.remoteJid ?? "";
        if (m.key?.fromMe || !jid.endsWith("@s.whatsapp.net")) continue; // 1:1 chats only — never groups/status/broadcast
        const msg = m.message ?? {};
        const text = msg.conversation || msg.extendedTextMessage?.text || msg.imageMessage?.caption || msg.videoMessage?.caption
          || (msg.imageMessage ? "[image]" : msg.audioMessage ? "[voice message]" : msg.documentMessage ? "[document]" : msg.videoMessage ? "[video]" : "");
        if (text) this.h.onMessage({ id: m.key.id, from: jid.split("@")[0], text });
      }
    });
  }

  async sendText(toDigits: string, text: string) {
    if (!this.sock) throw new Error("Not connected");
    const exists = await this.sock.onWhatsApp(toDigits).catch(() => null);
    if (exists && exists[0] && !exists[0].exists) throw new Error("That number isn’t on WhatsApp");
    const jid = (exists?.[0]?.jid as string) || `${toDigits}@s.whatsapp.net`;
    const res = await this.sock.sendMessage(jid, { text });
    return String(res?.key?.id ?? "");
  }
  async logout() { try { await this.sock?.logout(); } catch { /* already gone */ } fs.rmSync(path.join(AUTH_DIR, this.userId), { recursive: true, force: true }); this.stopped = true; }
  async stop() { this.stopped = true; try { this.sock?.end(undefined); } catch { /* ignore */ } }
}
