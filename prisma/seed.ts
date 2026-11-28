import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const db = new PrismaClient();
const day = 86_400_000;
const ago = (d: number, h = 0) => new Date(Date.now() - d * day - h * 3_600_000);
const ahead = (d: number, h = 10) => { const x = new Date(Date.now() + d * day); x.setHours(h, 0, 0, 0); return x; };
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed demo data in production");
  const pw = await bcrypt.hash("password123", 10);
  let n = 0;
  const mk = (name: string, email: string, role: string) => db.user.upsert({ where: { email }, update: {}, create: { name, email, role, passwordHash: pw, phone: `+9199000000${String(++n).padStart(2, "0")}` } });
  const admin = await mk("Alex Morgan", "admin@crm.test", "ADMIN");
  const mgr = await mk("Priya Shah", "manager@crm.test", "MANAGER");
  const sam = await mk("Sam Rivera", "sam@crm.test", "REP");
  const jo = await mk("Jordan Lee", "jordan@crm.test", "REP");
  const leadOps = await mk("Meera Iyer", "leadmgr@crm.test", "LEAD_OPS");
  const onb = await mk("Ravi Nair", "onboarding@crm.test", "ONBOARDING");
  const fin = await mk("Farah Khan", "finance@crm.test", "FINANCE");
  const reps = [sam, jo];
  void leadOps;

  const ym = new Intl.DateTimeFormat("en-CA", { timeZone: process.env.NEXT_PUBLIC_ORG_TIMEZONE || "UTC", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
  for (const [u, t] of [[sam, { callsPerDay: 60, meetings: 12, revenue: 150000 }], [jo, { callsPerDay: 50, meetings: 10, revenue: 120000 }], [onb, { callsPerDay: 0, meetings: 0, revenue: 0 }]] as const) {
    await db.target.upsert({ where: { userId_month: { userId: u.id, month: ym } }, update: t, create: { userId: u.id, month: ym, ...t } });
  }

  if ((await db.messageTemplate.count()) === 0) {
    await db.messageTemplate.createMany({ data: [
      { channel: "WHATSAPP", name: "First hello", body: "Hi {{first_name}}, this is {{rep_first_name}} from {{org_name}}. I tried reaching you about your enquiry — is now a good time to talk?" },
      { channel: "WHATSAPP", name: "Missed call", body: "Hi {{first_name}}, I just tried calling you. When would be a good time to speak? — {{rep_first_name}}, {{org_name}}" },
      { channel: "WHATSAPP", name: "Follow-up", body: "Hi {{first_name}}, following up on our conversation. Happy to answer any questions — {{rep_first_name}}" },
      { channel: "EMAIL", name: "Introduction", subject: "Following up on your enquiry, {{first_name}}", body: "Hi {{first_name}},\n\nThis is {{rep_name}} from {{org_name}}. Thanks for your interest — I’d love to understand what you’re looking for and see how we can help.\n\nWhen would be a good time for a quick call?\n\nBest,\n{{rep_name}}\n{{rep_phone}}" },
      { channel: "EMAIL", name: "After the call", subject: "Great speaking with you, {{first_name}}", body: "Hi {{first_name}},\n\nThanks for your time today. As discussed, I’ll follow up with the details. Let me know if you have any questions in the meantime.\n\nBest,\n{{rep_name}}" },
    ] });
  }

  if ((await db.lead.count()) > 0) return console.log("Leads already present — skipping demo data.");

  const people = ["Olivia Chen", "Liam Walker", "Emma Davis", "Noah Patel", "Ava Johnson", "Ethan Kim", "Sophia Martin", "Mason Brown", "Isabella Garcia", "Lucas Nguyen", "Mia Anderson", "Henry Wilson", "Amelia Clark", "Jack Thompson", "Harper Lewis", "Daniel Scott", "Ella Turner", "Owen Baker", "Grace Hill", "Leo Carter", "Chloe Adams", "Ryan Mitchell", "Zoe Perez", "Caleb Roberts", "Nora Collins", "Isaac Evans", "Layla Murphy", "Gabriel Cook"];
  const companies = ["Northwind", "Lumen Labs", "Acme Corp", "Brightside", "Kestrel", "Fathom", "Orbit Studio", "Helix Health", "Pinecone Foods", "Atlas Freight", "Juniper", "Meridian", "Tidewater", "Copperleaf", "Sable & Co"];
  const sources = ["Website", "Referral", "LinkedIn", "Paid ads", "Event", "Cold outreach", "Partner"] as const;
  const cities = ["Mumbai", "Bengaluru", "Delhi", "Pune", "Chennai", "Hyderabad", "Kolkata"] as const;
  const stages = ["NEW", "NEW", "NEW", "CONTACTED", "CONTACTED", "QUALIFIED", "QUALIFIED", "MEETING", "MEETING", "ONBOARDING", "PAYMENT", "WON", "WON", "LOST"] as const;
  const order = ["NEW", "CONTACTED", "QUALIFIED", "MEETING", "ONBOARDING", "PAYMENT", "WON"];
  const lostWhy = ["Price", "Chose a competitor", "No budget", "No response"];
  const modes = ["UPI", "UPI", "BANK_TRANSFER", "CARD", "CASH"] as const;
  const hourAt = (d: Date, h: number) => { const x = new Date(d); x.setHours(h, 0, 0, 0); return x; };

  for (let i = 0; i < people.length; i++) {
    const name = people[i];
    const stage = pick(stages);
    const owner = i % 7 === 0 ? mgr : pick(reps);
    const created = ago(Math.floor(rnd() * 60) + 10);
    const closed = stage === "WON" || stage === "LOST";
    const furthest = stage === "LOST" ? pick(["CONTACTED", "QUALIFIED", "MEETING", "ONBOARDING"] as const) : stage;
    const rank = order.indexOf(furthest);
    const value = Math.round((2 + rnd() * 48)) * 1000;
    const inStageDays = Math.floor(rnd() * 12);
    const meetingAt = rank >= 3 ? (stage === "MEETING" ? ahead(Math.floor(rnd() * 4) - 1, 11) : ago(inStageDays + 3)) : null;
    const onboardingAt = rank >= 4 ? (stage === "ONBOARDING" ? ahead(Math.floor(rnd() * 3) - 1, 12) : ago(inStageDays + 1)) : null;
    const lead = await db.lead.create({
      data: {
        name, company: pick(companies), city: pick(cities), source: pick(sources), stage, furthestStage: furthest, assignedAt: created, callAttempts: stage === "NEW" ? 0 : 2,
        email: `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`,
        phone: `+9198${String(10000000 + Math.floor(rnd() * 89999999))}`,
        value, priority: pick(["LOW", "MEDIUM", "MEDIUM", "HIGH"] as const),
        ownerId: owner.id, createdAt: created, closedAt: closed ? ago(inStageDays) : null, stageChangedAt: ago(inStageDays), meetingAt, onboardingAt,
        lostReason: stage === "LOST" ? pick(lostWhy) : null,
        lastContactAt: stage === "NEW" ? null : ago(Math.floor(rnd() * 6)),
        nextFollowUpAt: closed || ["MEETING", "ONBOARDING"].includes(stage) ? null : (i % 5 === 0 ? ago(1) : ahead(Math.floor(rnd() * 5))),
      },
    });
    const acts: { type: string; outcome?: string; body?: string; createdAt: Date; durationMin?: number }[] = [
      { type: "CREATED", body: `Lead added · ${lead.source}`, createdAt: created },
    ];
    if (rank >= 1 || stage === "LOST") {
      acts.push({ type: "CALL", outcome: "NO_ANSWER", body: "Tried the main line.", createdAt: new Date(created.getTime() + 2 * 3_600_000), durationMin: 0 });
      acts.push({ type: "CALL", outcome: rank >= 3 ? "MEETING_SET" : "CONNECTED", body: rank >= 3 ? "Interested — booked a meeting." : "Introduced the product; wants a follow-up.", createdAt: new Date(created.getTime() + day), durationMin: 8 });
    }
    if (meetingAt) acts.push({ type: "MEETING", outcome: "SCHEDULED", body: `Meeting with ${name}`, createdAt: new Date(created.getTime() + day + 3_600_000) });
    for (const a of acts) await db.activity.create({ data: { ...a, leadId: lead.id, userId: owner.id, ...(a.type === "MEETING" ? { meta: { kind: "MEETING" } } : {}) } });

    if (stage === "MEETING" && meetingAt) await db.task.create({ data: { leadId: lead.id, assigneeId: i % 2 === 0 ? onb.id : owner.id, kind: "MEETING", title: `Meeting with ${name}`, dueAt: meetingAt } });
    if (stage === "ONBOARDING" && onboardingAt) await db.task.create({ data: { leadId: lead.id, assigneeId: onb.id, kind: "ONBOARDING", title: `Onboarding call with ${name}`, dueAt: onboardingAt } });
    if (!closed && lead.nextFollowUpAt) await db.task.create({ data: { leadId: lead.id, assigneeId: owner.id, title: stage === "NEW" ? "Make first call" : stage === "PAYMENT" ? "Check payment status" : "Follow up", dueAt: lead.nextFollowUpAt } });
    if (stage === "PAYMENT" && !lead.nextFollowUpAt) await db.task.create({ data: { leadId: lead.id, assigneeId: owner.id, title: "Check payment status", dueAt: ahead(1, 10) } });
    if (stage === "WON") await db.payment.create({ data: { leadId: lead.id, recordedById: owner.id, amount: value, mode: pick(modes), reference: `UTR${100000000 + Math.floor(rnd() * 899999999)}`, paidAt: ago(inStageDays), ...(i % 2 === 0 ? { verifiedAt: ago(Math.max(0, inStageDays - 1)), verifiedById: fin.id } : {}) } });
  }
  for (let k = 0; k < 8; k++) {
    await db.lead.create({ data: { name: `Pool Lead ${k + 1}`, company: pick(companies), city: pick(cities), source: pick(sources), phone: `+9197${String(10000000 + Math.floor(rnd() * 89999999))}`, createdAt: ago(Math.floor(rnd() * 6)), stage: "NEW", activities: { create: { type: "CREATED", body: "Imported · demo batch" } } } });
  }
  console.log("Seeded. Log in (password: password123): admin@, manager@, leadmgr@, sam@, jordan@, onboarding@, finance@ — all @crm.test");
  void admin;
}

main().finally(() => db.$disconnect());
