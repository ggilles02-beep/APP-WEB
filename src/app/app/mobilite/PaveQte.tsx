"use client";

import { useState } from "react";
import { Delete, X } from "lucide-react";

/** Pavé numérique tactile pour une quantité : peu de saisie clavier. */
export function PaveQte({ titre, valeur, decimal, onOk, onClose }: { titre: string; valeur: number; decimal?: boolean; onOk: (n: number) => void; onClose: () => void }) {
  const [txt, setTxt] = useState("");
  const touche = (c: string) => setTxt((t) => (c === "," ? (t.includes(",") || !decimal ? t : (t || "0") + ",") : (t + c).replace(/^0+(?=\d)/, "").slice(0, 7)));
  const n = txt ? Number(txt.replace(",", ".")) : valeur;
  return (
    <div className="mob-voile" onClick={onClose}>
      <div className="mob-fenetre mob-pave" onClick={(e) => e.stopPropagation()}>
        <header><h2>{titre}</h2><button type="button" className="mob-btn" onClick={onClose} aria-label="Fermer"><X size={20} /></button></header>
        <output className="mob-pave-aff">{txt || String(valeur).replace(".", ",")}</output>
        <div className="mob-pave-grille">
          {["7", "8", "9", "4", "5", "6", "1", "2", "3", decimal ? "," : "", "0"].map((c, i) => (c ? <button key={i} type="button" onClick={() => touche(c)}>{c}</button> : <span key={i} />))}
          <button type="button" onClick={() => setTxt((t) => t.slice(0, -1))} aria-label="Effacer"><Delete size={22} /></button>
        </div>
        <button type="button" className="btn primary mob-pave-ok" disabled={!(n > 0)} onClick={() => onOk(Math.round(n * 1000) / 1000)}>Valider {n > 0 ? String(n).replace(".", ",") : ""}</button>
      </div>
    </div>
  );
}
