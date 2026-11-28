"use client";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { Composer, type ComposeLead } from "./Composer";

/** Call / WhatsApp / Email for a lead. Messages open a composer with templates and are logged on the lead. */
export function ContactActions({ lead, onCall, compact }: { lead: ComposeLead; onCall?: () => void; compact?: boolean }) {
  const [open, setOpen] = useState<null | "WHATSAPP" | "EMAIL">(null);
  const cls = compact ? "btn" : "btn";
  return (
    <div className={compact ? "contact-inline" : "contact-bar"}>
      {lead.doNotContact && <span className="badge overdue">Do not contact</span>}
      {lead.doNotContact ? null : lead.phone ? (
        <a className={`btn btn-primary${compact ? "" : " contact-call"}`} href={`tel:${lead.phone}`} onClick={onCall}><Icon name="phone" size={16} /> {compact ? "Call" : `Call ${lead.phone}`}</a>
      ) : <span className="btn" aria-disabled="true" style={{ opacity: 0.5 }}>No phone number</span>}
      {!lead.doNotContact && lead.phone && <button className={cls} onClick={() => setOpen("WHATSAPP")}><Icon name="chat" size={15} /> WhatsApp</button>}
      {!lead.doNotContact && lead.email && <button className={cls} onClick={() => setOpen("EMAIL")}><Icon name="mail" size={15} /> Email</button>}
      {open && <Composer open onClose={() => setOpen(null)} channel={open} lead={lead} />}
    </div>
  );
}
