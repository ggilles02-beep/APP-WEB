"use client";
import { useRef, useState } from "react";
import { Mail, Printer, X } from "lucide-react";
import { ticketTexte } from "@/app/app/ticket/actions";
import { imprimerTicket, type Impression } from "./impression";

/** Fenêtre d'aperçu du ticket, tel qu'il sera imprimé. */
export function TicketPreview({ id, number, imp, onClose, email }: { id: string; number?: number; imp: Impression | null; onClose: () => void; email?: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const printOff = imp ? !imp.prefs.printEnabled : false;

  async function print() {
    setBusy(true);
    setMsg("");
    if (imp) setMsg(await imprimerTicket(id, imp, { frame: frame.current }));
    else frame.current?.contentWindow?.print();
    setBusy(false);
  }
  async function mail() {
    const r = await ticketTexte(id);
    if (!r.ok) return setMsg(r.error);
    const to = email || r.email;
    const body = r.lines.map((l) => l.replace(/^[\^=*]+/, "")).join("\n");
    window.location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(`Votre ticket N° ${r.number}`)}&body=${encodeURIComponent(body)}`;
  }

  return (
    <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal apercu-win" role="dialog" aria-modal="true" aria-label="Aperçu du ticket">
        <div className="apercu-head">
          <h2>Aperçu du ticket{number ? ` N° ${number}` : ""}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={22} /></button>
        </div>
        <iframe ref={frame} className="apercu-frame" src={`/app/ticket/${id}?apercu=1`} title="Aperçu du ticket" />
        {msg && <p className="apercu-msg error">{msg}</p>}
        <div className="apercu-foot">
          <button className="btn btn-primary" onClick={print} disabled={busy || printOff} title={printOff ? "Impression désactivée sur cette caisse" : undefined}>
            <Printer size={18} /> Imprimer{imp && imp.prefs.copies > 1 ? ` (${imp.prefs.copies} ex.)` : ""}
          </button>
          <button className="btn" onClick={mail}><Mail size={18} /> Envoyer par e-mail</button>
          <span className="spacer" />
          <button className="btn" onClick={onClose}>Fermer</button>
        </div>
        {printOff && <p className="apercu-msg muted">Impression désactivée sur cette caisse : aperçu et envoi par e-mail seulement.</p>}
      </div>
    </div>
  );
}
