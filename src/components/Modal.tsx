"use client";
import { useEffect, useRef } from "react";
import { Icon } from "./Icon";

/** Accessible modal built on <dialog>: focus trap, Esc, backdrop click, restores focus. */
export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="modal"
      aria-label={title}
      onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
    >
      {open && (
        <>
          <div className="modal-head">
            <h2>{title}</h2>
            <button className="btn btn-icon btn-sm" onClick={onClose} aria-label="Close"><Icon name="x" size={15} /></button>
          </div>
          <div className="modal-body">{children}</div>
        </>
      )}
    </dialog>
  );
}
