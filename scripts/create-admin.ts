/**
 * Creates the first admin in a fresh production database (the demo seed refuses to run in production).
 *   npm run admin:create -- "Your Name" you@company.com "a-strong-temporary-password" "+919876543210"
 * The password is temporary: you'll be asked to change it at first sign-in.
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const [name, email, password, phone] = process.argv.slice(2);
if (!name || !email || !password) {
  console.error('Usage: npm run admin:create -- "Full Name" email password [phone]');
  process.exit(1);
}
if (password.length < 10 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
  console.error("Password needs at least 10 characters with letters and numbers.");
  process.exit(1);
}

const db = new PrismaClient();
(async () => {
  const e = email.trim().toLowerCase();
  if (await db.user.findUnique({ where: { email: e } })) throw new Error(`${e} already exists`);
  const u = await db.user.create({ data: { name: name.trim(), email: e, role: "ADMIN", phone: phone?.trim() || null, mustChangePassword: true, passwordHash: await bcrypt.hash(password, 11) } });
  await db.auditLog.create({ data: { action: "user.created", entity: "user", entityId: u.id, userName: "bootstrap", detail: { email: e, role: "ADMIN" } } });
  console.log(`Admin created: ${e}. Sign in and choose a new password.`);
})().catch((err) => { console.error(err.message); process.exit(1); }).finally(() => db.$disconnect());
