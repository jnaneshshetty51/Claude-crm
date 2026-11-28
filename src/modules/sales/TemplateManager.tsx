"use client";
import { useFormAction } from "@/lib/use-form-action";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/Modal";
import { Icon } from "@/components/Icon";
import { deleteTemplate, saveTemplate } from "./messaging-actions";

export type Tpl = { id: string; channel: string; name: string; subject: string | null; body: string };
const FIELDS = ["first_name", "name", "company", "city", "rep_name", "rep_first_name", "rep_phone", "org_name"];

export function TemplateManager({ templates, canEdit }: { templates: Tpl[]; canEdit: boolean }) {
  const router = useRouter();
  const [edit, setEdit] = useState<Tpl | "new" | null>(null);
  const [channel, setChannel] = useState("WHATSAPP");
  const [state, action, pending] = useFormAction(saveTemplate);
  const [, start] = useTransition();
  useEffect(() => { if (state?.ok) { setEdit(null); router.refresh(); } }, [state, router]);
  useEffect(() => { if (edit && edit !== "new") setChannel(edit.channel); if (edit === "new") setChannel("WHATSAPP"); }, [edit]);

  return (
    <>
      {canEdit && <div style={{ marginBottom: 14 }}><button className="btn btn-primary" onClick={() => setEdit("new")}><Icon name="plus" size={15} /> New template</button></div>}
      {(["WHATSAPP", "EMAIL"] as const).map((ch) => (
        <section key={ch} className="card card-pad" style={{ marginBottom: 16 }} aria-label={`${ch} templates`}>
          <div className="card-title">{ch === "WHATSAPP" ? "WhatsApp" : "Email"} templates</div>
          {templates.filter((t) => t.channel === ch).length === 0 && <p className="muted">None yet.</p>}
          {templates.filter((t) => t.channel === ch).map((t) => (
            <div key={t.id} className="list-row" style={{ alignItems: "flex-start" }}>
              <span className="grow"><b style={{ fontWeight: 500 }}>{t.name}</b>
                {t.subject && <div className="muted" style={{ fontSize: 13 }}>Subject: {t.subject}</div>}
                <div className="muted" style={{ fontSize: 13, whiteSpace: "pre-wrap", marginTop: 2 }}>{t.body.length > 220 ? t.body.slice(0, 220) + "…" : t.body}</div></span>
              {canEdit && <span style={{ display: "flex", gap: 6 }}>
                <button className="btn btn-sm" onClick={() => setEdit(t)}>Edit</button>
                <button className="btn btn-sm btn-danger" onClick={() => { if (confirm(`Delete “${t.name}”?`)) start(async () => { await deleteTemplate(t.id); router.refresh(); }); }}>Delete</button>
              </span>}
            </div>
          ))}
        </section>
      ))}
      <p className="faint" style={{ fontSize: 12 }}>Merge fields: {FIELDS.map((f) => <code key={f} style={{ marginRight: 6 }}>{`{{${f}}}`}</code>)}</p>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit === "new" ? "New template" : "Edit template"}>
        {edit && (
          <form onSubmit={action}>
            {edit !== "new" && <input type="hidden" name="id" value={edit.id} />}
            <div className="form-grid">
              <label className="field"><span>Channel</span><select className="select" name="channel" value={channel} onChange={(e) => setChannel(e.target.value)} disabled={edit !== "new"}><option value="WHATSAPP">WhatsApp</option><option value="EMAIL">Email</option></select>
                {edit !== "new" && <input type="hidden" name="channel" value={channel} />}</label>
              <label className="field"><span>Name</span><input className="input" name="name" required maxLength={80} defaultValue={edit === "new" ? "" : edit.name} /></label>
              {channel === "EMAIL" && <label className="field full"><span>Subject</span><input className="input" name="subject" maxLength={200} defaultValue={edit === "new" ? "" : edit.subject ?? ""} /></label>}
              <label className="field full"><span>Message</span><textarea className="textarea" name="body" required rows={8} maxLength={4000} defaultValue={edit === "new" ? "" : edit.body} placeholder="Hi {{first_name}}, this is {{rep_first_name}} from {{org_name}}…" /></label>
            </div>
            {state && !state.ok && <div className="form-error" role="alert" style={{ marginTop: 14 }}>{state.error}</div>}
            <div className="modal-foot"><button type="button" className="btn" onClick={() => setEdit(null)}>Cancel</button><button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : "Save"}</button></div>
          </form>
        )}
      </Modal>
    </>
  );
}
