import type { Metadata } from "next";
import { requireCap, isManager, userCan } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHead, Avatar } from "@/modules/sales/ui";
import { WhatsAppLink } from "@/modules/sales/WhatsAppLink";
import { relTime } from "@/lib/format";

export const metadata: Metadata = { title: "WhatsApp" };
export const dynamic = "force-dynamic";

export default async function WhatsAppPage() {
  const user = await requireCap("workLeads");
  const [mine, beat, team] = await Promise.all([
    db.waSession.findUnique({ where: { userId: user.id } }),
    db.setting.findUnique({ where: { key: "wa_worker" } }),
    isManager(user) ? db.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, include: { waSession: true } }) : Promise.resolve([]),
  ]);
  const at = (beat?.value as { at?: string } | undefined)?.at;
  const workerOnline = !!at && Date.now() - new Date(at).getTime() < 45_000;
  return (
    <div className="page" style={{ maxWidth: 860 }}>
      <PageHead title="WhatsApp" sub="Link your own number to message leads from the CRM." />
      <div style={{ display: "grid", gap: 16 }}>
        <WhatsAppLink initial={{ status: mine?.status ?? "DISCONNECTED", qr: mine?.qr ?? null, phone: mine?.phone ?? null, error: mine?.error ?? null }} assigned={user.phone} workerOnline={workerOnline} />
        <section className="card card-pad">
          <div className="card-title">Using it well</div>
          <ul className="muted" style={{ paddingLeft: 18, display: "grid", gap: 6, fontSize: 13 }}>
            <li>Message people who’ve enquired or spoken to you. WhatsApp can restrict numbers that send unwanted or bulk messages.</li>
            <li>Messages are sent one at a time with a short delay, and there’s a daily limit per person.</li>
            <li>Only chats with numbers that match a lead are saved to the CRM — your personal chats are never read.</li>
            <li>If someone replies <b>STOP</b>, they’re marked do-not-contact automatically.</li>
            <li>This uses WhatsApp’s “Linked devices” (like WhatsApp Web). It’s not an official business API, so keep “Open in WhatsApp Web” as a fallback.</li>
          </ul>
        </section>
        {isManager(user) && (
          <section className="card" style={{ overflow: "hidden" }} aria-label="Team WhatsApp status">
            <div className="card-pad" style={{ paddingBottom: 0 }}><div className="card-title">Team <span className="faint">{workerOnline ? "service online" : "service offline"}{at ? ` · last seen ${relTime(at)}` : ""}</span></div></div>
            <div className="table-wrap"><table>
              <thead><tr><th>Person</th><th>Assigned number</th><th>Status</th><th>Linked as</th></tr></thead>
              <tbody>{team.map((u) => (
                <tr key={u.id}>
                  <td><span style={{ display: "inline-flex", gap: 10, alignItems: "center" }}><Avatar name={u.name} />{u.name}</span></td>
                  <td className="muted num">{u.phone ?? "—"}</td>
                  <td>{u.waSession?.status === "CONNECTED" ? <span className="badge up">Connected</span> : u.waSession?.status === "PAIRING" ? <span className="badge">Linking…</span> : u.waSession?.status === "ERROR" ? <span className="badge overdue">Problem</span> : <span className="badge">Not linked</span>}</td>
                  <td className="muted num">{u.waSession?.phone ?? "—"}</td>
                </tr>))}
              </tbody></table></div>
          </section>
        )}
      </div>
    </div>
  );
}
