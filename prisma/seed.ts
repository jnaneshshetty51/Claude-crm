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
  const reps = [sam, jo];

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
  const stages = ["NEW", "NEW", "NEW", "CONTACTED", "CONTACTED", "QUALIFIED", "QUALIFIED", "PROPOSAL", "NEGOTIATION", "WON", "WON", "LOST"] as const;
  const lostWhy = ["Price", "Chose a competitor", "No budget", "No response"];

  for (let i = 0; i < people.length; i++) {
    const name = people[i];
    const stage = pick(stages);
    const owner = i % 7 === 0 ? mgr : pick(reps);
    const created = ago(Math.floor(rnd() * 60) + 1);
    const closed = stage === "WON" || stage === "LOST";
    const lead = await db.lead.create({
      data: {
        name, company: pick(companies), city: pick(cities), source: pick(sources), stage, assignedAt: created, callAttempts: stage === "NEW" ? 0 : 2,
        email: `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`,
        phone: `+9198${String(10000000 + Math.floor(rnd() * 89999999))}`,
        value: Math.round((2 + rnd() * 48) / 1) * 1000, priority: pick(["LOW", "MEDIUM", "MEDIUM", "HIGH"] as const),
        ownerId: owner.id, createdAt: created, closedAt: closed ? ago(Math.floor(rnd() * 20)) : null,
        lostReason: stage === "LOST" ? pick(lostWhy) : null,
        lastContactAt: stage === "NEW" ? null : ago(Math.floor(rnd() * 6)),
        nextFollowUpAt: closed ? null : (i % 5 === 0 ? ago(1) : ahead(Math.floor(rnd() * 5))),
      },
    });
    const acts: { type: string; outcome?: string; body?: string; createdAt: Date; durationMin?: number }[] = [
      { type: "CREATED", body: `Lead added · ${lead.source}`, createdAt: created },
    ];
    if (stage !== "NEW") {
      acts.push({ type: "CALL", outcome: "NO_ANSWER", body: "Tried the main line.", createdAt: new Date(created.getTime() + 2 * 3_600_000), durationMin: 0 });
      acts.push({ type: "CALL", outcome: "CONNECTED", body: "Introduced the product; wants a follow-up demo.", createdAt: new Date(created.getTime() + day), durationMin: 8 });
    }
    for (const a of acts) await db.activity.create({ data: { ...a, leadId: lead.id, userId: owner.id } });
    if (!closed) await db.task.create({ data: { leadId: lead.id, assigneeId: owner.id, title: stage === "NEW" ? "Make first call" : "Follow up on demo", dueAt: lead.nextFollowUpAt! } });
  }
  console.log("Seeded. Log in with admin@crm.test / manager@crm.test / sam@crm.test — password: password123");
  void admin;
}

main().finally(() => db.$disconnect());
