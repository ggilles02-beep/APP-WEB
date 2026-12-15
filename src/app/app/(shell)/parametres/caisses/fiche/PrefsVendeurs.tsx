"use client";

import { useState } from "react";
import type { CaissePrefs } from "@/lib/metiers";

/** Préférences de caisse : gestion des vendeurs / caissiers (saisie en en-tête et par ligne, reprises, obligation, vendeur par défaut). */
export function PrefsVendeurs({ v, users }: { v: CaissePrefs["vendeur"]; users: { id: string; name: string }[] }) {
  const [entete, setEntete] = useState(v.entete);
  const [ligne, setLigne] = useState(v.ligne);
  return (
    <section className="pf-bloc">
      <h3 className="se-sub">Gestion des vendeurs / caissiers</h3>
      <input type="hidden" name="vend_present" value="1" />
      <label className="chk"><input type="checkbox" name="vend_entete" checked={entete} onChange={(e) => setEntete(e.target.checked)} /><span>Saisie en-tête de ticket</span></label>
      <div className="field pf-ligne">
        <label htmlFor="vend_reprise">Reprise du vendeur</label>
        <select id="vend_reprise" name="vend_reprise" defaultValue={v.reprise} disabled={!entete}>
          <option value="aucune">Pas de reprise</option>
          <option value="dernier">Vendeur du ticket précédent</option>
        </select>
      </div>
      <label className="chk"><input type="checkbox" name="vend_ligne" checked={ligne} onChange={(e) => setLigne(e.target.checked)} /><span>Saisie ligne de ticket</span></label>
      <div className="field pf-ligne">
        <label htmlFor="vend_l1">Reprise 1re ligne</label>
        <select id="vend_l1" name="vend_l1" defaultValue={v.repriseLigne1} disabled={!ligne}>
          <option value="caisse">De la caisse</option>
          <option value="entete">De l&apos;en-tête de la pièce</option>
        </select>
      </div>
      <div className="field pf-ligne">
        <label htmlFor="vend_suiv">Reprise du suivant</label>
        <select id="vend_suiv" name="vend_suiv" defaultValue={v.repriseSuivant} disabled={!ligne}>
          <option value="entete">De l&apos;en-tête de la pièce</option>
          <option value="precedente">De la ligne précédente</option>
        </select>
      </div>
      <label className="chk"><input type="checkbox" name="vend_obligatoire" defaultChecked={v.obligatoire} /><span>Saisie obligatoire</span></label>
      <div className="field pf-ligne">
        <label htmlFor="vend_defaut">Vendeur par défaut</label>
        <select id="vend_defaut" name="vend_defaut" defaultValue={v.parDefaut}>
          <option value="">Le vendeur connecté</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </div>
    </section>
  );
}
