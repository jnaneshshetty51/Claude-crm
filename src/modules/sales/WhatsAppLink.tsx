"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { requestWhatsAppLink, requestWhatsAppUnlink } from "./messaging-actions";

type S = { status: string; qr: string | null; phone: string | null; error: string | null };

export function WhatsAppLink({ initial, assigned, workerOnline }: { initial: S; assigned: string | null; workerOnline: boolean }) {
  const router = useRouter();
  const [s, setS] = useState<S>(initial);
  const [img, setImg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const waiting = s.status === "PAIRING";

  useEffect(() => {
    if (!waiting && s.status !== "CONNECTED") return;
    let alive = true;
    const t = setInterval(async () => {
      const r = await fetch("/api/whatsapp/status", { cache: "no-store" }).then((x) => x.json()).catch(() => null);
      if (!alive || !r || r.error) return;
      setS(r);
      if (r.status !== initial.status) router.refresh();
    }, 2000);
    return () => { alive = false; clearInterval(t); };
  }, [waiting, s.status, initial.status, router]);

  useEffect(() => {
    if (!s.qr) { setImg(null); return; }
    QRCode.toDataURL(s.qr, { margin: 1, width: 260, errorCorrectionLevel: "M" }).then(setImg).catch(() => setImg(null));
  }, [s.qr]);

  return (
    <section className="card card-pad" aria-live="polite">
      <div className="card-title">My WhatsApp</div>
      {!workerOnline && s.status !== "CONNECTED" && <div className="form-error" style={{ marginBottom: 12 }}>The WhatsApp service isn’t running right now, so linking is unavailable. Ask an admin to start it. You can still use “Open in WhatsApp Web” from any lead.</div>}
      {s.error && <div className="form-error" role="alert" style={{ marginBottom: 12 }}>{s.error}</div>}

      {s.status === "CONNECTED" ? (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div><span className="badge up">● Connected</span><p style={{ marginTop: 8 }}>Linked as <b>{s.phone}</b></p>
            <p className="muted" style={{ fontSize: 13, marginTop: 2 }}>You can send from any lead with “Send from my WhatsApp”. Replies from your leads show up on their timeline.</p></div>
          <button className="btn btn-danger" disabled={pending} onClick={() => { if (confirm("Unlink WhatsApp? You can link it again anytime.")) start(async () => { await requestWhatsAppUnlink(); setS({ ...s, status: "DISCONNECTED", phone: null, qr: null }); router.refresh(); }); }}>Unlink</button>
        </div>
      ) : waiting ? (
        <div className="wa-pair">
          <div className="wa-qr">{img ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={img} alt="WhatsApp QR code" width={260} height={260} /> : <span className="muted">Preparing QR code…</span>}</div>
          <ol className="wa-steps">
            <li>Open <b>WhatsApp</b> on your phone{assigned ? <> (the one with <b>{assigned}</b>)</> : null}.</li>
            <li>Tap <b>Settings → Linked devices → Link a device</b>.</li>
            <li>Point your phone at this code. It refreshes automatically.</li>
          </ol>
        </div>
      ) : (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div><span className="badge">○ Not linked</span>
            <p className="muted" style={{ marginTop: 8, fontSize: 13 }}>{assigned ? <>Your assigned number is <b>{assigned}</b>. </> : <>No number is assigned to you yet — an admin can add one on the Team page. </>}Link it to send and receive WhatsApp messages without leaving the CRM.</p></div>
          <button className="btn btn-primary" disabled={pending || !workerOnline} onClick={() => start(async () => { await requestWhatsAppLink(); setS({ status: "PAIRING", qr: null, phone: null, error: null }); })}>Link my WhatsApp</button>
        </div>
      )}
    </section>
  );
}
