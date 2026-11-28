"use client";
import { Icon } from "@/components/Icon";
import { waDigits } from "@/lib/phone";

type L = { id: string; name: string; phone: string | null; email: string | null };

/** Call / WhatsApp / Email buttons for a lead. (Composers for WhatsApp and email arrive in the messaging step.) */
export function ContactActions({ lead, onCall }: { lead: L; onCall?: () => void }) {
  return (
    <div className="contact-bar">
      {lead.phone ? (
        <a className="btn btn-primary contact-call" href={`tel:${lead.phone}`} onClick={onCall}><Icon name="phone" size={16} /> Call {lead.phone}</a>
      ) : <span className="btn" aria-disabled="true" style={{ opacity: 0.5 }}>No phone number</span>}
      {lead.phone && <a className="btn" href={`https://wa.me/${waDigits(lead.phone)}`} target="_blank" rel="noopener noreferrer"><Icon name="chat" size={15} /> WhatsApp</a>}
      {lead.email && <a className="btn" href={`mailto:${lead.email}`}><Icon name="mail" size={15} /> Email</a>}
    </div>
  );
}
