"use client";
import { useEffect, useRef, useState } from "react";
import { Mail, Printer, X } from "lucide-react";
import { ticketTexte } from "@/app/app/ticket/actions";
import { imprimerTicket, type Impression } from "./impression";
import { TicketRendu, styleTicket } from "./TicketRendu";
import type { TicketData, MiseTicket } from "@/lib/tickets-modeles";

/** Ticket fait hors connexion : données et texte gardés sur le poste (pas de page serveur). */
export type TicketLocal = { data: TicketData; mise: MiseTicket; lignes: string[]; copies: number; etroit: boolean };

/** Fenêtre d'aperçu du ticket, tel qu'il sera imprimé. */
export function TicketPreview({ id, number, imp, onClose, email, local, facture, modeleInitial }: { modeleInitial?: "ticket" | "facture"; facture?: boolean; id: string; number?: number | string; imp: Impression | null; onClose: () => void; email?: string; local?: TicketLocal }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [modele, setModele] = useState<"ticket" | "facture">(facture && modeleInitial === "facture" ? "facture" : "ticket");
  // E-mail proposé seulement si le ticket a un client identifié.
  const [aClient, setAClient] = useState(!!email);
  useEffect(() => { if (local || !id) return; ticketTexte(id).then((r) => { if (r.ok) setAClient(r.client); }).catch(() => {}); }, [id, local]);
  const enFacture = modele === "facture" && !local;
  const printOff = imp ? !imp.prefs.printEnabled : false;

  async function print() {
    setBusy(true);
    setMsg("");
    if (enFacture) frame.current?.contentWindow?.print();
    else if (local) {
      if (imp) setMsg(await imprimerTicket(id, imp, { local: { lignes: local.lignes, navigateur: () => window.print() } }));
      else window.print();
    } else if (imp) setMsg(await imprimerTicket(id, imp, { frame: frame.current }));
    else frame.current?.contentWindow?.print();
    setBusy(false);
  }
  async function mail() {
    const r = await ticketTexte(id);
    if (!r.ok) return setMsg(r.error);
    const to = email || r.email;
    const body = r.lines.map((l) => l.replace(/^[\^=*]+/, "")).join("\n");
    const sujet = enFacture ? `Votre facture ${r.ref}` : `Votre ticket N° ${r.number}`;
    window.location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(body)}`;
  }

  return (
    <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal apercu-win${enFacture ? " a4" : ""}`} role="dialog" aria-modal="true" aria-label="Aperçu du ticket">
        <div className="apercu-head">
          <h2>{enFacture ? "Aperçu de la facture A4" : "Aperçu du ticket"}{number ? ` N° ${number}` : ""}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={22} /></button>
        </div>
        {local
          ? <div className="apercu-frame apercu-local"><div className={`ticket apercu note-print${local.etroit ? " t58" : ""}`} style={styleTicket(local.mise)}><TicketRendu m={local.mise} d={local.data} /></div></div>
          : <iframe ref={frame} className="apercu-frame" src={enFacture ? `/app/ticket/${id}/facture?apercu=1` : `/app/ticket/${id}?apercu=1`} title="Aperçu du ticket" />}
        {msg && <p className="apercu-msg error">{msg}</p>}
        <div className="apercu-foot">
          <button className="btn btn-primary" onClick={print} disabled={busy || (printOff && !enFacture)} title={printOff ? "Impression désactivée sur cette caisse" : undefined}>
            <Printer size={18} /> Imprimer{!enFacture && imp && imp.prefs.copies > 1 ? ` (${imp.prefs.copies} ex.)` : ""}
          </button>
          {!local && aClient && <button className="btn" onClick={mail}><Mail size={18} /> Envoyer par e-mail</button>}
          {!local && facture && (
            <select aria-label="Modèle d'édition" value={modele} onChange={(e) => setModele(e.target.value as "ticket" | "facture")} style={{ width: "auto" }}>
              <option value="ticket">Modèle ticket</option>
              <option value="facture">Modèle facture A4</option>
            </select>
          )}
          <span className="spacer" />
          <button className="btn" onClick={onClose}>Fermer</button>
        </div>
        {printOff && <p className="apercu-msg muted">Impression désactivée sur cette caisse : aperçu et envoi par e-mail seulement.</p>}
      </div>
    </div>
  );
}
