"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { useMessaging } from "@/components/MessagingProvider";
import { useOrg } from "@/components/OrgProvider";
import { fillTemplate, firstName } from "./logic";
import { waDigits } from "@/lib/phone";
import { logOutreach, queueWhatsApp, sendEmail } from "./messaging-actions";

export type ComposeLead = { id: string; name: string; company: string | null; city: string | null; phone: string | null; email: string | null; doNotContact?: boolean };

export function Composer({ open, onClose, channel, lead }: { open: boolean; onClose: () => void; channel: "EMAIL" | "WHATSAPP"; lead: ComposeLead }) {
  const router = useRouter();
  const { templates, me, orgName, waStatus } = useMessaging();
  const org = useOrg();
  const list = templates.filter((t) => t.channel === channel);
  const vars = useMemo(() => ({
    first_name: firstName(lead.name), name: lead.name, company: lead.company ?? "", city: lead.city ?? "",
    rep_name: me.name, rep_first_name: firstName(me.name), rep_phone: me.phone ?? "", org_name: orgName,
  }), [lead, me, orgName]);

  const [tpl, setTpl] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => { if (open) { setTpl(""); setSubject(""); setBody(""); setError(null); setStatus(null); } }, [open, lead.id, channel]);

  function pickTemplate(id: string) {
    setTpl(id);
    const t = list.find((x) => x.id === id);
    if (!t) return;
    setBody(fillTemplate(t.body, vars)); setSubject(t.subject ? fillTemplate(t.subject, vars) : "");
  }

  const done = () => { router.refresh(); setTimeout(onClose, 900); };

  function sendSmtp() {
    setError(null);
    const fd = new FormData(); fd.set("leadId", lead.id); fd.set("subject", subject); fd.set("body", body);
    start(async () => { const r = await sendEmail(null, fd); if (!r.ok) setError(r.error); else { setStatus("Email sent ✓"); done(); } });
  }
  function openMail() {
    window.open(`mailto:${lead.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`, "_self");
    start(async () => { await logOutreach(lead.id, "EMAIL", body, subject); router.refresh(); onClose(); });
  }
  function openWeb() {
    if (!body.trim()) { setError("Write a message first"); return; }
    window.open(`https://wa.me/${waDigits(lead.phone)}?text=${encodeURIComponent(body)}`, "_blank", "noopener,noreferrer");
    start(async () => { await logOutreach(lead.id, "WHATSAPP", body); setStatus("Opened WhatsApp — press send there."); done(); });
  }
  function sendLinked() {
    setError(null);
    start(async () => {
      const r = await queueWhatsApp(lead.id, body);
      if (!r.ok) { setError(r.error); return; }
      setStatus("Sending…");
      for (let i = 0; i < 40; i++) {
        await new Promise((res) => setTimeout(res, 1500));
        const s = await fetch(`/api/whatsapp/status?outbox=${r.id}`, { cache: "no-store" }).then((x) => x.json()).catch(() => null);
        if (s?.outbox?.status === "SENT") { setStatus("Sent ✓"); done(); return; }
        if (s?.outbox?.status === "FAILED") { setStatus(null); setError(s.outbox.error || "WhatsApp couldn’t send this message."); router.refresh(); return; }
      }
      setStatus("Still sending in the background — it will appear on the lead when delivered.");
    });
  }

  const wa = channel === "WHATSAPP";
  const blocked = lead.doNotContact;
  return (
    <Modal open={open} onClose={onClose} title={wa ? `WhatsApp · ${lead.name}` : `Email · ${lead.name}`}>
      {blocked ? <div className="form-error">This lead has opted out of contact. You can’t message them from the CRM.</div> : (
        <div style={{ display: "grid", gap: 14 }}>
          <p className="muted" style={{ fontSize: 13 }}>To: <b style={{ color: "var(--text)", fontWeight: 500 }}>{wa ? lead.phone : lead.email}</b></p>
          {list.length > 0 && (
            <label className="field"><span>Template</span>
              <select className="select" value={tpl} onChange={(e) => pickTemplate(e.target.value)}><option value="">Start from scratch</option>{list.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
          )}
          {!wa && <label className="field"><span>Subject</span><input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} /></label>}
          <label className="field"><span>Message</span><textarea className="textarea" style={{ minHeight: wa ? 140 : 200 }} value={body} onChange={(e) => setBody(e.target.value)} maxLength={wa ? 4000 : 10000} autoFocus /></label>
          {error && <div className="form-error" role="alert">{error}</div>}
          {status && <div className="form-ok" role="status">{status}</div>}
          <div className="modal-foot" style={{ marginTop: 0, flexWrap: "wrap" }}>
            {wa ? (<>
              <button className="btn" onClick={openWeb} disabled={pending || !lead.phone} title="Opens WhatsApp Web / the WhatsApp app with this message ready to send">Open in WhatsApp Web</button>
              <button className="btn btn-primary" onClick={sendLinked} disabled={pending || waStatus !== "CONNECTED" || !body.trim()} title={waStatus !== "CONNECTED" ? "Link your WhatsApp first (WhatsApp page)" : undefined}>{pending ? "Working…" : "Send from my WhatsApp"}</button>
            </>) : (<>
              <button className="btn" onClick={openMail} disabled={pending || !lead.email || !body.trim()}>Open in mail app</button>
              <button className="btn btn-primary" onClick={sendSmtp} disabled={pending || !org.hasSmtp || !lead.email || !subject.trim() || !body.trim()} title={!org.hasSmtp ? "Email sending isn’t configured yet" : undefined}>{pending ? "Sending…" : "Send email"}</button>
            </>)}
          </div>
          {wa && waStatus !== "CONNECTED" && <p className="faint" style={{ fontSize: 12 }}>Tip: link your number on the WhatsApp page to send from the CRM directly.</p>}
        </div>
      )}
    </Modal>
  );
}
