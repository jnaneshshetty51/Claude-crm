import type { Metadata } from "next";
import { requireCap, isManager, userCan } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHead } from "@/modules/sales/ui";
import { TemplateManager } from "@/modules/sales/TemplateManager";

export const metadata: Metadata = { title: "Message templates" };
export const dynamic = "force-dynamic";

export default async function TemplatesPage() {
  const u = await requireCap("workLeads");
  const templates = await db.messageTemplate.findMany({ where: { active: true }, orderBy: [{ channel: "asc" }, { name: "asc" }] });
  return (
    <div className="page" style={{ maxWidth: 860 }}>
      <PageHead title="Message templates" sub="Reusable WhatsApp and email messages. Fields like {{first_name}} are filled in for each lead." />
      <TemplateManager templates={templates.map((t) => ({ id: t.id, channel: t.channel, name: t.name, subject: t.subject, body: t.body }))} canEdit={isManager(u)} />
    </div>
  );
}
