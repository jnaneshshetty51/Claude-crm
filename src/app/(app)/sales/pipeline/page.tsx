import Link from "next/link";
import type { Metadata } from "next";
import { requireCap, isManager, userCan } from "@/lib/auth";
import { pipelineLeads, listUsers } from "@/modules/sales/queries";
import { Board } from "@/modules/sales/Board";
import { NewLeadButton } from "@/modules/sales/NewLeadButton";
import { PageHead } from "@/modules/sales/ui";

export const metadata: Metadata = { title: "Pipeline" };
export const dynamic = "force-dynamic";

export default async function PipelinePage({ searchParams }: { searchParams: Promise<{ owner?: string }> }) {
  const user = await requireCap("workLeads");
  const { owner } = await searchParams;
  const [leads, users] = await Promise.all([pipelineLeads(user, owner), listUsers()]);
  return (
    <div className="page" style={{ maxWidth: "none" }}>
      <PageHead title="Pipeline" sub="Drag leads between stages. Paid and lost show the last 30 days.">
        {isManager(user) && (
          <nav className="segmented" aria-label="Owner">
            <Link href="/sales/pipeline" aria-current={!owner}>Everyone</Link>
            {users.filter((u) => u.role !== "ADMIN").map((u) => (
              <Link key={u.id} href={`/sales/pipeline?owner=${u.id}`} aria-current={owner === u.id}>{u.name.split(" ")[0]}</Link>
            ))}
          </nav>
        )}
        <NewLeadButton users={users} canAssign={isManager(user)} meId={user.id} />
      </PageHead>
      <Board initial={leads.map((l) => ({
        id: l.id, name: l.name, company: l.company, stage: l.stage, value: l.value, priority: l.priority,
        owner: l.owner?.name ?? null, nextFollowUpAt: l.nextFollowUpAt?.toISOString() ?? null,
        stageChangedAt: l.stageChangedAt.toISOString(), meetingAt: l.meetingAt?.toISOString() ?? null, onboardingAt: l.onboardingAt?.toISOString() ?? null,
      }))} />
    </div>
  );
}
