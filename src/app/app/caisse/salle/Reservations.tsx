"use client";

import { useState } from "react";
import { X } from "lucide-react";
import type { Reservation, Salle } from "@/lib/salle";
import { enregistrerReservation } from "../reservation-actions";

/** Fenêtre de réservation d'une table : table, date, heure d'arrivée, couverts, client, note. */
export function FormReservation({ salles, clients, dureeResa, initial, tableDefaut, jourDefaut, fermer, fait }: {
  salles: Salle[]; clients: { id: string; name: string }[]; dureeResa: number; initial?: Reservation; tableDefaut?: string; jourDefaut: string; fermer: () => void; fait: () => void;
}) {
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [nom, setNom] = useState(initial?.nom ?? "");
  const [clientId, setClientId] = useState(initial?.customerId ?? "");
  const choisirClient = (id: string) => { setClientId(id); const c = clients.find((x) => x.id === id); if (c && !nom.trim()) setNom(c.name); };
  async function envoyer(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setErr("");
    const r = await enregistrerReservation({
      id: initial?.id, table: String(f.get("table") ?? ""), day: String(f.get("day") ?? ""), heure: String(f.get("heure") ?? ""), covers: Number(f.get("covers")),
      nom: nom, tel: String(f.get("tel") ?? ""), customerId: clientId || null, note: String(f.get("note") ?? ""),
    });
    setBusy(false);
    if (r.ok) fait(); else setErr(r.error);
  }
  return (
    <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && fermer()}>
      <form onSubmit={envoyer} className="modal salle-resa" role="dialog" aria-label="Réserver une table">
        <div className="modal-head"><h2>{initial ? "Modifier la réservation" : "Réserver une table"}</h2><button type="button" className="icon-btn" onClick={fermer} aria-label="Fermer"><X size={22} /></button></div>
        <div className="resa-grid">
          <div className="field"><label htmlFor="rs-table">Table</label>
            <select id="rs-table" name="table" defaultValue={initial?.table ?? tableDefaut ?? ""} required>
              <option value="" disabled>— Choisir —</option>
              {salles.map((s) => <optgroup key={s.code} label={s.nom}>{s.tables.map((t) => <option key={t.code} value={t.code}>Table {t.code} ({t.places} pl.)</option>)}</optgroup>)}
            </select></div>
          <div className="field"><label htmlFor="rs-day">Date</label><input id="rs-day" name="day" type="date" defaultValue={initial?.day ?? jourDefaut} required /></div>
          <div className="field"><label htmlFor="rs-heure">Arrivée</label><input id="rs-heure" name="heure" type="time" defaultValue={initial?.heure ?? ""} required autoFocus /></div>
          <div className="field"><label htmlFor="rs-covers">Couverts</label><input id="rs-covers" name="covers" type="number" min={1} max={99} defaultValue={initial?.covers ?? 2} required /></div>
          <div className="field"><label htmlFor="rs-nom">Nom</label><input id="rs-nom" value={nom} onChange={(e) => setNom(e.target.value)} required maxLength={80} /></div>
          <div className="field"><label htmlFor="rs-tel">Téléphone</label><input id="rs-tel" name="tel" type="tel" defaultValue={initial?.tel ?? ""} maxLength={30} /></div>
          <div className="field"><label htmlFor="rs-client">Client existant</label>
            <select id="rs-client" value={clientId} onChange={(e) => choisirClient(e.target.value)}><option value="">— Aucun —</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div className="field"><label htmlFor="rs-note">Note</label><input id="rs-note" name="note" defaultValue={initial?.note ?? ""} maxLength={300} /></div>
        </div>
        {err && <p className="error" role="alert" style={{ margin: ".4rem 0 0" }}>{err}</p>}
        <div className="row" style={{ marginTop: ".6rem", gap: ".5rem" }}>
          <button className="btn btn-primary" disabled={busy}>{initial ? "Enregistrer" : "Réserver"}</button>
          <button type="button" className="btn" onClick={fermer}>Annuler</button>
        </div>
      </form>
    </div>
  );
}
