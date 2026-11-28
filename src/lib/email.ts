import "server-only";
import nodemailer from "nodemailer";

export const emailConfigured = () => !!process.env.SMTP_HOST;

let transport: ReturnType<typeof nodemailer.createTransport> | null = null;
function getTransport() {
  if (!transport) {
    const port = Number(process.env.SMTP_PORT || 587);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST, port, secure: port === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
      tls: process.env.SMTP_INSECURE_TLS === "1" ? { rejectUnauthorized: false } : undefined,
    });
  }
  return transport;
}

/** Sends from the shared org mailbox with the rep as Reply-To, so replies reach the rep directly. */
export async function sendMail(o: { to: string; subject: string; text: string; replyTo?: string; fromName?: string }) {
  const from = process.env.SMTP_FROM || process.env.SMTP_USER || "crm@localhost";
  const addr = /<(.+)>/.exec(from)?.[1] ?? from;
  const info = await getTransport().sendMail({
    from: o.fromName ? { name: o.fromName, address: addr } : from, to: o.to, replyTo: o.replyTo, subject: o.subject, text: o.text,
  });
  return { messageId: info.messageId as string };
}
