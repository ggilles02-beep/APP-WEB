"use client";

import { useState } from "react";

/** Choix du sens (sortie ou entrée) : la liste des motifs suit le sens choisi. */
export function SensMotif({ sorties, entrees, etablissements, sens0 = "sortie" }: { sorties: string[]; entrees: string[]; etablissements: { code: string; name: string }[]; sens0?: "sortie" | "entree" }) {
  const [sens, setSens] = useState<"sortie" | "entree">(sens0);
  const motifs = sens === "sortie" ? sorties : entrees;
  return (
    <div className="mx-entete entete">
      <div className="field">
        <label>Sens du mouvement</label>
        <div className="mx-sens" role="radiogroup">
          <label className={`mx-sens-btn mx-sortie${sens === "sortie" ? " on" : ""}`}><input type="radio" name="sens" value="sortie" checked={sens === "sortie"} onChange={() => setSens("sortie")} /> ▼ Sortie de stock</label>
          <label className={`mx-sens-btn mx-entree${sens === "entree" ? " on" : ""}`}><input type="radio" name="sens" value="entree" checked={sens === "entree"} onChange={() => setSens("entree")} /> ▲ Entrée en stock</label>
        </div>
      </div>
      <div className="field">
        <label htmlFor="motif">Motif</label>
        <select id="motif" name="motif" key={sens} defaultValue="" required>
          <option value="">— Choisir —</option>
          {motifs.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="etablissement">Établissement</label>
        <select id="etablissement" name="etablissement">
          {etablissements.map((e) => <option key={e.code} value={e.code}>{e.code} · {e.name}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="commentaire">Commentaire</label>
        <input id="commentaire" name="commentaire" placeholder="Ex. : carton abîmé à la livraison" />
      </div>
    </div>
  );
}
